/**
 * 原生壳（Capacitor/Android）里的适配：返回键、状态栏。
 * 网页端所有函数都空跑，所以可以无条件调用。
 *
 * 判断方式用 WebView 注入的 window.Capacitor，不静态依赖 @capacitor/core：
 * 浏览器里不会多下载一份插件代码。
 */

type CapBridge = { isNativePlatform?: () => boolean };

const cap = (globalThis as unknown as { Capacitor?: CapBridge }).Capacitor;

export const isNativeApp = Boolean(cap?.isNativePlatform?.());

/**
 * 覆盖层（原件预览、分享面板…）可以临时接管返回键。
 * 「叠在页面上的东西」也算一层：返回键 / 侧滑手势先关它，再谈退页。
 * 后进先出，和界面上的层级一致。
 */
type BackInterceptor = () => void;
const backStack: BackInterceptor[] = [];

export function pushBackInterceptor(fn: BackInterceptor): () => void {
  backStack.push(fn);
  return () => {
    const i = backStack.lastIndexOf(fn);
    if (i >= 0) backStack.splice(i, 1);
  };
}

/**
 * 安卓返回键。
 * 网页里「返回」是 history.back()，这里保持同一套语义：
 * 还有上一层就退一层，回到首页（depth 0）才真的退出 App。
 */
export function bindNativeBack(): () => void {
  if (!isNativeApp) return () => {};

  let disposed = false;
  let handle: { remove: () => void } | null = null;

  void import("@capacitor/app").then(({ App }) => {
    if (disposed) return;
    void App.addListener("backButton", () => {
      const top = backStack[backStack.length - 1];
      if (top) {
        top();
        return;
      }
      const state = history.state as { arc?: number; depth?: number } | null;
      if (state?.arc === 1 && (state.depth ?? 0) > 0) {
        history.back();
      } else {
        void App.exitApp();
      }
    }).then((h) => {
      handle = h;
    });
  });

  return () => {
    disposed = true;
    handle?.remove();
  };
}

type ChromePlugin = {
  setNavigationBar(options: { color: string; darkIcons: boolean }): Promise<void>;
};

let chromeRef: ChromePlugin | null = null;

/** 项目自写的原生插件，不走 capacitor.plugins.json，要在 JS 侧显式注册 */
async function getChrome(): Promise<ChromePlugin> {
  if (!chromeRef) {
    const { registerPlugin } = await import("@capacitor/core");
    chromeRef = registerPlugin<ChromePlugin>("Chrome");
  }
  return chromeRef;
}

/**
 * 状态栏跟着主题走：浅底深字 / 深底浅字，避免顶部一条突兀的色块
 *
 * 底部导航栏单独处理：@capacitor/status-bar 只管顶部，
 * 而 App 的深色是网页内开关，系统夜间模式追不上，只能从这边推过去。
 */
export function syncNativeStatusBar(dark: boolean): void {
  if (!isNativeApp) return;

  // 颜色要和网页 --surface 一致（.app 的 background），不是 --bg
  const color = dark ? "#111114" : "#ffffff";

  void import("@capacitor/status-bar").then(({ StatusBar, Style }) => {
    // Capacitor 的语义：Style.Dark = 深色背景用浅色字
    void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
    void StatusBar.setBackgroundColor({ color }).catch(() => {});
  });

  void getChrome()
    .then((p) => p.setNavigationBar({ color, darkIcons: !dark }))
    .catch(() => {});
}
