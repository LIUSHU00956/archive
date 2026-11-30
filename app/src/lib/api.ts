import { supabase, supabaseEnabled } from "./supabase";
import { isDoc } from "./doc";
import type { Item, ItemInput, PlatformKey, RichDoc, SharedItem } from "./types";

const TABLE = "items";
const CACHE_KEY = "archive.items.cache.v1";

interface Row {
  id: string;
  title: string;
  url: string | null;
  platform: string | null;
  extract_code: string | null;
  note: string | null;
  category: string | null;
  tags: string[] | null;
  images: unknown;
  source_text: string | null;
  content?: unknown;
  plain?: string | null;
  html_path?: string | null;
  html_name?: string | null;
  share_token?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

/** 富文本两列没加时，把 PostgREST 的报错翻成能照做的提示 */
function friendlyDbError(message: string): string {
  if (/schema cache|column .* does not exist/i.test(message) && /content|plain/i.test(message)) {
    return "数据库还缺 content 字段，请先在 Supabase 跑一次 docs/richtext.sql";
  }
  if (/row-level security/i.test(message)) {
    return "这条记录没有写入权限，检查一下 items 表的 RLS 策略";
  }
  return message;
}

function rowToItem(r: Row): Item {
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    platform: (r.platform ?? "web") as PlatformKey,
    extractCode: r.extract_code,
    note: r.note ?? "",
    category: r.category ?? "资源",
    tags: r.tags ?? [],
    images: Array.isArray(r.images) ? (r.images as string[]) : [],
    sourceText: r.source_text,
    content: isDoc(r.content) ? (r.content as RichDoc) : null,
    plain: r.plain ?? "",
    htmlPath: r.html_path ?? null,
    htmlName: r.html_name ?? null,
    shareToken: r.share_token ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at ?? null,
  };
}

function readCache(): Item[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Item[]) : [];
  } catch {
    return [];
  }
}

function writeCache(items: Item[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(items));
  } catch {
    /* 存储写满时静默失败，不阻断主流程 */
  }
}

export function cachedItems(): Item[] {
  return readCache().filter((i) => !i.deletedAt);
}

export async function getUserId(): Promise<string | null> {
  if (!supabase) return "local-user";
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

export async function signIn(email: string, password: string): Promise<void> {
  if (!supabase) throw new Error("未配置 Supabase");
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}

export async function signUp(email: string, password: string): Promise<string> {
  if (!supabase) throw new Error("未配置 Supabase");
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
  if (!data.session) return "注册成功，请查收验证邮件后再登录";
  return "";
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function fetchItems(): Promise<Item[]> {
  if (!supabase) return readCache().filter((i) => !i.deletedAt);

  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  const items = (data as Row[]).map(rowToItem);
  writeCache(items);
  return items;
}

export async function insertItem(input: ItemInput): Promise<Item> {
  if (!supabase) {
    const now = new Date().toISOString();
    const item: Item = {
      ...input,
      content: input.content ?? null,
      plain: input.plain ?? "",
      id: crypto.randomUUID(),
      images: input.images ?? [],
      createdAt: now,
      updatedAt: now,
    };
    writeCache([item, ...readCache()]);
    return item;
  }

  const userId = await getUserId();
  if (!userId) throw new Error("登录已过期，请重新登录");

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      user_id: userId,
      title: input.title,
      url: input.url,
      platform: input.platform,
      extract_code: input.extractCode,
      note: input.note,
      category: input.category,
      tags: input.tags,
      source_text: input.sourceText,
      content: input.content ?? null,
      plain: input.plain ?? "",
      images: input.images ?? [],
      html_path: input.htmlPath ?? null,
      html_name: input.htmlName ?? null,
    })
    .select()
    .single();

  if (error) throw new Error(friendlyDbError(error.message));
  return rowToItem(data as Row);
}

export async function insertMany(inputs: ItemInput[]): Promise<number> {
  if (!supabase) {
    const now = new Date().toISOString();
    const created: Item[] = inputs.map((input) => ({
      ...input,
      content: input.content ?? null,
      plain: input.plain ?? "",
      id: crypto.randomUUID(),
      images: input.images ?? [],
      createdAt: now,
      updatedAt: now,
    }));
    writeCache([...created, ...readCache()]);
    return created.length;
  }

  const userId = await getUserId();
  if (!userId) throw new Error("登录已过期，请重新登录");

  const { error } = await supabase.from(TABLE).insert(
    inputs.map((input) => ({
      user_id: userId,
      title: input.title,
      url: input.url,
      platform: input.platform,
      extract_code: input.extractCode,
      note: input.note,
      category: input.category,
      tags: input.tags,
      source_text: input.sourceText,
      content: input.content ?? null,
      plain: input.plain ?? "",
      images: input.images ?? [],
      html_path: input.htmlPath ?? null,
      html_name: input.htmlName ?? null,
    })),
  );

  if (error) throw new Error(friendlyDbError(error.message));
  return inputs.length;
}

