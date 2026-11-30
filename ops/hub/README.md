# archive-hub

一个 Cloudflare Worker，干两件事：

1. **保活** —— 每 2 小时真实写一次 Supabase，项目永远不会因为「连续 7 天无请求」被暂停。
2. **抓热点** —— 36氪 + IT之家 + 少数派三个中文源（都是 RSS），归一化后写进 `hot_items`，前端在三级栏读。
3. **自记日志** —— 每轮结果写一条 `hub_runs`，用来在看不到实时日志时排查问题。

前端不直接访问 `workers.dev`（国内访问经常超时），只读 Supabase 表。

> 三个源实测：36氪 30 条、IT之家 30 条、少数派 10 条，去重 + 过滤「派早报」「8点1氪」这类纯资讯后写入 66 条，
> 单轮约 2–3 秒。三个源都是标准 RSS 2.0，共用 `parseRss()`；36氪必须带 `www`，裸域返回的是 HTML 落地页。

---

## 一次性部署（约 5 分钟）

### 1. 建表

Supabase → SQL Editor → 粘贴 `docs/hot.sql` 全文执行。

> ⚠️ 两个必踩的权限坑，`hot.sql` 里都已经写好，别手动删：
> - **表级 grant**：RLS 只管「哪些行可见」，不决定「能不能碰这张表」。新表不继承默认权限，漏了报 `42501`。
> - **序列 grant**：`hub_runs.id` 是 `bigserial`，插入要取 `nextval()`，这属于序列权限，不在表级 grant 范围内。
>   只授表不授序列，service_role 一插入就报 `permission denied for sequence hub_runs_id_seq`。
>   `hot_items` 主键是 `text` 没有序列，所以它一直正常，问题只在 `hub_runs` 暴露。

### 2. 登录 Cloudflare

```bash
cd ops/hub
npx wrangler login
```

浏览器会打开授权页，点 Allow。

### 3. 放入 service_role 密钥

Worker 要写表，RLS 只放开了「全员可读」，写必须用 service_role。

Supabase → Project Settings → API → **service_role**（secret 那个，不是 anon）复制。

```bash
npx wrangler secret put SUPABASE_SERVICE_KEY
# 粘贴，回车
```

> 这个 key 只存在 Cloudflare 的加密变量里，不会进代码、不会进前端包。

### 4. 部署

```bash
npx wrangler deploy
```

会打印一个 `https://archive-hub.<你的子域>.workers.dev` 地址。

### 5. 立刻跑一轮

```bash
curl https://archive-hub.<你的子域>.workers.dev/run
```

返回里能看到 `ping.status: 200`、`sources.sspai: 10`、`saved: 14` 就说明通了。
然后刷新网页，三级栏（不选中任何记录时）就是热点。

---

## 之后

- 定时任务已经写在 `wrangler.toml`：`7 */2 * * *`（每 2 小时的第 7 分钟）。
- **看执行结果用 `hub_runs`，不要用 `wrangler tail`** —— 国内连 workers.dev 会 `ETIMEDOUT`，
  tail 也要求同一网络可达。直接查表最实在：

  ```sql
  select at, ok, saved, sources, errors, ms
  from hub_runs order by at desc limit 10;
  ```

  `sources` 是每个源抓到几条，`errors` 是失败原因，`ok=false` 时先看 `errors`。
- 改频率：改 `crons` 后重新 `deploy`
- 停用：`npx wrangler delete`

## 每周备份（items → R2）

目的只有一个：万一 Supabase 项目被暂停、误删、或者手滑删库，手里还有一份能导回去的原始数据。

每周日 23:07（北京时间）自动执行：把 `items` 全表导出成 `items/YYYY-MM-DD.json` 存进 R2，
滚动保留 12 份（一年 12 份覆盖 12 周）。

### 一次性配置（两步）

**① 建桶**：Cloudflare 后台 → R2 → Create bucket，名字必须是 **`archive-backup`**
（和 `wrangler.toml` 里的 `bucket_name` 一致；R2 首次开通可能要绑支付方式，免费额度 10GB 用不到零头）。

**② 授权**：service_role 默认对 `items` 没有表级权限，备份会 403。Supabase SQL Editor 执行：

```sql
grant select on public.items to service_role;
```

### 之后

- 想立刻试一次：`curl https://archive-hub.<子域>.workers.dev/backup`
- 看结果：`hub_runs` 里会多一条 `sources: {backup: N, expired: 0}` 的记录
- 恢复：把 R2 里的 JSON 下载下来，逐条 `insert` 回 `items`（`id` 是 uuid，可原样写回）

## 改抓取源

`src/index.js` 里 `fromSspai()` / `fromV2ex()` 各返回一个数组，加函数再在 `run()` 的
`Promise.allSettled([...])` 里挂上去即可，字段是 `{ id, title, url, source, at }`。

分类靠 `CAT_RULES` 的正则，顺序从上往下，第一个命中的生效。
