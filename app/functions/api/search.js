/**
 * /api/search —— 站外检索（联网开关的后端）
 *
 * 为什么放在 Pages Functions 而不是 hub Worker：
 *   workers.dev 在国内经常连不通，而 pages.dev 是通的。同域调用还能省掉 CORS。
 *   API key 也只放在服务端，不会像 VITE_ 那样被打进前端 JS。
 *
 * 检索按意图分路，不做硬过滤：
 *   - 软件包意图 → GitHub API（结构化：版本、star、平台资产），比搜网页准得多
 *   - 其余意图   → 通用 web 搜索，按 brave → ddg → bing-rss → jina 逐级降级
 *
 * 排序 = 服务商名次分 + 域名白名单加权 + 意图与结果类型匹配加权，
 * 下载站/聚合站直接丢弃 —— 这是和"浏览器搜出来"最本质的差别。
 */

/** 构建标记：每次改这个文件就 +1，用来在 ?debug=1 时确认线上跑的是哪一版 */
const BUILD = "s7";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/* ---------- 意图词表 ---------- */

/**
 * 分两档：明确的意图词给高分，泛词只给一点点。
 * 之前一视同仁的结果是「figma 组件库怎么搭」被判成软件包查询 ——
 * 因为软件名命中的分数压过了「怎么」。
 */
const LEX = {
  tutorial: {
    strong: ["怎么", "如何", "教程", "入门", "指南", "步骤", "搭建", "部署", "配置",
      "踩坑", "报错", "不生效", "无法", "闪退", "解决", "how to", "tutorial", "guide",
      "walkthrough", "setup", "fix"],
    weak: ["实践", "技巧", "流程", "方法", "原理"],
  },
  news: {
    strong: ["发布", "上线", "宣布", "融资", "新版本", "更新日志", "launch", "announce",
      "release notes", "changelog"],
    weak: ["传闻", "评测", "回顾", "动态", "review"],
  },
  resource: {
    strong: ["下载", "网盘", "提取码", "绿色版", "汉化", "破解", "download", "template",
      "mockup", "icon pack"],
    weak: ["素材", "模板", "字体", "图标", "预设", "合集", "免费", "插件包"],
  },
  package: {
    strong: ["软件", "客户端", "开源", "安装包", "release"],
    weak: ["工具", "插件", "安装", "版本", "升级", "替代", "app", "tool", "plugin", "cli"],
  },
};

/** 软件名词典：命中给软件包一个中等信号——只说明「在说这个软件」，不代表要下载 */
const APPS = [
  "obsidian", "notion", "figma", "sketch", "photoshop", "illustrator", "blender",
  "docker", "kubernetes", "nginx", "redis", "postgres", "mysql", "mongodb", "sqlite",
  "node", "deno", "bun", "python", "rust", "golang", "java", "swift", "kotlin",
  "vscode", "intellij", "webstorm", "cursor", "sublime", "neovim", "emacs", "zed",
  "raycast", "alfred", "utools", "everything", "listary", "powertoys", "warp",
  "arc", "chrome", "firefox", "safari", "edge", "telegram", "slack", "discord",
  "spotify", "vlc", "obs", "handbrake", "ffmpeg", "git", "github", "gitlab",
  "vercel", "netlify", "cloudflare", "supabase", "firebase",
  "openai", "chatgpt", "claude", "gemini", "ollama", "comfyui",
  "stable diffusion", "midjourney", "jupyter", "anaconda", "homebrew", "winget",
  "chocolatey", "iterm", "tmux", "vim", "postman", "insomnia", "dbeaver",
  "wireshark", "charles", "proxyman", "jenkins", "terraform", "ansible",
  "prometheus", "grafana", "elasticsearch", "kafka", "rabbitmq",
];

/* ---------- 域名权重 ---------- */

