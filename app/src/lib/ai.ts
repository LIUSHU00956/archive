/**
 * AI 补全：浏览器直连硅基流动。
 *
 * 密钥走 VITE_ 前缀，会被打进 JS——这是「先能用」的取舍，不是长期方案。
 * 代价与后续换法记在 docs/ai-direct.md。
 *
 * 规则（prompt、字段校验）和本机开发用的 server/aiParse.ts 共用 aiSchema.ts，
 * 保证本地和线上效果一致。
 */

import { AI_SYSTEM, normalizeFields, pickJson, type AiFields } from "./aiSchema";

export type { AiFields };

const KEY = (import.meta.env.VITE_SILICONFLOW_API_KEY as string | undefined)?.trim();
const BASE = ((import.meta.env.VITE_SILICONFLOW_BASE_URL as string | undefined) ?? "https://api.siliconflow.cn/v1").replace(
  /\/+$/,
  "",
);
const MODEL = (import.meta.env.VITE_SILICONFLOW_MODEL as string | undefined) ?? "deepseek-ai/DeepSeek-V4-Flash";

const TIMEOUT_MS = 30_000;

/** key 是否配好了，界面据此决定要不要露出 AI 按钮 */
export function aiConfigured(): boolean {
  return Boolean(KEY);
}

/**
 * 失败一律返回 null，由调用方沿用本地规则的结果。
 * 这条链路不允许把用户卡住：模型挂了照样能存。
 */
export async function aiParse(text: string): Promise<AiFields | null> {
  const input = text.trim().slice(0, 1500);
  if (!input) return null;
  if (!KEY) {
    console.warn("[ai] 缺少 VITE_SILICONFLOW_API_KEY，跳过模型提炼");
    return null;
  }

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  const call = (jsonMode: boolean) =>
    fetch(`${BASE}/chat/completions`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.2,
        // 推理链会先吃掉一部分 token，600 容易把 content 截断
        max_tokens: 900,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: AI_SYSTEM },
          { role: "user", content: input },
        ],
      }),
    });

  try {
    let res = await call(true);
    // 少数模型不认 response_format，退回普通模式再来一次
    if (res.status === 400) res = await call(false);

    if (!res.ok) {
      console.warn("[ai] 接口返回", res.status, (await res.text().catch(() => "")).slice(0, 200));
      return null;
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = pickJson(data.choices?.[0]?.message?.content ?? "");
    return raw ? normalizeFields(raw) : null;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") console.warn("[ai] 超时", TIMEOUT_MS, "ms");
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
