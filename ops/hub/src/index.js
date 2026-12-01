/**
 * archive-hub：一个 Cloudflare Worker 干两件事
 *
 * 1) 保活 —— Supabase 免费版「连续 7 天无请求」会暂停项目，
 *    这里定时跑一轮，等于稳定的外部心跳。
 * 2) 抓热点 —— IT之家、极客公园、量子位、少数派四个中文源，归一化后写进 Supabase，
 *    前端像读普通表一样读，不直接访问 workers.dev（国内不稳定）。
 *
 *    原来用的是 36氪，但它的 RSS 从 Cloudflare 出口拿不到：www 域返回 HTML 防护页、
 *    裸域 403、走 Jina 又吃 429。同环境实测量子位 / 极客公园 / 爱范儿 / 钛媒体都正常，
 *    所以换成量子位（AI 垂类）+ 极客公园（互联网产品），两者视角不重叠。
 *
 * 每次执行结果还会写一条到 hub_runs，用来在看不到实时日志时排查问题
 * （workers.dev 在国内连不通，wrangler tail 也用不了）。
 *
 * 部署见 README.md。
 */

const UA = "ArchiveHub/1.0 (+personal archive)";

/** 备份那条 cron：UTC 周日 15:07 = 北京时间周日 23:07（与抓取的偶数小时错开） */
const BACKUP_CRON = "7 15 * * SUN";

/* 导出给本地自测用（node test.mjs） */
export {
  fromSspai,
  from36kr,
  fromIthome,
  fromQbitai,
  fromGeekpark,
  normalize,
  guessCategory,
};

/** 纯资讯栏目，收藏价值低，直接跳过 */
const SKIP_TITLE = [
  /^派早报/,
  /^社区速递/,
  /^早报[:：]/,
  /^晚报[:：]/,
  /^本周看什么/,
  /^今日播报/,
  /^8点1氪/, // 36氪 每日资讯合集
  /^氪星晚报/,
];

/**
 * 分类靠关键词猜，会猜错 —— 点「收藏」进新建页时用户可以改。
 * 顺序有讲究：越具体的规则越靠前，设计灵感优先于软件包。
 */
const CAT_RULES = [
  { cat: "设计灵感", re: /(设计|figma|icon|图标|字体|配色|排版|插画|\bui\b|\bux\b|视觉|动效|原型|海报|外观|壁纸)/i },
  { cat: "资源", re: /(优惠|折扣|黑五|下载|合集|资源|模板|素材|清单|书单|推荐|值得买|限免|免费|降价|促销)/ },
  { cat: "软件包", re: /(开源|github|工具|插件|脚本|客户端|软件|应用|\bapp\b|系统|固件|更新|版本|ios|android|安卓|鸿蒙|windows|macos|浏览器|芯片)/i },
  { cat: "技能知识", re: /(教程|指南|工作流|原理|实践|笔记|方法|技巧|如何|入门|复盘|学习|经验|为什么|解读|分析)/ },
];

function guessCategory(title) {
  for (const r of CAT_RULES) if (r.re.test(title)) return r.cat;
  return "技能知识";
}

function decode(s) {
  return (
    s
      // 必须先 trim：极客公园的标题长这样 `<title>\n  <![CDATA[...]]>\n</title>`，
      // CDATA 不在开头，下面那条 ^<!\[CDATA\[ 就匹配不上，
      // 紧接着 <[^>]+> 会把整块 CDATA（连同里面的正文）当成标签删掉，标题变空字符串。
      .trim()
      .replace(/^<!\[CDATA\[/, "")
      .replace(/\]\]>$/, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .trim()
  );
}

function blocks(xml, tag) {
  const out = [];
  const re = new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, "g");
  const m = xml.match(re);
  if (m) out.push(...m);
  return out;
}

function pick(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? decode(m[1]) : "";
}

/**
 * RSS 里的时间格式各家不一样：
 * - IT之家：RFC 822（Mon, 30 Nov 2026 04:05:11 GMT），new Date 直接认
 * - 36氪：2026-11-30 10:37:49  +0800，带双空格、时区没冒号，需要先修成 ISO
 */
