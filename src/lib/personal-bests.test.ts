import { describe, expect, test } from "bun:test";
import { reduceBests, toKg } from "./personal-bests";

describe("reduceBests", () => {
  test("normalizes units, keeps the record set, and prefers more reps on ties", () => {
    const bests = reduceBests([
      { exercise_id: "e", weight: 100, weight_unit: "kg", reps: 3, duration_seconds: null },
      { exercise_id: "e", weight: 200, weight_unit: "lbs", reps: 10, duration_seconds: null },
      { exercise_id: "e", weight: 100, weight_unit: "kg", reps: 5, duration_seconds: null },
      { exercise_id: "p", weight: null, weight_unit: "lbs", reps: 12, duration_seconds: 60 },
    ]);
    expect(bests.e.weightKg).toBe(100); // 100 kg beats 200 lbs (~90.7 kg)
    expect(bests.e.weightSet).toEqual({ weight: 100, unit: "kg", reps: 5 });
    expect(bests.e.reps).toBe(10);
    expect(bests.p).toEqual({ weightKg: null, reps: 12, duration: 60 });
    expect(toKg(220.462, "lbs")).toBeCloseTo(100);
  });

  test("ignores warm-ups and remembers the latest result unit", () => {
    const bests = reduceBests([
      { exercise_id: "j", weight: 300, weight_unit: "lbs", reps: 1, duration_seconds: null, tag: "warmup" },
      { exercise_id: "j", weight: 100, weight_unit: "lbs", reps: 5, duration_seconds: null, result_unit: "cm", completed_at: "2026-12-02" },
      { exercise_id: "j", weight: null, weight_unit: "lbs", reps: null, duration_seconds: null, result_unit: "in", completed_at: "2026-12-01" },
    ]);
    expect(bests.j.weightSet).toEqual({ weight: 100, unit: "lbs", reps: 5 });
    expect(bests.j.resultUnit).toBe("cm");
  });
});
