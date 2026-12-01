# Supabase 接入指引（Archive 个人资料库）

整个流程大约 10 分钟，其中 8 分钟是等它初始化。

---

## 0. 它到底是什么

Supabase = 一台替你常开的后端服务器，打包了四样东西：

| 能力 | 你项目里用它干什么 |
|---|---|
| Postgres 数据库 | 存每一条记录：标题、链接、备注、分类、标签 |
| Storage 文件存储 | 存你截的图、贴的封面 |
| Auth 账号登录 | 认人，保证只有你能看到自己的数据 |
| Realtime 实时推送 | 手机存一条，网页端 1 秒内自己冒出来 |

它和 Firebase 是同一类东西（开源版、底层是标准 PostgreSQL）。你也可以自己买服务器搭一套，但要写接口、配数据库、做鉴权、维护进程——自用第一版没必要。

---

## 1. 注册 + 建项目

1. 打开 <https://supabase.com> → 右上角 **Start your project**
2. 用 **GitHub 账号**登录最省事（也支持邮箱密码，需要点验证邮件）
3. 进去后点 **New project**，四个字段：

| 字段 | 填什么 |
|---|---|
| Organization | 默认的个人组织，不用改 |
| Name | `archive` |
| Database Password | 点 **Generate a password**，然后**存到密码管理器**（后端直连时才用，平时用不到，但丢了很麻烦） |
| Region | **Southeast Asia (Singapore)**，其次 Northeast Asia (Tokyo)。选离你近的，延迟低 |

4. 点 Create，等 2 分钟左右，等绿色进度条走完。

> 注意：免费账号最多 2 个免费项目，别手滑多建几个。

---

## 2. 抄两个值给我

左侧 **Project Settings → API**（新版界面可能叫 **API Keys**）：

| 要给的 | 长什么样 |
|---|---|
| **Project URL** | `https://xxxxxxxx.supabase.co` |
| **anon / public key** | 一长串 `eyJ...`，新版叫 `sb_publishable_...` |

这两个是**设计上就可以公开**的：它们会被打包进前端代码，谁都能看到。真正的安全靠下面第 3 步的行级安全策略（RLS）——每个用户只能读写自己的行。

**绝对不要给我、也不要贴到任何地方的：`service_role` / secret key。** 它是万能钥匙，绕开所有权限校验，泄露等于数据库裸奔。

---

## 3. 建表（复制粘贴，一次搞定）

左侧 **SQL Editor → New query**，整段粘进去，点 **Run**：

```sql
-- 记录表
create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  url text,
  platform text,                          -- github / quark / baidu / web
  extract_code text,                      -- 网盘提取码
  note text,                              -- 纯文字备注（老字段，保留兼容）
  content jsonb,                          -- 富文本正文（ProseMirror 文档）
  plain text,                             -- 正文的纯文本副本，列表摘要和搜索用
  category text not null default '资源',
  tags text[] not null default '{}',
  images jsonb not null default '[]',     -- 封面图地址数组
  source_text text,                       -- 原始粘贴文本，AI 判错时可追溯
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz                  -- 软删除，误删能捞回来
);

create index items_user_time_idx on public.items (user_id, created_at desc);
create index items_tags_idx on public.items using gin (tags);

-- 行级安全：只认自己的数据
alter table public.items enable row level security;

create policy "read own items"   on public.items for select using (auth.uid() = user_id);
create policy "insert own items" on public.items for insert with check (auth.uid() = user_id);
create policy "update own items" on public.items for update using (auth.uid() = user_id);
create policy "delete own items" on public.items for delete using (auth.uid() = user_id);

-- updated_at 自动维护
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger items_touch
before update on public.items
for each row execute function public.touch_updated_at();

-- 实时推送
alter publication supabase_realtime add table public.items;

-- 图片桶：公开读（正文里的图要能直接显示），写只能进自己的目录
insert into storage.buckets (id, name, public)
values ('item-images', 'item-images', true)
on conflict (id) do update set public = true;

create policy "item-images read" on storage.objects
for select using (bucket_id = 'item-images');

create policy "item-images write" on storage.objects
for insert to authenticated
with check (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "item-images update" on storage.objects
for update to authenticated
using (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "item-images delete" on storage.objects
for delete to authenticated
using (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text);
```

跑完没有红字就成功了。左侧 **Table Editor** 能看到 `items` 表。

> **表已经建过？** 不用重来。打开 `docs/richtext.sql`，整段跑一次，它会补上 `content` / `plain` 两列、建好图片桶和策略，并把分享函数更新到能返回正文。
>
> **要用「收藏」（窗口里收链接）的话**，再跑一次 `docs/saved.sql`：建一张 `saved_links` 表。
> 不跑也能用——收藏会退化成只存在本机（localStorage），换设备看不到。

---

## 4. 登录方式（第一版建议这样）

左侧 **Authentication → Sign In / Providers → Email**：

- 默认开启，够用
- 只有你自己用的话，去 **Authentication → Settings** 把 **Confirm email** 关掉，省得每次都点邮件里的链接
- 后面想加「微信登录 / 手机号验证码」再回来开，不影响现在

---

## 5. 常见坑

| 现象 | 原因与处理 |
|---|---|
| 用几天后打不开、报错连不上 | 免费项目**连续 7 天无请求会被自动暂停**。控制台点 **Restore project**，几分钟恢复，数据不丢 |
| 能读到别人的数据 / 读不到自己的数据 | RLS 策略问题。第 3 步那四条 policy 必须都跑过 |
| 前端报 `JWT expired` | anon key 贴错了，或者混用了 service_role |
| 实时推送没反应 | `supabase_realtime` publication 里没加 `items`，重跑第 3 步最后那段 |

---

## 6. 免费额度够不够

数据库 500MB、文件存储 1GB 左右、每月出网流量 5GB 级别。

按一条记录平均 2KB 文字 + 一张 1600px 压缩图（约 300KB）算：**存几千条记录、几百张图完全在额度内**。个人自用基本看不到天花板。

（具体数字 Supabase 会调整，以官网 Pricing 页为准。）

---

## 7. 不想注册也行

我可以先用浏览器本地存储（IndexedDB）把「粘贴 → 解析 → 存 → 列表 → 详情」整条链路做出来，界面和交互完全一致。

等 Supabase 就绪后，只需要把数据层换掉——大约一个文件、半天的量，前面的工作一点不浪费。

**结论：不注册不挡开工。** 但如果打算真在手机和网页之间同步，这个迟早要建。