export async function updateItem(
  id: string,
  patch: Partial<ItemInput> & { category?: string; tags?: string[] },
): Promise<void> {
  if (!supabase) {
    const list = readCache().map((it) =>
      it.id === id ? { ...it, ...patch, updatedAt: new Date().toISOString() } : it,
    );
    writeCache(list);
    return;
  }

  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.url !== undefined) row.url = patch.url;
  if (patch.platform !== undefined) row.platform = patch.platform;
  if (patch.extractCode !== undefined) row.extract_code = patch.extractCode;
  if (patch.note !== undefined) row.note = patch.note;
  if (patch.category !== undefined) row.category = patch.category;
  if (patch.tags !== undefined) row.tags = patch.tags;
  if (patch.content !== undefined) row.content = patch.content;
  if (patch.plain !== undefined) row.plain = patch.plain;
  if (patch.htmlPath !== undefined) row.html_path = patch.htmlPath;
  if (patch.htmlName !== undefined) row.html_name = patch.htmlName;

  const { error } = await supabase.from(TABLE).update(row).eq("id", id);
  if (error) throw new Error(friendlyDbError(error.message));
}

export async function deleteItem(id: string): Promise<void> {
  if (!supabase) {
    const now = new Date().toISOString();
    writeCache(
      readCache().map((it) => (it.id === id ? { ...it, deletedAt: now, updatedAt: now } : it)),
    );
    return;
  }
  const { error } = await supabase
    .from(TABLE)
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/* ============ 回收站 ============ */

/** 列出回收站里的记录（软删除 30 天内） */
export async function fetchDeleted(): Promise<Item[]> {
  if (!supabase) {
    const since = Date.now() - 30 * 86_400_000;
    return readCache()
      .filter((i) => i.deletedAt && Date.parse(i.deletedAt) >= since)
      .sort((a, b) => Date.parse(b.deletedAt ?? "") - Date.parse(a.deletedAt ?? ""));
  }

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .not("deleted_at", "is", null)
    .gte("deleted_at", since)
    .order("deleted_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as Row[]).map(rowToItem);
}

/** 从回收站恢复一条 */
export async function restoreItem(id: string): Promise<void> {
  if (!supabase) {
    writeCache(
      readCache().map((it) =>
        it.id === id ? { ...it, deletedAt: null, updatedAt: new Date().toISOString() } : it,
      ),
    );
    return;
  }
  const { error } = await supabase.from(TABLE).update({ deleted_at: null }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** 彻底删除：真删行，不可恢复 */
export async function purgeItem(id: string): Promise<void> {
  if (!supabase) {
    writeCache(readCache().filter((it) => it.id !== id));
    return;
  }
  const { error } = await supabase.from(TABLE).delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** 清空回收站：把 30 天内删除的记录全部真删 */
export async function purgeAll(): Promise<number> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  if (!supabase) {
    const before = readCache();
    const rest = before.filter((it) => !(it.deletedAt && Date.parse(it.deletedAt) >= Date.parse(since)));
    writeCache(rest);
    return before.length - rest.length;
  }
  const { data, error } = await supabase
    .from(TABLE)
    .delete()
    .not("deleted_at", "is", null)
    .gte("deleted_at", since)
    .select("id");
  if (error) throw new Error(error.message);
  return (data as Array<{ id: string }>).length;
}

/* ============ 分享 ============ */

function randomToken(): string {
  const buf = new Uint8Array(12);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 生成（或复用）分享 token。撤销后再分享会拿到全新的 token */
export async function createShare(item: Item): Promise<string> {
  if (item.shareToken) return item.shareToken;

  const token = randomToken();

  if (!supabase) {
    writeCache(
      readCache().map((it) =>
        it.id === item.id ? { ...it, shareToken: token, updatedAt: new Date().toISOString() } : it,
      ),
    );
    return token;
  }

  const { error } = await supabase
    .from(TABLE)
    .update({ share_token: token, shared_at: new Date().toISOString() })
    .eq("id", item.id);

  if (error) throw new Error(error.message);
  return token;
}

export async function revokeShare(id: string): Promise<void> {
  if (!supabase) {
    writeCache(
      readCache().map((it) =>
        it.id === id ? { ...it, shareToken: null, updatedAt: new Date().toISOString() } : it,
      ),
    );
    return;
  }

  const { error } = await supabase
    .from(TABLE)
    .update({ share_token: null, shared_at: null })
    .eq("id", id);

  if (error) throw new Error(error.message);
}

/** 访客读取：走 get_shared 函数，不依赖登录态 */
export async function fetchShared(token: string): Promise<SharedItem | null> {
  if (!supabase) {
    const hit = readCache().find((i) => i.shareToken === token);
    if (!hit) return null;
    return {
      title: hit.title,
      url: hit.url,
      platform: hit.platform,
      extractCode: hit.extractCode,
      note: hit.note,
      category: hit.category,
      tags: hit.tags,
      content: hit.content ?? null,
      plain: hit.plain ?? "",
      createdAt: hit.createdAt,
    };
  }

  const { data, error } = await supabase.rpc("get_shared", { p_token: token });
  if (error) throw new Error(error.message);
  if (!data) return null;

  const r = data as Record<string, unknown>;
  return {
    title: String(r.title ?? "未命名记录"),
    url: (r.url as string | null) ?? null,
    platform: ((r.platform as string) ?? "web") as PlatformKey,
    extractCode: (r.extractCode as string | null) ?? null,
    note: (r.note as string | null) ?? "",
    category: (r.category as string | null) ?? "资源",
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    content: isDoc(r.content) ? (r.content as RichDoc) : null,
    plain: (r.plain as string | null) ?? "",
    createdAt: String(r.createdAt ?? ""),
  };
}

export function shareUrl(token: string): string {
  const base = `${location.origin}${location.pathname}`;
  return `${base}?s=${token}`;
}

export function subscribeChanges(onChange: () => void): () => void {
  const client = supabase;
  if (!client || !supabaseEnabled) return () => {};

  const channel = client
    .channel("archive-items-stream")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: TABLE },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
