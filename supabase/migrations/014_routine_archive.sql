-- Soft-archive routines without losing their schedule, exercises, notes, or workout history.
-- Nullable so this migration is additive and safe to apply before shipping new app code.
-- Existing RLS policy ("Routines: own rows" for all) already covers reading and updating archived_at.
-- No new index is added: routines_user_id_idx and idx_routines_user_last_used already scope
-- queries to a single user's small routine set, avoiding extra write overhead on workout finish.

alter table routines add column if not exists archived_at timestamptz;

comment on column routines.archived_at is 'Timestamp when the routine was archived; null means the routine is active.';
