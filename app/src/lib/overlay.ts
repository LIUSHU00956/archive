import { isNativeApp } from "./native";

/**
 * 取屏球的原生桥。
 *
 * 网页端这套函数全部空跑：`overlaySupported` 是 false，设置页那行就不渲染，
 * 所以浏览器里不会出现一个点了没反应的开关。
 */
export interface OverlayStatus {
  /** 「显示在其他应用上层」权限：没有这个球画不出来 */
  overlay: boolean;
  /** 「无障碍」权限：没有这个截不了屏 */
  accessibility: boolean;
  /** 球现在在不在 */
  running: boolean;
  /** 原生没回话 / 起不来时的原因。有值就说明这次没读懂，不是「关着」 */
  error?: string;
}

type OverlayBridge = {
  status(): Promise<OverlayStatus>;
  enable(): Promise<OverlayStatus>;
  disable(): Promise<OverlayStatus>;
  consume(): Promise<{ text: string }>;
  openOverlaySettings(): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
};

/** Chrome 插件上的同一套能力，方法名加前缀避免和历史方法撞车 */
type ChromeBridge = {
  overlayStatus(): Promise<OverlayStatus>;
  overlayEnable(): Promise<OverlayStatus>;
  overlayDisable(): Promise<OverlayStatus>;
  overlayConsume(): Promise<{ text: string }>;
};

let overlayRef: OverlayBridge | null = null;
let chromeRef: ChromeBridge | null = null;

async function bridges(): Promise<{ ov: OverlayBridge; ch: ChromeBridge }> {
  if (!overlayRef || !chromeRef) {
    const { registerPlugin } = await import("@capacitor/core");
    if (!overlayRef) overlayRef = registerPlugin<OverlayBridge>("Overlay");
    if (!chromeRef) chromeRef = registerPlugin<ChromeBridge>("Chrome");
  }
  return { ov: overlayRef, ch: chromeRef };
}

export const overlaySupported = isNativeApp;

/** 原生迟迟不回话时，宁可说「没响应」也别让页面永远停在「读取中」 */
const STATUS_TIMEOUT = 2200;
const ACTION_TIMEOUT = 3200;

function dead(error: string): OverlayStatus {
  return { overlay: false, accessibility: false, running: false, error };
}

function reason(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg === "timeout" ? "原生没回话" : msg.slice(0, 60);
}

/**
 * 谁先答上用谁。
 *
 * 两条通道同时喊：Overlay 专用插件、Chrome 备用通道。
 * 任何一条 reject（比如那个插件没注册）都不算失败，只要有一条给了结果就算数 ——
 * 这正是「点了没反应」最需要的兜底：一条路死了，另一条还能走。
 */
function firstOk<T>(ps: Promise<T>[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let left = ps.length;
    let settled = false;
    const errors: unknown[] = [];
    ps.forEach((p) => {
      p.then(
        (v) => {
          if (!settled) {
            settled = true;
            resolve(v);
          }
        },
        (e) => {
          errors.push(e);
          left -= 1;
          if (left === 0 && !settled) reject(errors[0]);
        },
      );
    });
  });
}

function timeout<T>(ms: number): Promise<T> {
  return new Promise<T>((_, reject) => {
    setTimeout(() => reject(new Error("timeout")), ms);
  });
}

/** 出错时把桥的实况带上，用户截个图就能定位，不用再来回猜 */
function diag(): string {
  const cap = (globalThis as { Capacitor?: { PluginHeaders?: { name: string }[] } }).Capacitor;
  if (!cap) return "网页没拿到原生桥";
  const names = (cap.PluginHeaders ?? []).map((h) => h.name).join("/");
  return names ? `原生插件：${names}` : "原生插件列表是空的";
}

async function call<T>(
  pick: (b: { ov: OverlayBridge; ch: ChromeBridge }) => Promise<T>[],
  ms: number,
): Promise<T> {
  const b = await bridges();
  return Promise.race([firstOk(pick(b)), timeout<T>(ms)]);
}

export async function overlayStatus(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await call((b) => [b.ov.status(), b.ch.overlayStatus()], STATUS_TIMEOUT);
  } catch (e) {
    return dead(`${reason(e)}（${diag()}）`);
  }
}

/** 缺权限时原生侧会自己把用户送到对应的系统设置页，这里只管拿回最新状态 */
export async function enableOverlay(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await call((b) => [b.ov.enable(), b.ch.overlayEnable()], ACTION_TIMEOUT);
  } catch (e) {
    return dead(`${reason(e)}（${diag()}）`);
  }
}

export async function disableOverlay(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await call((b) => [b.ov.disable(), b.ch.overlayDisable()], ACTION_TIMEOUT);
  } catch (e) {
    return dead(`${reason(e)}（${diag()}）`);
  }
}

/**
 * 取走「存进资料库」暂存的那段文字。
 * 一次只取一条，取完原生侧就清掉，避免来回切前台重复弹同一个新建页。
 */
export async function takeOverlayText(): Promise<string | null> {
  if (!isNativeApp) return null;
  try {
    const r = await call((b) => [b.ov.consume(), b.ch.overlayConsume()], STATUS_TIMEOUT);
    const text = (r?.text ?? "").trim();
    return text ? text : null;
  } catch {
    return null;
  }
}