/** 命中就加分：官方源、文档站、技术社区排在聚合站前面 */
const BOOST = [
  [/^github\.com$/, 1.0],
  [/^(npmjs\.com|pypi\.org|crates\.io)$/, 0.9],
  [/^(docs?|developer|learn|developers)\./, 0.9],
  [/^(developer\.mozilla\.org|docs\.python\.org|nodejs\.org|go\.dev|rust-lang\.org)$/, 1.0],
  [/^(stackoverflow\.com|superuser\.com)$/, 0.8],
  [/^(sspai\.com|appinn\.com|ruanyifeng\.com|juejin\.cn|zhuanlan\.zhihu\.com)$/, 0.7],
  [/^(dev\.to|realpython\.com|digitalocean\.com|freecodecamp\.org|css-tricks\.com)$/, 0.7],
  [/^(news\.ycombinator\.com|arstechnica\.com|theverge\.com|techcrunch\.com|wired\.com)$/, 0.6],
  [/^(qbitai\.com|jiqizhixin\.com|36kr\.com|ithome\.com|ifanr\.com)$/, 0.6],
  [/^(producthunt\.com|alternativeto\.net|archive\.org|unsplash\.com|pexels\.com|fonts\.google\.com)$/, 0.7],
];

/**
 * 直接丢弃：中文下载站生态基本靠导流和捆绑安装赚钱，
 * 不排掉的话结果和搜索引擎第一页没有区别。
 */
const BLOCK = [
  /onlinedown/, /pc6\.com/, /cr173/, /ddooo/, /duote/, /xiazaiba/, /9553/,
  /downxia/, /greenxf/, /3dmgame/, /huajun/, /downza/, /32r\.com/, /xiayx/,
  /puresys/, /dangaoniu/, /win7sky/, /jb51\.net\/(soft|down)/, /zhidao\.baidu\.com/,
  /wenku\.baidu\.com/, /docin\.com/, /doc88\.com/,
];

/* ---------- 意图打分 ---------- */

function scoreIntent(q) {
  const low = q.toLowerCase();
  const s = { tutorial: 0, news: 0, resource: 0, package: 0 };

  for (const [cat, lex] of Object.entries(LEX)) {
    if (lex.strong.some((w) => low.includes(w))) s[cat] += 0.4;
    if (lex.weak.some((w) => low.includes(w))) s[cat] += 0.15;
  }

  const app = APPS.find((a) => low.includes(a));
  if (app) s.package += 0.3;

  // 代码标识符 / API 名：多半是在查用法或排障
  if (/[a-z][A-Z]|[a-z]+_[a-z]+|::|->|\(\)/.test(q)) {
    s.tutorial += 0.3;
    s.package += 0.2;
  }
  // 错误信息
  if (/error|exception|traceback|failed|cannot|undefined|\b0x[0-9a-f]+\b|报错|失败|崩溃|闪退/i.test(q)) {
    s.tutorial += 0.4;
  }
  // 全大写短标识符（ECONNREFUSED / ENOENT / ETIMEDOUT）：这些是错误码，几乎只在排障语境出现
  if (/\b[A-Z][A-Z0-9_]{3,}\b/.test(q)) s.tutorial += 0.4;
  // 版本号
  if (/\bv?\d+(\.\d+){1,3}\b/i.test(q)) s.package += 0.3;
  // 文件后缀
  if (/\.(exe|dmg|apk|zip|rar|7z|pdf|epub|ttf|otf|psd|fig|sketch)\b/i.test(q)) {
    s.resource += 0.45;
    s.package += 0.2;
  }
  // 裸域名
  if (/\b[a-z0-9-]+\.(com|cn|io|dev|net|org|app)\b/i.test(q)) {
    s.resource += 0.15;
    s.package += 0.15;
  }

  const raw = { ...s };
  const max = Math.max(s.tutorial, s.news, s.resource, s.package, 0.001);
  const out = {};
  for (const k of Object.keys(s)) out[k] = Math.round((s[k] / max) * 100) / 100;
  // raw 给内部判断用：归一化会把最高分抬成 1.0，分不出「0.4 的弱信号」和「0.4 的强信号」
  return { scores: out, raw, app: app ?? null };
}

/** 主意图用原始分判断，避免归一化把弱信号抬成主导 */
function dominant(raw) {
  let best = "general";
  let top = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (v > top) {
      top = v;
      best = k;
    }
  }
  return { kind: best, score: Math.round(top * 100) / 100 };
}

/**
 * 查询改写。
 * 原则：只在意图明确（≥0.6）且原词里没有对应信号时才补词，
 * 否则会把用户的精确查询稀释成模糊查询。
 */
function rewrite(q, raw) {
  const d = dominant(raw);
  if (d.score < 0.6) return q;
  if (d.kind === "tutorial" && !/教程|指南|怎么|如何|tutorial|guide|docs/i.test(q)) return `${q} 教程`;
  if (d.kind === "news" && !/20\d\d/.test(q)) return `${q} ${new Date().getFullYear()}`;
  if (d.kind === "resource" && !/下载|download/i.test(q)) return `${q} 下载`;
  return q;
}

