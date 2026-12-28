import { describe, expect, test } from "bun:test";
import {
  buildSetRows,
  buildSummaryRows,
  convertWeight,
  csvCell,
  estimateOneRepMax,
  parseArgs,
  previousPeriod,
  resolvePeriod,
  type SetRecord,
} from "./export-training-csv";

function makeSet(overrides: Partial<SetRecord> = {}): SetRecord {
  const started = overrides.sessionStartedAt ?? new Date(2026, 10, 30, 9, 0);
  return {
    sessionId: "s1",
    sessionName: "Push",
    routineName: "Push Day",
    sessionStartedAt: started,
    sessionFinishedAt: new Date(started.getTime() + 60 * 60000),
    exerciseName: "Bench Press",
    muscleGroup: "chest",
    equipmentType: "barbell",
    logType: "weight_reps",
    setNumber: 1,
    reps: 5,
    weight: 225,
    weightUnit: "lbs",
    durationSeconds: null,
    isBodyweight: false,
    completedAt: started,
    ...overrides,
  };
}

describe("convertWeight", () => {
  test("is identity for same unit and converts both ways", () => {
    expect(convertWeight(100, "kg", "kg")).toBe(100);
    expect(convertWeight(100, "kg", "lbs")).toBe(220.46);
    expect(convertWeight(225, "lbs", "kg")).toBe(102.06);
  });
});

describe("estimateOneRepMax", () => {
  test("uses Epley and returns weight for singles", () => {
    expect(estimateOneRepMax(200, 1)).toBe(200);
    expect(estimateOneRepMax(200, 5)).toBe(233.33);
  });
  test("returns null when not meaningful", () => {
    expect(estimateOneRepMax(null, 5)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(100, 13)).toBeNull();
  });
});

describe("resolvePeriod", () => {
  const now = new Date(2026, 11, 4, 15, 30);
  test("defaults to the last 7 days including today", () => {
    const p = resolvePeriod({}, now);
    expect(p.start).toEqual(new Date(2026, 10, 28));
    expect(p.end).toEqual(new Date(2026, 11, 5));
  });
  test("explicit range is inclusive of the end date", () => {
    const p = resolvePeriod({ start: "2026-11-23", end: "2026-11-29" }, now);
    expect(p.start).toEqual(new Date(2026, 10, 23));
    expect(p.end).toEqual(new Date(2026, 10, 30));
    expect(previousPeriod(p).start).toEqual(new Date(2026, 10, 16));
  });
  test("rejects bad input", () => {
    expect(() => resolvePeriod({ start: "2026-11-23" }, now)).toThrow();
    expect(() => resolvePeriod({ start: "2026-02-30", end: "2026-03-01" }, now)).toThrow();
    expect(() => resolvePeriod({ start: "2026-11-29", end: "2026-11-23" }, now)).toThrow();
    expect(() => resolvePeriod({ days: 0 }, now)).toThrow();
  });
});

describe("parseArgs", () => {
  test("parses flags and validates unit", () => {
    expect(parseArgs(["--days", "14", "--unit", "kg"])).toEqual({ days: 14, unit: "kg" });
    expect(() => parseArgs(["--unit", "stone"])).toThrow();
    expect(() => parseArgs(["--days"])).toThrow();
    expect(() => parseArgs(["--bogus"])).toThrow();
  });
});

describe("csvCell", () => {
  test("quotes and guards against formula injection", () => {
    expect(csvCell('Curl, "heavy"')).toBe('"Curl, ""heavy"""');
    expect(csvCell("=HYPERLINK()")).toBe("'=HYPERLINK()");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
  });
});

describe("buildSetRows", () => {
  test("converts units and only computes volume for loaded log types", () => {
    const { header, rows } = buildSetRows(
      [
        makeSet({ weight: 100, weightUnit: "kg", reps: 5 }),
        makeSet({ exerciseName: "Pull Up", logType: "bodyweight_reps", weight: null, reps: 10, setNumber: 2 }),
        makeSet({ exerciseName: "Assisted Dip", logType: "assisted_bodyweight", weight: 40, reps: 8, setNumber: 3 }),
      ],
      "lbs"
    );
    const col = (name: string) => header.indexOf(name);
    expect(rows[0][col("weight_lbs")]).toBe(220.46);
    expect(rows[0][col("volume_lbs")]).toBe(1102.3);
    expect(rows[0][col("logged_unit")]).toBe("kg");
    expect(rows[1][col("volume_lbs")]).toBeNull();
    expect(rows[1][col("logged_unit")]).toBeNull();
    expect(rows[2][col("volume_lbs")]).toBeNull();
    expect(rows[2][col("e1rm_lbs")]).toBeNull();
    expect(rows[0][col("session_minutes")]).toBe(60);
  });
});

describe("buildSetRows set details", () => {
  test("exports tag, RIR, result and note", () => {
    const { header, rows } = buildSetRows(
      [makeSet({ tag: "test", rir: 2, result: 24.5, resultUnit: "in", note: "red band" })],
      "lbs"
    );
    const r = Object.fromEntries(header.map((h, i) => [h, rows[0][i]]));
    expect(r).toMatchObject({ tag: "test", rir: 2, result: 24.5, result_unit: "in", note: "red band" });
  });
});

describe("buildSummaryRows", () => {
  test("leaves warm-up sets out of the summary", () => {
    const period = resolvePeriod({ start: "2026-11-30", end: "2026-12-06" });
    const { header, rows } = buildSummaryRows(
      [makeSet({ reps: 5, weight: 95, tag: "warmup" }), makeSet({ reps: 5, weight: 225, setNumber: 2 })],
      period,
      "lbs"
    );
    const r = Object.fromEntries(header.map((h, i) => [h, rows[0][i]]));
    expect(r.sets).toBe(1);
    expect(r.volume_lbs).toBe(1125);
  });

  test("aggregates the current period and compares with the previous one", () => {
    const period = resolvePeriod({ start: "2026-11-30", end: "2026-12-06" });
    const lastWeek = new Date(2026, 10, 24, 9);
    const { header, rows } = buildSummaryRows(
      [
        makeSet({ reps: 5, weight: 225 }),
        makeSet({ reps: 3, weight: 245, setNumber: 2 }),
        makeSet({ sessionId: "old", sessionStartedAt: lastWeek, reps: 5, weight: 215 }),
        makeSet({ sessionId: "older", sessionStartedAt: new Date(2026, 10, 1), reps: 5, weight: 500 }),
      ],
      period,
      "lbs"
    );
    expect(rows).toHaveLength(1);
    const r = Object.fromEntries(header.map((h, i) => [h, rows[0][i]]));
    expect(r.sets).toBe(2);
    expect(r.total_reps).toBe(8);
    expect(r.volume_lbs).toBe(1860);
    expect(r.top_weight_lbs).toBe(245);
    expect(r.top_weight_reps).toBe(3);
    expect(r.best_e1rm_lbs).toBe(269.5);
    expect(r.prev_sets).toBe(1);
    expect(r.prev_volume_lbs).toBe(1075);
    expect(r.new_e1rm_pr).toBe(true);
  });
});