function parseDate(raw) {
  if (!raw) return null;
  const s = raw.trim();
  const iso = s.replace(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*(Z|[+-]\d{2}:?\d{2})?$/,
    (_, d, t, off = "+00:00") => `${d}T${t}${off.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")}`,
  );
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** 标准 RSS 2.0 或 Atom（36氪 / IT之家 都是 RSS 2.0 结构），一个解析器通吃 */
function parseRss(xml, source, prefix, cap) {
  // 先确认拿到的是 XML 而不是防护页。
  // 之前少了这一步：从 Cloudflare 出口请求 36氪 拿到一张 HTML 落地页，
  // 状态码 200、解析结果 0 条、也不抛异常，于是 hub_runs 里连续三次
  // 「36kr: 0, errors: []」，完全看不出是抓取失败了。
  if (!/<(rss|feed|channel)[\s>]/i.test(xml.slice(0, 600))) {
    const head = xml.slice(0, 80).replace(/\s+/g, " ");
    throw new Error(`${source}: not xml (${head})`);
  }
  return blocks(xml, "item")
    .slice(0, cap)
    .map((b, i) => {
      const title = pick(b, "title");
      const url = pick(b, "link");
      const at = parseDate(pick(b, "pubDate"));
      const key = url.match(/\/(\d{5,})/)?.[1] ?? String(i);
      return { id: `${prefix}:${key}`, title, url, source, at };
    })
    .filter((x) => x.title && x.url);
}

/** 少数派：RSS 最稳，10 条中文，含时间 */
async function fromSspai() {
  const res = await fetch("https://sspai.com/feed", {
    headers: { "user-agent": UA, accept: "application/rss+xml,text/xml,*/*" },
  });
  if (!res.ok) throw new Error(`sspai ${res.status}`);
  const xml = await res.text();
  return blocks(xml, "item")
    .map((b, i) => {
      const title = pick(b, "title");
      const url = pick(b, "link");
      const date = pick(b, "pubDate");
      const at = date ? new Date(date) : null;
      const key = url.match(/post\/(\d+)/)?.[1] ?? String(i);
      return { id: `sspai:${key}`, title, url, source: "少数派", at };
    })
    .filter((x) => x.title && x.url);
}

/**
 * 36氪：RSS 30 条，商业 / 融资 / 产业视角。
 * 注意必须带 www —— 裸域 36kr.com/feed 返回的是一张 HTML 落地页，不是 XML。
 *
 * 从 Cloudflare 出口请求偶尔会吃到防护页（200 + HTML），所以这里三路兜底：
 * 两个域名各试一次，都不行再走 Jina 换一条出口线路。
 */
async function from36kr() {
  const errors = [];
  for (const url of ["https://www.36kr.com/feed", "https://36kr.com/feed"]) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "application/rss+xml,text/xml,*/*" },
      });
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      const items = parseRss(await res.text(), "36氪", "kr", 30);
      if (items.length) return items;
      throw new Error(`${url} 0 items`);
    } catch (e) {
      errors.push(e?.message ?? String(e));
    }
  }

  try {
    const res = await fetch("https://r.jina.ai/https://www.36kr.com/feed", {
      headers: { accept: "text/xml,text/plain,*/*", "x-return-format": "text", "user-agent": UA },
    });
    if (!res.ok) throw new Error(`jina ${res.status}`);
    const items = parseRss(await res.text(), "36氪", "kr", 30);
    if (items.length) return items;
    errors.push("jina 0 items");
  } catch (e) {
    errors.push(`jina ${e?.message ?? e}`);
  }

  throw new Error(errors.join(" | ").slice(0, 200));
}

/** IT之家：RSS 60 条（取前 30），硬件 / 新品 / 科技新闻密度最高 */
async function fromIthome() {
  const res = await fetch("https://www.ithome.com/rss/", {
    headers: { "user-agent": UA, accept: "application/rss+xml,text/xml,*/*" },
  });
  if (!res.ok) throw new Error(`ithome ${res.status}`);
  return parseRss(await res.text(), "IT之家", "ith", 30);
}

/**
 * 量子位：AI 垂类，只有 10 条，但条条都在主题上。
 *
 * 换掉 36氪 的原因：36氪 从 Cloudflare 出口拿不到 RSS ——
 * www 域返回一张 HTML 防护页、裸域 403、走 Jina 又吃 429。
 * 实测同环境下量子位 / 极客公园 / 爱范儿 / 钛媒体都正常，只有 36氪 被拦。
 */
async function fromQbitai() {
  const res = await fetch("https://www.qbitai.com/feed", {
    headers: { "user-agent": UA, accept: "application/rss+xml,text/xml,*/*" },
  });
  if (!res.ok) throw new Error(`qbitai ${res.status}`);
  return parseRss(await res.text(), "量子位", "qbit", 30);
}