/* ---------- 工具 ---------- */

const strip = (s) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** 去掉跟踪参数，避免同一个页面在结果里出现两遍 */
function cleanUrl(u) {
  try {
    const url = new URL(u);
    for (const k of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|spm|ref|from|share_)/i.test(k)) url.searchParams.delete(k);
    }
    url.hash = "";
    return url.toString();
  } catch {
    return u;
  }
}

/** 是不是这个软件的官网：figma → figma.com / figma.io / figma.app / obsidian.md 都算 */
function isOfficial(host, app) {
  if (!app || app.includes(" ")) return false;
  return new RegExp(`^${app}\\.(com|io|dev|app|org|net|cn|co|md|xyz|so)$`).test(host);
}

/** 结果类型：按域名判断比按标题猜准得多 */
function kindOf(host, app) {
  if (isOfficial(host, app)) return "软件包";
  if (/^(github\.com|gitlab\.com|npmjs\.com|pypi\.org|crates\.io|producthunt\.com|alternativeto\.net)$/.test(host)) return "软件包";
  if (/^(docs?|developer|learn|developers)\./.test(host) || /^(stackoverflow\.com|superuser\.com|dev\.to|realpython\.com|digitalocean\.com|freecodecamp\.org|css-tricks\.com|ruanyifeng\.com|juejin\.cn|zhuanlan\.zhihu\.com)$/.test(host)) return "教程";
  if (/^(news\.ycombinator\.com|arstechnica\.com|theverge\.com|techcrunch\.com|wired\.com|qbitai\.com|jiqizhixin\.com|36kr\.com|ithome\.com|ifanr\.com)$/.test(host)) return "资讯";
  if (/^(unsplash\.com|pexels\.com|fonts\.google\.com|archive\.org)$/.test(host)) return "资源";
  return "综合杂项";
}

const INTENT_OF_KIND = { 软件包: "package", 教程: "tutorial", 资讯: "news", 资源: "resource" };

/**
 * 字面一致性校验 —— 这一层专治"搜索引擎跑偏"。
 *
 * 实测：「ECONNREFUSED 3000 docker」被 Bing 本地化后返回了一堆南极洲日出时间表。
 * 做法是把查询里的英文词/数字抽出来，看结果里到底命中了几个：
 * 一个都没命中，说明这条结果和查询根本不是一回事，重罚到后面去。
 */
const STOP = new Set(["the", "and", "for", "how", "what", "why", "with", "from", "you", "not", "can", "does"]);

/** 中文停用词：去掉之后剩下的才是真正要匹配的内容 */
const ZH_STOP = /最近|有什么|什么|怎么|如何|哪个|哪些|推荐|一下|可以|应该|想要|请问|帮我|有没有|是不是|的|了|吗|呢|啊|呀|吧/g;

