# history

App Router segment `/history` listing the user's completed workout sessions with relative timestamps and duration badges.

## Interface

- `[page.tsx:metadata]` — Static Next.js metadata (`{ title: "History | Workout" }`).
- `[page.tsx:HistoryPage]` — Async Server Component rendering completed `workout_sessions` as a responsive card grid linking to `/history/${session.id}`, with a duration badge (`<n> min`) when `finished_at` is set.
- `[loading.tsx:HistoryLoading]` — Route loading skeleton displaying six placeholder session cards in a responsive grid (`sm:grid-cols-2 lg:grid-cols-3`).
- `[error.tsx:HistoryError]` — Client error boundary rendering `ErrorView` with heading `"Failed to load history"`.
- Subdirectory: [`./[id]/README.md`](./[id]/README.md) — Workout session detail view and inline duration editor (`/history/[id]`).

## Invariants

- `[page.tsx:HistoryPage]` — Redirects unauthenticated users to `/auth/login` and rethrows Supabase query errors.
- `[page.tsx:HistoryPage]` — Only includes finished sessions (`finished_at IS NOT NULL`) owned by `user.id`, ordered descending by `started_at` and capped at `200` rows.

## Side Effects

- `[page.tsx:HistoryPage]` — Reads authenticated user session and queries Supabase `workout_sessions` table.

## Verification

```bash
bun test
npm run lint && npm run build
```

`bun test` runs the repository unit suite (no tests live under `src/app`); `npm run lint && npm run build` type-checks and compiles these routes.
