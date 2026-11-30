import { supabase } from "./supabase";

/**
 * 热点候选池：由 Cloudflare Worker 定时抓取写入 hot_items，
 * 这里只读。前端不直接访问 workers.dev —— 那个域名在国内经常连不上。
 */

export interface HotItem {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string;
  publishedAt: string | null;
}

interface Row {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string;
  published_at: string | null;
}

/** v3：换源（36氪 / IT之家 / 少数派），旧缓存里的 V2EX、HN 要作废 */
const CACHE_KEY = "archive.hot.cache.v3";
const TTL = 15 * 60 * 1000;
/** 表没建、网络断了，10 分钟内不再重试，避免每次切分类都打一次空请求 */
const RETRY_AFTER = 10 * 60 * 1000;
let failedAt = 0;

/**
 * 每个源各取 PER_SOURCE 条，再按「36氪 → IT之家 → 少数派」轮流排。
 *
 * 为什么不一次按时间倒序取 7 条：各家发帖密度差得远，纯时间序会让最活跃那家霸屏
 * （之前用 HN 时，前 7 条全是英文，少数派一条都进不来）。按源取 + 交错能保证三家都露脸。
 */
const SOURCES = ["36氪", "IT之家", "少数派"] as const;
const PER_SOURCE = 6;

function readCache(): { at: number; items: HotItem[] } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; items?: HotItem[] };
    if (!parsed?.at || !Array.isArray(parsed.items)) return null;
    return { at: parsed.at, items: parsed.items };
  } catch {
    return null;
  }
}

function writeCache(items: HotItem[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items }));
  } catch {
    /* 存不下就算了，不影响展示 */
  }
}

function toItem(r: Row): HotItem {
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    source: r.source,
    category: r.category,
    publishedAt: r.published_at,
  };
}

/** 按 source 交错：轮流从每组各取一条，谁取完就跳过谁 */
function interleave(groups: HotItem[][], limit: number): HotItem[] {
  const out: HotItem[] = [];
  const used = new Set<string>();
  let picked = true;

  while (out.length < limit && picked) {
    picked = false;
    for (const group of groups) {
      if (out.length >= limit) break;
      const next = group.find((x) => !used.has(x.id));
      if (!next) continue;
      used.add(next.id);
      out.push(next);
      picked = true;
    }
  }
  return out;
}

/**
 * 默认把整池都交出去（三源各 6 条、交错后 18 条），面板自己滚动。
 * 以前只给 7 条，是为了让第三栏在收起/展开之间不跳；现在列表铺满整栏更好用。
 */
export async function listHot(limit = PER_SOURCE * SOURCES.length): Promise<HotItem[]> {
  const cached = readCache();
  if (cached && Date.now() - cached.at < TTL) return cached.items.slice(0, limit);
  if (!supabase) return cached?.items.slice(0, limit) ?? [];
  if (Date.now() - failedAt < RETRY_AFTER) return cached?.items.slice(0, limit) ?? [];

  const db = supabase;
  try {
    // 三个源并行取，任何一家挂了都不影响其他两家
    const settled = await Promise.allSettled(
      SOURCES.map(async (source) => {
        const { data, error } = await db
          .from("hot_items")
          .select("id,title,url,source,category,published_at")
          .eq("source", source)
          .order("published_at", { ascending: false, nullsFirst: false })
          .limit(PER_SOURCE);
        if (error) throw error;
        return ((data ?? []) as Row[]).map(toItem);
      }),
    );

    const groups = settled
      .filter((s): s is PromiseFulfilledResult<HotItem[]> => s.status === "fulfilled")
      .map((s) => s.value);

    if (!groups.length) throw new Error("no source");

    // 缓存完整交错结果；以后想显示 10 条只改 limit，不用重新请求
    const all = interleave(groups, PER_SOURCE * SOURCES.length);
    writeCache(all);
    return all.slice(0, limit);
  } catch {
    failedAt = Date.now();
    return cached?.items.slice(0, limit) ?? [];
  }
}

/** 缓存里最后一次成功抓取的时间，用来在底部标一行 */
export function cachedAt(): number | null {
  return readCache()?.at ?? null;
}
