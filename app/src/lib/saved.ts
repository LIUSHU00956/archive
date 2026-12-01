import { supabase } from "./supabase";
import { getUserId } from "./api";
import type { HotItem } from "./hot";

/**
 * 收藏（稍后读）。
 *
 * 和「资料库」是两件事：资料库里的每条记录都有自己的正文、笔记、分类，
 * 是你要长期存下来的东西；收藏只是一条外部链接 + 标题，点开就跳原文。
 * 所以这里单独存一张表，不去 items 里塞半成品记录 ——
 * 那样每次收藏都会在资料库里多一行没内容的空壳，还得手动清理。
 *
 * 存储两层：Supabase 为主（多端一致），localStorage 作缓存与降级。
 * 表还没建、断网、没配 Supabase 时都能用，只是数据只在本机。
 */

const TABLE = "saved_links";
const CACHE_KEY = "archive.saved.cache.v1";

export interface SavedLink {
  id: string;
  title: string;
  url: string;
  /** 来源站点：IT之家 / 量子位 / 极客公园 / 少数派 */
  source: string;
  /** 分类：AI / 机器人 / 硬件 / 互联网 / 前沿 / 产业 */
  topic: string | null;
  savedAt: string;
}

interface Row {
  id: string;
  title: string;
  url: string;
  source: string | null;
  topic: string | null;
  saved_at: string;
}

function readCache(): SavedLink[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SavedLink[]).filter((x) => x && x.url && x.title);
  } catch {
    return [];
  }
}

function writeCache(list: SavedLink[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(list));
  } catch {
    /* 配额满时静默失败，不打断收藏这个动作 */
  }
}

const byNewest = (a: SavedLink, b: SavedLink) => Date.parse(b.savedAt) - Date.parse(a.savedAt);

export function cachedSaved(): SavedLink[] {
  return readCache().sort(byNewest);
}

function rowToLink(r: Row): SavedLink {
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    source: r.source ?? "",
    topic: r.topic ?? null,
    savedAt: r.saved_at,
  };
}

/** 拉全量收藏。失败一律退回本机缓存：收藏列表不该因为网络问题变空白 */
export async function fetchSaved(): Promise<SavedLink[]> {
  if (!supabase) return cachedSaved();

  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .order("saved_at", { ascending: false });

  if (error) {
    // 表没建也很常见（docs/saved.sql 还没跑），这时候用本机那份，别把页面搞挂
    console.warn("[saved] 读取云端失败，改用本机缓存：", error.message);
    return cachedSaved();
  }

  const list = (data as Row[]).map(rowToLink);
  writeCache(list);
  return list;
}

/**
 * 收藏一条热点。已收藏过的（按 URL 判）直接返回原来那条，
 * 上层据此提示「已经在收藏里」，不会产生两条一模一样的。
 */
export async function saveLink(h: HotItem): Promise<SavedLink> {
  const local = readCache();
  const dup = local.find((x) => x.url === h.url);
  if (dup) return dup;

  const now = new Date().toISOString();
  const draft: SavedLink = {
    id: crypto.randomUUID(),
    title: h.title,
    url: h.url,
    source: h.source,
    topic: h.topic ?? h.category ?? null,
    savedAt: now,
  };

  if (supabase) {
    const userId = await getUserId();
    if (userId) {
      const { data, error } = await supabase
        .from(TABLE)
        .upsert(
          {
            user_id: userId,
            title: h.title,
            url: h.url,
            source: h.source,
            topic: h.topic ?? h.category ?? null,
            saved_at: now,
          },
          // 唯一键是 (user_id, url)：别的设备已经收藏过同一条时改走更新，
          // 不然会撞 unique 约束报错，然后本机多出一条云端没有的记录
          { onConflict: "user_id,url" },
        )
        .select()
        .maybeSingle();

      if (!error && data) {
        const link = rowToLink(data as Row);
        writeCache([link, ...readCache()]);
        return link;
      }
      if (error) console.warn("[saved] 云端写入失败，先存本机：", error.message);
    }
  }

  writeCache([draft, ...local]);
  return draft;
}

export async function unsaveLink(id: string): Promise<void> {
  writeCache(readCache().filter((x) => x.id !== id));
  if (!supabase) return;

  const { error } = await supabase.from(TABLE).delete().eq("id", id);
  // 本机已经删了，云端失败也不回滚：下次拉取会把这条又拉回来，
  // 但比「点了移除却还在」体验好，而且通常是表没建/没网这类临时问题
  if (error) console.warn("[saved] 云端删除失败：", error.message);
}

/** 已收藏的 URL 集合：热点行据此显示「已收藏」而不是还能再点一次 */
export function savedUrlSet(list: SavedLink[]): Set<string> {
  return new Set(list.map((x) => x.url));
}
