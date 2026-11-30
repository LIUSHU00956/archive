import { supabase } from "./supabase";
import { getUserId } from "./api";

/** Storage 桶名，策略见 docs/richtext.sql */
const BUCKET = "item-images";
const MAX_BYTES = 8 * 1024 * 1024;
/** 原网页存档桶（私有），策略见 docs/html-file.sql */
const FILE_BUCKET = "item-files";
const MAX_HTML_BYTES = 10 * 1024 * 1024;

function friendly(message: string, bucket = BUCKET): string {
  const sql = bucket === FILE_BUCKET ? "docs/html-file.sql" : "docs/richtext.sql";
  if (/Bucket not found/i.test(message)) return `还没建 ${bucket} 桶，先跑一次 ${sql}`;
  if (/row-level security|policy/i.test(message)) return `${bucket} 桶权限没配好，先跑一次 ${sql}`;
  if (/exceeded the maximum allowed size/i.test(message)) return "文件太大了，超过存储桶上限";
  return message;
}

export const canUpload = Boolean(supabase);

/** 上传一张图，返回公开地址 */
export async function uploadImage(file: File): Promise<string> {
  if (!supabase) throw new Error("本地模式不能上传图片，先把 Supabase 配上");

  if (!file.type.startsWith("image/")) throw new Error("只能插图片");
  if (file.size > MAX_BYTES) throw new Error("图片超过 8MB，先压缩一下");

  const userId = await getUserId();
  if (!userId || userId === "local-user") throw new Error("登录已过期，请重新登录");

  const ext =
    (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "") ||
    (file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1] || "png");

  const path = `${userId}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: "31536000",
    upsert: false,
    contentType: file.type || "image/png",
  });

  if (error) throw new Error(friendly(error.message));

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) throw new Error("上传成功但拿不到图片地址");
  return data.publicUrl;
}

/** 从粘贴板或拖拽里挑出图片文件 */
export function imageFilesFrom(data: DataTransfer | null): File[] {
  if (!data) return [];
  const out: File[] = [];
  if (data.files?.length) {
    for (const f of Array.from(data.files)) {
      if (f.type.startsWith("image/")) out.push(f);
    }
  }
  if (out.length === 0 && data.items?.length) {
    for (const it of Array.from(data.items)) {
      if (it.kind === "file" && it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) out.push(f);
      }
    }
  }
  return out;
}

/* ---------- 原网页存档 ---------- */

export interface SavedFile {
  path: string;
  name: string;
}

/**
 * 把导入的 .html 原件传进私有桶，返回对象路径。
 * 失败不阻断导入：正文已经转好了，原件存不上只是少了个「看原样」的入口。
 */
export async function uploadHtmlFile(file: File): Promise<SavedFile> {
  if (!supabase) throw new Error("本地模式不保存原件");
  if (file.size > MAX_HTML_BYTES) throw new Error("原网页超过 10MB，只存了正文");

  const userId = await getUserId();
  if (!userId || userId === "local-user") throw new Error("登录已过期，请重新登录");

  const path = `${userId}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.html`;
  const { error } = await supabase.storage.from(FILE_BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: "text/html; charset=utf-8",
  });

  if (error) throw new Error(friendly(error.message, FILE_BUCKET));
  return { path, name: file.name };
}

/**
 * 在新窗口里打开原件。
 *
 * 做法：同步开一个空白窗口（必须写在点击的同一个调用栈里，异步之后浏览器会拦），
 * 窗口里**只放一个沙箱 iframe**，再把 blob 地址塞给它。
 * 不能把 HTML 直接 document.write 进新窗口——那是同源文档，脚本能读 App 的登录态。
 *
 * 返回 false 表示窗口被浏览器拦下了，调用方回退到页内预览。
 */
export async function openHtmlInNewWindow(path: string, name: string): Promise<boolean> {
  if (!supabase) throw new Error("本地模式打不开原件");

  const w = window.open("", "_blank");
  if (!w) return false;

  const safeTitle = name.replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );

  w.document.open();
  w.document.write(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>${safeTitle}</title><style>` +
      `html,body{margin:0;height:100%;background:#fff}` +
      `.hp-msg{height:100%;display:grid;place-items:center;padding:24px;` +
      `font:13px/1.7 -apple-system,system-ui,"PingFang SC",sans-serif;color:#8a8a8a;text-align:center}` +
      `iframe{border:0;width:100%;height:100%;display:block;background:#fff}` +
      `</style></head><body><div class="hp-msg" id="hp-msg">正在取原件…</div></body></html>`,
  );
  w.document.close();

  const say = (text: string) => {
    if (w.closed) return;
    const el = w.document.getElementById("hp-msg");
    if (el) el.textContent = text;
  };

  try {
    const text = await fetchHtmlFile(path);
    const url = URL.createObjectURL(new Blob([text], { type: "text/html;charset=utf-8" }));

    if (w.closed) {
      URL.revokeObjectURL(url);
      return true;
    }

    const frame = w.document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-popups");
    frame.setAttribute("title", name);
    frame.src = url;

    const placeholder = w.document.getElementById("hp-msg");
    if (placeholder) placeholder.replaceWith(frame);
    else w.document.body.appendChild(frame);

    w.focus();
    return true;
  } catch (e) {
    say(e instanceof Error ? e.message : "原件打不开");
    throw e;
  }
}

