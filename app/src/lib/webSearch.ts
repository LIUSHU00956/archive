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

const REMOTE = "https://shuive.pages.dev";

/**
 * 该打哪个域名。
 *
 * 浏览器里页面就在 pages.dev 上，走相对路径同源，连 CORS 都省了。
 * 但 APK 里不是：Capacitor 把前端产物装进 WebView，页面 origin 是
 * https://localhost —— 那个 origin 上只有静态文件，/api/search 会命中
 * SPA 的 index.html，content-type 不是 json，于是前端只能说「没连上」。
 * 所以壳里和本地 dev 一律打绝对地址。
 */
const BASE = (() => {
  if (import.meta.env.DEV) return REMOTE;
  const { protocol, hostname } = window.location;
  // capacitor:// / file:// 这类没有 http 服务，只能打远端
  if (protocol !== "https:" && protocol !== "http:") return REMOTE;
  // 本地地址 = 原生壳或本机预览，线上没有对应的函数
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") return REMOTE;
  return "";
})();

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
