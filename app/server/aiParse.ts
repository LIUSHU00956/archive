/**
 * AI 补全（本机开发用）：把一段粘贴文本交给模型，返回结构化字段。
 * 只运行在 Vite 中间件里，密钥不进前端包。
 *
 * prompt 与字段校验和前端直连版共用 src/lib/aiSchema.ts，两边不会漂移。
 */

import { AI_SYSTEM, normalizeFields, pickJson, type AiFields } from "../src/lib/aiSchema";

export type { AiFields };

export interface AiEnv {
  key: string;
  base?: string;
  model?: string;
}

export async function aiParse(text: string, env: AiEnv): Promise<AiFields | null> {
  if (!env.key) return null;

  const input = text.slice(0, 1500);
  const base = (env.base ?? "https://api.siliconflow.cn/v1").replace(/\/+$/, "");
  const model = env.model ?? "deepseek-ai/DeepSeek-V4-Flash";

  const ctrl = new AbortController();
  // 推理模型会慢一些；超时后前端沿用本地规则的结果
  const timer = setTimeout(() => ctrl.abort(), 45_000);

  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 900,
        temperature: 0.2,
        messages: [
          { role: "system", content: AI_SYSTEM },
          { role: "user", content: input },
        ],
      }),
      signal: ctrl.signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`模型接口 ${res.status}${detail ? ` · ${detail.slice(0, 160)}` : ""}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = pickJson(data.choices?.[0]?.message?.content ?? "");
    return raw ? normalizeFields(raw) : null;
  } finally {
    clearTimeout(timer);
  }
}
