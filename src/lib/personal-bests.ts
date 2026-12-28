import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResultUnit, SetTag, WeightUnit } from "@/types/database";
import { isResultUnit } from "@/lib/set-details";

const LBS_PER_KG = 2.20462;

export function toKg(weight: number, unit: WeightUnit | string): number {
  return unit === "lbs" ? weight / LBS_PER_KG : weight;
}

/** All-time bests for one exercise. `weightKg` is normalized so kg and lbs sets compare correctly. */
export interface PersonalBest {
  weightKg: number | null;
  /** The set that holds the weight record, in the unit it was logged (ties go to more reps). */
  weightSet?: { weight: number; unit: string; reps: number | null };
  reps: number | null;
  duration: number | null;
  /** Unit of the most recently logged result, so result tracking turns itself back on. */
  resultUnit?: ResultUnit | null;
}

export const EMPTY_BEST: PersonalBest = { weightKg: null, reps: null, duration: null };

export interface BestSourceSet {
  exercise_id: string;
  weight: number | null;
  weight_unit: WeightUnit | string;
  reps: number | null;
  duration_seconds: number | null;
  tag?: SetTag | null;
  result_unit?: ResultUnit | string | null;
  completed_at?: string;
}

/** Warm-up sets never count toward records. */
export function reduceBests(sets: BestSourceSet[]): Record<string, PersonalBest> {
  const bests: Record<string, PersonalBest> = {};
  const resultUnitAt: Record<string, string> = {};
  for (const s of sets) {
    if (s.tag === "warmup") continue;
    const current = bests[s.exercise_id] ?? { ...EMPTY_BEST };
    if (isResultUnit(s.result_unit) && (resultUnitAt[s.exercise_id] ?? "") <= (s.completed_at ?? "")) {
      resultUnitAt[s.exercise_id] = s.completed_at ?? "";
      current.resultUnit = s.result_unit;
    }
    if (s.weight != null) {
      const kg = toKg(Number(s.weight), s.weight_unit);
      const tie = current.weightKg !== null && Math.abs(kg - current.weightKg) < 1e-6;
      if (current.weightKg === null || (kg > current.weightKg && !tie) || (tie && (s.reps ?? 0) > (current.weightSet?.reps ?? 0))) {
        current.weightKg = tie ? current.weightKg : kg;
        current.weightSet = { weight: Number(s.weight), unit: s.weight_unit, reps: s.reps };
      }
    }
    if (s.reps != null && (current.reps === null || s.reps > current.reps)) current.reps = s.reps;
    if (s.duration_seconds != null && (current.duration === null || s.duration_seconds > current.duration)) {
      current.duration = s.duration_seconds;
    }
    bests[s.exercise_id] = current;
  }
  return bests;
}

const PAGE = 1000;

/**
 * Loads every set the user logged in *finished* sessions (paging past PostgREST's
 * 1000-row cap) and reduces them to per-exercise bests. The in-progress session is
 * excluded so its own sets never become the baseline they are compared against.
 */
export async function fetchPersonalBests(
  supabase: SupabaseClient,
  userId: string,
  exerciseIds?: string[],
): Promise<Record<string, PersonalBest>> {
  if (exerciseIds && exerciseIds.length === 0) return {};
  const rows: BestSourceSet[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from("workout_sets")
      .select("id, exercise_id, weight, weight_unit, reps, duration_seconds, tag, result_unit, completed_at, workout_sessions!inner(user_id, finished_at)")
      .eq("workout_sessions.user_id", userId)
      .not("workout_sessions.finished_at", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (exerciseIds) query = query.in("exercise_id", exerciseIds);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as BestSourceSet[]));
    if (!data || data.length < PAGE) break;
  }
  return reduceBests(rows);
}
