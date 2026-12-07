-- Snapshot of the in-progress workout (sets, toggles, notes, timers) so an
-- active session can be restored exactly when the client's local storage is
-- gone (e.g. iOS evicting a backgrounded PWA). Cleared when the session finishes.
ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS draft jsonb;
