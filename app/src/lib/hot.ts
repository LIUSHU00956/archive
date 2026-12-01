import { supabase } from "./supabase";
import { judge, scoreOf, pickBest, HOT_TOTAL, type Topic } from "./hotRules";

/**
 * 热点候选池：由 Cloudflare Worker 定时抓取写入 hot_items，这里只读。
 * 前端不直接访问 workers.dev —— 那个域名在国内经常连不上。
 *
 * 这一层的职责是「怎么挑」，不是「能不能进」：准入由 hotRules 的四道闸门决定。
 * 所以库里存着的旧数据（未过滤时代抓的）读出来也会被同一套规则筛掉，
 * 不需要等 7 天自然淘汰。
 */

export interface HotItem {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string;
  /** 六分类：AI / 机器人 / 硬件 / 互联网 / 前沿 / 产业 */
  topic?: Topic;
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

/** v5：36氪 从 CF 出口取不到 RSS，换成量子位 + 极客公园，旧缓存要作废 */
const CACHE_KEY = "archive.hot.cache.v5";
const TTL = 15 * 60 * 1000;
/** 表没建、网络断了，10 分钟内不再重试，避免每次切分类都打一次空请求 */
const RETRY_AFTER = 10 * 60 * 1000;
let failedAt = 0;

const SOURCES = ["IT之家", "极客公园", "量子位", "少数派"] as const;

/**
 * 每源取多少条去「应试」。
 * 以前取 6 条直接展示，导致过筛后经常不足。
 * 取 30 是因为实测过筛率只有四到五成，20 条过滤完常常凑不满面板。
 */
const PER_SOURCE = 30;

/** 热搜只看两天内的。再往前就是旧闻，翻了也没意义 */
const WINDOW = 48 * 3600 * 1000;

interface Judged extends HotItem {
  score: number;
  topic: Topic;
}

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

export async function listHot(limit = HOT_TOTAL): Promise<HotItem[]> {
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

    const now = Date.now();
    const judged: Judged[] = [];

    for (const item of groups.flat()) {
      // 时间窗：没有时间的（少数派偶尔缺）放行，有时间且超窗的丢掉
      if (item.publishedAt && now - new Date(item.publishedAt).getTime() > WINDOW) continue;
      const v = judge(item.title);
      if (!v.keep || !v.topic) continue;
      judged.push({ ...item, topic: v.topic, score: scoreOf(item.title, item.publishedAt) });
    }

    const all = pickBest(judged);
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
