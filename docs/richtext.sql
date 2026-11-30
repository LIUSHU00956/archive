-- 富文本正文 + 插图存储
-- 在 Supabase SQL Editor 里【新开一个查询】整段执行一次即可，可以重复执行

-- ---------- 1. items 加两列 ----------
-- content：ProseMirror 文档（TipTap 的 JSON），正文的真身
-- plain  ：同一份内容的纯文本，列表摘要和搜索用，省得每次遍历 JSON
alter table public.items add column if not exists content jsonb;
alter table public.items add column if not exists plain   text;

-- ---------- 2. 图片桶 ----------
insert into storage.buckets (id, name, public)
values ('item-images', 'item-images', true)
on conflict (id) do update set public = true;

-- 读：公开桶，分享页和手机端都要能直接显示
drop policy if exists "item-images read" on storage.objects;
create policy "item-images read" on storage.objects
  for select
  using (bucket_id = 'item-images');

-- 写：必须登录，且只能往自己的 uid 目录下放
drop policy if exists "item-images write" on storage.objects;
create policy "item-images write" on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-images update" on storage.objects;
create policy "item-images update" on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-images delete" on storage.objects;
create policy "item-images delete" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------- 3. 分享函数带上正文 ----------
-- 访客拿到的仍是只读快照，只是快照里多了 content / plain
create or replace function public.get_shared(p_token text)
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select jsonb_build_object(
    'title',       i.title,
    'url',         i.url,
    'platform',    i.platform,
    'extractCode', i.extract_code,
    'note',        i.note,
    'category',    i.category,
    'tags',        i.tags,
    'content',     i.content,
    'plain',       i.plain,
    'createdAt',   i.created_at
  )
  from public.items i
  where i.share_token = p_token
    and i.share_token is not null
    and i.deleted_at is null
    and length(p_token) >= 16
  limit 1
$$;

revoke all on function public.get_shared(text) from public;
grant execute on function public.get_shared(text) to anon, authenticated;
