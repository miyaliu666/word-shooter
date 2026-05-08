# Supabase Setup Notes

Run migrations in order:

1. `migrations/001_create_collocations.sql`
2. `migrations/002_enable_rls.sql`
3. `migrations/003_rpc_get_translations.sql`

Seed data:

1. From project root run: `pnpm run supabase:seed:export`
2. Import `seed/collocations.seed.csv` into `public.collocations`

Expected RPC contract:

- function: `public.get_translations(keys text[])`
- return columns: `key`, `translation_zh`
