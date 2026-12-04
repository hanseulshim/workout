# callback

App Router route handler `/auth/callback` exchanging Supabase OAuth/magic-link authorization codes for a session.

## Interface

- `[route.ts:GET]` — Async GET handler reading the `code` query parameter from `request.url`, exchanging it for a Supabase session when present, and redirecting to `${origin}/`.

## Invariants

- `[route.ts:GET]` — Always redirects to `${origin}/` regardless of whether a `code` query parameter is present.

## Side Effects

- `[route.ts:GET]` — Calls `supabase.auth.exchangeCodeForSession(code)` when `code` is non-empty, setting auth session cookies on the response.

## Verification

```bash
bun test
npm run lint && npm run build
```

`bun test` runs the repository unit suite (no tests live under `src/app`); `npm run lint && npm run build` type-checks and compiles these routes.
