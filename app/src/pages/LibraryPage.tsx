import { useState } from "react";
import { Icon } from "../components/Icon";
import { domainOf } from "../lib/parse";
import { PlatformTag } from "../components/PlatformTag";
import { timeAgo } from "../lib/format";
import { summarize } from "../lib/doc";
import { HotPanel } from "../components/HotPanel";
import { SavedList } from "../components/SavedList";
import { CATEGORIES, type Item } from "../lib/types";
import type { HotItem } from "../lib/hot";
import type { SavedLink } from "../lib/saved";

const TABS = ["全部", ...CATEGORIES] as const;

/** 首页内容区当前看的是哪一格：资料库 / 窗口（热点）/ 收藏 */
export type Shelf = "lib" | "hot" | "saved";

/** 列表摘要：优先用富文本的纯文本副本，老记录退回 note */
const blurb = (it: Item) => summarize(it.plain || it.note || "", 80);

interface Props {
  items: Item[];
  cat: string;
  onCat: (c: string) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  syncing: boolean;
  /** 桌面三栏模式：分类移到左侧导航，这里换成「标题 + 搜索 + 新建」的头 */
  desk?: boolean;
  activeId?: string | null;

  /* ---- 窗口与收藏 ---- */
  shelf: Shelf;
  onShelf: (s: Shelf) => void;
  saved: SavedLink[];
  savedUrls: Set<string>;
  onSaveHot: (h: HotItem) => void;
  onRemoveSaved: (id: string) => void;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LibraryPage({
  items,
  cat,
  onCat,
  onOpen,
  onNew,
  syncing,
  desk,
  activeId,
  shelf,
  onShelf,
  saved,
  savedUrls,
  onSaveHot,
  onRemoveSaved,
}: Props) {
  const [q, setQ] = useState("");

  const base = cat === "全部" ? items : items.filter((i) => i.category === cat);
  const kw = q.trim().toLowerCase();
  const list = kw
    ? base.filter(
        (i) =>
          i.title.toLowerCase().includes(kw) ||
          (i.plain || i.note || "").toLowerCase().includes(kw) ||
          i.tags.some((t) => t.toLowerCase().includes(kw)),
      )
    : base;

  if (desk) {
    const onSaved = shelf === "saved";
    return (
      <div className="desk-col">
        <header className="desk-head">
          <h2 className="desk-h2">{onSaved ? "收藏" : cat}</h2>
          {onSaved ? (
            <span className="desk-count">{saved.length}</span>
          ) : (
            <div className="desk-search">
              <Icon name="search" size={13} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索资料库"
                spellCheck={false}
              />
            </div>
          )}
          {onSaved ? null : (
            <button className="btn-main desk-new" onClick={onNew}>
              <Icon name="plus" size={13} />
              新建
            </button>
          )}
        </header>

        {onSaved ? (
          <SavedList items={saved} desk onRemove={onRemoveSaved} />
        ) : list.length === 0 ? (
          <div className="empty" style={{ paddingTop: 60 }}>
            <p>{kw ? `没有匹配「${q}」的记录` : cat === "全部" ? "这里还是空的" : `「${cat}」里还没有东西`}</p>
            <span>{kw ? "换个词试试" : "点右上角新建，贴一段内容或直接手填"}</span>
          </div>
        ) : (
          <ul className="list desk-list">
            {list.map((it) => (
              <li
                key={it.id}
                className={`desk-row ${activeId === it.id ? "on" : ""}`}
                onClick={() => onOpen(it.id)}
              >
                <div className="desk-row-main">
                  <h3 className="desk-row-title">{it.title}</h3>
                  {blurb(it) ? <p className="desk-row-note">{blurb(it)}</p> : null}
                  <div className="desk-row-meta">
                    <PlatformTag platform={it.platform} />
                    {cat === "全部" ? (
                      <>
                        <span>{it.category}</span>
                        <span className="dot">·</span>
                      </>
                    ) : null}
                    <span>{shortDate(it.createdAt)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {syncing ? <div className="desk-foot">同步中…</div> : null}
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        {/* 手机首屏用横版 logo 当标题：文字「资料库」在底栏已经有了，头部再写一遍是重复 */}
        <h1 className="page-brand">
          <img
            className="brand-lockup"
            src="/brand/lockup.svg"
            alt="Archive"
            width={118}
          />
          <img
            className="brand-lockup brand-lockup-dark"
            src="/brand/lockup-light.svg"
            alt=""
            width={118}
            aria-hidden="true"
          />
        </h1>
      </header>

      {/* 分类模块，后面接两个非分类的入口：窗口（热点）和收藏。
          窗口是「今天外面在讲什么」，收藏是「我打算之后读」，
          两者都不属于资料库的任何一类，所以放在分类之后单独成格。 */}
      <div className="chips" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={shelf === "lib" && cat === t}
            className={`chip ${shelf === "lib" && cat === t ? "on" : ""}`}
            onClick={() => {
              onShelf("lib");
              onCat(t);
            }}
          >
            {t}
          </button>
        ))}
        {/* 窗口就是一个普通分类的写法，不带图标：它要跟前面几个排在同一行，
            多出来的 17px（图标+间距）会让它在 390 宽下被挤到第二行去。 */}
        <button
          role="tab"
          aria-selected={shelf === "hot"}
          className={`chip ${shelf === "hot" ? "on" : ""}`}
          onClick={() => onShelf("hot")}
        >
          窗口
        </button>
        {saved.length > 0 ? (
          <button
            role="tab"
            aria-selected={shelf === "saved"}
            className={`chip ${shelf === "saved" ? "on" : ""}`}
            onClick={() => onShelf("saved")}
          >
            收藏
            <span className="chip-num">{saved.length}</span>
          </button>
        ) : null}
      </div>

      {shelf === "hot" ? (
        <HotPanel inline onSave={onSaveHot} savedUrls={savedUrls} />
      ) : shelf === "saved" ? (
        <SavedList items={saved} onRemove={onRemoveSaved} />
      ) : list.length === 0 ? (
        <div className="empty">
          <h4>{cat === "全部" ? "这里还是空的" : `「${cat}」里还没有东西`}</h4>
        </div>
      ) : (
        <ul className="list">
          {list.map((it) => (
            <li key={it.id} className="row" onClick={() => onOpen(it.id)}>
              <div className="row-body">
                <div className="row-top">
                  <PlatformTag platform={it.platform} />
                  {/* 纯本地记录没有域名，以前这里会写死「本地记录」，每行都挂一遍没信息量 */}
                  {it.url ? <span className="row-domain">{domainOf(it.url)}</span> : null}
                  <span className="row-date">{timeAgo(it.createdAt)}</span>
                </div>
                <h3 className="row-title">{it.title}</h3>
                {blurb(it) ? <p className="row-note">{blurb(it)}</p> : null}
                {it.tags.length > 0 ? (
                  <div className="row-tags">
                    {it.tags.slice(0, 3).map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
