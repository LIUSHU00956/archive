import { Fragment, useState, type ReactNode } from "react";
import { isDoc, safeUrl } from "../lib/doc";
import type { RichDoc } from "../lib/types";

/**
 * 只读渲染器。
 * 不用 generateHTML + dangerouslySetInnerHTML，直接按节点生成 React 元素：
 * 属性全部走白名单，拼不进来的标签无路可走，也就没有 XSS 面。
 */

interface JNode {
  type?: string;
  text?: string;
  marks?: { type?: string; attrs?: Record<string, unknown> }[];
  attrs?: Record<string, unknown>;
  content?: JNode[];
}

function withMarks(text: string, marks: JNode["marks"]): ReactNode {
  return (marks ?? []).reduce<ReactNode>((acc, mark) => {
    switch (mark.type) {
      case "bold":
        return <strong>{acc}</strong>;
      case "italic":
        return <em>{acc}</em>;
      case "underline":
        return <u>{acc}</u>;
      case "strike":
        return <s>{acc}</s>;
      case "code":
        return <code>{acc}</code>;
      case "link": {
        const href = safeUrl(mark.attrs?.href);
        if (!href) return acc;
        return (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow">
            {acc}
          </a>
        );
      }
      default:
        return acc;
    }
  }, text);
}

type Zoom = (src: string) => void;

function renderList(node: JNode, key: string, zoom: Zoom): ReactNode {
  return (node.content ?? []).map((child, i) => renderNode(child, `${key}-${i}`, zoom));
}

function renderNode(node: JNode, key: string, zoom: Zoom): ReactNode {
  switch (node.type) {
    case "text":
      return <Fragment key={key}>{withMarks(node.text ?? "", node.marks)}</Fragment>;

    case "paragraph":
      return <p key={key}>{renderList(node, key, zoom)}</p>;

    case "heading": {
      const level = Number(node.attrs?.level ?? 2);
      const Tag = level === 3 ? "h3" : "h2";
      return <Tag key={key}>{renderList(node, key, zoom)}</Tag>;
    }

    case "bulletList":
      return <ul key={key}>{renderList(node, key, zoom)}</ul>;

    case "orderedList":
      return (
        <ol key={key} start={Number(node.attrs?.start ?? 1)}>
          {renderList(node, key, zoom)}
        </ol>
      );

    case "listItem":
      return <li key={key}>{renderList(node, key, zoom)}</li>;

    case "blockquote":
      return <blockquote key={key}>{renderList(node, key, zoom)}</blockquote>;

    case "codeBlock":
      return (
        <pre key={key}>
          <code>{renderList(node, key, zoom)}</code>
        </pre>
      );

    case "horizontalRule":
      return <hr key={key} />;

    case "hardBreak":
      return <br key={key} />;

    case "image": {
      const src = safeUrl(node.attrs?.src, false);
      if (!src) return null;
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      const title = typeof node.attrs?.title === "string" ? node.attrs.title : undefined;
      const width = typeof node.attrs?.width === "string" ? node.attrs.width : null;
      return (
        <img
          key={key}
          src={src}
          alt={alt}
          title={title}
          loading="lazy"
          style={width ? { width } : undefined}
          role="button"
          tabIndex={0}
          onClick={() => zoom(src)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") zoom(src);
          }}
        />
      );
    }

    default:
      return <Fragment key={key}>{renderList(node, key, zoom)}</Fragment>;
  }
}

interface Props {
  doc: RichDoc | null;
  className?: string;
}

export function RichText({ doc, className }: Props) {
  const [zoom, setZoom] = useState<string | null>(null);

  if (!isDoc(doc)) return null;
  const nodes = doc.content as JNode[] | undefined;
  if (!nodes || nodes.length === 0) return null;

  return (
    <>
      <div className={`prose${className ? ` ${className}` : ""}`}>
        {nodes.map((n, i) => renderNode(n, `n${i}`, setZoom))}
      </div>

      {zoom ? (
        <div className="zoom-mask" onClick={() => setZoom(null)}>
          <img src={zoom} alt="" />
        </div>
      ) : null}
    </>
  );
}
