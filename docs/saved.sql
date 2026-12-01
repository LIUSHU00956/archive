-- 收藏（稍后读）：只存外部链接的标题，不往 items 里塞空记录
-- 在 Supabase SQL Editor 里【新开一个查询】整段执行

create table if not exists public.saved_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  url text not null,
  source text,
  topic text,
  saved_at timestamptz not null default now()
);

-- 同一个人对同一个链接只留一条：重复点收藏时前端先查缓存，
-- 但多端同时点、或者缓存丢了的场景还得靠库里的唯一约束兜住
create unique index if not exists saved_links_user_url_idx
  on public.saved_links (user_id, url);

create index if not exists saved_links_user_time_idx
  on public.saved_links (user_id, saved_at desc);

alter table public.saved_links enable row level security;

drop policy if exists "own saved links" on public.saved_links;
create policy "own saved links" on public.saved_links
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
