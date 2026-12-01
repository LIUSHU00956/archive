# AI 提炼为什么走前端直连（以及代价）

## 一句话

线上没有服务端，`/api/ai/parse` 一直是 404，所以 AI 从上线起就是坏的。
现在改成浏览器直接请求硅基流动，**能用，但密钥会暴露在前端**。这是有意识的取舍。

## 之前为什么坏

`app/server/apiPlugin.ts` 是 **Vite 中间件**，只在 `npm run dev` 时挂载。
`npm run build` 产出的 `dist/` 是纯静态文件，Cloudflare Pages 不执行任何服务端代码，
所以线上和 APK 里请求 `/api/ai/parse`、`/api/meta` 得到的都是 404。
`ai.ts` 里 `catch` 把错误吞掉返回 null，界面只表现为「点了没反应」。

## 现在的两条通道

| | 本机开发 | 线上 / APK |
|---|---|---|
| AI 提炼 | `/api/ai/parse`（密钥在 Node 环境） | **浏览器直连** `api.siliconflow.cn` |
| 网页信息 | `/api/meta`（服务端抓 HTML） | **Jina Reader** 代抓 HTML 再解析 og |
| 规则来源 | 共用 `src/lib/aiSchema.ts` / `src/lib/metaParse.ts` | 同左 |

硅基流动的 CORS 是 `Access-Control-Allow-Origin: *`，浏览器直连可行，已实测。
Jina Reader 会回显请求方的 Origin，同样可行；它免费额度约 20 次/分钟。

## 代价，说清楚

1. **`VITE_SILICONFLOW_API_KEY` 会被打进 `dist/assets/index-*.js`**，任何人打开网页都能在产物里挖出来。
   硅基流动不支持按域名限制 key，所以拿到就能刷你的余额。
2. `.env.local` 因此不再是「纯机密」文件——它现在是**同时**包含公开变量和私密变量的混合体，
   换设备时仍需手动补，但别把 key 当成秘密来保护，该设消费上限就设上限。
3. Jina Reader 是第三方服务：限流 20 次/分、可能改规则、可能哪天要求登录。
   所以 `fetchMeta` 里所有失败路径都返回 `null`，界面只是少一张封面，不影响存档。

## 如果哪天要收回来

按这个顺序升级，代价从小到大：

1. **Cloudflare Pages Functions**：新建 `app/functions/api/ai/parse.ts`，
   把 `VITE_` 前缀去掉、密钥配进 Pages 环境变量。前端代码不用改（它请求的路径没变），
   但本地开发要换成 `wrangler pages dev`。
2. **Supabase Edge Function**：域名跟 `xxx.supabase.co` 一致，国内可访问性更好，
   需要 `supabase functions deploy`。
3. **挂到自己已有的 Worker**（`ops/hub`）：加一条 `/ai` 路由，用 `wrangler secret` 放 key。
   国内访问 `workers.dev` 不稳，所以只建议给 API 用、并且保留前端直连兜底。

三条都做完也只需改 `src/lib/ai.ts` 的一个 `fetch` 地址，接口形状已经是 `{ choices: [...] }`，
不需要动 `aiSchema.ts` 里的规则。

## 踩过的坑

- **推理模型会先吃 token**：`DeepSeek-V4-Flash` 带 `reasoning_content`，
  `max_tokens: 64` 时 `content` 直接被截成空、`finish_reason: length`。给到 900 才稳。
- **不要让它「只有一个链接」时硬编**：早期 prompt 只说「根据链接和正文自己起标题」，
  结果模型对着 URL 编出了完全不存在的内容（同一个链接两次编得还不一样）。
  现在规则第 6 条明令「信息不足就留空」，前端 `runAi` 也会先拦一道：
  去掉 URL 后正文不足 8 个字，直接提示「先贴点正文再提炼」。
- **`response_format: json_object` 不是所有模型都认**：400 时自动退回普通模式重试一次。
