# supabase

Supabase database configuration and schema definition root for the workout application. Contains no direct application source files; all database DDL, RLS policies, seed data, and RPC definitions live in `./migrations`.

## Subdirectories

- [`./migrations/README.md`](./migrations/README.md) — Ordered PostgreSQL migrations (`001_initial_schema.sql` through `011_harden_progress_rpcs_and_drop_dup_index.sql`) defining the 5 core tables (`exercises`, `routines`, `routine_exercises`, `workout_sessions`, `workout_sets`), enums, indexes, RLS policies, 96-exercise seed library, backfills, and `SECURITY DEFINER` progress RPC functions (`public.get_user_exercises`, `public.get_user_last_sets`), which `011` hardens to require `s.user_id = auth.uid() and s.user_id = p_user_id` while dropping the duplicate index `idx_workout_sets_session`.

The `supabase/.temp` directory is Supabase CLI local state and is not part of the documented contract.

## Verification

Repository-level verification command:

```bash
bun test
```
