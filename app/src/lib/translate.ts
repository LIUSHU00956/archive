/**
 * 站外结果翻译：调用同域的 /api/translate（Pages Functions）。
 *
 * key 只存在 Worker 的环境变量里 —— 一旦带 VITE_ 前缀就会被内联进前端 JS，
 * 解包就能拿走刷额度。所以这里永远只发内容，不发凭证。
 */

import { API_BASE } from "./apiBase";

export interface TrSlot {
  title: string;
  snippet: string;
}

export interface TrItem {
  title: string;
  snippet: string;
}

/** JSON 里的条目是外来数据，逐个字段取，不用 any 一把梭 */
function asItem(x: unknown): TrItem {
  const o = (x ?? {}) as Record<string, unknown>;
  return {
    title: typeof o.title === "string" ? o.title : "",
    snippet: typeof o.snippet === "string" ? o.snippet : "",
  };
}

/**
 * 这段字需不需要翻。
 *
 * 中文占比 ≥ 20% 就认为已经是中文：检索结果里常出现
 * 「Transformer 推理加速实践」这种中英混排，它不该被再翻一遍。
 * 另外要求至少 4 个拉丁字母，免得把「2026」「v1.2」这种也送去翻。
 */
export function needsTranslation(s: string): boolean {
  const text = s.trim();
  if (text.length < 6) return false;
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g)?.length ?? 0;
  if (cjk / text.length >= 0.2) return false;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return latin >= 4;
}

export type TrResponse = { ok: true; items: TrItem[] } | { ok: false; error: string };

export async function translateBatch(slots: TrSlot[], signal?: AbortSignal): Promise<TrResponse> {
  if (!slots.length) return { ok: true, items: [] };

  try {
    const res = await fetch(`${API_BASE}/api/translate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: slots }),
      signal,
    });
    // 路径写错时会返回 SPA 的 index.html，靠 content-type 判断，别盲信 status
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("json")) return { ok: false, error: "没连上翻译服务" };

    const data = (await res.json()) as { ok?: boolean; error?: string; items?: unknown };
    if (!data?.ok) return { ok: false, error: data?.error || "翻译失败" };

    const items = Array.isArray(data.items) ? data.items.map(asItem) : [];
    // 条数对不上说明服务端兜底逻辑坏了，宁可不显示也不要错位
    if (items.length !== slots.length) return { ok: false, error: "翻译结果对不上，再试一次" };
    return { ok: true, items };
  } catch (e) {
    // 换词时主动 abort 不算失败，上层不该弹提示
    if ((e as Error)?.name === "AbortError") return { ok: false, error: "" };
    return { ok: false, error: "没连上翻译服务" };
  }
}
