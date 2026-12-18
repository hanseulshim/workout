# lib

## Overview

Shared client and server utility modules: Web Audio rest-timer chimes, Tailwind class-name composition, routine export helpers, and Supabase SSR client factories.

## Interface

- `unlockAudio()` `[audio.ts:unlockAudio]`: If the shared context is not running after a resume attempt (iOS `"interrupted"`, or still not running more than 2 s after the first try), it closes the context and creates a new one within the gesture (`[audio.ts:replaceStuckContext]`). Otherwise it lazily creates the shared `AudioContext` (via the private `getOrCreateContext`) and plays a 1-sample silent buffer. If the context is `"suspended"`, it calls `ctx.resume()` first and plays the silence after the resume resolves. Call it from a user gesture to unlock audio (required on iOS Safari). Safe to call repeatedly.
- `keepAudioAlive()` `[audio.ts:keepAudioAlive]`: Plays a silent buffer when the shared `AudioContext` is `"running"`, or calls `resume()` when it is `"suspended"`, so the browser does not auto-suspend it.
- `playRestChime()` `[audio.ts:playRestChime]`: Schedules an ascending C5 → E5 → G5 (523.25 / 659.25 / 783.99 Hz) sine-wave triad, 0.14 s apart, each note lasting 0.5 s with gain ramping to 0.28 and decaying to 0.001 (`[audio.ts:scheduleChime]`).
- `cn(...inputs)` `[utils.ts:cn]`: Merges conditional class names via `clsx` and resolves Tailwind CSS conflicts via `tailwind-merge` (`twMerge(clsx(inputs))`).
- [routines](./routines/README.md): Routine JSON serialization and client-side file download helpers.
- [supabase](./supabase/README.md): Browser and Next.js server Supabase SSR client factories.

- `getLocalDayAndHour(timeZone, now?)` `[user-time.ts:getLocalDayAndHour]` returns `{ day: 0–6 (Sunday = 0, matching routines.days), hour: 0–23 }` in the given IANA zone, falling back to the runtime zone when the value is missing or invalid (`[user-time.ts:isValidTimeZone]`). `getTimeOfDay(hour)` buckets the hour into morning (<12), afternoon (<17) or evening. `TIMEZONE_COOKIE = "tz"`.
- `getUserLocalTime(now?)` `[user-time-server.ts:getUserLocalTime]` (server-only, uses `next/headers` `cookies()`) applies `getLocalDayAndHour` to the `tz` cookie. Keep it out of client bundles. Client code imports only `user-time.ts`.
- `fetchPersonalBests(supabase, userId, exerciseIds?)` `[personal-bests.ts:fetchPersonalBests]` pages through every set in the user's *finished* sessions (past the 1000-row PostgREST cap) and reduces them with `reduceBests` to per-exercise `{ weightKg, weightSet, reps, duration }`. Weights are normalized to kg (`toKg`) so kg and lbs sets compare correctly; weight ties go to the set with more reps.

## Invariants

- All audio helpers return immediately outside a browser (`typeof window === "undefined"`). They fail silently if `AudioContext` / `webkitAudioContext` is unavailable or construction throws (`getOrCreateContext` returns `null`) `[audio.ts:getOrCreateContext]`, `[audio.ts:unlockAudio]`, `[audio.ts:keepAudioAlive]`, `[audio.ts:playRestChime]`.
- A single module-level `AudioContext` (`sharedCtx`) is reused across calls and recreated only when it is `null` or its state is `"closed"` `[audio.ts:getOrCreateContext]`.
- A rejected `ctx.resume()` is swallowed in `unlockAudio` and `keepAudioAlive`. In `playRestChime`, a rejected resume falls back to scheduling the chime anyway `[audio.ts:unlockAudio]`, `[audio.ts:keepAudioAlive]`, `[audio.ts:playRestChime]`.
- `playRestChime` expects `unlockAudio` to have been called from a prior user gesture on browsers that enforce autoplay policies. Without that, it may be silent `[audio.ts:playRestChime]`.

## Side Effects

- Mutates the module-level `sharedCtx` singleton and calls the browser Web Audio API (`AudioContext`, `createBuffer`, `createBufferSource`, `createOscillator`, `createGain`, `resume`). `playRestChime` produces audible sound `[audio.ts:getOrCreateContext]`, `[audio.ts:playSilence]`, `[audio.ts:scheduleChime]`.

## Verification

```bash
bun test
npm run lint && npm run build
```
