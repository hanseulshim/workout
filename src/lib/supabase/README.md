# supabase

## Overview

Supabase SSR client factories for the browser and for Next.js server environments, built on `@supabase/ssr`.

## Interface

- `createClient()` `[client.ts:createClient]`: Synchronously returns a browser Supabase client via `createBrowserClient`.
- `createClient()` (async) `[server.ts:createClient]`: Awaits `cookies()` from `next/headers` and returns a server Supabase client via `createServerClient`, bound to the request cookie store.

## Invariants

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must be defined in `process.env`. Both factories non-null assert them and do not validate them at runtime `[client.ts:createClient]`, `[server.ts:createClient]`.
- Both factories are untyped: neither passes the `Database` generic from `@/types/database`, so callers cast RPC and query results themselves `[client.ts:createClient]`, `[server.ts:createClient]`.
- Errors thrown by `cookieStore.set` inside `setAll` are caught and ignored. This lets `createClient()` run in read-only Server Components while middleware handles session refresh `[server.ts:createClient]`.

## Side Effects

- Reads `process.env.NEXT_PUBLIC_SUPABASE_URL` and `process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` `[client.ts:createClient]`, `[server.ts:createClient]`.
- Reads and writes HTTP cookies through the `next/headers` `cookies()` store (`getAll` and `set`) `[server.ts:createClient]`.

## Verification

```bash
bun test
npm run lint && npm run build
```
