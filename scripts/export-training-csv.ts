/**
 * Export logged workout sets for a date range to CSV for analysis.
 *
 * Usage:
 *   bun scripts/export-training-csv.ts                       # last 7 days, lbs
 *   bun scripts/export-training-csv.ts --days 14 --unit kg
 *   bun scripts/export-training-csv.ts --start 2026-11-23 --end 2026-11-29
 *
 * Writes two files to the current directory:
 *   workout_sets_<start>_to_<end>.csv     one row per completed set
 *   workout_summary_<start>_to_<end>.csv  one row per exercise, compared with
 *                                         the previous period of equal length
 *
 * Auth: signs in as you with NEXT_PUBLIC_SUPABASE_URL and
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (Bun loads .env automatically), so RLS
 * scopes every query to your own data. Credentials come from WORKOUT_EMAIL /
 * WORKOUT_PASSWORD or are prompted for. Only finished sessions are included.
 */
import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";

export type Unit = "kg" | "lbs";

export interface SetRecord {
  sessionId: string;
  sessionName: string;
  routineName: string | null;
  sessionStartedAt: Date;
  sessionFinishedAt: Date;
  exerciseName: string;
  muscleGroup: string;
  equipmentType: string;
  logType: string;
  setNumber: number;
  reps: number | null;
  weight: number | null;
  weightUnit: Unit;
  durationSeconds: number | null;
  isBodyweight: boolean;
  completedAt: Date;
  /** "warmup" sets are listed but left out of the summary; "test" marks benchmark sets. */
  tag?: "warmup" | "test" | null;
  rir?: number | null;
  result?: number | null;
  resultUnit?: string | null;
  note?: string | null;
}

export interface Period {
  start: Date; // inclusive, local midnight
  end: Date; // exclusive, local midnight after the last day
}

const LBS_PER_KG = 2.20462;
const KG_PER_LB = 0.453592;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Log types where weight × reps is meaningful training volume. Assisted weight
// is a counterweight, and bodyweight/duration sets have no logged load.
const LOADED_LOG_TYPES = new Set(["weight_reps", "weighted_bodyweight"]);
// Epley gets unreliable at high reps, so e1RM is only reported up to this.
const MAX_REPS_FOR_E1RM = 12;

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function convertWeight(weight: number, from: Unit, to: Unit): number {
  if (from === to) return weight;
  return round2(from === "kg" ? weight * LBS_PER_KG : weight * KG_PER_LB);
}

/** Epley estimated one-rep max; null when it isn't meaningful. */
export function estimateOneRepMax(weight: number | null, reps: number | null): number | null {
  if (weight === null || reps === null || weight <= 0 || reps < 1 || reps > MAX_REPS_FOR_E1RM) {
    return null;
  }
  return round2(reps === 1 ? weight : weight * (1 + reps / 30));
}

