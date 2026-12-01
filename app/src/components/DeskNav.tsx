import { Icon } from "./Icon";
import { CATEGORIES, type Item } from "../lib/types";
import type { Shelf } from "../pages/LibraryPage";

interface Props {
  items: Item[];
  cat: string;
  /** 中栏当前看的是资料库分类、窗口还是收藏 */
  shelf: Shelf;
  savedCount: number;
  onCat: (c: string) => void;
  onSaved: () => void;
  onSearch: () => void;
  onMe: () => void;
  onHome: () => void;
  /** 底部两项里当前落在哪个，用于高亮 */
  navActive?: "search" | "me" | null;
}

export function DeskNav({
  items,
  cat,
  shelf,
  savedCount,
  onCat,
  onSaved,
  onSearch,
  onMe,
  onHome,
  navActive,
}: Props) {
  const countOf = (c: string) => (c === "全部" ? items.length : items.filter((i) => i.category === c).length);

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
            className={`desk-item ${!navActive && shelf === "lib" && cat === c ? "on" : ""}`}
            onClick={() => onCat(c)}
          >
            <span>{c}</span>
            <span className="desk-num">{countOf(c)}</span>
          </button>
        ))}
      </nav>

      {/* 收藏不是分类：分类讲「这条记录属于哪一类」，收藏讲「我打算之后读」。
          所以单列一格，不混在分类列表里 */}
      <nav className="desk-group desk-group-saved">
        <button
          className={`desk-item ${!navActive && shelf === "saved" ? "on" : ""}`}
          onClick={onSaved}
        >
          <span>收藏</span>
          <span className="desk-num">{savedCount}</span>
        </button>
      </nav>

      {/* 这里原来有一项「标签 N」，点下去其实只是打开搜索页 —— 名不副实，已去掉。
          它下面那条 desk-split 分隔线也跟着删了：分类列表最后一项底下一根横杠，
          看着像「还有内容没显示」，容易误会。 */}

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
