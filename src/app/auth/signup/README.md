# signup

App Router segment `/auth/signup` presenting the user registration screen.

## Interface

- `[page.tsx:SignupPage]` — Server Component centering `SignupForm` inside a full-height viewport container.

## Invariants

None

## Side Effects

None

## Verification

```bash
bun test
npm run lint && npm run build
```

`bun test` runs the repository unit suite (no tests live under `src/app`); `npm run lint && npm run build` type-checks and compiles these routes.
