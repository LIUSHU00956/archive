import { Icon } from "./Icon";
import { domainOf } from "../lib/parse";
import { timeAgo } from "../lib/format";
import type { SavedLink } from "../lib/saved";

interface Props {
  items: SavedLink[];
  /** 桌面中栏：行距和左侧列表对齐；手机上是整页里的一个区块 */
  desk?: boolean;
  onRemove: (id: string) => void;
}

const DAY = 86_400_000;

/**
 * 按天分组，像浏览历史那样。
 * 收藏是「过几天回来看」的东西，光看「3 小时前」找不出是哪天存的。
 */
function dayLabel(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "更早";
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= start) return "今天";
  if (t >= start - DAY) return "昨天";
  const d = new Date(t);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function SavedList({ items, desk, onRemove }: Props) {
  if (items.length === 0) {
    return (
      <div className="empty saved-empty">
        <h4>还没有收藏</h4>
        <span>在「窗口」里点一条右边的收藏，就收进来了</span>
      </div>
    );
  }

  /** 已按时间倒序传进来，这里只做相邻分组，不重新排序 */
  const groups: Array<{ label: string; rows: SavedLink[] }> = [];
  for (const it of items) {
    const label = dayLabel(it.savedAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.rows.push(it);
    else groups.push({ label, rows: [it] });
  }

  return (
    <div className={`saved-list ${desk ? "desk-saved" : ""}`}>
      {groups.map((g) => (
        <section key={g.label} className="saved-group">
          <h4 className="saved-day">{g.label}</h4>
          <ul>
            {g.rows.map((it) => (
              <li key={it.id} className="saved-row">
                <a
                  className="saved-main"
                  href={it.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  title={it.url}
                >
                  <span className="saved-title">{it.title}</span>
                  <span className="saved-meta">
                    {it.topic ? <span className="saved-topic">{it.topic}</span> : null}
                    <span>{it.source || domainOf(it.url)}</span>
                    <span className="dot">·</span>
                    <span>{domainOf(it.url)}</span>
                    <span className="dot">·</span>
                    <span>{timeAgo(it.savedAt)}</span>
                  </span>
                </a>
                <button
                  className="saved-x"
                  onClick={() => onRemove(it.id)}
                  title="从收藏里移除"
                  aria-label="从收藏里移除"
                >
                  <Icon name="close" size={12} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
