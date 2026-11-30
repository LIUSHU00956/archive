import { useState } from "react";
import { Icon } from "../components/Icon";
import { RichText } from "../components/RichText";
import { domainOf, platformAction, platformLabel } from "../lib/parse";
import { PlatformTag } from "../components/PlatformTag";
import { timeAgo } from "../lib/format";
import { createShare, revokeShare, shareUrl } from "../lib/api";
import { HtmlPreview } from "../components/HtmlPreview";
import { openHtmlInNewWindow, saveHtmlFile } from "../lib/upload";
import { isNativeApp } from "../lib/native";
import { docIsEmpty } from "../lib/doc";
import type { Item } from "../lib/types";

interface Props {
  item: Item;
  onBack: () => void;
  onEdit: () => void;
  onToast: (msg: string) => void;
  onReload?: () => void;
  /** 桌面三栏模式：作为右侧面板渲染，没有返回按钮 */
  desk?: boolean;
  /** 桌面：详情是否处于最大化（列表栏收起） */
  zen?: boolean;
  onZen?: () => void;
  onUnzen?: () => void;
}

export function DetailPage({
  item,
  onBack,
  onEdit,
  onToast,
  onReload,
  desk,
  zen,
  onZen,
  onUnzen,
}: Props) {
  const [shareToken, setShareToken] = useState<string | null>(() => {
    if (!import.meta.env.DEV) return null;
    const want = new URLSearchParams(location.search).has("sheet");
    return want ? (item.shareToken ?? "previewtoken00000000") : null;
  });
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  /** 原网页预览层：内容从私有桶现取，沙箱 iframe 渲染 */
  const [showOriginal, setShowOriginal] = useState(false);
  const [savingFile, setSavingFile] = useState(false);

  /**
   * 打开原件。
   *
   * 原生壳里不能走 window.open：Capacitor 的 WebView 会把新窗口在软件内开出来，
   * 同时又把这个地址甩一个 Intent 给系统浏览器；而地址是内存里的 blob，
   * 浏览器拿不到内容，只会白屏。所以原生端直接进页内预览层，
   * 顶部有「返回」，系统返回键 / 侧滑也能退回详情页。
   * 网页端仍优先新窗口（新标签页里看原件更像原件）。
   */
  const openOriginal = async () => {
    if (!item.htmlPath) return;
    if (isNativeApp) {
      setShowOriginal(true);
      return;
    }
    try {
      const ok = await openHtmlInNewWindow(item.htmlPath, item.htmlName || "原网页.html");
      if (!ok) {
        setShowOriginal(true);
        onToast("浏览器拦下了新窗口，先在页内打开");
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : "原件打不开");
    }
  };

  /** 下载原件：前端自己包 Blob，文件名强制 .html（服务端会给成 text/plain → .txt） */
  const downloadOriginal = async () => {
    if (!item.htmlPath) return;
    setSavingFile(true);
    try {
      await saveHtmlFile(item.htmlPath, item.htmlName ?? undefined);
      onToast("已存成 .html，双击就能用浏览器打开");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "下载失败");
    } finally {
      setSavingFile(false);
    }
  };

  const friendly = (e: unknown) => {
    const msg = e instanceof Error ? e.message : "操作失败";
    if (/share_token|shared_at|does not exist/i.test(msg)) {
      return "分享功能还没启用，请先执行 docs/share.sql";
    }
    return msg;
  };

  const openShare = async () => {
    setSharing(true);
    setCopied(false);
    try {
      setShareToken(await createShare(item));
    } catch (e) {
      onToast(friendly(e));
    } finally {
      setSharing(false);
    }
  };

  const doRevoke = async () => {
    try {
      await revokeShare(item.id);
      setShareToken(null);
      onToast("已撤销，原链接立即失效");
      onReload?.();
    } catch (e) {
      onToast(friendly(e));
    }
  };

  const copyShareLink = async () => {
    if (!shareToken) return;
    try {
      await navigator.clipboard.writeText(shareUrl(shareToken));
      setCopied(true);
      onToast("链接已复制，发给朋友即可");
    } catch {
      onToast("复制失败，请长按选中链接");
    }
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`已复制${label}`);
    } catch {
      onToast("复制失败，请手动选择");
    }
  };

  const open = () => {
    if (!item.url) {
      onToast("这条没有链接");
      return;
    }
    window.open(item.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className={desk ? "panel" : "page"}
      /* 底部不再有浮动的「打开链接」，正文可以一直铺到屏幕底 */
    >
      <div className={desk ? "panel-top" : "detail-top"}>
        {desk ? (
          zen ? (
            <button className="panel-btn" onClick={onUnzen} title="回到三栏（Esc）">
              <Icon name="back" size={13} />
              返回列表
            </button>
          ) : (
            <button className="panel-btn" onClick={onZen} title="只看这一篇">
              <Icon name="expand" size={13} />
              最大化
            </button>
          )
        ) : (
          <button className="detail-back" onClick={onBack}>
            <Icon name="back" size={15} />
            资料库
          </button>
        )}
        <div className="detail-ops">
          <button className="detail-edit" onClick={() => void openShare()} disabled={sharing}>
            {sharing ? "生成中…" : item.shareToken ? "已分享" : "分享"}
          </button>
          <button className="detail-edit" onClick={onEdit}>
            编辑
          </button>
        </div>
      </div>

      <div className={desk ? "panel-body" : undefined}>
        {/* meta 只留来源域名和时间：分类在左栏已经选着，再写一遍是重复 */}
        <div className="detail-meta">
        <PlatformTag platform={item.platform} />
        {item.url ? (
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
          <button onClick={() => copy(item.extractCode as string, "提取码")}>复制</button>
        </div>
      ) : null}

      {/* 链接卡片本身就是「打开」的入口：点整行去浏览器/对应 App。
          以前底部那条浮动的「在浏览器中打开」会随内容长度从半屏跳到屏底，
          读正文时一直在眼前晃，已经去掉。 */}
      {item.url ? (
        <div
          className="link-card link-card-open"
          role="button"
          tabIndex={0}
          title={platformAction(item.platform)}
          onClick={open}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              open();
            }
          }}
        >
          <Icon name="link" size={14} />
          <span className="u">{item.url}</span>
          <button
            className="tool-btn"
            onClick={(e) => {
              e.stopPropagation();
              void copy(item.url as string, "链接");
            }}
            aria-label="复制链接"
          >
            复制
          </button>
          <span className="link-go">
            打开
            <Icon name="external" size={12} />
          </span>
        </div>
      ) : null}

      {item.images?.[0] ? (
        <div className="detail-cover">
          <img src={item.images[0]} alt="" loading="lazy" />
        </div>
      ) : null}

      {/* 原网页存档：正文是转换过的，这一行才能看到当初那个文件长什么样 */}
      {item.htmlPath ? (
        <div className="file-card">
          <Icon name="stack" size={14} />
          <span className="f-name">{item.htmlName || "原网页.html"}</span>
          <span className="f-tag">原件</span>
          <button className="tool-btn" onClick={() => void openOriginal()}>
            打开
          </button>
          <button
            className="tool-btn"
            onClick={() => void downloadOriginal()}
            disabled={savingFile}
          >
            {savingFile ? "准备中" : "下载"}
          </button>
        </div>
      ) : null}

      <BodyContent item={item} />

        <span className="sr-only">{platformLabel(item.platform)}</span>
      </div>

      {shareToken ? (
        <div className="sheet-mask" onClick={() => setShareToken(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>{item.shareToken ? "这条正在分享中" : "分享链接已生成"}</h3>
            <p>
              拿到链接的人只能看这一条，不能修改，也看不到你的其他收藏。
              撤销后链接立即失效。
            </p>
            <div className="share-url">{shareUrl(shareToken)}</div>
            <div className="share-ops">
              <button className="btn-main" onClick={() => void copyShareLink()}>
                {copied ? "已复制" : "复制链接"}
              </button>
              <button className="btn-outline" onClick={() => void doRevoke()}>
                撤销分享
              </button>
            </div>
            <button className="sheet-close" onClick={() => setShareToken(null)}>
              关闭
            </button>
          </div>
        </div>
      ) : null}

      {/* 原网页阅读层：盖住整页，Esc 或「关闭」退出 */}
      {showOriginal && item.htmlPath ? (
        <HtmlPreview
          path={item.htmlPath}
          name={item.htmlName || "原网页.html"}
          onClose={() => setShowOriginal(false)}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}

/** 正文：有富文本就渲染富文本，老记录退回纯文字 */
function BodyContent({ item }: { item: Item }) {
  if (!docIsEmpty(item.content)) {
    return (
      <div className="detail-rich">
        <RichText doc={item.content} />
      </div>
    );
  }
  if (!item.note?.trim()) return null;
  return <div className="detail-body">{item.note}</div>;
}
