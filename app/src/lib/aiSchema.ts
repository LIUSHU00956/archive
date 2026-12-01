/**
 * AI 提炼的「规则」部分：prompt、字段白名单、宽松 JSON 提取。
 *
 * 前端（src/lib/ai.ts 直连硅基流动）和本机开发服务端（server/aiParse.ts）
 * 共用这一份，避免两边 prompt 渐渐漂移、本地和线上效果不一样。
 * 这里只能放纯逻辑，不许碰 window / import.meta.env。
 */

import { CATEGORIES } from "./types";

export const AI_CATEGORIES: readonly string[] = CATEGORIES;

export interface AiFields {
  title?: string;
  note?: string;
  category?: string;
  tags?: string[];
}

export const AI_SYSTEM = [
  "你是资料归档助手。用户会粘贴一段从别处复制的文字（常含标题、链接、提取码、简介）。",
  "你的任务是把它整理成一条收藏记录，只输出 JSON 对象，不要任何解释、不要思考过程、不要 Markdown 代码块。",
  'JSON 结构：{"title": string, "note": string, "category": string, "tags": string[]}',
  "规则：",
  "1. title 用原文里的标题，没有就根据链接和正文自己起，不超过 30 字，不要带「提取码」这类噪声。",
  "2. note 是一到两句中文摘要，说清这是什么、有什么用。保留原文里最有信息量的具体内容（含哪几套、适合什么场景），不要只写一句空泛的概括，也不要照抄原文。",
  `3. category 必须是这四个之一：${AI_CATEGORIES.join(" / ")}。网盘资源与素材归「资源」，可下载的工具库归「软件包」，教程与文档归「技能知识」，视觉与设计参考归「设计灵感」。`,
  "4. tags 给 2-3 个短标签，中文优先，不加 # 号。",
  "5. 提取码、网址不要写进 note，那部分另有字段处理。",
  "6. 最重要的一条：只根据用户真的给出的内容总结。如果用户只发了一个链接、没有任何正文或摘要，就不要猜测它讲什么——把 note 和 tags 留空（空字符串 / 空数组），title 用链接里的可读信息即可。宁可什么都不写，也不要编。",
].join("\n");

/** 模型偶尔会用 ```json 包裹，或前后带解释文字，这里做宽松提取 */
export function pickJson(content: string): Record<string, unknown> | null {
  const s = content.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "");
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

/** 把模型吐回来的原始对象收成可信字段：分类必须在白名单里，标签去重截断 */
export function normalizeFields(raw: Record<string, unknown>): AiFields | null {
  const category = clean(raw.category, 12);
  const tags = Array.isArray(raw.tags)
    ? Array.from(
        new Set(
          raw.tags
            .map((t) => clean(t, 12)?.replace(/^#+/, "").trim())
            .filter((t): t is string => Boolean(t)),
        ),
      ).slice(0, 3)
    : [];

  const out: AiFields = {
    title: clean(raw.title, 40),
    note: clean(raw.note, 200),
    category: category && (AI_CATEGORIES as readonly string[]).includes(category) ? category : undefined,
    tags: tags.length ? tags : undefined,
  };

  return out.title || out.note || out.category || out.tags ? out : null;
}