function emptyBigrams(s) {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/**
 * 抽「必须对上」的关键词：英文词 / 数字 / 中文实词的二字片段。
 * 中文没有分词，用二字片段近似 —— 「新工具」→ 新工/工具，命中任一就算对上这个词。
 * 不这么做的话，「最近有什么 AI 新工具」会通过校验（因为结果里确实有「最近」两个字），
 * 于是一首歌的百科页也能排进结果。
 */
function literalTokens(q) {
  const ascii = (q.match(/[A-Za-z][A-Za-z0-9_.\-:#]*|\d+(?:\.\d+)+|\b\d{3,}\b/g) ?? [])
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 3 && !STOP.has(t));

  const zhWords = q
    .replace(ZH_STOP, " ")
    .split(/[\s,，。？?！!、\/|（）()「」【】]+/)
    .filter((w) => /[\u4e00-\u9fa5]/.test(w) && w.length >= 2);

  const zh = [];
  for (const w of zhWords) {
    if (w.length === 2) zh.push(w);
    else zh.push(...emptyBigrams(w).slice(0, 4));
  }

  return { ascii: [...new Set(ascii)], zh: [...new Set(zh)] };
}

/** 返回 0~1：英文词按命中比例，中文片段命中任一即算这个词对上 */
const hasTokens = (t) => Boolean(t?.ascii?.length || t?.zh?.length);

function literalFit(item, toks) {
  const hay = `${item.title} ${item.snippet} ${item.url}`.toLowerCase();
  const parts = [];
  if (toks.ascii?.length) {
    parts.push(toks.ascii.filter((t) => hay.includes(t)).length / toks.ascii.length);
  }
  if (toks.zh?.length) {
    // 二字片段之间高度相关，用「命中了多少种片段」而不是严格比例
    const hit = toks.zh.filter((t) => hay.includes(t)).length;
    parts.push(Math.min(1, hit / Math.max(1, Math.ceil(toks.zh.length * 0.34))) );
  }
  if (!parts.length) return 1;
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}

function scoreResult(item, rank, scores, app, toks) {
  let s = 1 / (rank + 2); // 服务商名次分，越靠前越高
  for (const [re, bonus] of BOOST) if (re.test(item.domain)) { s += bonus; break; }
  if (isOfficial(item.domain, app)) s += 0.8; // 命中软件官网，直接往前提

  const fit = literalFit(item, toks);
  if (fit === 0) s *= 0.2; // 一个关键词都没对上，基本是跑偏的结果
  else s *= 0.7 + 0.6 * fit;

  if (scores[item.intent] != null) s += scores[item.intent] * 0.45;
  return s;
}

/* ---------- 通用 web 搜索：四级降级 ---------- */

/** DDG 的 html 端点，免 key、结构稳定，够用 */
function parseDDG(html) {
  const anchors = [
    ...html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g),
  ];
  const snippets = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)];
  const out = [];
  anchors.forEach((m, i) => {
    let href = m[1];
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) href = decodeURIComponent(uddg[1]);
    if (href.startsWith("//")) href = `https:${href}`;
    if (!/^https?:\/\//i.test(href)) return;
    out.push({ title: strip(m[2]), url: href, snippet: strip(snippets[i]?.[1] ?? "").slice(0, 220) });
  });
  return out;
}

async function viaDDG(q) {
  const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=cn-zh`, {
    headers: { "user-agent": UA, accept: "text/html", "accept-language": "zh-CN,zh;q=0.9" },
    signal: AbortSignal.timeout(3000),
  });
  if (!r.ok || r.status === 202) throw new Error(`ddg ${r.status}`);
  const html = await r.text();
  const items = parseDDG(html);
  if (!items.length) throw new Error("ddg empty");
  return items;
}

/**
 * Bing 的 RSS 输出：免 key、结构稳定、反爬比网页版弱得多。
 * 这是没有 Brave key 时最可靠的一路。
 */
function parseRss(xml) {
  const out = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const title = strip(b.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
    const link = strip(b.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
    const desc = strip(b.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "");
    if (!title || !/^https?:\/\//i.test(link)) continue;
    out.push({ title, url: link, snippet: desc.slice(0, 220) });
  }
  return out;
}

async function viaBingRss(q) {
  // 纯英文 / 报错码还硬塞 zh-cn，Bing 会把它当成中文查询去做本地化匹配，
  // 实测「ECONNREFUSED 3000 docker」返回了一堆中文日出时间表。
  const zh = /[\u4e00-\u9fa5]/.test(q);
  const locale = zh ? "&setlang=zh-cn&mkt=zh-CN" : "&setlang=en&mkt=en-US";
  const r = await fetch(
    `https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss&count=20${locale}`,
    {
      headers: {
        "user-agent": UA,
        accept: "application/rss+xml,text/xml,*/*",
        "accept-language": zh ? "zh-CN,zh;q=0.9" : "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(7000),
    },
  );
  if (!r.ok) throw new Error(`bing ${r.status}`);
  const items = parseRss(await r.text());
  if (!items.length) throw new Error("bing empty");
  return items;
}

/** Jina Reader 兜底：它替我们出网，能绕过一部分出口限制 */
async function viaJina(q) {
  const target = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
  const r = await fetch(`https://r.jina.ai/${target}`, {
    headers: { accept: "text/html", "x-return-format": "html", "user-agent": UA },
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw new Error(`jina ${r.status}`);
  const html = await r.text();
  const items = parseDDG(html);
  if (!items.length) throw new Error("jina empty");
  return items;
}