/** 极客公园：RSS 30 条，互联网产品与科技评论视角，补 36氪 走后的商业面向 */
async function fromGeekpark() {
  const res = await fetch("https://www.geekpark.net/rss", {
    headers: { "user-agent": UA, accept: "application/rss+xml,text/xml,*/*" },
  });
  if (!res.ok) throw new Error(`geekpark ${res.status}`);
  return parseRss(await res.text(), "极客公园", "gp", 30);
}

function normalize(list) {
  const seen = new Set();
  return list
    .filter((x) => x.title && x.url && !SKIP_TITLE.some((re) => re.test(x.title)))
    .filter((x) => (seen.has(x.url) ? false : (seen.add(x.url), true)))
    .map((x) => ({
      id: x.id,
      title: x.title.slice(0, 160),
      url: x.url,
      source: x.source,
      category: guessCategory(x.title),
      published_at: x.at && !Number.isNaN(x.at.getTime()) ? x.at.toISOString() : null,
    }));
}

function sbHeaders(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
    ...extra,
  };
}

async function upsert(env, rows) {
  if (!rows.length) return 0;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/hot_items?on_conflict=id`, {
    method: "POST",
    headers: sbHeaders(env, {
      "content-type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    }),
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`upsert ${res.status} ${(await res.text()).slice(0, 200)}`);
  return rows.length;
}

/** 只留最近 7 天，避免这张表越滚越大 */
async function prune(env) {
  const cutoff = new Date(Date.now() - 7 * 864e5).toISOString();
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/hot_items?fetched_at=lt.${cutoff}`, {
    method: "DELETE",
    headers: sbHeaders(env, { Prefer: "return=minimal" }),
  });
  return res.ok;
}

/** 运行日志留 30 天，够回溯，也不至于无限增长（一天 12 条） */
async function pruneRuns(env) {
  const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/hub_runs?at=lt.${cutoff}`, {
    method: "DELETE",
    headers: sbHeaders(env, { Prefer: "return=minimal" }),
  });
  return res.ok;
}

/* ===== 每周备份 =====
 * 单独一条 cron：北京时间每周日 23:07（UTC 周日 15:07）。
 * 把 items 全表导出成一份 JSON 存进 R2，滚动保留 12 份。
 * 目的只有一个：万一 Supabase 项目被暂停、误删、或者自己手滑删库，
 * 手里还有一份能导入回去的原始数据。
 *
 * 注意：service_role 默认对 items 没有表级授权，会 403。
 * 需要先执行：grant select on public.items to service_role;
 */

/** 分页取全表（PostgREST 单次上限 1000 行，超过要按 Range 翻页） */
async function fetchAllItems(env) {
  const page = 1000;
  const out = [];
  for (let from = 0; from < 20000; from += page) {
    const res = await fetch(
      `${env.SUPABASE_URL}/rest/v1/items?select=*&order=created_at.asc`,
      { headers: sbHeaders(env, { Range: `${from}-${from + page - 1}` }) },
    );
    if (!res.ok) throw new Error(`items ${res.status} ${(await res.text()).slice(0, 160)}`);
    const rows = await res.json();
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

const BACKUP_PREFIX = "items/";
const BACKUP_KEEP = 12;

async function backupToR2(env) {
  const started = Date.now();
  try {
    if (!env.BACKUP) throw new Error("缺少 R2 binding：BACKUP");

    const items = await fetchAllItems(env);
    const day = new Date().toISOString().slice(0, 10);
    const key = `${BACKUP_PREFIX}${day}.json`;
    const body = JSON.stringify({ exportedAt: new Date().toISOString(), count: items.length, items });

    await env.BACKUP.put(key, body, {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
    });

    // 只留最近 12 份（key 是日期，字典序即时间序）
    const list = await env.BACKUP.list({ prefix: BACKUP_PREFIX });
    const keys = list.objects.map((o) => o.key).sort();
    const expired = keys.slice(0, Math.max(0, keys.length - BACKUP_KEEP));
    for (const k of expired) await env.BACKUP.delete(k);

    const result = {
      errors: [],
      saved: items.length,
      sources: { backup: items.length, expired: expired.length },
      ms: Date.now() - started,
    };
    await logRun(env, result).catch(() => {});
    return { key, count: items.length, expired: expired.length, bytes: body.length };
  } catch (e) {
    // 失败也必须落一条日志：workers.dev 国内连不通、wrangler tail 也用不了，
    // hub_runs 是唯一能在网页里看到「备份挂了、挂在哪一步」的通道。
    const msg = e?.message ?? String(e);
    await logRun(env, {
      errors: [`backup: ${msg}`],
      saved: 0,
      sources: { backup: 0 },
      ms: Date.now() - started,
    }).catch(() => {});
    throw e;
  }
}

/**
 * 心跳：一次真实查询，够让项目保持 active。
 *
 * 这里读 hot_items 而不是主表 items —— 心跳只要求「有真请求打到 Supabase」，
 * 随便读哪张表效果一样。用 hot_items 是因为 Worker 本来就有它的 service_role
 * 授权；items 当初只授了 anon / authenticated，service_role 读它会 403，
 * 于是每轮日志都挂一条假错误，真出问题反而看不出来。
 */
async function ping(env) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/hot_items?select=id&limit=1`, {
    headers: sbHeaders(env),
  });
  return { status: res.status, ok: res.ok };
}

