/**
 * 从网页 HTML 里读它自己声明的元信息（og / description）。
 *
 * 这是拿封面和摘要最准的办法：比让模型猜、比从 markdown 里捡第一段都可靠。
 * 前端（借 Jina Reader 取回 HTML）与本机开发服务端共用这一份。
 */

export interface Meta {
  title?: string;
  description?: string;
  image?: string;
  site?: string;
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

function pick(html: string, patterns: RegExp[]): string | undefined {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      const v = decode(m[1]);
      if (v) return v;
    }
  }
  return undefined;
}

function absolute(url: string | undefined, base: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, base).toString();
  } catch {
    return undefined;
  }
}

/** 解析一段 HTML。base 用来把相对封面图补成绝对地址 */
export function parseMetaHtml(html: string, base: string, fallbackSite?: string): Meta | null {
  const meta: Meta = {
    title: pick(html, [
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
      /<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i,
      /<title[^>]*>([\s\S]{1,200}?)<\/title>/i,
    ]),
    description: pick(html, [
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i,
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i,
      /<meta[^>]+name=["']twitter:description["'][^>]+content=["']([^"']+)["']/i,
    ]),
    image: absolute(
      pick(html, [
        /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
        /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
      ]),
      base,
    ),
    site: pick(html, [/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i]) ?? fallbackSite,
  };

  if (!meta.title && !meta.description && !meta.image) return null;
  return meta;
}
