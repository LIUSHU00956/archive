/**
 * 网页元信息（标题 / 简介 / 封面）。
 *
 * 浏览器直接 fetch 别人的网站会被跨域拦下，所以两条通道：
 * 1. 本机开发：Vite 中间件 /api/meta 直接抓 HTML（线上没有这层，会落空）
 * 2. 线上 / APK：借 Jina Reader 把 HTML 取回来，CORS 放行，解析逻辑同一份
 *
 * 都失败返回 null，不影响主流程，界面上只是少一张封面。
 */

import { parseMetaHtml, type Meta } from "./metaParse";

export type { Meta };

const READER = "https://r.jina.ai/";
const LOCAL_TIMEOUT_MS = 8_000;
const READER_TIMEOUT_MS = 15_000;

/** 单次请求带超时；超时返回 null 而不是抛错 */
async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T | null>): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    return await run(ctrl.signal);
  } catch (err) {
    if ((err as Error)?.name === "AbortError") console.warn("[meta] 超时", ms, "ms");
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/** 通道 1：本机 Vite 中间件。线上会拿到 SPA 的 index.html，靠 content-type 排除 */
function viaLocalApi(url: string): Promise<Meta | null> {
  return withTimeout(LOCAL_TIMEOUT_MS, async (signal) => {
    const res = await fetch("/api/meta", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    if (!(res.headers.get("content-type") ?? "").includes("json")) return null;
    const body = (await res.json()) as { data?: Meta | null };
    return body?.data ?? null;
  });
}

/** 通道 2：Jina Reader 返回原始 HTML（它替我们做了跨域这一跳） */
function viaReader(url: string): Promise<Meta | null> {
  return withTimeout(READER_TIMEOUT_MS, async (signal) => {
    const res = await fetch(READER + url, {
      signal,
      headers: { Accept: "text/html", "X-Return-Format": "html" },
    });
    if (!res.ok) {
      console.warn("[meta] Reader 返回", res.status);
      return null;
    }
    const html = await res.text();
    if (!/<meta|<title/i.test(html)) return null;
    return parseMetaHtml(html, url, hostOf(url));
  });
}

export async function fetchMeta(url: string): Promise<Meta | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  return (await viaLocalApi(url)) ?? (await viaReader(url));
}
