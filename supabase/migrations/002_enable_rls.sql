alter table public.collocations enable row level security;

revoke all on table public.collocations from anon, authenticated;

drop policy if exists "deny_direct_select_collocations" on public.collocations;
create policy "deny_direct_select_collocations"
on public.collocations
for select
to anon, authenticated
using (false);
