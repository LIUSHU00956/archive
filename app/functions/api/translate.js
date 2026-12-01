/**
 * /api/translate —— 站外结果标题/摘要的翻译
 *
 * 为什么必须放服务端：
 *   SiliconFlow 的 key 一旦带 VITE_ 前缀就会被内联进前端 JS，任何人解包都能拿走刷额度。
 *   这里 key 只读 Worker 的 env，前端只知道 /api/translate 这个地址。
 *
 * 两个刻意的选择：
 *   1. enable_thinking=false —— 翻译不需要推理。开着思考链实测 4.4s，关掉 1.5s，
 *      而且 reasoning_tokens 比正文还多，是纯粹在付钱让它自言自语。
 *   2. 一次翻一整块，不做单条接口。用户是「这批结果看不懂」才按的按钮，
 *      逐条请求既慢又贵，还会在列表里制造一堆各自 loading 的按钮。
 *
 * 失败时宁可整块报错也不返回半截：混着中英的结果比全英文更难读。
 */

const BUILD = "t1";
const ENDPOINT = "https://api.siliconflow.cn/v1/chat/completions";
const MODEL = "deepseek-ai/DeepSeek-V4.1-Flash";

/** 面板最多 10 条，留点余量；再多就该在界面上分页了，不是翻译该操心的事 */
const MAX_ITEMS = 12;
const MAX_TITLE = 200;
const MAX_SNIPPET = 320;

const SYS = [
  "你是技术内容译者。把英文标题与摘要翻成简洁中文。",
  "规则：",
  "1. 产品名、库名、协议名、硬件名保留英文原文（如 vLLM、llama.cpp、CUDA、Metal、Transformer、PagedAttention）；",
  "2. 不加引号、不补充解释、不改写成营销文案、不加「本文介绍了」这类开头；",
  "3. 标题控制在 40 字内，摘要控制在 90 字内；",
  "4. 已经在中文里的内容原样返回，不要转成英文；",
  '5. 只输出 JSON 对象，格式 {"items":[{"i":0,"title":"","snippet":""}]}，i 必须对应输入的序号。',
].join("\n");

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      ...extra,
    },
  });
}

async function digest(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** 模型偶尔会用 ```json 包起来，或者在前后加一句客套话，剥掉再解析 */
function parseItems(raw) {
  const text = String(raw ?? "").trim();
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const obj = JSON.parse(text.slice(a, b + 1));
    const arr = Array.isArray(obj?.items) ? obj.items : null;
    if (!arr) return null;
    const out = new Map();
    for (const x of arr) {
      const i = Number(x?.i);
      if (!Number.isInteger(i) || i < 0 || i >= MAX_ITEMS) continue;
      out.set(i, {
        title: typeof x?.title === "string" ? x.title.trim() : "",
        snippet: typeof x?.snippet === "string" ? x.snippet.trim() : "",
      });
    }
    return out;
  } catch {
    return null;
  }
}

export async function onRequestPost({ request, env }) {
  const started = Date.now();

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "请求体不是 JSON" }, 400);
  }

  const incoming = Array.isArray(body?.items) ? body.items.slice(0, MAX_ITEMS) : [];
  const clean = incoming
    .map((x) => ({
      title: String(x?.title ?? "").slice(0, MAX_TITLE).trim(),
      snippet: String(x?.snippet ?? "").slice(0, MAX_SNIPPET).trim(),
    }))
    .filter((x) => x.title || x.snippet);

  if (!clean.length) return json({ ok: false, error: "没有要翻的内容" }, 400);

  const key = env.SILICONFLOW_API_KEY;
  if (!key) {
    // 说清楚是配置问题，不要伪装成「网络不好」，否则排查时会一直怀疑网络
    return json({ ok: false, error: "翻译还没配好：缺 SILICONFLOW_API_KEY" }, 503);
  }

  const cache = caches.default;
  const cacheKey = new Request(
    `https://translate-cache.internal/?v=${BUILD}&h=${await digest(JSON.stringify(clean))}`,
  );
  const hit = await cache.match(cacheKey);
  if (hit) {
    const data = await hit.json();
    return json({ ...data, cached: true, took: Date.now() - started }, 200, { "x-cache": "HIT" });
  }

  let payload;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: SYS },
          { role: "user", content: JSON.stringify({ items: clean.map((x, i) => ({ i, ...x })) }) },
        ],
        temperature: 0.2,
        max_tokens: 1600,
        enable_thinking: false,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 200);
      return json({ ok: false, error: `翻译服务返回 ${res.status}`, detail }, 502);
    }
    payload = await res.json();
  } catch (e) {
    const timeout = e?.name === "TimeoutError";
    return json(
      { ok: false, error: timeout ? "翻译超时了，再试一次" : "连不上翻译服务" },
      timeout ? 504 : 502,
    );
  }

  const parsed = parseItems(payload?.choices?.[0]?.message?.content);
  if (!parsed) {
    return json({ ok: false, error: "翻译结果没解析出来，再试一次" }, 502);
  }

  // 缺条目就用原文顶上：前端拿到的一定是与输入等长的数组，不用判空
  const items = clean.map((x, i) => {
    const t = parsed.get(i);
    return {
      title: t?.title || x.title,
      snippet: t?.snippet || x.snippet,
    };
  });

  const result = { ok: true, build: BUILD, items, model: MODEL, took: Date.now() - started };

  const resp = json(result, 200, { "cache-control": "public, max-age=604800", "x-cache": "MISS" });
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
      "access-control-allow-methods": "POST,OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
    },
  });
}