async function viaBrave(q, key) {
  const r = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=12&safesearch=moderate`,
    {
      headers: { accept: "application/json", "x-subscription-token": key },
      signal: AbortSignal.timeout(7000),
    },
  );
  if (!r.ok) throw new Error(`brave ${r.status}`);
  const data = await r.json();
  return (data.web?.results ?? []).map((x) => ({
    title: strip(x.title),
    url: x.url,
    snippet: strip(x.description ?? "").slice(0, 220),
  }));
}

/**
 * 依次尝试，第一个「真的对得上」的就用。
 *
 * 光看有没有结果不够：Bing 对 `ECONNREFUSED 3000 docker` 这种查询会正常返回十条，
 * 但全是某家报纸的广告页。所以有字面 token 时还要verify命中率，全 0 就当这路失败。
 */
async function webSearch(q, env, trace, toks = { ascii: [], zh: [] }) {
  const chain = [];
  if (env.BRAVE_KEY) chain.push(["brave", () => viaBrave(q, env.BRAVE_KEY)]);
  chain.push(["bing", () => viaBingRss(q)]);
  // 不再直接打 DDG：从 Cloudflare 出口出来它 100% 回 202 挑战页或超时，
  // 每次白等三秒。只在 Bing 抛异常时才通过 Jina 绕一下（换条出口线路）。
  chain.push(["jina", () => viaJina(q)]);

  for (const [name, run] of chain) {
    const t0 = Date.now();
    try {
      const items = await run();
      if (!items.length) {
        trace.push(`${name}: empty (${Date.now() - t0}ms)`);
        continue;
      }
      if (hasTokens(toks)) {
        const good = items.filter((x) => literalFit(x, toks) > 0).length;
        if (good === 0) {
          // 有结果但一条都没对上关键词，等于没结果
          trace.push(`${name}: off-topic ${items.length} (${Date.now() - t0}ms)`);
          continue;
        }
        trace.push(`${name}: ${items.length} fit=${good} (${Date.now() - t0}ms)`);
        return { via: name, items };
      }
      trace.push(`${name}: ${items.length} (${Date.now() - t0}ms)`);
      return { via: name, items };
    } catch (e) {
      trace.push(`${name}: ${e?.message ?? e} (${Date.now() - t0}ms)`);
    }
  }
  return { via: "none", items: [] };
}

/* ---------- 排障专用：Stack Overflow / GitHub Issues ---------- */

/**
 * 报错码、异常名这类查询，通用搜索引擎经常完全跑偏（实测返回过南极洲日出时间表）。
 * Stack Overflow 和 GitHub Issues 是原生的「字面 + 结构化」，对这类查询质量高得多。
 * 两个都是免 key，配额一般够个人用；任何一个失败都不影响主流程。
 */
/**
 * 排障通路只在「真的像在排障」时才启用。
 * 普通教程查询（「obsidian 插件怎么写」）走 GitHub Issues 会捞出一堆无关 issue，
 * 因为 issue 搜索对中文长句几乎不可用 —— 所以宁可不跑。
 *
 * 注意：大写错误码那条**不能**加 i 标志。加了以后 [A-Z] 也匹配小写字母，
 * 任何英文单词都会被当成错误码（这个坑踩过一次，全部查询都触发了排障通路）。
 */
const ERROR_CODE = /\b[A-Z][A-Z0-9_]{3,}\b/;
const ERROR_WORDS = /error|exception|traceback|failed|cannot|undefined|0x[0-9a-f]{4,}|报错|崩溃|闪退|不生效|无法启动/i;
const isErrorQuery = (q) => ERROR_CODE.test(q) || ERROR_WORDS.test(q);

/** 去掉疑问词再拿去搜 issue —— 「obsidian 插件怎么写」→「obsidian 插件」 */
function keywords(q) {
  return q
    .replace(/怎么|如何|为什么|什么|哪个|哪些|是不是|可以|应该|需要|请问|帮我|一下|的|了|吗|呢|啊|呀/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** SE 免 key 是共享出口 IP 配额（实测经常直接 400 too many requests），限流后十分钟内不再试 */
let soBlockedUntil = 0;

async function fromStackExchange(q, env) {
  if (Date.now() < soBlockedUntil) throw new Error("so: throttled, skip");
  const key = env.STACKEXCHANGE_KEY ? `&key=${env.STACKEXCHANGE_KEY}` : "";
  const r = await fetch(
    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(q)}&site=stackoverflow&pagesize=3${key}`,
    { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(5000) },
  );
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    // 400 多半是共享出口 IP 把免 key 配额打满了（throttle_violation），带出来便于排查
    if (/too many|throttle|quota/i.test(body)) soBlockedUntil = Date.now() + 10 * 60 * 1000;
    throw new Error(`so ${r.status} ${body.slice(0, 60)}`);
  }
  const data = await r.json();
  return (data.items ?? []).slice(0, 3).map((x) => ({
    title: x.title,
    url: x.link,
    snippet: `${(x.tags ?? []).slice(0, 4).map((t) => `#${t}`).join(" ")} · 赞同 ${x.score}${x.is_answered ? " · 已有采纳答案" : ""}`,
    domain: "stackoverflow.com",
    kind: "教程",
    meta: { votes: x.score, answered: x.is_answered },
  }));
}