/**
 * 把这一轮的结果写进 hub_runs。
 * workers.dev 在国内连不通、wrangler tail 也连不上，
 * 这是唯一能在浏览器里看到「到底哪一步挂了」的通道。
 */
async function logRun(env, result) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/hub_runs`, {
    method: "POST",
    headers: sbHeaders(env, {
      "content-type": "application/json",
      Prefer: "return=minimal",
    }),
    body: JSON.stringify([
      {
        ok: result.errors.length === 0,
        saved: result.saved,
        sources: result.sources,
        errors: result.errors,
        ms: result.ms ?? null,
      },
    ]),
  });
  if (!res.ok) {
    console.error("logRun failed", res.status, (await res.text()).slice(0, 200));
    return false;
  }
  return true;
}

async function run(env) {
  const started = Date.now();
  const result = {
    at: new Date().toISOString(),
    ping: null,
    sources: {},
    saved: 0,
    pruned: false,
    errors: [],
  };

  try {
    result.ping = await ping(env);
    if (!result.ping.ok) result.errors.push(`ping ${result.ping.status}`);
  } catch (e) {
    result.errors.push(`ping: ${e?.message ?? e}`);
  }

  const settled = await Promise.allSettled([fromIthome(), fromQbitai(), fromGeekpark(), fromSspai()]);
  const label = ["ithome", "qbitai", "geekpark", "sspai"];
  const merged = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") {
      result.sources[label[i]] = s.value.length;
      merged.push(...s.value);
    } else {
      result.sources[label[i]] = 0;
      result.errors.push(`${label[i]}: ${s.reason?.message ?? s.reason}`);
    }
  });

  const rows = normalize(merged);
  if (rows.length) {
    try {
      result.saved = await upsert(env, rows);
    } catch (e) {
      result.errors.push(e?.message ?? String(e));
    }
  }

  try {
    result.pruned = await prune(env);
  } catch (e) {
    result.errors.push(`prune: ${e?.message ?? e}`);
  }

  try {
    await pruneRuns(env);
  } catch (e) {
    result.errors.push(`pruneRuns: ${e?.message ?? e}`);
  }

  result.ms = Date.now() - started;
  await logRun(env, result).catch(() => {});
  return result;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default {
  async scheduled(event, env, ctx) {
    // 两条 cron 共用一个 Worker，靠 event.cron 区分这一次该干什么
    if (event.cron === BACKUP_CRON) {
      ctx.waitUntil(
        backupToR2(env).then(
          (r) => console.log("backup ok", JSON.stringify(r)),
          (e) => console.error("backup failed", e?.stack ?? e),
        ),
      );
      return;
    }

    ctx.waitUntil(
      run(env).then(
        (r) => console.log("cron ok", JSON.stringify(r)),
        (e) => console.error("cron failed", e?.stack ?? e),
      ),
    );
  },

  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    try {
      if (pathname === "/ping") return json(await ping(env));
      if (pathname === "/run") return json(await run(env));
      if (pathname === "/backup") return json(await backupToR2(env));
      return json({
        ok: true,
        hint: "GET /ping 测保活，GET /run 立刻抓一轮热点，GET /backup 立刻导出一份备份",
        cron: "见 wrangler.toml",
      });
    } catch (e) {
      return json({ ok: false, error: String(e?.message ?? e) }, 500);
    }
  },
};
