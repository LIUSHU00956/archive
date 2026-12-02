import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./components/Icon";
import { DeskNav } from "./components/DeskNav";
import { LibraryPage } from "./pages/LibraryPage";
import { DetailPage } from "./pages/DetailPage";
import { CapturePage } from "./pages/CapturePage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SavedPage } from "./pages/SavedPage";
import { AuthPage } from "./pages/AuthPage";
import { SharedPage } from "./pages/SharedPage";
import { HotPanel } from "./components/HotPanel";
import { cachedItems, deleteItem, fetchItems, signOut, subscribeChanges } from "./lib/api";
import {
  cachedSaved,
  fetchSaved,
  saveLink,
  savedUrlSet,
  unsaveLink,
  type SavedLink,
} from "./lib/saved";
import { supabase, supabaseEnabled } from "./lib/supabase";
import { bindNativeBack, isNativeApp, syncNativeStatusBar } from "./lib/native";
import { takeOverlayText } from "./lib/overlay";
import type { Item } from "./lib/types";
import type { HotItem } from "./lib/hot";
import type { Shelf } from "./pages/LibraryPage";
import { CATEGORIES } from "./lib/types";

type View = "library" | "detail" | "capture" | "search" | "settings" | "saved";

/**
 * 历史快照：每进一层就 push 一条，手机上「侧滑返回 / 系统返回键」就是浏览器后退，
 * popstate 收到这条快照再把界面还原成上一层。
 * depth 是我们自己的深度：0 是首页，退到 0 再退就该离开网页了，不能拦。
 */
interface NavSnapshot {
  arc: 1;
  depth: number;
  view: View;
  id: string | null;
  editId: string | null;
}

const DESK_QUERY = "(min-width: 900px)";

/**
 * 本地存着的登录态。
 *
 * 冷启动时 supabase.auth.getSession() 会阻塞：token 过期就得先走一趟网络刷新，
 * 期间首屏只能停在「加载中…」。国内到 supabase.co 这一趟实测 1.2 秒起步，
 * 而 access token 只有 1 小时有效期 —— 隔几个小时开一次，几乎每次都撞上过期。
 *
 * 所以先用这份本地快照把界面放出来，token 校验交给后台。
 * 真的失效了，onAuthStateChange 的 SIGNED_OUT 会把 userId 清掉，界面自己回登录页。
 */
