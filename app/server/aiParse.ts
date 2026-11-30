/**
 * AI 补全：把一段粘贴文本交给模型，返回结构化字段。
 * 只运行在服务端（Vite 中间件 / 部署时的边缘函数），API key 不会进前端包。
 */

export interface AiEnv {
  key: string;
  base?: string;
  model?: string;
}

export interface AiFields {
  title?: string;
  note?: string;
  category?: string;
  tags?: string[];
}

const CATEGORIES = ["技能知识", "软件包", "资源", "设计灵感"];

const SYSTEM = [
  "你是资料归档助手。用户会粘贴一段从别处复制的文字（常含标题、链接、提取码、简介）。",
  "你的任务是把它整理成一条收藏记录，只输出 JSON 对象，不要任何解释或 Markdown 代码块。",
  'JSON 结构：{"title": string, "note": string, "category": string, "tags": string[]}',
  "规则：",
  "1. title 用原文里的标题，没有就根据链接和正文自己起，不超过 30 字，不要带「提取码」这类噪声。",
  "2. note 是一到两句中文摘要，说清这是什么、有什么用。保留原文里最有信息量的具体内容（含哪几套、适合什么场景），不要只写一句空泛的概括，也不要照抄原文。",
  `3. category 必须是这四个之一：${CATEGORIES.join(" / ")}。网盘资源与素材归「资源」，可下载的工具库归「软件包」，教程与文档归「技能知识」，视觉与设计参考归「设计灵感」。`,
  "4. tags 给 2-3 个短标签，中文优先，不加 # 号。",
  "5. 提取码、网址不要写进 note，那部分另有字段处理。",
].join("\n");

/** 模型偶尔会用 ```json 包裹，或前后带解释文字，这里做宽松提取 */
function pickJson(content: string): Record<string, unknown> | null {
  const s = content.trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(s.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function clean(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : undefined;
}

export async function aiParse(text: string, env: AiEnv): Promise<AiFields | null> {
  if (!env.key) return null;

  const input = text.slice(0, 1500);
  const base = (env.base ?? "https://api.siliconflow.cn/v1").replace(/\/+$/, "");
  const model = env.model ?? "deepseek-ai/DeepSeek-V4-Flash";

  const ctrl = new AbortController();
  // 推理模型（R1）会慢很多，给足 45 秒；超时后前端沿用本地规则的结果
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
        max_tokens: 600,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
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
    const content = data.choices?.[0]?.message?.content ?? "";
    const raw = pickJson(content);
    if (!raw) return null;

    const category = clean(raw.category, 12);
    const tags = Array.isArray(raw.tags)
      ? raw.tags
          .map((t) => clean(t, 12))
          .filter((t): t is string => Boolean(t))
          .slice(0, 3)
      : [];

    return {
      title: clean(raw.title, 40),
      note: clean(raw.note, 200),
      category: category && CATEGORIES.includes(category) ? category : undefined,
      tags: tags.length ? tags : undefined,
    };
  } finally {
    clearTimeout(timer);
  }
}
