/**
 * 后端函数该打哪个域名。
 *
 * 浏览器里页面就在 pages.dev 上，走相对路径同源，连 CORS 都省了。
 * 但 APK 里不是：Capacitor 把前端产物装进 WebView，页面 origin 是
 * https://localhost —— 那个 origin 上只有静态文件，/api/* 会命中
 * SPA 的 index.html，content-type 不是 json，于是前端只能说「没连上」。
 * 所以壳里和本地 dev 一律打绝对地址。
 */

export const REMOTE = "https://shuive.pages.dev";

export const API_BASE = (() => {
  if (import.meta.env.DEV) return REMOTE;
  const { protocol, hostname } = window.location;
  // capacitor:// / file:// 这类没有 http 服务，只能打远端
  if (protocol !== "https:" && protocol !== "http:") return REMOTE;
  // 本地地址 = 原生壳或本机预览，线上没有对应的函数
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") return REMOTE;
  return "";
})();