function storedUser(): { id: string; email: string | null } | null {
  try {
    const raw = localStorage.getItem("archive.auth");
    if (!raw) return null;
    const s = JSON.parse(raw) as { user?: { id?: string; email?: string } };
    const id = s?.user?.id;
    return id ? { id, email: s.user?.email ?? null } : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [desk, setDesk] = useState(() => window.matchMedia(DESK_QUERY).matches);

  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const q = new URLSearchParams(location.search).get("theme");
    if (q === "dark" || q === "light") return q;
    const saved = localStorage.getItem("archive.theme");
    return saved === "dark" ? "dark" : "light";
  });
  const [view, setView] = useState<View>(() => {
    const v = new URLSearchParams(location.search).get("view");
    const allowed: View[] = ["library", "detail", "capture", "search", "settings", "saved"];
    return allowed.includes(v as View) ? (v as View) : "library";
  });
  const [items, setItems] = useState<Item[]>(() => cachedItems());
  const [cat, setCat] = useState<string>("全部");
  /** 首页内容区当前看的是资料库、窗口还是收藏 */
  const [shelf, setShelf] = useState<Shelf>("lib");
  /** 收藏：只存外部链接，和资料库记录是两回事 */
  const [saved, setSaved] = useState<SavedLink[]>(() => cachedSaved());
  const savedUrls = savedUrlSet(saved);
  const [activeId, setActiveId] = useState<string | null>(
    () => new URLSearchParams(location.search).get("id"),
  );
  /** 搜索页「存进资料库」带过来的预填值，只在新建时用一次 */
  const [hotPreset, setHotPreset] = useState<
    { title: string; url: string; category: string; note?: string } | undefined
  >(undefined);
  const [toast, setToast] = useState("");
  const [syncing, setSyncing] = useState(false);
  /** 首个渲染不等鉴权。原本这里是 false，等 getSession 落地才置真，
      结果 token 过期时首屏被一次网络往返堵住 —— 现在直接放行，用本地快照渲染 */
  const [ready, setReady] = useState(true);
  const boot = useRef(storedUser()).current;
  const [userId, setUserId] = useState<string | null>(boot?.id ?? null);
  const [email, setEmail] = useState<string | null>(boot?.email ?? null);
  const [captureKey, setCaptureKey] = useState(0);
  /** 桌面端详情最大化：临时状态，不持久化，切分类/切视图就还原 */
  const [zen, setZen] = useState(false);
  /** 新建时默认带的分类：你在左栏选了「技能知识」，新建就该是技能知识 */
  const [defaultCat, setDefaultCat] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<Item | null>(() => {
    if (!import.meta.env.DEV) return null;
    const id = new URLSearchParams(location.search).get("edit");
    return id ? (cachedItems().find((i) => i.id === id) ?? null) : null;
  });

  useEffect(() => {
    const mq = window.matchMedia(DESK_QUERY);
    const onChange = () => setDesk(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  /* 桌面没有「窗口」这一格（它就是右栏本身）。从手机宽度拉宽到桌面时把它归位，
     否则中栏停在分类列表、左栏却没有任何一项是选中态 */
  useEffect(() => {
    if (desk && shelf === "hot") setShelf("lib");
  }, [desk, shelf]);

  /* ---------- 导航与历史 ---------- */
  /* 手机上左滑右滑 / 系统返回键都是「浏览器后退」。以前全是 React 内部状态，
     退一下就整个网页没了；现在每进一层写一条历史，退的粒度就等于层级。 */
  const navRef = useRef<NavSnapshot>({
    arc: 1,
    depth: 0,
    view,
    id: activeId,
    editId: editing?.id ?? null,
  });
  /** popstate 里拿不到最新的 items 闭包，用 ref 兜住 */
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const applySnapshot = useCallback((s: NavSnapshot) => {
    navRef.current = s;
    setView(s.view);
    setActiveId(s.id);
    setEditing(s.editId ? (itemsRef.current.find((i) => i.id === s.editId) ?? null) : null);
    setZen(false);
  }, []);

  /**
   * 导航：先写历史，再改界面。
   * 进详情 / 新建 / 切页用 push（能一层层退回去）；
   * 保存、删除、退出登录用 replace，避免「退回一张已经提交过的表单」。
   * depth 可以显式传：回主页时把它压回 0，表示「这里就是出口」。
   */
  const go = useCallback(
    (
      next: { view: View; id?: string | null; edit?: Item | null },
      mode: "push" | "replace" = "push",
      depth?: number,
    ) => {
      const cur = navRef.current;
      const s: NavSnapshot = {
        arc: 1,
        depth: depth ?? (mode === "push" ? cur.depth + 1 : cur.depth),
        view: next.view,
        id: next.id ?? null,
        editId: next.edit?.id ?? null,
      };
      if (mode === "push" && cur.view === s.view && cur.id === s.id && cur.editId === s.editId) {
        return;
      }
      if (mode === "push") history.pushState(s, "");
      else history.replaceState(s, "");

      navRef.current = s;
      setView(s.view);
      setActiveId(s.id);
      setEditing(next.edit ?? null);
      setZen(false);
    },
    [],
  );

  /** 返回上一层：还有我们自己的历史就交给浏览器（手势和返回键同一套），否则手动降级 */
  const goBack = useCallback(
    (fallback: { view: View; id?: string | null }) => {
      if (navRef.current.depth > 0) {
        history.back();
        return;
      }
      go(fallback, "replace");
    },
    [go],
  );

  /**
   * 取屏球存进资料库的内容。
   *
   * 原生侧把识别的文字写进本地存储，再把 App 拉到前台；这里回到前台时取一次，
   * 有内容就直接铺进新建页。取完原生就清掉，来回切前台不会重复弹。
   * 标题先取第一行 —— 屏幕上多半第一行就是标题；分类先给「技能知识」，
   * 反正是新建页，用户自己能改。
   */
  useEffect(() => {
    if (!isNativeApp) return;
    let alive = true;
    const take = async () => {
      const text = await takeOverlayText();
      if (!alive || !text) return;
      const first = text.split("\n").map((s) => s.trim()).find(Boolean) ?? "取屏内容";
      setHotPreset({
        title: first.slice(0, 60),
        url: "",
        category: "技能知识",
        note: text,
      });
      setCaptureKey((k) => k + 1);
      go({ view: "capture" });
    };
    void take();
    const onVis = () => {
      if (document.visibilityState === "visible") void take();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [go]);

  /* 给当前这条历史打个标记；之后每次导航由 go() 维护。
     不依赖登录：本地模式（没配 Supabase）也要能一格一格退。 */  useEffect(() => {
    if (!ready) return;
    if (!history.state || history.state.arc !== 1) {
      history.replaceState({ ...navRef.current, depth: 0 }, "");
    }
  }, [ready]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const raw = e.state as NavSnapshot | null;
      /**
       * 没有我们的标记 = 已经退到 App 之外（或者这条历史是上一版的遗留）。
       * 统一当成「回到首页」处理：宁可多退一层视图，也不要卡在一个和地址对不上的页面。
       * 真正退到网页之外时浏览器是整页离开，不会走到这里。
       */
      applySnapshot(
        raw && raw.arc === 1
          ? raw
          : { arc: 1, depth: 0, view: "library", id: null, editId: null },
      );
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applySnapshot]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("archive.theme", theme);
    // 安卓壳里状态栏跟着主题换色，网页端空跑
    syncNativeStatusBar(theme === "dark");
  }, [theme]);

  /**
   * 安卓物理返回键：按「现在在哪个页面」决定，而不是历史深度。
   *
   * - 主页（资料库）、我的 → 返回 = 退出 App（这里 return false，交给原生退）
   * - 搜索、新建 → 一律回主页。哪怕是从「我的」点进来的，也回主页而不是回「我的」
   * - 详情 → 退一层（回列表）；编辑 → 退回详情，跟页面上的返回按钮一致
   *
   * 之所以不用 history.back() 统一处理：从「我的」进搜索时，历史上一项是「我的」，
   * 退回去就落在「我的」，跟「搜索返回回主页」的矛盾。
   */
  useEffect(
    () =>
      bindNativeBack(() => {
        const s = navRef.current;
        if (s.view === "search" || (s.view === "capture" && !s.editId)) {
          go({ view: "library" }, "replace", 0);
          return true;
        }
        // 收藏是从「我的」点进来的二级页，退回去落在「我的」才符合来的路径
        if (s.view === "saved") {
          goBack({ view: "settings" });
          return true;
        }
        if (s.view === "detail" || s.view === "capture") {
          goBack({ view: "library" });
          return true;
        }
        return false;
      }),
    [go, goBack],
  );

  const showToast = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async () => {
    setSyncing(true);
    try {
      const list = await fetchItems();
      setItems(list);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "同步失败");
    } finally {
      setSyncing(false);
    }
  }, [showToast]);

  /** 收藏量小，失败也不提示：拉不到就用本机那份，不该为此弹一个错 */
  const refreshSaved = useCallback(async () => {
    try {
      setSaved(await fetchSaved());
    } catch {
      /* 忽略 */
    }
  }, []);

  /**
   * 鉴权只做「校正」，不再挡住渲染。
   *
   * getSession() 在 token 过期时会等一次网络刷新；结果是它回来之前界面什么都不显示。
   * 现在界面先用本地快照铺好了，这里回来只是把状态对齐、顺带把数据刷一遍。
   * 拿不到 session 就把 userId 清空 —— 界面自己会退回登录页。
   */
  useEffect(() => {
    if (!supabaseEnabled || !supabase) return;
    let alive = true;

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        setUserId(data.session?.user.id ?? null);
        setEmail(data.session?.user.email ?? null);
        if (data.session) void refresh();
      })
      .catch(() => {
        /* 拿不到就当没登录，别让异常把首屏卡在加载中 */
        if (alive) setUserId(null);
      });

    const sub = supabase.auth.onAuthStateChange((_evt, session) => {
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
      if (session) void refresh();
    });

    return () => {
      alive = false;
      sub.data.subscription.unsubscribe();
    };
  }, [refresh]);

  useEffect(() => {
    if (!userId) return;
    return subscribeChanges(() => void refresh());
  }, [userId, refresh]);

  /* 登录态就绪后拉一次收藏；切换账号也会重拉。
     只认 userId —— 之前把 ready 也放进依赖，导致首屏和登录态各触发一次，
     同一个查询打了两遍（实测抓包能看到两条一模一样的 saved_links 请求）。 */
  useEffect(() => {
    if (!userId) return;
    void refreshSaved();
  }, [userId, refreshSaved]);

  const openItem = (id: string) => {
    go({ view: "detail", id });
  };

  /* Esc 退出最大化 —— 满屏只有一篇文章时，这是最顺手的动作 */
  useEffect(() => {
    if (!zen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zen]);

  const handleDelete = async (id: string) => {
    try {
      await deleteItem(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      // 已经删掉的记录不能留在历史里，否则退回去是一张空白页
      go({ view: "library" }, "replace");
      showToast("已删除");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "删除失败");
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setItems([]);
    setUserId(null);
    setEmail(null);
    go({ view: "library" }, "replace");
  };

  const startNew = () => {
    setEditing(null);
    setHotPreset(undefined);
    setDefaultCat((CATEGORIES as readonly string[]).includes(cat) ? cat : undefined);
    setCaptureKey((k) => k + 1);
    go({ view: "capture" });
  };

  /** 窗口里点收藏：只记一条链接，不生成资料库记录 —— 之后点开直接跳原文 */
  const saveHot = async (h: HotItem) => {
    if (savedUrls.has(h.url)) {
      showToast("已经在收藏里了");
      return;
    }
    try {
      const link = await saveLink(h);
      setSaved((prev) => (prev.some((x) => x.url === link.url) ? prev : [link, ...prev]));
      showToast("已收藏");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "收藏失败");
    }
  };

  const removeSaved = async (id: string) => {
    const next = saved.filter((x) => x.id !== id);
    setSaved(next);
    // 最后一条也移走了就把视图送回资料库，免得停在一张空页上、
    // 而「收藏」那个入口已经不在了，连退回去的地方都没有
    if (next.length === 0 && shelf === "saved") setShelf("lib");
    try {
      await unsaveLink(id);
      showToast("已移除");
    } catch {
      showToast("移除失败");
    }
  };

  const activeItem = items.find((i) => i.id === activeId) ?? null;
  /** 当前分类下的记录：右栏只在这里面找，切分类才会跟着换内容 */
  const catItems = cat === "全部" ? items : items.filter((i) => i.category === cat);
  /**
   * 桌面端右栏只在「明确选中了某条」时显示详情；没选的时候交给热点面板。
   * 不再自动回落到第一条 —— 进页面时二级列表不预选，避免误点。
   */
  const panelItem = desk ? (catItems.find((i) => i.id === activeId) ?? null) : null;

  // 访客分享链接：不登录、无导航、只读单条
  const sharedToken = new URLSearchParams(location.search).get("s");
  if (sharedToken) {
    return (
      <div className="app">
        <SharedPage token={sharedToken} />
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="app">
        <div className="page">
          <div className="empty">
            <p>加载中…</p>
          </div>
        </div>
      </div>
    );
  }

  if (supabaseEnabled && !userId) {
    return (
      <div className="app">
        <AuthPage
          onAuthed={() => {
            setReady(true);
            void refresh();
          }}
          onToast={showToast}
        />
        {toast ? <div className="toast">{toast}</div> : null}
      </div>
    );
  }

  /* ---- 各页面元素：桌面与移动共用同一份，只换外层容器 ---- */

  const libraryEl = (isDesk: boolean) => (
    <LibraryPage
      items={items}
      cat={cat}
      onCat={setCat}
      onOpen={openItem}
      onNew={startNew}
      syncing={syncing}
      desk={isDesk}
      activeId={isDesk ? (panelItem?.id ?? null) : activeId}
      shelf={shelf}
      onShelf={setShelf}
      saved={saved}
      savedUrls={savedUrls}
      onSaveHot={(h) => void saveHot(h)}
      onRemoveSaved={(id) => void removeSaved(id)}
    />
  );

  const detailEl = (isDesk: boolean) => {
    const it = isDesk ? panelItem : activeItem;
    if (!it) return null;
    return (
      <DetailPage
        item={it}
        desk={isDesk}
        zen={isDesk ? zen : undefined}
        onZen={() => setZen(true)}
        onUnzen={() => setZen(false)}
        onBack={() => goBack({ view: "library" })}
        onEdit={() => {
          setCaptureKey((k) => k + 1);
          go({ view: "capture", edit: it });
        }}
        onToast={showToast}
        onReload={() => void refresh()}
      />
    );
  };

  const auxEl = (
    <>
      {view === "capture" ? (
        <CapturePage
          key={captureKey}
          editing={editing ?? undefined}
          preset={editing ? undefined : hotPreset}
          defaultCategory={defaultCat}
          onBack={() =>
            goBack(editing ? { view: "detail", id: editing.id } : { view: "library" })
          }
          onSaved={async () => {
            await refresh();
            // 保存完退回上一层（表单这条历史直接 pop 掉），后退不会再撞见已提交的表单
            goBack(editing ? { view: "detail", id: editing.id } : { view: "library" });
            setEditing(null);
          }}
          onDelete={(id) => {
            setEditing(null);
            void handleDelete(id);
          }}
          onToast={showToast}
        />
      ) : null}

      {view === "search" ? (
        <SearchPage
          items={items}
          onOpen={openItem}
          onKeep={(preset) => {
            // 站外结果「存进资料库」= 真的建一条记录：带上标题/链接/分类进新建页，可改可补笔记
            setHotPreset(preset);
            go({ view: "capture" });
          }}
        />
      ) : null}

      {view === "settings" ? (
        <SettingsPage
          email={email}
          theme={theme}
          count={items.length}
          savedCount={saved.length}
          desk={desk}
          onTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          onSignOut={handleSignOut}
          onRefresh={() => void refresh()}
          onRestored={() => void refresh()}
          onOpenSaved={() => {
            // 桌面左栏本来就有「收藏」，别再压一层二级页；手机上才需要新的一层
            if (desk) {
              setShelf("saved");
              go({ view: "library" });
            } else {
              go({ view: "saved" });
            }
          }}
          onToast={showToast}
        />
      ) : null}

      {view === "saved" ? (
        <SavedPage
          items={saved}
          onBack={() => goBack({ view: "settings" })}
          onRemove={(id) => void removeSaved(id)}
        />
      ) : null}
    </>
  );

  /* ---- 桌面三栏 ---- */
  if (desk) {
    const browsing = view === "library" || view === "detail";
    /** 详情最大化、以及新建/编辑：都只留一级导航，其余两列全给内容 */
    const fullBleed = zen || view === "capture";
    return (
      <div className={fullBleed ? "app desk zen" : "app desk"}>
        <DeskNav
          items={items}
          cat={cat}
          shelf={shelf}
          savedCount={saved.length}
          navActive={
            view === "search"
              ? "search"
              : view === "settings"
                ? "me"
                : null
          }
          onCat={(c) => {
            setCat(c);
            setShelf("lib");
            go({ view: "library" });
          }}
          onSaved={() => {
            setShelf("saved");
            go({ view: "library" });
          }}
          onSearch={() => go({ view: "search" })}
          onMe={() => go({ view: "settings" })}
          onHome={() => {
            setCat("全部");
            setShelf("lib");
            go({ view: "library" });
          }}
        />

        {browsing ? (
          <>
            {libraryEl(true)}
            {panelItem ? (
              detailEl(true)
            ) : (
              <HotPanel onSave={(h) => void saveHot(h)} savedUrls={savedUrls} />
            )}
          </>
        ) : (
          <div className="desk-aux">{auxEl}</div>
        )}

        {toast ? <div className="toast">{toast}</div> : null}
      </div>
    );
  }

  /* ---- 移动端 ---- */
  /** 看全文时不压底部导航，让正文铺到屏幕底；返回靠详情页左上角或侧滑 */
  const hideDock = view === "detail";

  return (
    <div className={hideDock ? "app no-dock" : "app"}>
      <main className="app-main">
        {view === "library" ? libraryEl(false) : null}
        {view === "detail" ? detailEl(false) : null}
        {auxEl}
      </main>

      {hideDock ? null : (
        <nav className="dock">
          <button
            className={view === "library" ? "on" : ""}
            onClick={() => {
              // 底栏「资料库」= 回到列表本身；停在「窗口」「收藏」时点它就是退回去
              setShelf("lib");
              go({ view: "library" });
            }}
          >
            <Icon name="stack" size={19} />
            资料库
          </button>
          <button
            className={view === "search" ? "on" : ""}
            onClick={() => go({ view: "search" })}
          >
            <Icon name="search" size={19} />
            搜索
          </button>
          <button
            className={view === "capture" && !editing ? "on" : ""}
            onClick={startNew}
          >
            <Icon name="plus" size={19} />
            新建
          </button>
          <button
            className={view === "settings" || view === "saved" ? "on" : ""}
            onClick={() => go({ view: "settings" })}
          >
            <Icon name="user" size={19} />
            我的
          </button>
        </nav>
      )}

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}
