export type PlatformKey =
  | "github"
  | "quark"
  | "baidu"
  | "aliyun"
  | "xunlei"
  | "lanzou"
  | "figma"
  | "bilibili"
  | "youtube"
  | "web";

export interface PlatformMeta {
  key: PlatformKey;
  name: string;
  badge: string;
  action: string;
}

/** ProseMirror 文档，TipTap 的原生存储格式 */
export interface RichDoc {
  type?: string;
  content?: unknown[];
  [key: string]: unknown;
}

export interface Item {
  id: string;
  title: string;
  url: string | null;
  platform: PlatformKey;
  extractCode: string | null;
  note: string;
  category: string;
  tags: string[];
  images: string[];
  sourceText: string | null;
  /** 富文本正文。为空表示这条还是老的纯文字记录，展示时退回 note */
  content: RichDoc | null;
  /** 正文的纯文本副本，用于列表摘要和搜索 */
  plain: string;
  /** 原网页存档：存储桶里的对象路径（不是完整 URL，打开时现签） */
  htmlPath?: string | null;
  /** 原网页存档的原始文件名 */
  htmlName?: string | null;
  shareToken?: string | null;
  createdAt: string;
  updatedAt: string;
  /** 软删除时间。有值即视为在回收站里，列表不展示 */
  deletedAt?: string | null;
}

/** 访客通过分享链接看到的只读快照，字段少于 Item，不含 id/user_id */
export interface SharedItem {
  title: string;
  url: string | null;
  platform: PlatformKey;
  extractCode: string | null;
  note: string;
  category: string;
  tags: string[];
  content: RichDoc | null;
  plain: string;
  createdAt: string;
}

export interface ItemInput {
  title: string;
  url: string | null;
  platform: PlatformKey;
  extractCode: string | null;
  note: string;
  category: string;
  tags: string[];
  sourceText: string | null;
  /** 封面图地址（现阶段存远端的 og:image，后续可换成上传后的地址） */
  images?: string[];
  content?: RichDoc | null;
  plain?: string;
  /** 原网页存档：存储桶路径 + 原始文件名，没存就是空 */
  htmlPath?: string | null;
  htmlName?: string | null;
}

export const CATEGORIES = ["技能知识", "软件包", "资源", "设计灵感"] as const;
export type Category = (typeof CATEGORIES)[number];

/** 笔记型分类：以长文/图文为主，链接是可选附件 */
export const NOTE_CATEGORIES: readonly string[] = ["技能知识", "设计灵感"];

export function isNoteCategory(category: string): boolean {
  return NOTE_CATEGORIES.includes(category);
}
