import { useCallback, useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { fetchDeleted, purgeAll, purgeItem, restoreItem } from "../lib/api";
import { timeAgo } from "../lib/format";
import {
  disableOverlay,
  enableOverlay,
  overlayStatus,
  overlaySupported,
  type OverlayStatus,
} from "../lib/overlay";
import type { Item } from "../lib/types";

interface Props {
  email: string | null;
  theme: string;
  count: number;
  /** 收藏条数：手机端「收藏」是这一页的一级入口，条数直接挂在右边 */
  savedCount: number;
  /** 桌面端最近删除不折叠；手机端默认收起来 */
  desk: boolean;
  onTheme: () => void;
  onSignOut: () => void;
  onRefresh: () => void;
  onRestored: () => void;
  onOpenSaved: () => void;
  onToast: (msg: string) => void;
}

/** 等确认的那次删除：清空整格，或者清掉某一条 */
type Pending =
  | { kind: "all"; count: number }
  | { kind: "one"; id: string; title: string }
  | null;

export function SettingsPage({
  email,
  theme,
  count,
  savedCount,
  desk,
  onTheme,
  onSignOut,
  onRefresh,
  onRestored,
  onOpenSaved,
  onToast,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [trash, setTrash] = useState<Item[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  /**
   * 「最近删除」的展开状态。
   *
   * 以前是「点一次变红、3 秒内再点才真删」的二次确认，看着轻，实际很别扭：
   * 点错了只能等 3 秒，点对了还得盯着按钮变红再点一次。
   * 现在统一走确认弹窗，手机端把这一格收起来 —— 回收站平时不该占半屏。
   */
  const [openTrash, setOpenTrash] = useState(false);
  const [pending, setPending] = useState<Pending>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTrash(await fetchDeleted());
    } catch (e) {
      onToast(e instanceof Error ? e.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * 取屏球：球的状态只有原生知道（权限给了没、服务活着没），
   * 所以每次回到前台都重新问一次 —— 用户可能是刚从系统设置里授权完回来的。
   */
  const [ov, setOv] = useState<OverlayStatus | null>(null);
  /** 点了之后到原生回话之间的这段时间；没有它，用户会觉得「点了没反应」 */
  const [ballBusy, setBallBusy] = useState(false);

  useEffect(() => {
    if (!overlaySupported) return;
    let alive = true;
    const sync = async () => {
      const s = await overlayStatus();
      if (alive) setOv(s);
    };
    void sync();
    const onVis = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const toggleBall = async () => {
    if (!overlaySupported || ballBusy) return;
    setBallBusy(true);
    try {
      // 状态还没读上来时，先当场问一次，别再让用户点第二下
      const cur = ov && !ov.error ? ov : await overlayStatus();
      if (cur && !cur.error && cur.running) {
        setOv(await disableOverlay());
        onToast("取屏球已关闭");
        return;
      }

      const next = await enableOverlay();
      setOv(next);
      if (!next) {
        onToast("原生没响应，重开一次 App 试试");
      } else if (next.error) {
        onToast("没成功：" + next.error);
      } else if (!next.overlay) {
        onToast("去打开「显示在其他应用上层」");
      } else if (!next.accessibility) {
        onToast("再打开「无障碍」，找到 Archive 取屏");
      } else if (next.running) {
        onToast("球出现了，可以拖着换位置");
      } else {
        onToast("权限齐了，但球没起来，再点一次");
      }
    } finally {
      setBallBusy(false);
    }
  };

  /** 一句话说清还差哪一步，省得用户在两行文字之间猜 */
  const ballState = ballBusy
    ? "问一下…"
    : !ov
      ? "读取中"
      : ov.error
        ? "没响应"
        : ov.running
          ? "开着"
          : "关着";
  const ballHint = ballBusy
    ? "正在问系统权限，稍等一下。"
    : !ov
      ? ""
      : ov.error
        ? `原生没回话（${ov.error}），点这一行重试。`
        : !ov.overlay
          ? "还差「显示在其他应用上层」权限，点这一行去开。"
          : !ov.accessibility
            ? "还差「无障碍」权限，点这一行去开。"
            : ov.running
              ? "点球取当前这一屏；不在用了就点这一行关掉。"
              : "权限齐了，点这一行把球放到屏幕上。";

  /** 桌面端始终展开；手机端跟着折叠状态走 */
  const opened = desk || openTrash;

  const restore = async (id: string) => {
    setBusyId(id);
    try {
      await restoreItem(id);
      setTrash((prev) => prev.filter((i) => i.id !== id));
      onRestored();
      onToast("已恢复");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "恢复失败");
    } finally {
      setBusyId(null);
    }
  };

  const purgeOne = async (id: string) => {
    setBusyId(id);
    try {
      await purgeItem(id);
      setTrash((prev) => prev.filter((i) => i.id !== id));
      onToast("已彻底删除");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBusyId(null);
    }
  };

  const purgeEverything = async () => {
    setBusyId("__all__");
    try {
      const n = await purgeAll();
      setTrash([]);
      // 清空之后这一格没什么可看的了，手机端顺手收回去
      if (!desk) setOpenTrash(false);
      onToast(n > 0 ? `已清空 ${n} 条` : "回收站已经是空的");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "清空失败");
    } finally {
      setBusyId(null);
    }
  };

  const confirmPending = () => {
    const p = pending;
    setPending(null);
    if (!p) return;
    if (p.kind === "all") void purgeEverything();
    else void purgeOne(p.id);
  };

  const title = (
    <>
      最近删除
      {trash.length > 0 ? <span className="trash-count">{trash.length}</span> : null}
    </>
  );

  return (
    <div className="page wide settings-page">
      <header className="page-head">
        <div>
          <h1 className="big-title">我的</h1>
          <p className="page-sub">{email ?? "本地模式"}</p>
        </div>
      </header>

      <div className="settings-grid">
        <div className="settings-col">
          <div className="code-chip" style={{ marginTop: 6 }}>
            <span className="sync-dot live" />
            <span>实时同步已连接</span>
            <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--ink-3)" }}>
              {count} 条
            </span>
          </div>

          <div className="settings-group">
            {/* 收藏是这一页唯一的一级入口，放在最上面，和下面几行纯信息区分开 */}
            <button className="settings-row settings-link" onClick={onOpenSaved}>
              <span className="k">收藏</span>
              <span className="v settings-link-v">
                {savedCount > 0 ? `${savedCount} 条` : "还没有"}
                <Icon name="chevron" size={12} className="row-chev" />
              </span>
            </button>
            <div className="settings-row">
              <span className="k">账号</span>
              <span className="v">{email ?? "未登录"}</span>
            </div>
            <div className="settings-row">
              <span className="k">存储</span>
              <span className="v">Supabase · 新加坡</span>
            </div>
            <div className="settings-row" onClick={onTheme} style={{ cursor: "pointer" }}>
              <span className="k">外观</span>
              <span className="v" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Icon name={theme === "dark" ? "moon" : "sun"} size={13} />
                {theme === "dark" ? "深色" : "浅色"}
              </span>
            </div>
            <div
              className="settings-row"
              onClick={() => {
                onRefresh();
                onToast("已刷新");
              }}
              style={{ cursor: "pointer" }}
            >
              <span className="k">同步</span>
              <span className="v">立即刷新</span>
            </div>
            {/* 只有原生壳里才有这一行：浏览器上画不出悬浮球 */}
            {overlaySupported ? (
              <>
                <div
                  className="settings-row"
                  onClick={() => void toggleBall()}
                  style={{ cursor: "pointer" }}
                >
                  <span className="k">取屏球</span>
                  <span className="v">{ballState}</span>
                </div>
                {ballHint ? <p className="settings-hint">{ballHint}</p> : null}
              </>
            ) : null}
          </div>
        </div>

        <section className={opened ? "trash-panel" : "trash-panel folded"}>
          <div className="trash-head">
            {desk ? (
              <div className="trash-head-left">{title}</div>
            ) : (
              <button
                className="trash-toggle"
                onClick={() => setOpenTrash((o) => !o)}
                aria-expanded={opened}
              >
                {title}
                <Icon name="chevron" size={13} className={`trash-chev ${opened ? "up" : ""}`} />
              </button>
            )}
            {opened && trash.length > 0 ? (
              <button
                className="trash-clear"
                onClick={() => setPending({ kind: "all", count: trash.length })}
                disabled={busyId === "__all__"}
              >
                {busyId === "__all__" ? "清空中…" : "清空"}
              </button>
            ) : null}
          </div>

          {opened ? (
            loading ? (
              <p className="trash-note">正在读最近删除…</p>
            ) : trash.length === 0 ? (
              <p className="trash-note">这里空着，说明近 30 天没删过东西。</p>
            ) : (
              <>
                <p className="trash-note">
                  删除后 30 天内都还能找回。恢复会回到原来的分类；彻底删除后找不回来。
                </p>
                <ul className="trash-list">
                  {trash.map((it) => (
                    <li key={it.id}>
                      <div className="trash-main">
                        <span className="trash-title">{it.title}</span>
                        <span className="trash-meta">
                          {it.category} · 删除于 {it.deletedAt ? timeAgo(it.deletedAt) : "刚刚"}
                        </span>
                      </div>
                      <div className="trash-acts">
                        <button
                          className="trash-act"
                          onClick={() => void restore(it.id)}
                          disabled={busyId === it.id}
                        >
                          {busyId === it.id ? "恢复中" : "恢复"}
                        </button>
                        <button
                          className="trash-act danger"
                          onClick={() => setPending({ kind: "one", id: it.id, title: it.title })}
                          disabled={busyId === it.id}
                          title="彻底删除，不可恢复"
                        >
                          彻底删除
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )
          ) : (
            <p className="trash-note">
              {trash.length > 0
                ? `近 30 天删过 ${trash.length} 条，展开可以恢复。`
                : "这里空着，说明近 30 天没删过东西。"}
            </p>
          )}
        </section>
      </div>

      <div className="settings-foot">
        <button className="btn-outline" style={{ width: "100%" }} onClick={onSignOut}>
          退出登录
        </button>
        <p className="settings-ver">Archive v0.1</p>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === "all" ? "清空最近删除？" : "彻底删除这条？"}
        desc={
          pending?.kind === "all"
            ? `这 ${pending.count} 条记录会被永久删除，30 天的后悔药也没了，无法找回。`
            : pending?.kind === "one"
              ? `「${pending.title}」会被永久删除，恢复不了。只是想让列表干净点的话，留着也不占地方。`
              : undefined
        }
        confirmText={pending?.kind === "all" ? "全部清空" : "彻底删除"}
        danger
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
