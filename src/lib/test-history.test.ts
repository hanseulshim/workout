import { describe, expect, test } from "bun:test";
import { betterResult, isLowerResultBetter, summarizeTestDays, type TestSourceSet } from "./test-history";

type Row = TestSourceSet & { day: string };
const row = (day: string, fields: Partial<TestSourceSet>): Row => ({
  day, weight: null, weight_unit: "lbs", reps: null, duration_seconds: null, tag: "test", ...fields,
});
const run = (sets: Row[], resultUnit: "in" | "cm" | "rsi" | null = null, lowerIsBetter = false) =>
  summarizeTestDays(sets, { dayOf: (s) => s.day, resultUnit, lowerIsBetter });

describe("summarizeTestDays", () => {
  test("compares the best set of each day, not neighbouring sets", () => {
    const days = run([
      row("d1", { weight: 25, reps: 3 }), row("d1", { weight: 45, reps: 2 }),
      row("d2", { weight: 25, reps: 3 }), row("d2", { weight: 50, reps: 2 }), row("d2", { weight: 35, reps: 3 }),
    ]);
    expect(days.map((d) => [d.day, d.set.weight, d.change, d.improved])).toEqual([
      ["d2", 50, "+5 lbs", true], ["d1", 45, null, false],
    ]);
  });

  test("uses reps when the best load is unchanged", () => {
    const [latest] = run([
      row("d1", { weight: 45, reps: 2 }), row("d2", { weight: 45, reps: 1 }), row("d2", { weight: 45, reps: 4 }),
    ]);
    expect([latest.set.reps, latest.change, latest.improved]).toEqual([4, "+2 reps", true]);
  });

  test("treats less distance to the floor as an improvement", () => {
    const sets = [
      row("d1", { duration_seconds: 60, result: 20, result_unit: "cm" }),
      row("d2", { duration_seconds: 60, result: 18, result_unit: "cm" }),
      row("d2", { duration_seconds: 60, result: 15, result_unit: "cm" }),
    ];
    const [latest] = run(sets, "cm", true);
    expect([latest.set.result, latest.change, latest.improved]).toEqual([15, "−5 cm", true]);
    expect(run([...sets, row("d3", { result: 17, result_unit: "cm" })], "cm", true)[0].improved).toBe(false);
  });

  test("still treats a higher jump as better and ignores untagged sets", () => {
    const days = run([
      row("d1", { result: 118, result_unit: "in" }),
      row("d1", { result: 125, result_unit: "in", tag: null }),
      row("d2", { result: 119.5, result_unit: "in" }),
    ], "in");
    expect(days).toHaveLength(2);
    expect([days[0].change, days[0].improved]).toEqual(["+1.5 in", true]);
  });
});

test("only stretch distances count down", () => {
  expect(isLowerResultBetter("stretching", "cm")).toBe(true);
  expect(isLowerResultBetter("bodyweight", "cm")).toBe(false);
  expect(isLowerResultBetter("stretching", "rsi")).toBe(false);
  expect(betterResult(20, 15, true)).toBe(15);
  expect(betterResult(20, 15, false)).toBe(20);
});
