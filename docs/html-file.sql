-- 原网页存档（导入 .html 时把原始文件也留下来，能点开看原样）
-- 在 Supabase SQL Editor 里【新开一个查询】整段执行一次即可，可以重复执行

-- ---------- 1. items 加两列 ----------
-- html_path：存储桶里的对象路径（user_id/xxx.html），不是完整 URL
-- html_name：原始文件名，展示和下载时用
alter table public.items add column if not exists html_path text;
alter table public.items add column if not exists html_name text;

-- ---------- 2. 存档桶：私有 ----------
-- 为什么不用公开桶：原网页是别人写的 HTML，里面可能有脚本。公开桶等于给出一个
-- 谁拿到 URL 都能读的地址；私有桶只能靠现签的短期 URL 打开，和「只有你能读」对得上。
-- 另外 HTML 走的是 *.supabase.co 域名，和 App 的 shuive.pages.dev 不同源，
-- 即使文件里带脚本也读不到 App 的 localStorage / 登录态。
insert into storage.buckets (id, name, public)
values ('item-files', 'item-files', false)
on conflict (id) do update set public = false;

-- 读：登录用户只能读自己目录下的对象（签名 URL 也走这条策略）
drop policy if exists "item-files read" on storage.objects;
create policy "item-files read" on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'item-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-files write" on storage.objects;
create policy "item-files write" on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'item-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-files update" on storage.objects;
create policy "item-files update" on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'item-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-files delete" on storage.objects;
create policy "item-files delete" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'item-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------- 3. 自检 ----------
-- 应返回 false（私有桶）
-- select public from storage.buckets where id = 'item-files';
-- 应返回两列
-- select column_name from information_schema.columns
--  where table_name = 'items' and column_name in ('html_path','html_name');