async function fromGitHubIssues(q, env) {
  const r = await fetch(
    `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=relevance&per_page=3`,
    { headers: ghHeaders(env), signal: AbortSignal.timeout(5000) },
  );
  if (!r.ok) throw new Error(`ghi ${r.status}`);
  const data = await r.json();
  return (data.items ?? []).slice(0, 3).map((x) => ({
    title: x.title,
    url: x.html_url,
    snippet: strip(x.body ?? "").slice(0, 180),
    domain: "github.com",
    kind: "教程",
    meta: { state: x.state, comments: x.comments },
  }));
}

/* ---------- GitHub（软件包意图专用） ---------- */

const ghHeaders = (env) => ({
  accept: "application/vnd.github+json",
  "user-agent": UA,
  ...(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
});

/** 从 release 资产名判断支持哪些平台，比读 README 可靠 */
function platformsOf(assets) {
  const out = new Set();
  for (const a of assets ?? []) {
    const n = (a.name ?? "").toLowerCase();
    if (/\.(exe|msi)$/.test(n)) out.add("Windows");
    else if (/\.dmg$/.test(n)) out.add("macOS");
    else if (/\.(appimage|deb|rpm)$/.test(n)) out.add("Linux");
    else if (/\.apk$/.test(n)) out.add("Android");
    else if (/\.ipa$/.test(n)) out.add("iOS");
  }
  return [...out];
}

async function fromGitHub(q, env, trace) {
  const r = await fetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(`${q} in:name,description`)}&sort=stars&order=desc&per_page=3`,
    { headers: ghHeaders(env), signal: AbortSignal.timeout(7000) },
  );
  if (!r.ok) {
    trace.push(`github: ${r.status}`);
    throw new Error(`gh ${r.status}`);
  }
  const data = await r.json();
  const repos = (data.items ?? []).filter((x) => x.stargazers_count >= 20).slice(0, 3);
  trace.push(`github: ${repos.length}`);

  // 只给第一名补一次 release：多一次请求换「最新版本 + 平台」这张卡很划算
  let latest = null;
  if (repos[0]) {
    try {
      const rr = await fetch(`https://api.github.com/repos/${repos[0].full_name}/releases/latest`, {
        headers: ghHeaders(env),
        signal: AbortSignal.timeout(4000),
      });
      if (rr.ok) {
        const rel = await rr.json();
        latest = {
          version: rel.tag_name ?? "",
          publishedAt: rel.published_at ?? null,
          platforms: platformsOf(rel.assets),
          url: rel.html_url ?? "",
        };
      }
    } catch {
      /* release 拿不到不影响主结果 */
    }
  }

  return repos.map((x, i) => ({
    title: x.full_name,
    url: x.html_url,
    snippet: strip(x.description ?? "") || `${x.language ?? ""} 项目 · ${x.stargazers_count} 星`,
    domain: "github.com",
    repo: {
      stars: x.stargazers_count,
      language: x.language,
      pushedAt: x.pushed_at,
      latest: i === 0 ? latest : null,
    },
  }));
}

/* ---------- 主流程 ---------- */

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      ...extraHeaders,
    },
  });
}

