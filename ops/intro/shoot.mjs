// 用 CDP 抓真实界面截图（mock 数据），供产品介绍图排版使用。
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9377;
const BASE = "http://localhost:4173";
const OUT = "/tmp/intro/shots";
mkdirSync(OUT, { recursive: true });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const jwt = [
  b64({ alg: "HS256", typ: "JWT" }),
  b64({ sub: "demo-user", aud: "authenticated", role: "authenticated", email: "demo@local", exp: now + 86400, iat: now }),
  "sig",
].join(".");
const session = {
  access_token: jwt, token_type: "bearer", expires_in: 86400, expires_at: now + 86400,
  refresh_token: "demo-refresh",
  user: { id: "demo-user", aud: "authenticated", role: "authenticated", email: "demo@local", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
};

const noteDoc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "先承认一件事" }] },
    { type: "paragraph", content: [{ type: "text", text: "收藏夹之所以变成垃圾场，不是因为你收得太多，是因为你从来没有回头看过第二眼。整理不是每周日晚上硬着头皮做的事，它应该是收进来的那一刻就顺手完成的。" }] },
    { type: "bulletList", content: [
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "收的时候一句话写清楚「我为什么存它」" }] }] },
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "分类不超过四个，多了等于没分" }] }] },
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "链接会失效，正文要能留下" }] }] },
    ] },
    { type: "paragraph", content: [{ type: "text", text: "这三条后来变成了这个工具的全部设计约束。" }] },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "存下来的不是链接，是你当时为什么觉得它有用。" }] }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "拆解发生在粘贴的那一刻" }] },
    { type: "paragraph", content: [{ type: "text", text: "粘一段图文进去，先认标题，再认出正文、引用和列表，最后把标签拾出来。认错的地方你改一次，下次它就听话了。" }] },
    { type: "paragraph", content: [{ type: "text", text: "剩下的交给存档：正文连排版一起落进存储桶。哪天链接挂了，原件还在，点开就能读。" }] },
  ],
};

const iso = (min) => new Date(Date.now() - min * 60000).toISOString();
const mk = (i, o) => ({
  id: `demo-${i}`, url: null, platform: "web", extractCode: null, note: "", category: "技能知识",
  tags: [], images: [], sourceText: null, content: null, shareToken: null,
  plain: o.note ?? "", createdAt: iso(o.min ?? i * 60), updatedAt: iso(o.min ?? i * 60),
  deletedAt: null, htmlPath: null, htmlName: null, ...o,
});

const items = [
  mk(1, { title: "一套慢慢整理的工作流笔记", category: "设计灵感", note: "收藏夹变成垃圾场，不是因为你收得太多，是因为你从来没有回头看过第二眼。", content: noteDoc, plain: "先承认一件事 收藏夹之所以变成垃圾场，不是因为你收得太多，是因为你从来没有回头看过第二眼。整理不是每周日晚上硬着头皮做的事，它应该是收进来的那一刻就顺手完成的。", tags: ["工作流", "整理"], min: 18 }),
  mk(2, { title: "Figma 设计系统模板合集", url: "https://pan.quark.cn/s/9f2c1a2b", platform: "quark", extractCode: "8k2m", category: "资源", note: "从别人的组件库反推命名规范", tags: ["设计", "网盘"], min: 55 }),
  mk(3, { title: "给设计师的字体搭配手册", url: "https://typewolf.com/pairings", platform: "web", category: "设计灵感", note: "中文标题用衬线、正文用无衬线，这一条够用五年", tags: ["字体"], min: 130 }),
  mk(4, { title: "Raycast 扩展清单：我自己常用的 12 个", url: "https://www.raycast.com/store", platform: "web", category: "软件包", note: "剪贴板历史、窗口管理、翻译，剩下九个基本是玩具", tags: ["macOS", "效率"], min: 200 }),
  mk(5, { title: "为什么 4px 网格能治强迫症", category: "技能知识", note: "能被 2、3、4、6 整除，缩放和适配都不出小数。", tags: ["设计系统"], min: 300 }),
  mk(6, { title: "Obsidian 迁移记录：从 Notion 出来这半年", category: "技能知识", note: "本地文件的好处不是隐私，是二十年后还能打开", tags: ["笔记"], min: 420 }),
  mk(7, { title: "山系配色卡（低饱和 12 色）", category: "设计灵感", note: "雾灰、岩褐、苔绿，配米白底最稳", tags: ["配色"], min: 520 }),
  mk(8, { title: "把网页正文抽干净的脚本", url: "https://github.com/postlight/mercury-parser", platform: "github", category: "软件包", note: "去掉导航和广告，只留正文，存档时用", tags: ["脚本"], min: 640 }),
  mk(9, { title: "GB/T 7714 参考文献格式速查", category: "技能知识", note: "作者. 题名[M]. 出版地: 出版者, 年份: 页码.", tags: ["写作"], min: 760 }),
  mk(10, { title: "Supabase 免费额度够不够用一年", category: "技能知识", note: "500MB 数据库 + 1GB 存储，个人收藏夹绰绰有余", tags: ["后端"], min: 900 }),
  mk(11, { title: "小众但好用的 macOS 菜单栏工具", category: "软件包", note: "九个里有一个能留下来就不亏", tags: ["macOS"], min: 1100 }),
  mk(12, { title: "一个 RSS 阅读器的信息密度实验", url: "https://sspai.com/post/90000", platform: "web", category: "设计灵感", note: "同屏 40 条和 8 条，读完的条数其实一样", tags: ["阅读"], min: 1400 }),
  mk(13, { title: "手绘线稿风格的品牌视觉参考", url: "https://www.are.na", platform: "web", category: "设计灵感", note: "细线、留白、不要一点渐变", tags: ["品牌"], min: 1700 }),
  mk(14, { title: "自己写了个备份脚本，跑了 61 小时", category: "技能知识", note: "定时任务失败必须落日志，否则失败完全不可见", tags: ["自动化"], min: 2000 }),
];

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-color-profile=srgb",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdp-intro-${Date.now()}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let v;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { v = await r.json(); break; } } catch {}
  await sleep(250);
}
if (!v) throw new Error("chrome 没起来");

