/**
 * 读取网页自己声明的元信息（og / description）。
 * 比让模型猜准，几百毫秒返回，且不走模型。
 */

export interface Meta {
  title?: string;
  description?: string;
  image?: string;
  site?: string;
}

function pick(html: string, patterns: RegExp[]): string | undefined {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      const v = m[1].trim();
      if (v) return decode(v);
    }
  }
  return undefined;
}

function decode(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function absolute(url: string | undefined, base: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, base).toString();
  } catch {
    return undefined;
  }
}

export async function fetchMeta(rawUrl: string): Promise<Meta | null> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(target.protocol)) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);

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
    const base = res.url || target.toString();

    const meta: Meta = {
      title: pick(html, [
        /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
        /<title[^>]*>([\s\S]{1,200}?)<\/title>/i,
      ]),
      description: pick(html, [
        /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i,
      ]),
      image: absolute(
        pick(html, [
          /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
          /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
        ]),
        base,
      ),
      site: pick(html, [/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i]),
    };

    if (!meta.title && !meta.description && !meta.image) return null;
    return meta;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
