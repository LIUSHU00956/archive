import { generateJSON } from "@tiptap/core";
import type { JSONContent } from "@tiptap/core";
import { richExtensions } from "./richtext";
import { isDoc } from "./doc";
import type { RichDoc } from "./types";

/**
 * HTML 文件 → 文档。
 * 单独一个文件，是因为它必须带着 TipTap 内核；由调用方 await import() 懒加载，
 * 不打进首屏包。可接受的内容上限也在这里，防止有人塞个 10MB 的网页把页面卡死。
 */

const MAX_CHARS = 2_000_000;

interface JNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: JNode[];
}

/** 去掉脚本、样式、表单这类塞不进正文的东西，顺带清掉所有 on* 和 class */
function cleanHtml(raw: string): string {
  const doc = new DOMParser().parseFromString(raw, "text/html");
  doc
    .querySelectorAll("script,style,noscript,template,iframe,object,embed,link,meta,svg,form,input,button,select,textarea,nav,footer")
    .forEach((el) => el.remove());

  /** 编辑器只认 H2/H3，先把别的层级搬过来，否则 h1 会被当成普通段落 */
  const rehead = (from: string, to: "h2" | "h3") => {
    doc.querySelectorAll(from).forEach((el) => {
      const next = doc.createElement(to);
      next.innerHTML = el.innerHTML;
      el.replaceWith(next);
    });
  };
  rehead("h1", "h2");
  rehead("h4", "h3");
  rehead("h5", "h3");
  rehead("h6", "h3");

  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "class" || name === "id" || name === "style") {
        el.removeAttribute(attr.name);
      }
    }
  });

  return doc.body.innerHTML;
}

/** 标题层级归一到 H2 / H3，超出的往下压，不然渲染出来对不上 */
function normalize(node: JNode): void {
  if (node.type === "heading") {
    const level = Number(node.attrs?.level ?? 2);
    node.attrs = { ...node.attrs, level: level <= 2 ? 2 : 3 };
  }
  node.content?.forEach(normalize);
}

/** 取一个节点的纯文本 */
function nodeText(node: JNode): string {
  const n = node as unknown as { text?: string; content?: JNode[] };
  if (typeof n.text === "string") return n.text;
  return (n.content ?? []).map(nodeText).join("");
}

/** 首尾的空段落去掉，中间连续的空段落最多留一个 */
function trimBlank(doc: RichDoc): RichDoc {
  const nodes = (doc.content ?? []) as JNode[];
  const isEmpty = (n: JNode) =>
    (n.type === "paragraph" || n.type === "heading") && !(n.content ?? []).length;

  const out: JNode[] = [];
  for (const n of nodes) {
    if (isEmpty(n) && out.length === 0) continue;
    if (isEmpty(n) && isEmpty(out[out.length - 1] ?? {})) continue;
    out.push(n);
  }
  while (out.length && isEmpty(out[out.length - 1])) out.pop();

  return { type: "doc", content: out };
}

export interface ImportResult {
  doc: RichDoc | null;
  /** 从 <title> 或文件名里猜的标题，取不到就是空串 */
  title: string;
  /** 因为 data: 内嵌、超过体积而被丢掉的图片数 */
  droppedImages: number;
}

function guessTitle(raw: string, fileName: string): string {
  const m = /<title[^>]*>([\s\S]{0,200}?)<\/title>/i.exec(raw);
  const fromTag = m?.[1]?.replace(/\s+/g, " ").trim() ?? "";
  if (fromTag) return fromTag;
  return fileName.replace(/\.html?$/i, "").trim();
}

export function htmlToDoc(raw: string, fileName = ""): ImportResult {
  /** <title> 或文件名。粘贴进来的片段这两样都没有，为空 */
  const headed = guessTitle(raw, fileName);
  if (!raw.trim()) return { doc: null, title: headed, droppedImages: 0 };

  const html = cleanHtml(raw.slice(0, MAX_CHARS));
  const srcImages = (html.match(/<img/gi) ?? []).length;

  const json = generateJSON(html, richExtensions) as JSONContent;
  if (!json || json.type !== "doc") return { doc: null, title: headed, droppedImages: 0 };

  normalize(json as JNode);
  let doc = trimBlank(json as RichDoc);

  /*
   * 标题兜底：粘贴来的片段没有 <title>，就从正文第一个标题块取。
   * 但这种情况不能把那一块删掉——它是正文内容，不是重复的页眉。
   */
  let title = headed;
  if (!title) {
    const head = (doc.content ?? []).find((n) => (n as JNode).type === "heading") as JNode | undefined;
    if (head) title = nodeText(head).replace(/\s+/g, " ").trim().slice(0, 60);
  } else {
    /* 网页通常用大标题当 H1，和标题栏重复，去掉头一个 */
    const first = (doc.content ?? [])[0] as JNode | undefined;
    if (first && (first.type === "heading" || first.type === "paragraph")) {
      const head = nodeText(first).replace(/\s+/g, " ").trim();
      if (head && head === title.replace(/\s+/g, " ").trim()) {
        doc = { type: "doc", content: (doc.content ?? []).slice(1) };
      }
    }
  }

  let keptImages = 0;
  const walk = (n: JNode) => {
    if (n.type === "image") keptImages++;
    n.content?.forEach(walk);
  };
  walk(doc as JNode);

  if (!isDoc(doc) || (doc.content ?? []).length === 0) {
    return { doc: null, title, droppedImages: 0 };
  }

  return { doc, title, droppedImages: Math.max(0, srcImages - keptImages) };
}
