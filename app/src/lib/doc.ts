import type { RichDoc } from "./types";

/**
 * 文档的纯数据处理，刻意不依赖 TipTap。
 * 列表、保存、同步这些路径都会用到，不能因为要算个纯文本就把编辑器内核拉进首屏。
 */

export function isDoc(value: unknown): value is RichDoc {
  return Boolean(value) && typeof value === "object" && (value as RichDoc).type === "doc";
}

export function emptyDoc(): RichDoc {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

interface WalkNode {
  type?: string;
  text?: string;
  content?: WalkNode[];
}

interface DocNode {
  type?: string;
  text?: string;
  marks?: { type?: string }[];
  attrs?: Record<string, unknown>;
  content?: DocNode[];
}

/** 纯文本 → 文档。空行分段，段内换行转 hardBreak。AI 结果和网页简介都走这里 */
export function docFromText(text: string): RichDoc {
  const blocks = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) return emptyDoc();

  return {
    type: "doc",
    content: blocks.map((block) => {
      const parts: DocNode[] = [];
      block.split("\n").forEach((line, i) => {
        if (i > 0) parts.push({ type: "hardBreak" });
        if (line.trim()) parts.push({ type: "text", text: line.trim() });
      });
      return parts.length
        ? { type: "paragraph", content: parts }
        : { type: "paragraph" };
    }),
  };
}

/** 文档 → 纯文本。段落之间空行，列表项前加 `- ` */
export function docToText(doc: RichDoc | null | undefined): string {
  if (!isDoc(doc)) return "";

  const walk = (node: WalkNode): string => {
    const inner = (node.content ?? []).map(walk).join("");
    switch (node.type) {
      case "text":
        return node.text ?? "";
      case "hardBreak":
        return "\n";
      case "image":
        return "";
      case "paragraph":
      case "heading":
        return `${inner}\n\n`;
      case "listItem":
        return `- ${inner.trim()}\n`;
      case "blockquote":
      case "codeBlock":
        return `${inner}\n\n`;
      case "horizontalRule":
        return "\n";
      case "bulletList":
      case "orderedList":
        return `${inner}\n`;
      default:
        return inner;
    }
  };

  return walk(doc as WalkNode)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function countImages(doc: RichDoc | null | undefined): number {
  if (!isDoc(doc)) return 0;
  let n = 0;
  const walk = (node: WalkNode) => {
    if (node.type === "image") n++;
    node.content?.forEach(walk);
  };
  walk(doc as WalkNode);
  return n;
}

/** 两份文档接在一起，导入 HTML 时接在已有正文后面 */
export function mergeDocs(base: RichDoc | null | undefined, next: RichDoc): RichDoc {
  if (!isDoc(base)) return next;
  const a = base.content ?? [];
  const b = next.content ?? [];
  if (b.length === 0) return base;
  return { type: "doc", content: [...a, ...b] };
}

/** 真空判断：没有任何文字也没有任何图片 */
export function docIsEmpty(doc: RichDoc | null | undefined): boolean {
  if (!isDoc(doc)) return true;
  return docToText(doc).trim() === "" && countImages(doc) === 0;
}

/** 摘要：折叠换行，截断到 n 个字符 */
export function summarize(text: string, n = 90): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n)}…` : flat;
}

/** 只放行常见的几种协议，挡掉 javascript: 之类 */
export function safeUrl(input: unknown, allowMail = true): string | null {
  if (typeof input !== "string") return null;
  const v = input.trim();
  if (!v) return null;
  if (/^(javascript|data|vbscript|file|blob):/i.test(v)) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (allowMail && /^(mailto:|tel:)/i.test(v)) return v;
  return null;
}
