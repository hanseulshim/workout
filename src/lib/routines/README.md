# routines

## Overview

Routine serialization and JSON file export utilities. They convert routine exercise rows into a portable JSON structure and trigger client-side downloads.

## Interface

- `RoutineExerciseRowLike` `[export-routine.ts:RoutineExerciseRowLike]`: Input row type that combines `Partial<RoutineExerciseRow>` (from `@/components/routines/routine-builder-types`) with these routine exercise fields: `position`, `default_sets`, `default_reps`, `set_targets`, `notes`, `rest_seconds`, `exercises` (`{ name, log_type } | null`), and an optional `exercise_id`.
- `exportRoutineToJSON(routineName, days, exercises, routineId?)` `[export-routine.ts:exportRoutineToJSON]`: Converts routine metadata and exercise rows into a module-private `ExportedRoutine` object (`routine_id?`, `name`, `days?`, `exercises`). Each exercise is `{ exercise_id?, name, notes?, rest_seconds?, superset_id?, sets }`, and each set is `{ weight?, reps?, duration? }` (all strings).
- `downloadJSON(data, filename)` `[export-routine.ts:downloadJSON]`: Pretty-prints `data` as JSON with 2-space indentation and starts a browser file download (`application/json`) with the given `filename`.

## Invariants

- Day indices outside `0..6` are discarded. Valid indices map to lowercase weekday names (`"sunday"` through `"saturday"`, index 0 = Sunday). `days` is omitted when empty `[export-routine.ts:exportRoutineToJSON]`.
- Exercises are sorted ascending by `position` without mutating the input array. Rows with a nullish `exercises` relation are omitted `[export-routine.ts:exportRoutineToJSON]`.
- When `set_targets` is non-empty, each target emits one set. For `log_type === "duration"` the set is `duration = target.reps` and `weight` is dropped. Otherwise the set is `reps = target.reps`, plus `weight` when it is truthy. When `set_targets` is empty, `default_sets || 1` sets are generated from `default_reps` (stringified). A set is empty (`{}`) when `default_reps` is null `[export-routine.ts:exportRoutineToJSON]`.
- `routine_id`, `exercise_id`, and `notes` are omitted when falsy. `rest_seconds` and `superset_id` are omitted only when nullish (`!= null`), so `0` and `""` are kept. `superset_id` round-trips for import `[export-routine.ts:exportRoutineToJSON]`.

## Side Effects

- Mutates the browser DOM by creating, appending, clicking, and removing a temporary `<a>` element. Allocates and revokes an object URL via `URL.createObjectURL` / `URL.revokeObjectURL` `[export-routine.ts:downloadJSON]`.
- `exportRoutineToJSON` is pure (no side effects).

## Verification

```bash
bun test src/lib/routines
npm run lint && npm run build
```
