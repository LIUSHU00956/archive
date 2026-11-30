-- 热点候选池 + 运行日志
-- 在 Supabase → SQL Editor 里整段执行一次即可

create table if not exists public.hot_items (
  id           text primary key,          -- 源侧稳定 id（站点前缀 + 原始 id）
  title        text not null,
  url          text not null,
  source       text not null,             -- 少数派 / V2EX / Hacker News
  category     text not null default '技能知识',
  published_at timestamptz,
  fetched_at   timestamptz not null default now()
);

create index if not exists hot_items_pub_idx
  on public.hot_items (published_at desc nulls last);

alter table public.hot_items enable row level security;

-- 表级授权：RLS 只管「哪些行可见」，这一步才决定「这个角色能不能碰这张表」。
-- 这个项目新建表不会自动继承 default privileges，漏掉会报 42501。
-- service_role 是写入方，也要显式授权（它绕过 RLS，但绕不过表级 GRANT）。
grant select on public.hot_items to anon, authenticated;
grant all on public.hot_items to service_role;

-- 全员可读（含未登录），写入只走 service_role（它绕过 RLS）
drop policy if exists "hot readable" on public.hot_items;
create policy "hot readable" on public.hot_items for select using (true);


-- ===== 运行日志：Worker 每次跑完写一条，用来排查抓取/写库问题 =====
-- 国内连不上 workers.dev，wrangler tail 也连不上，这是唯一能在网页里看到执行结果的通道。

create table if not exists public.hub_runs (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  ok        boolean     not null default false,
  saved     integer     not null default 0,
  sources   jsonb       not null default '{}'::jsonb,
  errors    jsonb       not null default '[]'::jsonb,  -- 每个源的失败原因
  ms        integer
);

create index if not exists hub_runs_at_idx on public.hub_runs (at desc);

alter table public.hub_runs enable row level security;

grant select on public.hub_runs to anon, authenticated;
grant all on public.hub_runs to service_role;

-- 关键坑：id 是 bigserial，插入时 Postgres 要去取 nextval(hub_runs_id_seq)。
-- 这属于「序列权限」，不在表级 GRANT 的覆盖范围内——只授表、不授序列，
-- service_role 一插入就报 permission denied for sequence hub_runs_id_seq。
-- hot_items 的主键是 text，没有序列，所以它一直写得好好的，问题只在这里暴露。
grant usage, select on all sequences in schema public to service_role;

drop policy if exists "runs readable" on public.hub_runs;
create policy "runs readable" on public.hub_runs for select using (true);
