create table if not exists public.collocations (
  key text primary key,
  base text not null,
  target text not null,
  translation_zh text not null,
  created_at timestamptz not null default now()
);

create index if not exists collocations_base_idx on public.collocations (base);
create index if not exists collocations_target_idx on public.collocations (target);
