import { Icon } from "../components/Icon";
import { SavedList } from "../components/SavedList";
import type { SavedLink } from "../lib/saved";

interface Props {
  items: SavedLink[];
  onBack: () => void;
  onRemove: (id: string) => void;
}

/**
 * 手机端的收藏二级页。
 *
 * 以前收藏是首页分类条上的第 7 个 chip，390 宽的屏幕一行放不下，
 * 只能掉到第二行 —— 一个「我自己存的东西」被挤成了分类里的边角料。
 * 现在它从「我的」进：一级入口放那里，列表单独一层，条数、按天分组都铺得开。
 *
 * 桌面端不用这一页：左栏本来就有「收藏」，中栏直接给列表。
 */
export function SavedPage({ items, onBack, onRemove }: Props) {
  return (
    <div className="page saved-page">
      <button className="detail-back" onClick={onBack}>
        <Icon name="back" size={15} />
        我的
      </button>

      <header className="page-head">
        <div>
          <h1 className="big-title">收藏</h1>
          <p className="page-sub">
            {items.length > 0 ? `${items.length} 条 · 按保存时间` : "还没存过链接"}
          </p>
        </div>
      </header>

      <SavedList items={items} onRemove={onRemove} />
    </div>
  );
}
