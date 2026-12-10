# progress

Exercise progression charts and session history visualization built with Recharts.

## Interface

- `[progress-charts.tsx:ProgressCharts]` — Client component accepting `{ sets: SetRow[]; best: PersonalBest | null }`. Renders an all-time PR badge, responsive Recharts `LineChart` cards tailored to the exercise's logged metrics, and a reverse-chronological session history list.

## Invariants

- `[progress-charts.tsx:ProgressCharts]` — Expects `sets` ordered ascending by `completed_at` and aggregates them into a `Map` keyed by local calendar day (`"yyyy-MM-dd"`), preserving insertion order. Labels are `"MMM d"`, or `"MMM d, yy"` when the sets span more than one year, so the same date in different years is never merged.
- `[progress-charts.tsx:ProgressCharts]` — Chart mode is mutually exclusive: weighted exercises (`hasWeight`) render Max Weight and Total Volume charts; duration-only exercises (`!hasWeight && hasDuration`) render Max Hold Duration; otherwise Max Reps is rendered.
- `[progress-charts.tsx:ProgressCharts]` — The weighted PR badge reports the all-time record set (`best.weightSet`, falling back to the charted sets): highest weight after kg/lbs normalization, tie-broken by higher `reps`; the `× N reps` suffix is omitted when that set's `reps` is null.
- `[progress-charts.tsx:ProgressCharts]` — Chart stroke uses the CSS variable `var(--primary)` directly (not `hsl(...)`).
- `[progress-charts.tsx:ProgressCharts]` — Resolves session date from `workout_sessions.started_at` (handling both single-object and array join shapes) with fallback to `completed_at`.

## Side Effects

None.

## Verification

```bash
bun test
npm run lint && npm run build
```
