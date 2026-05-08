# Word Shooter

This is a collocation game for language learners.

## Requirements

- `Node.js` 20+
- `pnpm` 10+

## Local Development

```bash
pnpm install
pnpm dev
```

Open: `http://localhost:8000`

## Project Structure

```text
word-shooter/
├─ supabase/
│  ├─ migrations/                 # schema, RLS, RPC
│  └─ seed/                       # generated seed data
├─ src/
│  ├─ app/
│  │  ├─ components/               # gameplay and results UI
│  │  ├─ content/                  # static game copy
│  │  ├─ data/                     # collocation source data
│  │  └─ lib/                      # audio, preferences, supabase helpers
│  ├─ audio/                       # short sound effects
│  ├─ styles/                      # global styles and theme
│  ├─ main.tsx                     # app entry
│  └─ vite-env.d.ts
├─ scripts/                        # data helper scripts
├─ .env.example
├─ index.html
└─ package.json
```