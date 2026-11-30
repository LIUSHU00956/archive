import type { PlatformKey, PlatformMeta } from "./types";

const PLATFORMS: Array<PlatformMeta & { re: RegExp }> = [
  { re: /quark\.cn/i, key: "quark", name: "夸克网盘", badge: "夸克", action: "在夸克 App 中打开" },
  { re: /(pan|yun)\.baidu\.com|baidu\.com\/s\//i, key: "baidu", name: "百度网盘", badge: "百度", action: "在百度网盘中打开" },
  { re: /aliyundrive\.com|alipan\.com/i, key: "aliyun", name: "阿里云盘", badge: "阿里", action: "在阿里云盘中打开" },
  { re: /pan\.xunlei\.com/i, key: "xunlei", name: "迅雷网盘", badge: "迅雷", action: "在迅雷中打开" },
  { re: /lanzou[a-z]?\.(com|cn)/i, key: "lanzou", name: "蓝奏云", badge: "蓝奏", action: "在浏览器中打开" },
  { re: /github\.com/i, key: "github", name: "GitHub", badge: "GH", action: "在 GitHub 中打开" },
  { re: /figma\.com/i, key: "figma", name: "Figma", badge: "FIG", action: "在 Figma 中打开" },
  { re: /bilibili\.com|b23\.tv/i, key: "bilibili", name: "哔哩哔哩", badge: "B站", action: "在哔哩哔哩中打开" },
  { re: /youtube\.com|youtu\.be/i, key: "youtube", name: "YouTube", badge: "YT", action: "在 YouTube 中打开" },
];

const WEB_META: PlatformMeta = {
  key: "web",
  name: "网页",
  badge: "WEB",
  action: "在浏览器中打开",
};

export function detectPlatform(url: string): PlatformMeta {
  for (const p of PLATFORMS) {
    if (p.re.test(url)) {
      return { key: p.key, name: p.name, badge: p.badge, action: p.action };
    }
  }
  return WEB_META;
}

const URL_RE = /https?:\/\/[^\s<>"'）)】」，,。、；;]+/g;

/** 域名 → 分类的本地规则。命中不了才落到「资源」 */
const CATEGORY_RULES: Array<{ re: RegExp; cat: string }> = [
  { re: /quark\.cn|baidu\.com|aliyundrive|alipan\.com|pan\.xunlei|lanzou|123pan|115\.com/i, cat: "资源" },
  { re: /figma\.com|dribbble\.com|behance\.net|unsplash\.com|pexels\.com|pixabay\.com|iconfont\.cn|zcool\.com\.cn|huaban\.com|pinterest\./i, cat: "设计灵感" },
  { re: /github\.com|gitlab\.com|gitee\.com|npmjs\.com|pypi\.org|docker\.com|vercel\.com|netlify\.com|crates\.io/i, cat: "软件包" },
  { re: /bilibili\.com|youtube\.com|youtu\.be|zhihu\.com|juejin\.cn|segmentfault\.com|notion\.so|yuque\.com|developer\.mozilla\.org|docs\.|readthedocs\.io|jianshu\.com/i, cat: "技能知识" },
];

export function guessCategory(url: string | null | undefined): string {
  if (url) {
    for (const r of CATEGORY_RULES) {
      if (r.re.test(url)) return r.cat;
    }
  }
  return "资源";
}

export function extractUrls(text: string): string[] {
  const found = text.match(URL_RE) ?? [];
  const cleaned = found.map((u) => u.replace(/[.,]+$/, ""));
  return Array.from(new Set(cleaned));
}

const CODE_PATTERNS: RegExp[] = [
  /(?:提取码|访问码|提取密码|密码|口令)\s*[:：]?\s*([A-Za-z0-9]{4,8})/,
  /[?&]pwd=([A-Za-z0-9]{4,8})/,
  /\bpwd\s*[:：]\s*([A-Za-z0-9]{4,8})/i,
];

export function extractCode(text: string): string | null {
  for (const re of CODE_PATTERNS) {
    const m = text.match(re);
    if (m) return m[1];
  }
  return null;
}

const NOISE_RE = /^(提取码|访问码|密码|口令|链接|地址|来源|url)\s*[:：]?/i;

function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^https?:\/\//i.test(t)) return true;
  return NOISE_RE.test(t);
}

export function guessTitle(text: string, url?: string): string {
  const lines = text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (isNoiseLine(line)) continue;
    if (line.length < 2) continue;
    return line.slice(0, 80);
  }

  if (url) return `${detectPlatform(url).name} 链接`;
  return "未命名记录";
}

export interface ParsedEntry {
  url: string;
  title: string;
  platform: PlatformMeta;
  code: string | null;
  raw: string;
}

export function parseBatch(text: string): ParsedEntry[] {
  const lines = text.split("\n");
  const hits: Array<{ idx: number; url: string }> = [];

  lines.forEach((line, i) => {
    for (const u of extractUrls(line)) hits.push({ idx: i, url: u });
  });

  if (hits.length === 0) return [];

  return hits.map(({ idx, url }) => {
    const before: string[] = [];
    for (let j = idx - 1; j >= 0; j--) {
      if (isNoiseLine(lines[j])) break;
      before.unshift(lines[j]);
    }

    const after: string[] = [];
    for (let j = idx + 1; j < lines.length; j++) {
      if (!isNoiseLine(lines[j])) break;
      after.push(lines[j]);
    }

    const ctx = [...before, lines[idx], ...after].join("\n");

    return {
      url,
      title: guessTitle(ctx, url),
      platform: detectPlatform(url),
      code: extractCode(ctx),
      raw: ctx,
    };
  });
}

export function parseSingle(text: string): ParsedEntry | null {
  const entries = parseBatch(text);
  return entries.length > 0 ? entries[0] : null;
}

export function domainOf(url: string | null): string {
  if (!url) return "本地记录";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0];
  }
}

export function platformLabel(key: PlatformKey): string {
  return PLATFORMS.find((p) => p.key === key)?.name ?? "网页";
}

export function platformBadge(key: PlatformKey): string {
  return PLATFORMS.find((p) => p.key === key)?.badge ?? "WEB";
}

/**
 * 只给认得出来的平台返回角标。
 * 泛网页不再显示「WEB」——那玩意儿挂在每一行上，信息量为零。
 */
export function platformTag(key: PlatformKey): string | null {
  return PLATFORMS.find((p) => p.key === key)?.badge ?? null;
}

export function platformAction(key: PlatformKey): string {
  return PLATFORMS.find((p) => p.key === key)?.action ?? "在浏览器中打开";
}
