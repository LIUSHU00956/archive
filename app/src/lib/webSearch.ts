/**
 * 站外检索：调用同域的 /api/search（Pages Functions）。
 *
 * 为什么不在前端直接调搜索引擎：API key 会像 VITE_SILICONFLOW 那样被打进 JS，
 * 而搜索是按次计费的，泄漏等于给别人刷你的额度。函数在服务端出网，key 留在环境变量里。
 */

export interface WebRepo {
  stars: number;
  language: string | null;
  pushedAt: string | null;
  latest: {
    version: string;
    publishedAt: string | null;
    platforms: string[];
    url: string;
  } | null;
}

export interface WebResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  kind: string;
  match: number;
  score: number;
  repo?: WebRepo | null;
  meta?: { state?: string; comments?: number; votes?: number; answered?: boolean } | null;
}

export interface WebSearchResponse {
  ok: boolean;
  q: string;
  rewritten?: string;
  intent?: Record<string, number>;
  dominant?: string;
  via?: string;
  took?: number;
  results: WebResult[];
}

/** 本地 dev 没有 Pages Functions，直接打线上；生产环境同源 */
const BASE = import.meta.env.DEV ? "https://shuive.pages.dev" : "";

export async function webSearch(q: string, signal?: AbortSignal): Promise<WebSearchResponse | null> {
  const query = q.trim();
  if (query.length < 2) return null;

  try {
    const res = await fetch(`${BASE}/api/search?q=${encodeURIComponent(query)}`, { signal });
    // 线上路径写错时会返回 SPA 的 index.html，靠 content-type 判断，别盲信 status
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("json")) return null;
    const data = (await res.json()) as WebSearchResponse;
    if (!data?.ok) return null;
    return data;
  } catch {
    return null;
  }
}
