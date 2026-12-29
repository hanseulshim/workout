import { toKg } from "@/lib/personal-bests";
import { convertResult, isResultUnit } from "@/lib/set-details";
import type { ResultUnit, SetTag } from "@/types/database";

export interface TestSourceSet {
  weight: number | null;
  weight_unit: string;
  reps: number | null;
  duration_seconds: number | null;
  result?: number | null;
  result_unit?: ResultUnit | string | null;
  tag?: SetTag | null;
}

interface TestMetric {
  kind: "result" | "weight" | "duration" | "reps";
  value: number;
  format: (delta: number) => string;
}

export interface TestDay<T> {
  day: string;
  /** The day's best test set. */
  set: T;
  /** Signed change from the previous test day measured the same way; null for the first one. */
  change: string | null;
  improved: boolean;
}

/** Stretches are measured as distance left to the floor, so a smaller number is progress. */
export function isLowerResultBetter(category: string | null | undefined, unit: ResultUnit | null): boolean {
  return category === "stretching" && (unit === "in" || unit === "cm");
}

export function betterResult(a: number, b: number, lowerIsBetter: boolean): number {
  return lowerIsBetter ? Math.min(a, b) : Math.max(a, b);
}

/** What a retest is judged on: result first (it's what tests measure), then load, hold time, reps. */
function testMetric(s: TestSourceSet, resultUnit: ResultUnit | null): TestMetric | null {
  if (s.result != null && isResultUnit(s.result_unit) && resultUnit) {
    const value = convertResult(Number(s.result), s.result_unit, resultUnit);
    if (value !== null) {
      return { kind: "result", value, format: (d) => (resultUnit === "rsi" ? d.toFixed(2) : `${Number(d.toFixed(1))} ${resultUnit}`) };
    }
  }
  if (s.weight) {
    return { kind: "weight", value: toKg(Number(s.weight), s.weight_unit), format: (d) => `${Number((s.weight_unit === "lbs" ? d * 2.20462 : d).toFixed(1))} ${s.weight_unit}` };
  }
  if (s.duration_seconds) return { kind: "duration", value: s.duration_seconds, format: (d) => `${Math.round(d)}s` };
  if (s.reps != null) return { kind: "reps", value: s.reps, format: (d) => `${d} reps` };
  return null;
}

const KIND_PRIORITY: TestMetric["kind"][] = ["result", "weight", "duration", "reps"];
const EPSILON = 1e-6;

/**
 * One entry per test day (newest first): the day's best test set, compared with the best from
 * the previous test day. Expects sets in chronological order. Equal loads are split by reps.
 */
export function summarizeTestDays<T extends TestSourceSet>(
  sets: T[],
  { dayOf, resultUnit, lowerIsBetter }: { dayOf: (set: T) => string; resultUnit: ResultUnit | null; lowerIsBetter: boolean },
): TestDay<T>[] {
  const bestByDay = new Map<string, { set: T; metric: TestMetric }>();
  const direction = (kind: TestMetric["kind"]) => (kind === "result" && lowerIsBetter ? -1 : 1);

  for (const set of sets) {
    if (set.tag !== "test") continue;
    const metric = testMetric(set, resultUnit);
    if (!metric) continue;
    const day = dayOf(set);
    const current = bestByDay.get(day);
    if (!current) {
      bestByDay.set(day, { set, metric });
      continue;
    }
    const priority = KIND_PRIORITY.indexOf(current.metric.kind) - KIND_PRIORITY.indexOf(metric.kind);
    const gain = (metric.value - current.metric.value) * direction(metric.kind);
    const tieBreak = metric.kind === "weight" && Math.abs(gain) < EPSILON && (set.reps ?? 0) > (current.set.reps ?? 0);
    if (priority > 0 || (priority === 0 && (gain > EPSILON || tieBreak))) bestByDay.set(day, { set, metric });
  }

  const previousByKind = new Map<TestMetric["kind"], { set: T; metric: TestMetric }>();
  const days: TestDay<T>[] = [];
  for (const [day, entry] of bestByDay) {
    const { set, metric } = entry;
    const previous = previousByKind.get(metric.kind);
    previousByKind.set(metric.kind, entry);

    let change: string | null = null;
    let improved = false;
    if (previous) {
      let delta = metric.value - previous.metric.value;
      let format = metric.format;
      if (metric.kind === "weight" && Math.abs(delta) < EPSILON) {
        delta = (set.reps ?? 0) - (previous.set.reps ?? 0);
        format = (d) => `${d} reps`;
      }
      change = Math.abs(delta) < EPSILON ? "no change" : `${delta > 0 ? "+" : "−"}${format(Math.abs(delta))}`;
      improved = delta * direction(metric.kind) > EPSILON;
    }
    days.push({ day, set, change, improved });
  }
  return days.reverse();
}