/**
 * 为什么不再用「签名 URL 直接打开」。实测 + 官方说明都对得上：
 *
 * Supabase Storage 对所有 GET 出去的 HTML / XHTML / XML / SVG 强制做三件事——
 *   1. Content-Type 改写成 text/plain; charset=utf-8
 *   2. 加 Content-Security-Policy: default-src 'none'; sandbox
 *   3. 加 X-Content-Type-Options: nosniff
 * 公开桶、私有桶、签名 URL **全都一样**（防钓鱼 / 防存储型 XSS，是平台策略，
 * 上传时显式声明 text/html 也覆盖不了）。
 *
 * 结果是：打开变源码、下载变 .txt。所以改成自己取内容再本地渲染——
 * 取内容走带登录态的 SDK（受 RLS 保护），渲染走沙箱 iframe，两头都不依赖
 * 服务端返回什么 Content-Type。
 */

/** 取原件的文本内容 */
export async function fetchHtmlFile(path: string): Promise<string> {
  if (!supabase) throw new Error("本地模式打不开原件");

  const { data, error } = await supabase.storage.from(FILE_BUCKET).download(path);
  if (error) throw new Error(friendly(error.message, FILE_BUCKET));
  if (!data) throw new Error("拿不到原件内容");
  return await data.text();
}

/** 补齐 .html 后缀：服务端返回的是 text/plain，浏览器会自己猜成 .txt */
function htmlFileName(name?: string): string {
  const base = (name || "原网页.html").trim() || "原网页.html";
  if (/\.html?$/i.test(base)) return base;
  return `${base.replace(/\.[a-z0-9]{1,5}$/i, "")}.html`;
}

/**
 * 下载原件。
 *
 * 关键点：不要直接把签名 URL 丢给 <a download>——文件名由服务端 Content-Type 决定，
 * 会存成 .txt。这里自己把内容包成一个声明为 text/html 的 Blob，再用 download 属性
 * 指定文件名，存下来就是原样的 .html，双击能用浏览器打开。
 */
export async function saveHtmlFile(path: string, name?: string): Promise<void> {
  if (!supabase) throw new Error("本地模式打不开原件");

  const { data, error } = await supabase.storage.from(FILE_BUCKET).download(path);
  if (error) throw new Error(friendly(error.message, FILE_BUCKET));
  if (!data) throw new Error("拿不到原件内容");

  const url = URL.createObjectURL(new Blob([data], { type: "text/html;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = htmlFileName(name);
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 立刻 revoke 会让部分浏览器来不及读完，留几秒
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