export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseLocalDate(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Invalid date "${s}", expected YYYY-MM-DD`);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (localDateKey(d) !== s) throw new Error(`Invalid date "${s}"`);
  return d;
}

function addDays(d: Date, n: number): Date {
  // Calendar arithmetic (not ms) so DST changes don't shift midnight.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Resolve CLI args into the analysis period. `now` is injectable for tests. */
export function resolvePeriod(
  args: { start?: string; end?: string; days?: number },
  now: Date = new Date()
): Period {
  if (args.start || args.end) {
    if (!args.start || !args.end) throw new Error("--start and --end must be used together");
    const start = parseLocalDate(args.start);
    const end = addDays(parseLocalDate(args.end), 1);
    if (end <= start) throw new Error("--end must be on or after --start");
    return { start, end };
  }
  const days = args.days ?? 7;
  if (!Number.isInteger(days) || days < 1) throw new Error("--days must be a positive integer");
  const end = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), 1);
  return { start: addDays(end, -days), end };
}

export function previousPeriod(p: Period): Period {
  const days = Math.round((p.end.getTime() - p.start.getTime()) / DAY_MS);
  return { start: addDays(p.start, -days), end: p.start };
}

function inPeriod(d: Date, p: Period): boolean {
  return d >= p.start && d < p.end;
}

/** CSV-escape a cell; text cells are also guarded against spreadsheet formula injection. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: (string | number | boolean | null)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

function loadedWeight(s: SetRecord, unit: Unit): number | null {
  return s.weight === null ? null : convertWeight(s.weight, s.weightUnit, unit);
}

function setVolume(s: SetRecord, unit: Unit): number | null {
  if (!LOADED_LOG_TYPES.has(s.logType)) return null;
  const w = loadedWeight(s, unit);
  if (w === null || s.reps === null) return null;
  return round2(w * s.reps);
}

function setE1rm(s: SetRecord, unit: Unit): number | null {
  if (!LOADED_LOG_TYPES.has(s.logType)) return null;
  return estimateOneRepMax(loadedWeight(s, unit), s.reps);
}

export function buildSetRows(sets: SetRecord[], unit: Unit) {
  const header = [
    "date", "day", "session", "routine", "session_minutes",
    "exercise", "muscle_group", "equipment", "log_type", "set_number",
    "reps", `weight_${unit}`, "logged_weight", "logged_unit", "duration_seconds",
    "is_bodyweight", `volume_${unit}`, `e1rm_${unit}`, "completed_at",
    "tag", "rir", "result", "result_unit", "note",
  ];
  const sorted = [...sets].sort(
    (a, b) =>
      a.sessionStartedAt.getTime() - b.sessionStartedAt.getTime() ||
      a.completedAt.getTime() - b.completedAt.getTime() ||
      a.setNumber - b.setNumber
  );
  const rows = sorted.map((s) => [
    localDateKey(s.sessionStartedAt),
    DAY_NAMES[s.sessionStartedAt.getDay()],
    s.sessionName,
    s.routineName,
    Math.round((s.sessionFinishedAt.getTime() - s.sessionStartedAt.getTime()) / 60000),
    s.exerciseName,
    s.muscleGroup,
    s.equipmentType,
    s.logType,
    s.setNumber,
    s.reps,
    loadedWeight(s, unit),
    s.weight,
    s.weight === null ? null : s.weightUnit,
    s.durationSeconds,
    s.isBodyweight,
    setVolume(s, unit),
    setE1rm(s, unit),
    s.completedAt.toISOString(),
    s.tag ?? null,
    s.rir ?? null,
    s.result ?? null,
    s.result == null ? null : s.resultUnit ?? null,
    s.note ?? null,
  ]);
  return { header, rows };
}

interface ExerciseAgg {
  sessions: Set<string>;
  sets: number;
  reps: number;
  volume: number;
  durationSeconds: number;
  topWeight: number | null;
  topWeightReps: number | null;
  bestE1rm: number | null;
}

/** Warm-up sets are excluded so they don't dilute volume or trends. */
function aggregate(sets: SetRecord[], unit: Unit): Map<string, ExerciseAgg> {
  const out = new Map<string, ExerciseAgg>();
  for (const s of sets) {
    if (s.tag === "warmup") continue;
    let a = out.get(s.exerciseName);
    if (!a) {
      a = { sessions: new Set(), sets: 0, reps: 0, volume: 0, durationSeconds: 0, topWeight: null, topWeightReps: null, bestE1rm: null };
      out.set(s.exerciseName, a);
    }
    a.sessions.add(s.sessionId);
    a.sets += 1;
    a.reps += s.reps ?? 0;
    a.durationSeconds += s.durationSeconds ?? 0;
    a.volume += setVolume(s, unit) ?? 0;
    const w = LOADED_LOG_TYPES.has(s.logType) ? loadedWeight(s, unit) : null;
    if (w !== null && (a.topWeight === null || w > a.topWeight || (w === a.topWeight && (s.reps ?? 0) > (a.topWeightReps ?? 0)))) {
      a.topWeight = w;
      a.topWeightReps = s.reps;
    }
    const e = setE1rm(s, unit);
    if (e !== null && (a.bestE1rm === null || e > a.bestE1rm)) a.bestE1rm = e;
  }
  return out;
}

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return round2(((current - previous) / previous) * 100);
}

/**
 * One row per exercise trained in `current`, with the same metrics for the
 * previous period alongside. `sets` may contain both periods.
 */
export function buildSummaryRows(sets: SetRecord[], current: Period, unit: Unit) {
  const prev = previousPeriod(current);
  const curSets = sets.filter((s) => inPeriod(s.sessionStartedAt, current));
  const cur = aggregate(curSets, unit);
  const before = aggregate(sets.filter((s) => inPeriod(s.sessionStartedAt, prev)), unit);
  const meta = new Map(curSets.map((s) => [s.exerciseName, s]));

  const header = [
    "exercise", "muscle_group", "log_type", "sessions", "sets", "total_reps",
    `volume_${unit}`, `top_weight_${unit}`, "top_weight_reps", `best_e1rm_${unit}`, "total_duration_seconds",
    "prev_sets", `prev_volume_${unit}`, `prev_best_e1rm_${unit}`, "volume_change_pct", "e1rm_change_pct", "new_e1rm_pr",
  ];
  const rows = [...cur.entries()]
    .sort(([a], [b]) => {
      const ma = meta.get(a)!.muscleGroup;
      const mb = meta.get(b)!.muscleGroup;
      return ma.localeCompare(mb) || a.localeCompare(b);
    })
    .map(([name, a]) => {
      const p = before.get(name);
      const m = meta.get(name)!;
      return [
        name, m.muscleGroup, m.logType, a.sessions.size, a.sets, a.reps,
        round2(a.volume) || null, a.topWeight, a.topWeight === null ? null : a.topWeightReps, a.bestE1rm, a.durationSeconds || null,
        p?.sets ?? 0, p ? round2(p.volume) || null : null, p?.bestE1rm ?? null,
        p && a.volume ? pctChange(a.volume, p.volume) : null,
        p?.bestE1rm && a.bestE1rm ? pctChange(a.bestE1rm, p.bestE1rm) : null,
        a.bestE1rm !== null && p?.bestE1rm != null ? a.bestE1rm > p.bestE1rm : null,
      ];
    });
  return { header, rows };
}

export function parseArgs(argv: string[]): { start?: string; end?: string; days?: number; unit: Unit } {
  const out: { start?: string; end?: string; days?: number; unit: Unit } = { unit: "lbs" };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const val = argv[i + 1];
    const need = () => {
      if (val === undefined || val.startsWith("--")) throw new Error(`${flag} needs a value`);
      i++;
      return val;
    };
    if (flag === "--start") out.start = need();
    else if (flag === "--end") out.end = need();
    else if (flag === "--days") out.days = Number(need());
    else if (flag === "--unit") {
      const u = need();
      if (u !== "kg" && u !== "lbs") throw new Error('--unit must be "kg" or "lbs"');
      out.unit = u;
    } else throw new Error(`Unknown argument: ${flag}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Supabase I/O

type One<T> = T | T[] | null;
const one = <T>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);

