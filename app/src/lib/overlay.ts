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
}

type OverlayBridge = {
  status(): Promise<OverlayStatus>;
  enable(): Promise<OverlayStatus>;
  disable(): Promise<OverlayStatus>;
  consume(): Promise<{ text: string }>;
  openOverlaySettings(): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
};

let ref: OverlayBridge | null = null;

async function bridge(): Promise<OverlayBridge> {
  if (!ref) {
    const { registerPlugin } = await import("@capacitor/core");
    ref = registerPlugin<OverlayBridge>("Overlay");
  }
  return ref;
}

export const overlaySupported = isNativeApp;

export async function overlayStatus(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await (await bridge()).status();
  } catch {
    return null;
  }
}

/** 缺权限时原生侧会自己把用户送到对应的系统设置页，这里只管拿回最新状态 */
export async function enableOverlay(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await (await bridge()).enable();
  } catch {
    return null;
  }
}

export async function disableOverlay(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await (await bridge()).disable();
  } catch {
    return null;
  }
}

/**
 * 取走「存进资料库」暂存的那段文字。
 * 一次只取一条，取完原生侧就清掉，避免来回切前台重复弹同一个新建页。
 */
export async function takeOverlayText(): Promise<string | null> {
  if (!isNativeApp) return null;
  try {
    const r = await (await bridge()).consume();
    const text = (r?.text ?? "").trim();
    return text ? text : null;
  } catch {
    return null;
  }
}
