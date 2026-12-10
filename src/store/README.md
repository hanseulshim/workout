# store

## Overview

Client-side Zustand state store for managing an active workout session, including exercises, sets, personal record detection, weight unit conversion, superset grouping, workout pause tracking, and rest timer state.

## Interface

### Store Hook
- `useWorkoutStore` `[workout-store.ts:useWorkoutStore]` — Persisted Zustand store hook (`name: "active-workout"`, `version: 2`) exposing state and actions:
  - **State**:
    - `activeWorkout: ActiveWorkout | null` — Current workout session (`null` when idle).
    - `defaultWeightUnit: WeightUnit` — Preferred unit (`"lbs"` by default).
    - `restTimer: RestTimerState` — Countdown timer metadata (`active`, `paused`, `seconds`, `exerciseId`, `endsAt`).
    - `newPr: { exerciseName: string; value: string } | null` — Most recently triggered personal record notification.
    - `workoutPaused: boolean`, `totalPausedMs: number`, `pausedAt: number | null` — Workout pause state and accumulated pause duration.
  - **Workout lifecycle actions**: `startWorkout(workout)`, `restoreWorkout(draft)`, `endWorkout()`, `pauseWorkout()`, `resumeWorkout()`, `setSessionId(id)`.
  - **Exercise actions**: `addExercise(exercise)`, `removeExercise(exerciseId)`, `reorderExercises(orderedIds)`, `setExerciseRestTime(exerciseId, seconds)`, `setExerciseNotes(exerciseId, notes)`, `linkSuperset(exerciseId1, exerciseId2)`, `unlinkSuperset(exerciseId)`.
  - **Set actions**: `addSet(exerciseId)`, `removeSet(exerciseId, setId)`, `updateSet(exerciseId, setId, updates)`, `toggleSetComplete(exerciseId, setId): boolean`.
  - **Unit actions**: `setDefaultWeightUnit(unit)`, `convertWeightUnit(unit)`.
  - **Timer & PR actions**: `startRestTimer(exerciseId, seconds?)`, `pauseRestTimer()`, `stopRestTimer()`, `clearPr()`, `setPersonalBests(bests)`.

### Exported Types
- `ActiveSet` `[workout-store.ts:ActiveSet]` — Individual set record (`id`, `setNumber`, `reps`, `weight`, `weightUnit`, `isBodyweight`, `durationSeconds`, `completed`).
- `ActiveExercise` `[workout-store.ts:ActiveExercise]` — Exercise entry within an active workout (`exerciseId`, `exerciseName`, `gifUrl`, `logType`, `supersetId`, `restSeconds`, `notes`, `bestWeightKg`, `bestReps`, `bestDuration` (all-time baselines from finished sessions), `sets`).
- `ActiveWorkout` `[workout-store.ts:ActiveWorkout]` — Active workout session container (`sessionId`, `name`, `routineId`, `startedAt`, `exercises`).
- `RestTimerState` `[workout-store.ts:RestTimerState]` — Rest timer state shape (`active`, `paused`, `seconds`, `exerciseId`, `endsAt`). While paused, `seconds` holds the exact (fractional) remaining time.
- `WorkoutDraft` `[workout-store.ts:WorkoutDraft]` — Versioned snapshot (`workout`, pause fields, `restTimer`) synced to `workout_sessions.draft`; built by `buildWorkoutDraft`, validated by `isWorkoutDraft`, applied by `restoreWorkout` (which drops a running rest timer whose `endsAt` has passed).

## Invariants

