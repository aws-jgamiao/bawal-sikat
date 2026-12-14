# Bawal Sikat!

A Filipino party trivia game where only **unique** answers score. Everyone gets the same question
("Name a supermarket in the Philippines"), types an answer in secret, and only answers nobody else
gave are worth 100 points. Bawal sikat!

- **Online rooms** (2 to 20 players, private 6-digit code or invite link, no sign-up)
- **Play Local** pass-and-play on one phone, works offline
- 228 questions and 4,343 verified answers from cited, reusable sources (see `/about` and `data/REPORT.md`)

## How it works

| Part | What |
| --- | --- |
| App | Next.js 16, React 19, TypeScript, Tailwind v4 |
| Online | Supabase anonymous sign-in, Postgres, Realtime |
| Game rules | All in Postgres `bs_*` functions (`supabase/migrations`); players can only read their own room, and can only change anything through those functions |
| Answers | Never sent to online players; checked on the server. Play Local loads a bundled copy built from the same source |

The browser uses only the Supabase **publishable** key. There is no service-role key anywhere.

## Set up the database (once)

1. Supabase → SQL Editor → New query → paste `supabase/bawal-sikat-setup.sql` → Run.
   It's safe to run again later to upgrade.
2. Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**.

Regenerate that file after changing the data or migrations: `npm run data && npm run sql`.

## Deploy on Vercel

Import the GitHub repo in Vercel (framework: Next.js, no settings needed). Optionally set
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to point at a different
Supabase project; the defaults point at the production project.

## Develop

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # unit tests
npm run typecheck && npm run lint && npm run build
```

### Against a local Supabase

```bash
npx supabase start     # needs Docker
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/bawal-sikat-setup.sql
# .env.local
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key printed by supabase start>

# server tests with real anonymous players
SUPABASE_TEST_URL=http://127.0.0.1:54321 SUPABASE_TEST_KEY=<key> \
SUPABASE_TEST_DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:integration

# three real browsers playing a full online game through the UI
BASE=http://localhost:3000 DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run e2e
```