export async function onRequestGet({ request, env }) {
  const started = Date.now();
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const debug = url.searchParams.get("debug") === "1";

  if (q.length < 2) return json({ ok: false, error: "查询太短" }, 400);

  // 24 小时边缘缓存：同一个词不重复打服务商，省额度也省延迟
  const cache = caches.default;
  const cacheKey = new Request(`https://search-cache.internal/?q=${encodeURIComponent(q)}`);
  if (!debug) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const body = await cached.json();
      return json({ ...body, cached: true }, 200, { "x-cache": "HIT" });
    }
  }

  const { scores, raw, app } = scoreIntent(q);
  const d = dominant(raw);
  const rewritten = rewrite(q, raw);
  const trace = [];
  const toks = literalTokens(q);

  // GitHub 只在软件包真正主导时才跑，避免无关仓库污染教程类查询
  const wantGitHub = d.kind === "package" && d.score >= 0.5;
  // 教程 / 报错类额外补两条排障通路：通用搜索对报错查询最不可靠
  const wantTroubleshoot = isErrorQuery(q);
  const kw = keywords(q) || q;

  const [ghSettled, soSettled, ghiSettled, web] = await Promise.all([
    wantGitHub ? fromGitHub(app ?? q, env, trace).catch(() => []) : Promise.resolve([]),
    // 没有 STACKEXCHANGE_KEY 时不打 SO：免 key 走共享出口 IP，实测基本必被限流，
    // 白等好几秒。排障交给 GitHub Issues 已经够用。
    wantTroubleshoot && env.STACKEXCHANGE_KEY
      ? fromStackExchange(kw, env).catch((e) => {
          trace.push(`so: ${e?.message ?? e}`);
          return [];
        })
      : Promise.resolve([]),
    wantTroubleshoot
      ? fromGitHubIssues(kw, env).catch((e) => {
          trace.push(`ghi: ${e?.message ?? e}`);
          return [];
        })
      : Promise.resolve([]),
    webSearch(rewritten, env, trace, toks),
  ]);

  const ghItems = Array.isArray(ghSettled) ? ghSettled : [];
  const soItems = Array.isArray(soSettled) ? soSettled : [];
  const ghiItems = Array.isArray(ghiSettled) ? ghiSettled : [];

  // 归一化 + 去重 + 打分
  const seen = new Set();
  const merged = [];

  const push = (r, rank, isRepo = false) => {
    const cleaned = cleanUrl(r.url);
    if (seen.has(cleaned)) return;
    seen.add(cleaned);

    const domain = r.domain ?? hostOf(cleaned);
    if (!isRepo && BLOCK.some((re) => re.test(domain) || re.test(cleaned))) return;

    const kind = r.kind ?? (isRepo ? "软件包" : kindOf(domain, app));
    const item = {
      title: r.title,
      url: cleaned,
      domain,
      snippet: r.snippet,
      kind,
      intent: INTENT_OF_KIND[kind] ?? "general",
      repo: r.repo ?? null,
      meta: r.meta ?? null,
    };
    let s = scoreResult(item, rank, scores, app, toks);
    // GitHub 仓库这一路按软件包意图强弱整体缩放：教程查询里它不该抢前排
    if (isRepo) s *= 0.55 + 0.45 * scores.package;
    item.score = Math.round(s * 1000) / 1000;
    item.match = Math.round(literalFit(item, toks) * 100) / 100;
    merged.push(item);
  };

  ghItems.forEach((x, i) => push(x, i, true));
  // 排障结果排在最前：它们是逐字匹配查出来的，比通用搜索可信
  soItems.forEach((x, i) => push(x, i));
  ghiItems.forEach((x, i) => push(x, i));
  (web.items ?? []).forEach((x, i) => push(x, i + ghItems.length + soItems.length + ghiItems.length));

  merged.sort((a, b) => b.score - a.score);

  // 同一个域名最多两条：实测「figma 教程」会把 figma.com 的五个页面全捞上来，
  // 十条结果里五条是同一家的首页/登录页/定价页，等于没给选择
  const perDomain = new Map();
  const picked = [];
  for (const it of merged) {
    const n = perDomain.get(it.domain) ?? 0;
    if (n >= 2) continue;
    perDomain.set(it.domain, n + 1);
    picked.push(it);
  }

  const results = picked.slice(0, 10).map(({ intent, ...rest }) => rest);

  const body = {
    ok: true,
    build: BUILD,
    q,
    rewritten,
    intent: scores,
    dominant: d.kind,
    app,
    via: web.via,
    took: Date.now() - started,
    results,
  };
  if (debug) body.trace = trace;

  const resp = json(body, 200, { "cache-control": "public, max-age=86400", "x-cache": "MISS" });
  try {
    await cache.put(cacheKey, resp.clone());
  } catch {
    /* 缓存失败不影响返回 */
  }
  return resp;
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-allow-headers": "content-type",
    },
  });
}
