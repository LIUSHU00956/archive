import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { RichText } from "../components/RichText";
import { fetchShared } from "../lib/api";
import { domainOf, platformAction } from "../lib/parse";
import { PlatformTag } from "../components/PlatformTag";
import { timeAgo } from "../lib/format";
import { docIsEmpty } from "../lib/doc";
import type { SharedItem } from "../lib/types";

type State = "loading" | "ok" | "missing";

export function SharedPage({ token }: { token: string }) {
  const [state, setState] = useState<State>("loading");
  const [item, setItem] = useState<SharedItem | null>(null);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let alive = true;
    fetchShared(token)
      .then((d) => {
        if (!alive) return;
        if (d) {
          setItem(d);
          setState("ok");
        } else {
          setState("missing");
        }
      })
      .catch(() => {
        if (alive) setState("missing");
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      /* 无剪贴板权限时静默失败 */
    }
  };

  const openLink = () => {
    if (!item?.url) return;
    window.open(item.url, "_blank", "noopener,noreferrer");
  };

  if (state === "loading") {
    return (
      <div className="share-shell">
        <header className="share-top">
          <span className="share-brand">Archive · 分享的收藏</span>
        </header>
        <div className="share-page">
          <div className="empty" style={{ paddingTop: 96 }}>
            <p>正在打开…</p>
          </div>
        </div>
      </div>
    );
  }

  if (state === "missing" || !item) {
    return (
      <div className="share-shell">
        <header className="share-top">
          <span className="share-brand">Archive · 分享的收藏</span>
        </header>
        <div className="share-page">
          <div className="empty" style={{ paddingTop: 96 }}>
            <h4>链接已失效</h4>
            <p>这条收藏可能已被撤销分享，或者已删除。</p>
          </div>
        </div>
      </div>
    );
  }

  /** 有链接才有底部那条行动栏；纯笔记/文件类没有链接就不占位置 */
  const hasLink = Boolean(item.url);

  return (
    <div className={hasLink ? "share-shell has-bar" : "share-shell"}>
      <header className="share-top">
        <span className="share-brand">Archive · 分享的收藏</span>
        {hasLink ? (
          <button className="share-open" onClick={openLink}>
            <Icon name="external" size={13} />
            打开原链接
          </button>
        ) : null}
      </header>

      <article className="share-page">
        {/* 分类不对外展示：访客只需要知道来源和时间 */}
        <div className="detail-meta">
          <PlatformTag platform={item.platform} />
          {hasLink ? (
            <>
              <span className="row-domain">{domainOf(item.url)}</span>
              <span className="row-domain">·</span>
            </>
          ) : null}
          <span className="row-date">{timeAgo(item.createdAt)}</span>
        </div>

        <h1 className="detail-title">{item.title}</h1>

        {item.tags.length > 0 ? (
          <div className="detail-tags">
            {item.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </div>
        ) : null}

        {item.extractCode ? (
          <div className="code-chip">
            <span>提取码</span>
            <b>{item.extractCode}</b>
            <button onClick={() => copy(item.extractCode as string, "提取码")}>
              {copied === "提取码" ? "已复制" : "复制"}
            </button>
          </div>
        ) : null}

        {hasLink ? (
          <div className="link-card" style={{ marginTop: 14 }}>
            <Icon name="link" size={14} />
            <span className="u">{item.url}</span>
            <button className="tool-btn" onClick={() => copy(item.url as string, "链接")}>
              {copied === "链接" ? "已复制" : "复制"}
            </button>
          </div>
        ) : null}

        <SharedBody item={item} />
      </article>

      {hasLink ? (
        <div className="share-bar">
          <button className="btn-main" onClick={openLink}>
            <Icon name="external" size={15} />
            {platformAction(item.platform)}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SharedBody({ item }: { item: SharedItem }) {
  if (!docIsEmpty(item.content)) {
    return (
      <div className="detail-rich">
        <RichText doc={item.content} />
      </div>
    );
  }
  if (!item.note?.trim()) return <div className="detail-body detail-muted">这条没有正文。</div>;
  return <div className="detail-body">{item.note}</div>;
}