interface RawSet {
  set_number: number;
  reps: number | null;
  weight: number | null;
  weight_unit: Unit;
  duration_seconds: number | null;
  is_bodyweight: boolean;
  completed_at: string;
  tag: "warmup" | "test" | null;
  rir: number | null;
  result: number | null;
  result_unit: string | null;
  note: string | null;
  exercises: One<{ name: string; muscle_group: string; equipment_type: string; log_type: string }>;
  workout_sessions: One<{
    id: string;
    name: string;
    started_at: string;
    finished_at: string | null;
    routines: One<{ name: string }>;
  }>;
}

function prompt(rl: readline.Interface, q: string): Promise<string> {
  return new Promise((resolve) => rl.question(q, resolve));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const period = resolvePeriod(args);
  const fetchFrom = previousPeriod(period).start;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set (see .env.example)");
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  let email = process.env.WORKOUT_EMAIL;
  let password = process.env.WORKOUT_PASSWORD;
  if (!email || !password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      email ||= (await prompt(rl, "Email: ")).trim();
      password ||= await prompt(rl, "Password: ");
    } finally {
      rl.close();
    }
  }
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: email!, password: password! });
  if (authError || !auth.user) throw new Error(`Sign-in failed: ${authError?.message ?? "no user"}`);
  const userId = auth.user.id;

  const PAGE = 1000;
  const raw: RawSet[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("workout_sets")
      .select(
        "set_number, reps, weight, weight_unit, duration_seconds, is_bodyweight, completed_at, tag, rir, result, result_unit, note, " +
          "exercises(name, muscle_group, equipment_type, log_type), " +
          "workout_sessions!inner(id, name, started_at, finished_at, user_id, routines(name))"
      )
      .eq("workout_sessions.user_id", userId)
      .not("workout_sessions.finished_at", "is", null)
      .gte("workout_sessions.started_at", fetchFrom.toISOString())
      .lt("workout_sessions.started_at", period.end.toISOString())
      .order("completed_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Failed to fetch sets: ${error.message}`);
    raw.push(...((data ?? []) as unknown as RawSet[]));
    if (!data || data.length < PAGE) break;
  }

  const sets: SetRecord[] = [];
  for (const r of raw) {
    const session = one(r.workout_sessions);
    const ex = one(r.exercises);
    if (!session || !session.finished_at) continue;
    sets.push({
      sessionId: session.id,
      sessionName: session.name,
      routineName: one(session.routines)?.name ?? null,
      sessionStartedAt: new Date(session.started_at),
      sessionFinishedAt: new Date(session.finished_at),
      exerciseName: ex?.name ?? "Unknown exercise",
      muscleGroup: ex?.muscle_group ?? "other",
      equipmentType: ex?.equipment_type ?? "other",
      logType: ex?.log_type ?? "weight_reps",
      setNumber: r.set_number,
      reps: r.reps,
      weight: r.weight === null ? null : Number(r.weight),
      weightUnit: r.weight_unit,
      durationSeconds: r.duration_seconds,
      isBodyweight: r.is_bodyweight,
      completedAt: new Date(r.completed_at),
      tag: r.tag,
      rir: r.rir,
      result: r.result === null ? null : Number(r.result),
      resultUnit: r.result_unit,
      note: r.note,
    });
  }

  const current = sets.filter((s) => inPeriod(s.sessionStartedAt, period));
  const label = `${localDateKey(period.start)}_to_${localDateKey(addDays(period.end, -1))}`;
  const setsCsv = buildSetRows(current, args.unit);
  const summaryCsv = buildSummaryRows(sets, period, args.unit);

  const setsPath = path.join(process.cwd(), `workout_sets_${label}.csv`);
  const summaryPath = path.join(process.cwd(), `workout_summary_${label}.csv`);
  fs.writeFileSync(setsPath, toCsv(setsCsv.header, setsCsv.rows), "utf-8");
  fs.writeFileSync(summaryPath, toCsv(summaryCsv.header, summaryCsv.rows), "utf-8");

  const sessionCount = new Set(current.map((s) => s.sessionId)).size;
  console.log(`${label.replace("_to_", " → ")}: ${sessionCount} sessions, ${current.length} sets, ${summaryCsv.rows.length} exercises`);
  console.log(`Wrote ${path.relative(process.cwd(), setsPath)}`);
  console.log(`Wrote ${path.relative(process.cwd(), summaryPath)}`);
}

// Bun sets import.meta.main when this file is the entry point (not when imported by tests).
if ((import.meta as ImportMeta & { main?: boolean }).main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
