import { platformTag } from "../lib/parse";
import type { PlatformKey } from "../lib/types";

/**
 * 平台角标：只有夸克 / 百度 / GitHub / B站 这类能认出来的平台才显示，
 * 普通网页不占位置。
 */
export function PlatformTag({ platform }: { platform: PlatformKey }) {
  const tag = platformTag(platform);
  if (!tag) return null;
  return <span className="badge">{tag}</span>;
}
