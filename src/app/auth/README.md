# auth

Intermediate App Router namespace `/auth` grouping authentication entry pages and the Supabase OAuth/magic-link callback handler.

## Subdirectories

- [`./callback/README.md`](./callback/README.md) — `/auth/callback`: Exchanges a Supabase `code` query parameter for a session and redirects to `/`.
- [`./login/README.md`](./login/README.md) — `/auth/login`: Renders the centered `LoginForm` sign-in page.
- [`./signup/README.md`](./signup/README.md) — `/auth/signup`: Renders the centered `SignupForm` registration page.

## Verification

```bash
bun test
npm run lint && npm run build
```

`bun test` runs the repository unit suite (no tests live under `src/app`); `npm run lint && npm run build` type-checks and compiles these routes.
