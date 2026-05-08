create or replace function public.get_translations(keys text[])
returns table (
  key text,
  translation_zh text
)
language sql
security definer
set search_path = public
as $$
  select c.key, c.translation_zh
  from public.collocations c
  where c.key = any(keys)
  order by c.key;
$$;

revoke all on function public.get_translations(text[]) from public;
grant execute on function public.get_translations(text[]) to anon, authenticated;
