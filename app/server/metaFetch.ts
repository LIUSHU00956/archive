/**
 * 读取网页自己声明的元信息（og / description）——本机开发用。
 * 服务端不受跨域限制，直接抓 HTML；线上走 Jina Reader，解析逻辑共用 metaParse.ts。
 */

import { parseMetaHtml, type Meta } from "../src/lib/metaParse";

export type { Meta };

const TIMEOUT_MS = 7_000;

export async function fetchMeta(rawUrl: string): Promise<Meta | null> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(target.protocol)) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(target.toString(), {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        // 不少站点对无 UA 的请求直接返回 403
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
    });

    if (!res.ok) return null;

    const type = res.headers.get("content-type") ?? "";
    if (!/html|xml/i.test(type)) return null;

    const html = (await res.text()).slice(0, 300_000);
    return parseMetaHtml(html, res.url || target.toString(), target.hostname.replace(/^www\./, ""));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
