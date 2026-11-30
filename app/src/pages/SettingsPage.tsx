import { useCallback, useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { fetchDeleted, purgeAll, purgeItem, restoreItem } from "../lib/api";
import { timeAgo } from "../lib/format";
import type { Item } from "../lib/types";

interface Props {
  email: string | null;
  theme: string;
  count: number;
  onTheme: () => void;
  onSignOut: () => void;
  onRefresh: () => void;
  onRestored: () => void;
  onToast: (msg: string) => void;
}

/** 二次确认的窗口期：点一次变红，3 秒内再点才真删 */
const ARM_MS = 3200;

export function SettingsPage({
  email,
  theme,
  count,
  onTheme,
  onSignOut,
  onRefresh,
  onRestored,
  onToast,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [trash, setTrash] = useState<Item[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** 已经点过一次「彻底删除」、等着二次确认的那条 */
  const [armed, setArmed] = useState<string | null>(null);
  const [armedAll, setArmedAll] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), ARM_MS);
    return () => clearTimeout(t);
  }, [armed]);

  useEffect(() => {
    if (!armedAll) return;
    const t = setTimeout(() => setArmedAll(false), ARM_MS);
    return () => clearTimeout(t);
  }, [armedAll]);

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

  const purge = async (id: string) => {
    if (armed !== id) {
      setArmed(id);
      return;
    }
    setArmed(null);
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
    if (!armedAll) {
      setArmedAll(true);
      return;
    }
    setArmedAll(false);
    setBusyId("__all__");
    try {
      const n = await purgeAll();
      setTrash([]);
      onToast(n > 0 ? `已清空 ${n} 条` : "回收站已经是空的");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "清空失败");
    } finally {
      setBusyId(null);
    }
  };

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
          </div>

        </div>

        <section className="trash-panel">
          <div className="trash-head">
            <h2>
              最近删除
              {trash.length > 0 ? <span className="trash-count">{trash.length}</span> : null}
            </h2>
            {trash.length > 0 ? (
              <button
                className={armedAll ? "trash-clear armed" : "trash-clear"}
                onClick={() => void purgeEverything()}
                disabled={busyId === "__all__"}
              >
                {busyId === "__all__"
                  ? "清空中…"
                  : armedAll
                    ? `确认清空 ${trash.length} 条`
                    : "清空"}
              </button>
            ) : null}
          </div>

          {loading ? (
            <p className="trash-note">读取中…</p>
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
                        className={armed === it.id ? "trash-act danger armed" : "trash-act danger"}
                        onClick={() => void purge(it.id)}
                        disabled={busyId === it.id}
                        title={armed === it.id ? "再点一次就永久删除" : "彻底删除，不可恢复"}
                      >
                        {armed === it.id ? "确认删除" : "彻底删除"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <div className="settings-foot">
        <button className="btn-outline" style={{ width: "100%" }} onClick={onSignOut}>
          退出登录
        </button>
        <p className="settings-ver">Archive v0.1</p>
      </div>
    </div>
  );
}
