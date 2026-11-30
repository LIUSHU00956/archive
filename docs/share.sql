-- 分享链接：给每条记录一个可选 token，访客凭 token 只读单条
-- 在 Supabase SQL Editor 里【新开一个查询】整段执行

alter table public.items add column if not exists share_token text;
alter table public.items add column if not exists shared_at timestamptz;

create unique index if not exists items_share_token_idx
  on public.items (share_token)
  where share_token is not null;

-- 关键：security definer 绕过 RLS，但只按精确 token 返回一条。
-- 匿名用户拿不到表级读权限，只能通过这个函数取到被分享的那一条。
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