const ws = new WebSocket(v.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const mid = ++id; pending.set(mid, { resolve, reject });
  ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
});
await new Promise((r) => ws.addEventListener("open", r, { once: true }));

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
await send("Page.enable", {}, sessionId);
await send("Runtime.enable", {}, sessionId);

// 先在同源页面写入登录态与数据缓存，再逐张导航
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
await send("Page.navigate", { url: BASE + "/" }, sessionId);
await sleep(2500);
await send("Runtime.evaluate", {
  expression: `localStorage.setItem("archive.auth", ${JSON.stringify(JSON.stringify(session))});
localStorage.setItem("archive.items.cache.v1", ${JSON.stringify(JSON.stringify(items))});
localStorage.setItem("archive.theme", "light"); "ok"`,
}, sessionId);

async function shoot(name, path, { w = 390, h = 844, dsf = 3, theme = "light", wait = 2600, after } = {}) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dsf, mobile: w < 700 }, sessionId);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] }, sessionId);
  await send("Page.navigate", { url: BASE + path }, sessionId);
  await sleep(wait);
  // 拍照前收拾一下：隐藏 mock 登录态刷新失败冒出的 toast，底部 dock 用实底避免纸感被透脏
  await send("Runtime.evaluate", {
    expression: `(() => {
      const s = document.createElement("style");
      s.textContent = ".toast{display:none!important}"
        + ".dock{background:var(--surface)!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}"
        + "*{scrollbar-width:none}::-webkit-scrollbar{display:none}";
      document.head.appendChild(s);
      return 1;
    })()`,
  }, sessionId);
  await sleep(300);
  await send("Runtime.evaluate", { expression: "document.fonts.ready.then(()=>1)" }, sessionId, true);
  if (after) { await send("Runtime.evaluate", { expression: after, awaitPromise: true }, sessionId); await sleep(700); }
  const shot = await send("Page.captureScreenshot", { format: "png", fromSurface: true }, sessionId);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(shot.data, "base64"));
  console.log("shot", name, `${w}x${h}@${dsf}`);
}

await shoot("m-library", "/?view=library&theme=light");
await shoot("m-detail", "/?view=detail&id=demo-1&theme=light");
await shoot("m-capture", "/?view=capture&theme=light");
await shoot("m-capture-filled", "/?view=capture&theme=light", {
  after: `(() => {
    const ta = document.querySelector("textarea");
    if (!ta) return 0;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(ta, "Figma 设计系统模板合集\\nhttps://pan.quark.cn/s/9f2c1a2b\\n提取码: 8k2m\\n\\n从别人的组件库反推命名规范，顺手存一份");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    return 1;
  })()`,
});
await shoot("d-library", "/?view=library&theme=light", { w: 1440, h: 900, dsf: 2 });
await shoot("d-detail", "/?view=library&id=demo-1&theme=light", { w: 1440, h: 900, dsf: 2 });
await shoot("d-dark", "/?view=library&id=demo-1&theme=dark", { w: 1440, h: 900, dsf: 2 });

ws.close();
chrome.kill();
process.exit(0);
