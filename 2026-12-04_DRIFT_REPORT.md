# EGM Drift Report — 2026-12-04

Scope: the 39 `README.md` contracts that `egm-bootstrap` refreshed on 2026-12-04, audited against the current source by 4 fresh-context reviewers. Items marked **confirmed** were re-checked by hand against the code.

## Triage summary

**Code bugs found (not contract issues):**

1. `src/store/workout-store.ts:394-410`: `convertWeightUnit` leaves `bestWeight` in the old unit, so PR detection compares across units after a lbs/kg switch. **confirmed**
2. `src/app/(app)/progress/[exerciseId]/page.tsx:29-40`: ascending sort plus `.limit(200)` returns the **oldest** 200 sets, but the UI says "latest 200". **confirmed**
3. `supabase/migrations/001_initial_schema.sql:92-93`: the `"Update own custom exercise"` policy has no `WITH CHECK`, so an owner can set `is_custom = false` and every user can then read the row. **confirmed**
4. `src/components/workout/workout-start-client.tsx:88`: "Discard & start new" deletes **all** of the user's unfinished sessions. **confirmed** (may be intended)
5. `src/components/workout/active-workout-session-actions.ts:71-76`: a failure after sets are inserted and `finished_at` is committed keeps the local state, so a retry inserts the sets again.
6. `src/components/workout/active-workout-screen.tsx:114-117`: unreachable `endWorkout()` branch. **confirmed**
7. `src/components/import/*`: the "Sessions rolled back" count includes failed repairs that were never rolled back; a partial import leaves rows behind.
8. `src/components/routines/routine-builder-save.ts`: a failed create leaves an empty routine; the "restored" toast shows even when nothing was restored.
9. `src/app/auth/callback/route.ts:10`: the error from `exchangeCodeForSession` is ignored.
10. `src/middleware.ts`: uses the `middleware` convention, which Next 16 deprecates in favour of `proxy`.

**Contract hallucinations to fix in the READMEs:** `src/types` (the "defaulted ⇒ optional in Insert" rule), `scripts` (the `process.exit` claim), `workout` (sets pre-filled from `personalBests`), `workout/start` (the `lastSets` join), `history/[id]` ("completed" sessions only), `(app)` ("Authenticated" layout).

**Clean:** `src/components`, `components/auth`, `components/layout`, `src/lib`, `src/lib/supabase`, `supabase`.

---

## README.md

