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

let ref: OverlayBridge | null = null;

async function bridge(): Promise<OverlayBridge> {
  if (!ref) {
    const { registerPlugin } = await import("@capacitor/core");
    ref = registerPlugin<OverlayBridge>("Overlay");
  }
  return ref;
}

export const overlaySupported = isNativeApp;

/** 原生迟迟不回话时，宁可显示「没响应」也别让页面永远停在「读取中」 */
const CALL_TIMEOUT = 1800;

function dead(error: string): OverlayStatus {
  return { overlay: false, accessibility: false, running: false, error };
}

function reason(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg === "timeout" ? "原生没回话" : msg.slice(0, 60);
}

async function ask<T>(run: (b: OverlayBridge) => Promise<T>): Promise<T> {
  const b = await bridge();
  return Promise.race([
    run(b),
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error("timeout")), CALL_TIMEOUT);
    }),
  ]);
}

export async function overlayStatus(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await ask((b) => b.status());
  } catch (e) {
    return dead(reason(e));
  }
}

/** 缺权限时原生侧会自己把用户送到对应的系统设置页，这里只管拿回最新状态 */
export async function enableOverlay(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await ask((b) => b.enable());
  } catch (e) {
    return dead(reason(e));
  }
}

export async function disableOverlay(): Promise<OverlayStatus | null> {
  if (!isNativeApp) return null;
  try {
    return await ask((b) => b.disable());
  } catch (e) {
    return dead(reason(e));
  }
}

/**
 * 取走「存进资料库」暂存的那段文字。
 * 一次只取一条，取完原生侧就清掉，避免来回切前台重复弹同一个新建页。
 */
export async function takeOverlayText(): Promise<string | null> {
  if (!isNativeApp) return null;
  try {
    const r = await ask((b) => b.consume());
    const text = (r?.text ?? "").trim();
    return text ? text : null;
  } catch {
    return null;
  }
}
