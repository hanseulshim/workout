# workout

Next.js (App Router, React 19, TypeScript) Progressive Web App for workout tracking, routine authoring, exercise library management, progression analytics, and Hevy CSV / AI JSON import backed by Supabase (PostgreSQL + Auth).

## Architecture & Subdirectories

| Directory | Contract | Summary |
| --- | --- | --- |
| `src` | [./src/README.md](./src/README.md) | Application source tree: auth middleware, Next.js App Router pages/routes (`src/app`), React UI components (`src/components`), shared utilities & Supabase SSR clients (`src/lib`), persisted Zustand active-workout store (`src/store`), and Supabase database TypeScript types (`src/types`). |
| `supabase` | [./supabase/README.md](./supabase/README.md) | Ordered PostgreSQL/Supabase SQL migrations (`001`–`011`) defining the 5 core tables (`exercises`, `routines`, `routine_exercises`, `workout_sessions`, `workout_sets`), 5 domain enums, RLS policies, 2 `SECURITY DEFINER` progress RPCs (`get_user_exercises`, `get_user_last_sets`, hardened in `011` to require `auth.uid() = p_user_id`), and exercise seed/backfill data. |
| `scripts` | [./scripts/README.md](./scripts/README.md) | Standalone CLI scripts run outside Next.js: an interactive Supabase routine report writer that creates/overwrites `./weekly_routines_report.md` (`generate-weekly-report.ts`), and an ExerciseDB matcher that prints `gif_url` backfill SQL to stdout (`match-exercise-gifs.mjs`). |

## Local Interface & Invariants

- **Build & PWA Configuration** `[next.config.ts:withPWA, next.config.ts:nextConfig]`: Wraps Next.js config with `@ducanh2912/next-pwa` (`dest: "public"`, `cacheOnFrontEndNav: true`, `aggressiveFrontEndNavCaching: true`, `reloadOnOnline: true`, `workboxOptions.disableDevLogs: true`, disabled when `NODE_ENV === "development"`), and permits remote Next/Image loading from `https://static.exercisedb.dev`.
- **Lint Configuration** `[eslint.config.mjs:eslintConfig]`: Applies `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`, ignoring `.next/**`, `out/**`, `build/**`, and `next-env.d.ts`.
- **Package Scripts** `[package.json:scripts]`: Exposes `dev` (`next dev --webpack`), `build` (`next build --webpack`), `start` (`next start`), `lint` (`eslint`), and `test` (`bun test`).
- **Environment Contract**: Application runtime requires `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (see `src/middleware.ts` and `src/lib/supabase/`).

## Global Invariants

- Every matched non-`/auth*` request requires a Supabase user; unauthenticated requests redirect to `/auth/login`, and authenticated `/auth*` requests redirect to `/` `[src/middleware.ts:middleware]`.
- All user data rows are protected by Supabase RLS policies on the 5 core tables `[supabase/migrations/001_initial_schema.sql]`; server pages additionally scope queries by `user_id` (see `./src/app/README.md`).
- Progress RPCs return rows only when `auth.uid()` equals `p_user_id` `[supabase/migrations/011_harden_progress_rpcs_and_drop_dup_index.sql]`.
- Migrations must be applied in numeric order `001`–`011` (see `./supabase/migrations/README.md`).

## Global Side Effects

- Supabase Postgres (5 core tables + 2 RPCs) and Supabase Auth (session cookies refreshed on every matched request by `src/middleware.ts`).
- PWA service worker and Workbox assets generated into `public/` at build time `[next.config.ts:withPWA]` (disabled in development).
- Remote exercise GIFs loaded from `https://static.exercisedb.dev` `[next.config.ts:nextConfig]`.
- Client-side `localStorage` persistence of the active workout store (see `./src/store/README.md`).

## Getting Started

Run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Verification

```bash
npm test && npm run lint && npm run build
```