- Missing coverage: the auth-gate invariant and the session-cookie side effect say "every matched request" but do not say what the matcher excludes. `src/middleware.ts:50-54` skips `_next/static`, `_next/image`, `favicon.ico`, `icons`, `manifest.json`, `sw.js` and image extensions; those paths get no auth check and no cookie refresh.
- Missing coverage: the `/auth*` check is a plain prefix test (`src/middleware.ts:33`). It also matches paths like `/authxyz`, and it redirects a logged-in user who hits `/auth/callback` to `/` (`src/middleware.ts:41-45`).
- Missing coverage: the README does not say that `src/middleware.ts` uses the `middleware` file convention, which Next 16.2.6 (`package.json:25`) deprecates in favour of `proxy` (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md:11`).
- Missing coverage: the Package Scripts/config section leaves out `ignoreScripts` / `trustedDependencies` (`sharp`, `unrs-resolver`) at `package.json:46-53`.

## scripts/README.md

- Hallucination (line 46): the README says `generate-weekly-report.ts` "calls `process.exit(0 | 1)`", but the success path ends with `rl.close()` (`scripts/generate-weekly-report.ts:198`). `exit(0)` happens only on the no-routines path (`:103`).
- Imprecise (line 27): the defaults use `||` and truthiness checks (`:179-180`), so `0` also becomes `3` or `"N/A"`, not only missing values.
- Missing coverage (lines 26-27): an empty `days` renders "Not scheduled" (`:159-161`); a routine with no exercises renders `*No exercises added to this routine yet.*` (`:187`); weekday cells show `(<n> exercises)` but Unscheduled shows names only (`:143` vs `:148`); and a routine whose days are all out of range appears nowhere in the overview table (`:124-132`).
- Missing coverage (line 31): out-of-range day indices render as empty items in the "Scheduled Days" join (`:160`).
- Imprecise (line 33): the prefix score is bidirectional (`db.startsWith(q) || q.startsWith(db)`, `scripts/match-exercise-gifs.mjs:184`), and the proportional fallback counts substring hits (`db.includes(w)`, `:189`).
- Imprecise (line 34): the query variants use the unfiltered `normQuery` and full `normName` (`:213-215`), and `words.pop()` changes the array before `words[0]` is read (`:218-219`).
- Missing coverage: matches are scored against the original `query`, not the `usedQuery` that returned results (`:257-258`). Exercises with no `SEARCH_TERMS` entry fall back to `ourName.toLowerCase()` (`:256`).
- Missing coverage: API matches use the `gifUrl` the API returns, not `GIF_BASE` (`:261`). The `API_BASE` constant (`:4`) and the `-- Auto-generated` SQL header (`:273`) are not listed.
- Missing coverage: `main().catch(console.error)` never sets a non-zero exit code (`:281`).

## supabase/README.md

No drift detected.

## supabase/migrations/README.md

- **Security gap (confirmed)**: `"Update own custom exercise"` has only `USING (user_id = auth.uid())` and no `WITH CHECK` (`001_initial_schema.sql:92-93`). An owner can set `is_custom = false` on their own row, which then matches `"Read global exercises"` (`:86-87`) and becomes readable by every user. The README does not mention this.
- Missing coverage: no policy names a role, so all of them apply to `PUBLIC`, including `anon`. In particular, anonymous callers can read the global exercise library (`001:86-87`).
- Missing coverage: no migration has `GRANT`/`REVOKE` on the RPCs, so Postgres's default `EXECUTE` to `PUBLIC` applies and `anon` can call both. The `auth.uid()` filter means they get zero rows.
- Imprecise (lines 122, 132): the 11 `UPDATE`s in `002_equipment_log_type.sql:23-94` filter only on `name in (...)`, with no `is_custom = false`, so any custom exercise with a matching name that existed then would also have been reclassified. `003` does restrict to `is_custom = false`.
- Missing coverage: the `COMMENT ON COLUMN` metadata on `set_targets` and `superset_id` (`004_per_set_targets.sql:5,9`) is not listed.
- Missing coverage: the Indexes section leaves out the implicit unique index behind `workout_sessions_user_started_unique` (`006_unique_session.sql:1-2`).
- Missing coverage (line 133): the README does not name the 8 seeded exercises that get no `gif_url` (Cable Curl, Cable Kickback, Cycling, Pec Deck, Rowing Machine, Running, Swimming, Woodchop), and it does not say that `003` re-runs `add column if not exists gif_url`.

## src/README.md

- Missing side effect: both redirect branches (`src/middleware.ts:35-39`, `:41-45`) return a fresh `NextResponse.redirect(url)`. Any refreshed auth cookies that `setAll` wrote onto `supabaseResponse` (`src/middleware.ts:19-22`) are dropped, so they reach the browser only on the pass-through path (`src/middleware.ts:47`). README line 33 says `NextResponse` cookies are mutated but does not mention this caveat.
- Missing coverage: the README calls this "Next.js Edge middleware" (line 9) but does not note that under Next 16.2.6 the `middleware.ts` filename and `middleware` export are deprecated in favour of `proxy.ts` / `proxy` (`node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md:625-638`). The code still uses the deprecated convention (`src/middleware.ts:4`).
- Imprecise invariant: "/auth*" (lines 9, 24, 25) is a plain `pathname.startsWith("/auth")` check (`src/middleware.ts:33`), so unrelated paths such as `/authors` or `/authentication` are also treated as public auth routes.

## src/lib/README.md

No drift detected.

## src/lib/routines/README.md

- Incomplete invariant (line 17): the fallback that builds sets from `default_reps` does not say which field receives the value. Duration logs put it in `duration`; all other log types put it in `reps` (`src/lib/routines/export-routine.ts:76-80`).
- Incomplete invariant (line 17): "When `set_targets` is empty" leaves out the `null` case, which takes the same fallback path (`src/lib/routines/export-routine.ts:57`).

## src/lib/supabase/README.md

No drift detected.

## src/store/README.md

- Missing invariant / **code bug** (line 36): `convertWeightUnit` rewrites `sets[].weight` and `weightUnit` but leaves `ActiveExercise.bestWeight` in the old unit (`src/store/workout-store.ts:394-410`). PR detection then compares the new set weight against the old best without considering the unit (`src/store/workout-store.ts:312-313`), so after a lbs-to-kg switch PRs are compared across units.
- Missing coverage (line 31): `isSetValid` returns `true` for any `logType` outside the five listed (`src/store/workout-store.ts:129-130`).
- Imprecise invariant (line 34): `pauseWorkout` and `resumeWorkout` do not check `activeWorkout`, so they change the pause fields even when no workout is active (`src/store/workout-store.ts:168-186`).

## src/types/README.md

- Hallucinated invariant (line 28): "Columns that are nullable or defaulted in `Row` are optional in `Insert`" is false for columns with SQL defaults that `database.ts` still makes required: `exercises.muscle_group` (default `'other'`, `001_initial_schema.sql:16` vs `database.ts:64`), `exercises.category` (default `'strength'`, `001:17` vs `database.ts:65`), and `routine_exercises.position` (default `0`, `001:40` vs `database.ts:114`).
- Schema mismatch (line 30): `database.ts` types `set_targets` elements as `{ reps: string; weight?: string }` (`database.ts:105,118`). The SQL column comment documents only `[{reps: string}]` (`004_per_set_targets.sql:5`), and nothing in the database enforces the shape because the column is untyped `JSONB`.
- Missing coverage (line 27): the README does not say that the RPCs are `security definer` and return an empty set when `p_user_id` is not the caller's `auth.uid()` (`011_harden_progress_rpcs_and_drop_dup_index.sql:16-17,42-43`).

## src/app/README.md

- Missing coverage: `globals.css` (imported at `layout.tsx:5`) and `favicon.ico` are not mentioned.
- Missing coverage: the body classes `antialiased min-h-screen` (`layout.tsx:34`), the Apple web app values (`statusBarStyle: "black-translucent"`, `title: "Workout"`, `layout.tsx:14-18`) and the icon `/icons/icon-192.png` (`layout.tsx:12`) are not listed.
- Missing coverage: route gating is done by `src/middleware.ts:35-45`, and no README under `src/app` names it.

## src/app/(app)/README.md

- Misleading: "Authenticated application route group", but `AppLayout` (`layout.tsx:10-38`) does no auth check. Auth comes from middleware plus a `getUser()` call in each page, and `/workout/[id]` has no page-level check (`workout/[id]/page.tsx:5-12`).
- Incomplete invariant: on active workout pages the layout also drops `pt-4` and uses `pb-8` (`layout.tsx:25-27`).
- Missing invariant: `today` (`page.tsx:16`) and `getTimeOfDay()` (`page.tsx:149-153`) use the server clock and timezone, so which routines count as "Today" depends on the server's timezone.
- Missing coverage: "My Routines" renders when `routines.length > 0` (`page.tsx:86`), so it can show an empty list when every routine is scheduled for today. Its "View all" → `/routines` link (`page.tsx:90`), the Today-card links (`page.tsx:58,62`) and the CTA targets (`page.tsx:74,78`) are undocumented.
- Missing coverage: `last_used_at` ordering uses `nullsFirst: false` (`page.tsx:33`).
- Missing side effect: every `error.tsx` here renders `ErrorView`, which calls `console.error(error)` (`src/components/ui/error-view.tsx:14-16`).

## src/app/(app)/exercises/README.md

- Missing invariant: query errors are ignored and the page falls back to `exercises ?? []` (`page.tsx:12-16,21`), so a failed query looks like an empty catalog.
- Missing coverage: the `userId={user.id}` prop passed to `ExerciseList` (`page.tsx:21`).

## src/app/(app)/history/README.md

- Missing coverage: the empty-state text (`page.tsx:32-36`).

## src/app/(app)/history/[id]/README.md

- Implied hallucination: the README says the page shows a "completed workout session", but the query has no `finished_at` filter (`page.tsx:21-26`). Unfinished sessions also render, and saving a duration writes `finished_at` (`actions.ts:13`), which finishes an in-progress workout.
- Missing invariant: `updateWorkoutFinishedAt` does no server-side check of `finishedAt` (`actions.ts:6-15`); minutes are checked only on the client (`workout-duration-editor.tsx:35-39`).
- Missing side effect: only `/history/${sessionId}` is revalidated (`actions.ts:18`); `/history` and `/` are not.
- Missing invariant: total volume sums `weight × reps` without converting units. The unit label comes from the first set that has a weight, else `"lbs"` (`page.tsx:64-65`), and the badge shows only when the total is above 0 (`page.tsx:86`).
- Missing invariant: the `workout_sets` query filters only by `session_id` (`page.tsx:45-49`) and relies on RLS plus the earlier ownership-checked session lookup.
- Missing coverage: weight column labels and visibility (`page.tsx:97-101,123`), the empty state (`page.tsx:89-91`), the editor's "Set duration" badge (`workout-duration-editor.tsx:99`) and its autofocus (`:21-23`).

## src/app/(app)/import/README.md

- Missing invariant: errors from the `exercises` queries (`page.tsx:16-19,27-30`) are ignored, so a failure leaves every name unmatched.
- Missing invariant: the two-way `includes` match means an empty or whitespace-only name matches the first library exercise (`page.tsx:34-36`).
- Missing coverage: the `resolveExercises` return shape (`page.tsx:38-45`), the tab props (`page.tsx:58,61`) and the default tab `"hevy"` (`page.tsx:52`).
- Missing coverage: `resolveExercises` is copied from `routines/import-json/page.tsx:15-42`.

## src/app/(app)/progress/README.md

- Missing coverage: both RPCs are called with `{ p_user_id: user.id }` (`page.tsx:45-46`).
- Imprecise formatting invariant: the subtitle format checks truthiness (`page.tsx:14,18`), so a set with weight 0 shows as `<reps> reps`, and a set with no reps shows no subtitle.
- Missing coverage: the empty state (`page.tsx:66-70`), and the fact that `ProgressChartsLoading` is used by `[exerciseId]/loading.tsx:1`.

## src/app/(app)/progress/[exerciseId]/README.md

- **Code/UI contradiction (confirmed)**: the query sorts ascending by `completed_at` with `.limit(200)` (`page.tsx:29-30`), which returns the **oldest** 200 sets, but the page says "Showing the latest 200 logged sets" (`page.tsx:40`).
- Hallucination by omission: `notFound()` also fires on any error from the exercise query, because `error` is never read (`page.tsx:16-22`). Errors from the `workout_sets` query are dropped silently (`page.tsx:24-30`).
- Missing coverage: `log_type` is selected but never used (`page.tsx:18,41`). The exercise lookup relies on RLS (`page.tsx:16-20`). There is no local `error.tsx`, so errors go to `../error.tsx`.

## src/app/(app)/routines/README.md

- Missing coverage: `today = new Date().getDay()` (server timezone) is passed to `RoutineListWithFilter` (`page.tsx:35,47`), and `days` defaults to `[]` (`page.tsx:31`).

## src/app/(app)/routines/[id]/README.md

- Missing invariant: the `workout_sessions` query has no `finished_at` filter (`page.tsx:30-36`), so in-progress sessions appear in the history list and the volume chart.
- Overstated invariant: rows whose `exercises` relation is null are filtered out only for display (`page.tsx:70-72`). `RoutineExportButton` receives the unfiltered `normalizedExercises` (`page.tsx:127`), which the `.sort` call on `page.tsx:71` sorts in place.
- Missing invariant: `weightUnit` comes from the first set with any `weight_unit`, even if its weight is null (`page.tsx:87`). Volume sums across mixed units (`page.tsx:93-105`).
- Missing coverage: weight column visibility and labels (`page.tsx:192-193`), duration formatting (`page.tsx:206-210`), the back link (`page.tsx:114`) and the empty state (`page.tsx:176-180`).

## src/app/(app)/routines/[id]/edit/README.md

- Missing invariant: the exercise catalog query has no `user_id`/`is_custom` filter (`page.tsx:25-28`) and relies on RLS (`001_initial_schema.sql:86-87`).
- Missing coverage: the `RoutineBuilder` props (`page.tsx:52`) and the nested exercise columns (`page.tsx:21`).

## src/app/(app)/routines/new/README.md

- Missing invariant: the exercise catalog query relies on RLS for scoping (`page.tsx:15-18`).
- Missing coverage: the `RoutineBuilder` props (`page.tsx:30`). There is no local `error.tsx`, so errors go to `../error.tsx`.

## src/app/(app)/routines/import-json/README.md

- Missing invariant: query errors inside `resolveExercises` are dropped (`page.tsx:21-26`).
- Missing invariant: an empty name matches the first library exercise (`page.tsx:29-31`).
- Missing coverage: the return shape (`page.tsx:33-40`) and the importer props (`page.tsx:57`). The function is duplicated from `import/page.tsx`. There is no local `error.tsx`.

## src/app/(app)/workout/README.md

- Imprecise: personal bests are always computed over all of the user's sets (`start/page.tsx:31-34,47-56`); only `lastSets` depends on `?routine=` (`start/page.tsx:68`).

## src/app/(app)/workout/start/README.md

- Partly wrong invariant: the `lastSets` query filters only by `session_id` (`page.tsx:80-84`), not through the `workout_sessions!inner(user_id)` join the README claims for it. Only the personal-best query uses that join (`page.tsx:31-34`).
- Missing invariant: query errors are dropped (`page.tsx:23-30,69-77,80-84`). An invalid or foreign `?routine=` silently gives `preselectedRoutine = null`.
- Missing invariant: the personal-best query has no limit and no finished filter (`page.tsx:31-34`). It includes sets from unfinished sessions, ignores units, can be cut off by the PostgREST max-rows cap, and computes each max separately (`page.tsx:50-54`).
- Missing coverage: the `WorkoutStartClient` props (`page.tsx:47,100-106`) and the `set_number` ordering (`page.tsx:84`).

## src/app/(app)/workout/[id]/README.md

- Missing invariant: there is no `getUser()`/redirect and no ownership check (`page.tsx:5-12`). The page relies on middleware and `ActiveWorkoutScreen`.
- Missing coverage: on this route the parent layout hides `Header`, `ActiveWorkoutBanner` and `BottomNav` (`(app)/layout.tsx:14,20-21,34`).

## src/app/auth/README.md

- Missing coverage: access to `/auth/*` is controlled by `src/middleware.ts:33-45`.

## src/app/auth/callback/README.md

- Missing invariant: the `{ error }` from `exchangeCodeForSession` is ignored (`route.ts:10`). A failed exchange still redirects to `/`, and the middleware then bounces the user to `/auth/login` with no error message.
- Missing coverage: there is no `next`/return-to parameter; only `code` is read (`route.ts:6`).

## src/app/auth/login/README.md

- Missing invariant: signed-in users are redirected away by `src/middleware.ts:41-45`.

## src/app/auth/signup/README.md

- Missing invariant: signed-in users are redirected away by `src/middleware.ts:41-45`.

## src/components/README.md

No drift detected.

## src/components/auth/README.md

No drift detected.

## src/components/exercises/README.md

- Missing coverage (selection contract): `onSelect` is called only from the sticky "Add N Exercise(s)" button, which shows when `selectable && selectedIds.size > 0`, and it clears the selection afterwards (`exercise-list.tsx:164-168,633-639`). In selectable mode a card click toggles selection, and detail opens only through the Info button (`:182-185,220-227`).
- Missing invariant: exercises shown under `Recent` are left out of `My Exercises` / `All Exercises` (`:139,145`).
- Missing invariant (shared form state): `openEdit` writes into the same `new*` state the `add` view uses (`:263-268`), and a successful add resets only `newName`/`newGifUrl` (`:255-256`), so the add form can open pre-filled with stale values.
- Probably unreachable: the README says the delete confirm "is disabled while `saving`", but `AlertDialogAction` renders inside `DialogPrimitive.Close` (`ui/alert-dialog.tsx:85-99`), so the dialog closes on click before the disabled state and the "Deleting…" label can show.
- Missing side-effect detail: the recent-exercises effect ignores Supabase errors and filters `workout_sets` by `session_id` only (`:98-109`).

## src/components/import/README.md

- Missing invariant (abort semantics): an exercise insert failure, routine lookup failure, session upsert error or missing mapping throws and aborts the import partway through (`hevy-import-client.tsx:110,131,181,217`). Exercises, routines and sessions already written stay in the database, and the UI returns to `"preview"` (`:284-289`).
- Incomplete rollback claim: `buildRoutineExerciseRows` can throw "Missing exercise id" (`hevy-import-utils.ts:402-407`) after the `routines` insert (`hevy-import-client.tsx:142-156`), which leaves an empty routine with no rollback.
- Contradiction: `failedSessions` also counts failed repairs of existing sessions, where nothing is rolled back (`:246-248`), yet the UI labels the count "Sessions rolled back" (`hevy-import-summary-card.tsx:28`, `hevy-import-client.tsx:282`).
- Missing invariant: existing routines are matched by exact name and reused without touching their `routine_exercises` (`:124-137`). A failed routine insert is skipped with `console.warn` (`:148-151`).
- Missing coverage: how set rows are built. `weight_unit` is always `"lbs"`, `completed_at` is the session start, `set_number = set_index + 1`, the `is_bodyweight` rule, and `set_type`/`rpe`/`distance_miles` are dropped (`:176-195`).
- Missing invariant (exclusion keying): exclusions and remaps are keyed by raw `exercise_title` (`:85,154,178`), but the preview de-duplicates by normalized name (`hevy-import-utils.ts:289-297`). A variant spelling of an excluded exercise throws "Missing exercise mapping" (`:180-181`).
- Missing coverage: `inferMuscleGroup` uses ordered, first-match-wins patterns with a fallback to `other`/`other` (`hevy-import-utils.ts:33-116`). `parseCSV` returns empty for fewer than 2 lines (`:172`) and throws `Missing required header: <name>` (`:189-192`).

## src/components/layout/README.md

No drift detected.

## src/components/progress/README.md

- Missing invariant: the `"MMM d"` day key has no year (`progress-charts.tsx:82`), so sessions from different years on the same date, and multiple sessions on one day, are merged into one point.
- Missing coverage: the empty state (`:126-132`) and the custom `SetsTooltip` (`:58-69`).
- Missing detail: the truthy `weight` check means weight `0` is not counted as weighted (`:103`), and the PR unit falls back to `"lbs"` (`:149`).

## src/components/routines/README.md

- Missing invariant: on the create path, if the `routine_exercises` insert fails, the new `routines` row is not deleted, which leaves an empty routine (`routine-builder-save.ts:82-92`).
- Missing invariant (update path): the `name/days/updated_at` update is committed first and never reverted (`:51-55`). Restore runs only when `originalRows.length > 0` (`:66`), yet `RoutineBuilder` always says "Your existing exercises were restored." (`routine-builder.tsx:155`).
- Imprecise: `JsonRoutineImporter` day matching is case-insensitive, and numeric days are checked only for `>= 0`, so `7` or `9` reach `saveRoutine` (`json-routine-importer.tsx:194-197`).
- Missing invariants: errors from the `routine_id` lookup are ignored and the importer falls back to creating a routine (`:156-162`). JSON keys override resolver fields (`:149`). Skipping unmatched exercises depends on a falsy `exerciseId` (`:178-190,329`).
- Side Effects omits the `console.error` calls (`routine-builder.tsx:154`, `json-routine-importer.tsx:168,204`, `routine-export-button.tsx:27`) and the "Invalid JSON" / "Failed to resolve exercises" toasts (`json-routine-importer.tsx:135,140,167`).
- The export filename slug keeps characters such as `/` and `:` (`routine-export-button.tsx:23`).
- Missing coverage: the `RoutineListWithFilter` `today` prop and "Clear" chip (`routine-list-with-filter.tsx:19-22,57-65`). In-place sorts of prop arrays (`:85`, `routine-builder.tsx:41-42`).
- Missing detail: remove-set always removes the last set (`routine-exercise-card.tsx:64`). `addSet` copies only `reps` (`routine-builder.tsx:104-105`). New exercises default to 3 sets and `restSeconds: 0` (`:92-95`).

## src/components/ui/README.md

- Missing interface detail: `DialogFooter` takes `showCloseButton`, default `false` (`dialog.tsx:93-116`). `SheetContent` defaults to `side = "right"` (`sheet.tsx:42`). `AlertDialogAction` takes `disabled` (`alert-dialog.tsx:85`).
- Missing consequence: `AlertDialogAction` closes the dialog on click (`alert-dialog.tsx:87-98`) before an async `onClick` finishes, so consumer labels such as "Deleting…", "Saving…" and "Discarding…" are probably never visible (`routines/routine-delete-button.tsx:63`, `exercises/exercise-list.tsx:353`, `workout/finish-workout-dialog.tsx:41`, `workout/active-workout-banner.tsx:64`). This depends on how each caller controls `open`.

## src/components/workout/README.md

- **Unreachable branch (confirmed)**: the README says hydration "clears local state if matching" when the session is missing or finished, but the `endWorkout()` branch (`active-workout-screen.tsx:114-117`) can never run, because the effect already returns early when `activeWorkout.sessionId === sessionId` (`:97-100`).
- Missing invariant: hydrating a different unfinished session silently replaces the local `activeWorkout` (`:267-273`). The previous session stays unfinished in the database. Exercises are rebuilt from the current routine template with `restSeconds ?? 90` (`:185-236`).
- Missing invariant: an invalid set completion adds the set to `invalidSetIds` and shows a toast (`:449-462`, `active-workout-exercise-card.tsx:243-246`).
- Missing side effect: choosing a nonzero rest preset also starts the rest timer (`active-workout-exercise-card.tsx:117-121`).
- **Partial-failure gap**: if the `routine_exercises` fetch fails, `saveActiveWorkout` throws (`active-workout-session-actions.ts:71-76`) after sets were inserted and `finished_at` was committed. `handleFinish` keeps the local state (`active-workout-screen.tsx:508-511`), so a retry would insert the sets again.
- `routineSyncWarning` cannot detect a failed `last_used_at` update, because Supabase resolves with `{ error }` and does not reject (`active-workout-session-actions.ts:150-159`).
- Missing invariant: routine targets are overwritten only for exercises with completed sets (`:99-108`). `position` is written 1-based here (`:93,128`) but 0-based by `saveRoutine` (`routines/routine-builder-save.ts:29`).
- Overstated: "logging failures via `console.error`". Both the banner delete (`active-workout-banner.tsx:36`) and `discardActiveWorkout` (`active-workout-session-actions.ts:165-168`) ignore the returned `{ error }`.
- **Missing side effect (confirmed)**: `discardActiveAndStart` deletes every unfinished `workout_sessions` row for the user (`workout-start-client.tsx:88`).
- Imprecise: the unfinished-session lookup is limited to the same `routine_id` (or `IS NULL`) with `limit(1)` (`:115-124`), and a local routine-mismatch check runs first (`:105-108`).
- Hallucination: the README says sets are pre-filled from `personalBests`. They only seed `bestWeight/bestReps/bestDuration` (`:175,186-188`). Set values come from `set_targets`/`default_reps` and `lastSets` (`:173-204`).
- Missing invariant: `onOpenChange(false)` on the conflict dialog calls `router.back()` when `preselectedRoutine` is set (`:254-258`), so confirming "Discard & start new" can fire `router.back()` while `discardActiveAndStart` goes on to `router.push` (`:270-273`).
- Side Effects omits `console.error` (`active-workout-screen.tsx:509,525`), `console.warn("Routine sync warning")` (`active-workout-session-actions.ts:157`) and the `visibilitychange` handler (`active-workout-screen.tsx:297-301`).