- **Set completion validation** `[workout-store.ts:isSetValid]`, `[workout-store.ts:toggleSetComplete]`: Transitioning a set to `completed: true` returns `false` without mutating state unless the set satisfies its exercise `logType` requirements (`weight >= 0` and `reps > 0` for `weight_reps` / `weighted_bodyweight`; `reps > 0` for `bodyweight_reps` / `assisted_bodyweight`; `durationSeconds > 0` for `duration`).
- **Sequential 1-based set numbering** `[workout-store.ts:addSet]`, `[workout-store.ts:removeSet]`: Appending a set assigns `setNumber = sets.length + 1` (inheriting values from the previous set with `completed: false`); removing a set renumbers remaining sets contiguously from `1`.
- **PR detection** `[workout-store.ts:detectPr]`: Completing a set sets `newPr` only when its value strictly beats both the all-time baseline (`best*`) and every other completed set of that exercise this session. Weights are compared in kg so kg and lbs sets mix correctly. A `null` baseline (no history) never produces a PR. Baselines are never mutated, so unchecking a set lets a later set reclaim the PR. `assisted_bodyweight` never produces a PR.
- **No-op without an active workout** `[workout-store.ts:useWorkoutStore]`: Exercise, set, and session actions leave `activeWorkout` as `null` when no workout is active. `toggleSetComplete` returns `false` when the workout, exercise, or set is missing.
- **Reorder filtering** `[workout-store.ts:reorderExercises]`: The new exercise list is built only from `orderedIds`. Unknown IDs are skipped, and exercises missing from `orderedIds` are dropped.
- **Weight unit conversion** `[workout-store.ts:convertWeightUnit]`, `[workout-store.ts:convertWeightValue]`, `[workout-store.ts:formatWeight]`: `convertWeightUnit` sets `defaultWeightUnit` and rewrites every set's `weightUnit`. Weights are multiplied by `0.453592` (to kg) or `2.20462` (to lbs) and formatted to at most 2 decimals with trailing zeros trimmed. Empty or non-numeric weights are left unchanged. The conversion does not check the current unit, so calling it with the unit already in use still multiplies the values.
- **Idempotent pause/resume accumulation** `[workout-store.ts:pauseWorkout]`, `[workout-store.ts:resumeWorkout]`: `pauseWorkout` is a no-op if already paused; `resumeWorkout` is a no-op if not paused and adds `Date.now() - pausedAt` to `totalPausedMs` while clearing `pausedAt`.
- **Rest timer bounds and pause toggling** `[workout-store.ts:startRestTimer]`, `[workout-store.ts:pauseRestTimer]`, `[workout-store.ts:getRemainingSeconds]`: `startRestTimer` activates only when `seconds > 0` (default `90`). Otherwise it resets the timer to inactive with `seconds: 0`. `stopRestTimer` resets the timer to inactive with `seconds: 90`; `pauseRestTimer` is a no-op when inactive and toggles between storing frozen, unrounded remaining `seconds` (`endsAt: null`) and scheduling a new `endsAt`.
- **Superset merge and dissolution** `[workout-store.ts:linkSuperset]`, `[workout-store.ts:unlinkSuperset]`: Linking two exercises merges their existing superset groups under one `supersetId`. Unlinking an exercise from a superset of 2 or fewer exercises clears `supersetId` on all members so single-exercise supersets cannot remain.
- **Session reset preservation** `[workout-store.ts:endWorkout]`: Ending a workout resets `activeWorkout`, `restTimer`, `newPr`, `workoutPaused`, `totalPausedMs`, and `pausedAt`, while preserving `defaultWeightUnit`.
- **Persistence migration (v2)** `[workout-store.ts:useWorkoutStore]`: Hydrated state migration defaults `workoutPaused` to `false` and `totalPausedMs` to `0`, and clears `pausedAt` to `null` whenever `workoutPaused` is `false`.

## Side Effects

- **`localStorage` persistence** `[workout-store.ts:useWorkoutStore]`: Zustand `persist` middleware reads from and writes serialized store state to browser `localStorage` under key `"active-workout"` (version `2`).
- **System clock reads** `[workout-store.ts:pauseWorkout]`, `[workout-store.ts:resumeWorkout]`, `[workout-store.ts:startRestTimer]`, `[workout-store.ts:pauseRestTimer]`, `[workout-store.ts:getRemainingSeconds]`: Calls `Date.now()` to compute pause durations and rest timer expiration timestamps.
- **Random ID generation** `[workout-store.ts:makeSetId]`, `[workout-store.ts:linkSuperset]`: Uses `Math.random().toString(36).slice(2)` to generate set IDs and new superset IDs.
- **Automatic rest timer trigger** `[workout-store.ts:toggleSetComplete]`: Completing a set automatically invokes `startRestTimer(exerciseId, exercise.restSeconds)` when `exercise.restSeconds > 0`.

## Verification

```bash
bun test src/store
npm run lint && npm run build
```
