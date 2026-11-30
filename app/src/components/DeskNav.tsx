import { Icon } from "./Icon";
import { CATEGORIES, type Item } from "../lib/types";

interface Props {
  items: Item[];
  cat: string;
  onCat: (c: string) => void;
  onSearch: () => void;
  onMe: () => void;
  onHome: () => void;
  /** 底部两项里当前落在哪个，用于高亮 */
  navActive?: "search" | "me" | null;
}

export function DeskNav({ items, cat, onCat, onSearch, onMe, onHome, navActive }: Props) {
  const countOf = (c: string) => (c === "全部" ? items.length : items.filter((i) => i.category === c).length);
  const tagTotal = new Set(items.flatMap((i) => i.tags)).size;

  return (
    <aside className="desk-nav">
      <button className="desk-brand" onClick={onHome} aria-label="回到全部">
        {/* 横版 logo 是矢量描边的作品，直接引 SVG，2x/3x 屏都锐利；
            深浅两套图靠 CSS 切换，比 CSS mask 稳（mask 在部分内核里按亮度算 alpha） */}
        <img className="brand-lockup" src="/brand/lockup.svg" alt="" width={120} aria-hidden="true" />
        <img
          className="brand-lockup brand-lockup-dark"
          src="/brand/lockup-light.svg"
          alt=""
          width={120}
          aria-hidden="true"
        />
      </button>

      <nav className="desk-group">
        {["全部", ...CATEGORIES].map((c) => (
          <button
            key={c}
            className={`desk-item ${!navActive && cat === c ? "on" : ""}`}
            onClick={() => onCat(c)}
          >
            <span>{c}</span>
            <span className="desk-num">{countOf(c)}</span>
          </button>
        ))}
      </nav>

      <div className="desk-split" />

      <button className="desk-item" onClick={onSearch}>
        <span>标签</span>
        <span className="desk-num">{tagTotal}</span>
      </button>

      {/* 底部固定：搜索 / 我的。设置和最近删除都在「我的」里面，不单开一栏 */}
      <div className="desk-pin">
        <button className={`desk-item ${navActive === "search" ? "on" : ""}`} onClick={onSearch}>
          <span>搜索</span>
        </button>
        <button className={`desk-item ${navActive === "me" ? "on" : ""}`} onClick={onMe}>
          <span>我的</span>
          <span className="desk-num">
            <Icon name="user" size={12} />
          </span>
        </button>
      </div>
    </aside>
  );
}
