import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { timeAgo } from "../lib/format";
import { listHot, type HotItem } from "../lib/hot";

interface Props {
  /** 点「收藏」：交给上层预填新建页 */
  onPick: (h: HotItem) => void;
}

/** 记住上次是展开还是收起，默认收起 */
const STORE_KEY = "archive:hot-open";

/** 一行的自然高度：2 行标题 + 来源行 + 上下内边距。也是「一条至少占多少」 */
const ROW_MIN = 84;
/** 窗口特别高时别把一行拉成 120px 的大块，留一点空反而好看 */
const ROW_MAX = 96;
/** 还没量到高度时先按这个条数渲染，避免闪一片空白 */
const ROW_FALLBACK = 8;

/**
 * 三级栏的未选中状态：一页可以一键收进资料库的候选。
 *
 * 默认收起，只留一条标题；点开才去拉数据（收起状态不请求、不占流量）。
 * 展开状态记在 localStorage，用习惯了不用每次重新点。
 *
 * 条数不写死：用 ResizeObserver 量面板的可用高度，再按行等分填满。
 * 写死 7 条在 1080 的屏幕上会空一大块；全给 18 条又得往下滚一屏。
 */
export function HotPanel({ onPick }: Props) {
  const [open, setOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [items, setItems] = useState<HotItem[] | null>(null);
  /** 列表区可用高度（已扣掉头部与上下内边距） */
  const [avail, setAvail] = useState(0);

  const panelRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, open ? "1" : "0");
    } catch {
      /* 隐私模式下写不进去，忽略 */
    }
  }, [open]);

  useEffect(() => {
    if (!open || items) return;
    let alive = true;
    listHot()
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch(() => {
        if (alive) setItems([]);
      });
    return () => {
      alive = false;
    };
  }, [open, items]);

  const measure = useCallback(() => {
    const panel = panelRef.current;
    const head = headRef.current;
    const body = bodyRef.current;
    if (!panel || !head || !body) return;
    const cs = getComputedStyle(body);
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBottom = parseFloat(cs.paddingBottom) || 0;
    // 面板满屏、内部滚动，clientHeight 不会因为内容变多而变
    const h = panel.clientHeight - head.offsetHeight - padTop - padBottom;
    setAvail(Math.max(0, Math.round(h)));
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    let alive = true;
    measure();
    const ro = new ResizeObserver(measure);
    if (panelRef.current) ro.observe(panelRef.current);
    if (headRef.current) ro.observe(headRef.current);
    // 字体晚到会改变行高，window.resize 不一定会触发
    document.fonts?.ready
      .then(() => {
        if (alive) measure();
      })
      .catch(() => {});
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [open, items, measure]);

  const toggle = () => setOpen((v) => !v);

  const total = items?.length ?? 0;
  const slots = avail >= ROW_MIN ? Math.floor(avail / ROW_MIN) : ROW_FALLBACK;
  const shown = Math.min(total, Math.max(1, slots));
  // 行高按「实际显示几条」等分：候选不够填满时，不能拿空槽位当分母去压行高；
  // 但也不许一行被拉成一整块，超过 ROW_MAX 就按 ROW_MAX 收住
  const rowH =
    avail >= ROW_MIN && shown > 0
      ? Math.min(Math.floor(avail / shown), ROW_MAX)
      : 0;

  return (
    <aside className="panel hot-panel" ref={panelRef}>
      <button
        className="panel-top hot-head"
        ref={headRef}
        onClick={toggle}
        aria-expanded={open}
        title={open ? "收起" : "展开值得一看"}
      >
        <span className="hot-brand">
          <Icon name="spark" size={13} />
          值得一看
        </span>
        <span className="hot-head-right">
          <Icon name="chevron" size={13} className={`hot-chev${open ? " up" : ""}`} />
        </span>
      </button>

      {open ? (
        <div className="panel-body hot-body" ref={bodyRef}>
          {items === null ? (
            <p className="hot-state">正在取…</p>
          ) : items.length === 0 ? (
            <div className="hot-state">
              <p>暂时没有新的推荐</p>
              <span>左边点一条记录就能看内容</span>
            </div>
          ) : (
            <ul className="hot-list">
              {(items ?? []).slice(0, shown).map((h, i) => (
                <li
                  className="hot-row"
                  key={h.id}
                  style={rowH ? { height: rowH } : undefined}
                >
                  <span className="hot-no">{String(i + 1).padStart(2, "0")}</span>
                  <div className="hot-main">
                    <a
                      className="hot-title"
                      href={h.url}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      {h.title}
                    </a>
                    <div className="hot-meta">
                      <span>{h.source}</span>
                      {h.publishedAt ? (
                        <>
                          <span className="dot">·</span>
                          <span>{timeAgo(h.publishedAt)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <button
                    className="hot-save"
                    onClick={() => onPick(h)}
                    title="收进资料库"
                  >
                    收藏
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <button className="hot-closed" onClick={toggle}>
          今天值得读的，点这里展开
        </button>
      )}
    </aside>
  );
}
