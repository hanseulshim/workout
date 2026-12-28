import { beforeEach, describe, expect, test } from "bun:test";
import { toKg } from "@/lib/personal-bests";
import {
  buildWorkoutDraft,
  isWorkoutDraft,
  useWorkoutStore,
  type ActiveExercise,
  type ActiveWorkout,
} from "./workout-store";

function makeExercise(overrides: Partial<ActiveExercise> = {}): ActiveExercise {
  return {
    exerciseId: "ex-1",
    exerciseName: "Bench Press",
    gifUrl: null,
    logType: "weight_reps",
    supersetId: null,
    restSeconds: 90,
    notes: "",
    bestWeightKg: toKg(185, "lbs"),
    bestReps: null,
    bestDuration: null,
    sets: [
      {
        id: "set-1",
        setNumber: 1,
        reps: "8",
        weight: "185",
        weightUnit: "lbs",
        isBodyweight: false,
        durationSeconds: "",
        completed: false,
      },
    ],
    ...overrides,
  };
}

function makeWorkout(exercises: ActiveExercise[] = [makeExercise()]): ActiveWorkout {
  return {
    sessionId: "sess-1",
    name: "Push Day",
    routineId: "routine-1",
    startedAt: "2025-03-15T09:00:00.000Z",
    exercises,
  };
}

describe("useWorkoutStore", () => {
  beforeEach(() => {
    useWorkoutStore.getState().endWorkout();
    useWorkoutStore.getState().setDefaultWeightUnit("lbs");
  });

  test("a logged result completes a set on its own, without defaulting the weight", () => {
    const ex = makeExercise({
      resultUnit: "in",
      sets: [{ id: "jump", setNumber: 1, reps: "", weight: "", weightUnit: "lbs", isBodyweight: false, durationSeconds: "", completed: false, result: "24.5" }],
    });
    useWorkoutStore.getState().startWorkout(makeWorkout([ex]));
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "jump")).toBe(true);
    expect(useWorkoutStore.getState().activeWorkout?.exercises[0].sets[0]).toMatchObject({ weight: "", completed: true });

    // With result tracking off, the same set needs reps again.
    useWorkoutStore.getState().toggleSetComplete("ex-1", "jump");
    useWorkoutStore.getState().setExerciseResultUnit("ex-1", null);
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "jump")).toBe(false);
  });

  test("warm-up sets never trigger or block a PR", () => {
    const ex = makeExercise({
      sets: [
        { id: "w", setNumber: 1, reps: "1", weight: "300", weightUnit: "lbs", isBodyweight: false, durationSeconds: "", completed: false, tag: "warmup" },
        { id: "a", setNumber: 2, reps: "3", weight: "200", weightUnit: "lbs", isBodyweight: false, durationSeconds: "", completed: false },
      ],
    });
    useWorkoutStore.getState().startWorkout(makeWorkout([ex]));
    useWorkoutStore.getState().toggleSetComplete("ex-1", "w");
    expect(useWorkoutStore.getState().newPr).toBeNull();
    useWorkoutStore.getState().toggleSetComplete("ex-1", "a");
    expect(useWorkoutStore.getState().newPr).toEqual({ exerciseName: "Bench Press", value: "200 lbs" });
  });

  test("setPersonalBests turns result tracking back on unless already decided", () => {
    useWorkoutStore.getState().startWorkout(makeWorkout([
      makeExercise(),
      makeExercise({ exerciseId: "ex-2", resultUnit: null }),
    ]));
    const best = { weightKg: null, reps: null, duration: null, resultUnit: "cm" as const };
    useWorkoutStore.getState().setPersonalBests({ "ex-1": best, "ex-2": best });
    const [first, second] = useWorkoutStore.getState().activeWorkout!.exercises;
    expect(first.resultUnit).toBe("cm");
    expect(second.resultUnit).toBeNull();
  });

  test("toggleSetComplete treats a blank weight as 0 for weighted sets", () => {
    const ex = makeExercise({
      sets: [
        { id: "blank", setNumber: 1, reps: "8", weight: "", weightUnit: "lbs", isBodyweight: false, durationSeconds: "", completed: false },
        { id: "junk", setNumber: 2, reps: "8", weight: "abc", weightUnit: "lbs", isBodyweight: false, durationSeconds: "", completed: false },
      ],
    });
    useWorkoutStore.getState().startWorkout(makeWorkout([ex]));
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "blank")).toBe(true);
    const blank = useWorkoutStore.getState().activeWorkout?.exercises[0].sets[0];
    expect(blank).toMatchObject({ weight: "0", completed: true });
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "junk")).toBe(false);
  });

  test("toggleSetComplete validates inputs per logType, tracks monotonic PRs, and starts rest timer", () => {
    const invalidEx = makeExercise({
      sets: [
        {
          id: "set-invalid",
          setNumber: 1,
          reps: "",
          weight: "200",
          weightUnit: "lbs",
          isBodyweight: false,
          durationSeconds: "",
          completed: false,
        },
      ],
    });
    useWorkoutStore.getState().startWorkout(makeWorkout([invalidEx]));
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "set-invalid")).toBe(false);
    expect(useWorkoutStore.getState().restTimer.active).toBe(false);

    useWorkoutStore.getState().updateSet("ex-1", "set-invalid", { reps: "5" });
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "set-invalid")).toBe(true);

    const state = useWorkoutStore.getState();
    expect(state.newPr).toEqual({ exerciseName: "Bench Press", value: "200 lbs" });
    // The baseline is all-time history and is never mutated by in-session sets.
    expect(state.activeWorkout?.exercises[0].bestWeightKg).toBeCloseTo(toKg(185, "lbs"));
    expect(state.restTimer.active).toBe(true);
    expect(state.restTimer.seconds).toBe(90);
  });

  test("PRs compare against history and earlier sets this session, across units", () => {
    const set = (id: string, weight: string, weightUnit: "kg" | "lbs" = "lbs") => ({
      id, setNumber: 1, reps: "5", weight, weightUnit, isBodyweight: false, durationSeconds: "", completed: false,
    });
    useWorkoutStore.getState().startWorkout(makeWorkout([
      makeExercise({ sets: [set("a", "180"), set("b", "190"), set("c", "190"), set("d", "85", "kg")] }),
    ]));
    const store = useWorkoutStore.getState;

    store().toggleSetComplete("ex-1", "a");
    expect(store().newPr).toBeNull(); // below 185 lbs

    store().toggleSetComplete("ex-1", "b");
    expect(store().newPr?.value).toBe("190 lbs");
    store().clearPr();

    store().toggleSetComplete("ex-1", "c");
    expect(store().newPr).toBeNull(); // ties 190 from this session

    store().toggleSetComplete("ex-1", "d");
    expect(store().newPr).toBeNull(); // 85 kg ≈ 187 lbs < 190 lbs
  });

  test("unchecking a PR set lets the next set reclaim it; no history means no PR", () => {
    const set = (id: string, weight: string) => ({
      id, setNumber: 1, reps: "5", weight, weightUnit: "lbs" as const, isBodyweight: false, durationSeconds: "", completed: false,
    });
    useWorkoutStore.getState().startWorkout(makeWorkout([
      makeExercise({ sets: [set("a", "200"), set("b", "195")] }),
      makeExercise({ exerciseId: "ex-2", bestWeightKg: null, sets: [set("c", "500")] }),
    ]));
    const store = useWorkoutStore.getState;

    store().toggleSetComplete("ex-1", "a");
    store().clearPr();
    store().toggleSetComplete("ex-1", "a"); // uncheck
    store().toggleSetComplete("ex-1", "b");
    expect(store().newPr?.value).toBe("195 lbs");
    store().clearPr();

    store().toggleSetComplete("ex-2", "c");
    expect(store().newPr).toBeNull();

    store().setPersonalBests({ "ex-2": { weightKg: 100, reps: null, duration: null } });
    expect(store().activeWorkout?.exercises[1].bestWeightKg).toBe(100);
  });

  test("addSet and removeSet maintain contiguous 1-based set numbering", () => {
    useWorkoutStore.getState().startWorkout(makeWorkout());
    useWorkoutStore.getState().addSet("ex-1");
    useWorkoutStore.getState().addSet("ex-1");

    let sets = useWorkoutStore.getState().activeWorkout!.exercises[0].sets;
    expect(sets.map((s) => s.setNumber)).toEqual([1, 2, 3]);

    useWorkoutStore.getState().removeSet("ex-1", sets[1].id);
    sets = useWorkoutStore.getState().activeWorkout!.exercises[0].sets;
    expect(sets.map((s) => s.setNumber)).toEqual([1, 2]);
  });

  test("linkSuperset merges groups and unlinkSuperset dissolves 2-exercise supersets", () => {
    const ex1 = makeExercise({ exerciseId: "ex-1", exerciseName: "Bench" });
    const ex2 = makeExercise({ exerciseId: "ex-2", exerciseName: "Row" });
    const ex3 = makeExercise({ exerciseId: "ex-3", exerciseName: "Curl" });
    useWorkoutStore.getState().startWorkout(makeWorkout([ex1, ex2, ex3]));

    useWorkoutStore.getState().linkSuperset("ex-1", "ex-2");
    const [a1, b1, c1] = useWorkoutStore.getState().activeWorkout!.exercises;
    expect(a1.supersetId).not.toBeNull();
    expect(a1.supersetId).toBe(b1.supersetId);
    expect(c1.supersetId).toBeNull();

    // Unlinking from a 2-member superset dissolves both
    useWorkoutStore.getState().unlinkSuperset("ex-1");
    const [a2, b2] = useWorkoutStore.getState().activeWorkout!.exercises;
    expect(a2.supersetId).toBeNull();
    expect(b2.supersetId).toBeNull();
  });

  test("endWorkout resets session, timer, PR, and pause fields while preserving defaultWeightUnit", () => {
    useWorkoutStore.getState().setDefaultWeightUnit("kg");
    useWorkoutStore.getState().startWorkout(makeWorkout());
    useWorkoutStore.getState().pauseWorkout();
    useWorkoutStore.getState().endWorkout();

    const state = useWorkoutStore.getState();
    expect(state.activeWorkout).toBeNull();
    expect(state.workoutPaused).toBe(false);
    expect(state.pausedAt).toBeNull();
    expect(state.totalPausedMs).toBe(0);
    expect(state.defaultWeightUnit).toBe("kg");
  });
});

describe("rest timer pause precision", () => {
  beforeEach(() => {
    useWorkoutStore.getState().endWorkout();
  });

  test("pausing keeps sub-second remaining time instead of rounding up", () => {
    const store = useWorkoutStore.getState();
    store.startRestTimer("ex-1", 90);
    useWorkoutStore.setState((state) => ({
      restTimer: { ...state.restTimer, endsAt: Date.now() + 45_300 },
    }));
    useWorkoutStore.getState().pauseRestTimer();
    const { restTimer } = useWorkoutStore.getState();
    expect(restTimer.paused).toBe(true);
    expect(restTimer.seconds).toBeGreaterThan(45.2);
    expect(restTimer.seconds).toBeLessThan(45.31);
  });
});

describe("workout draft snapshot", () => {
  beforeEach(() => {
    useWorkoutStore.getState().endWorkout();
  });

  test("round-trips completed sets and pause state", () => {
    const store = useWorkoutStore.getState();
    store.startWorkout(makeWorkout());
    expect(useWorkoutStore.getState().toggleSetComplete("ex-1", "set-1")).toBe(true);
    useWorkoutStore.getState().pauseWorkout();

    const draft = JSON.parse(JSON.stringify(buildWorkoutDraft(useWorkoutStore.getState())));
    expect(isWorkoutDraft(draft)).toBe(true);

    useWorkoutStore.getState().endWorkout();
    useWorkoutStore.getState().restoreWorkout(draft);

    const restored = useWorkoutStore.getState();
    expect(restored.activeWorkout?.exercises[0].sets[0].completed).toBe(true);
    expect(restored.workoutPaused).toBe(true);
    expect(restored.pausedAt).not.toBeNull();
    expect(restored.restTimer.active).toBe(true);
  });

  test("drops a running rest timer that expired while away", () => {
    const store = useWorkoutStore.getState();
    store.startWorkout(makeWorkout());
    store.startRestTimer("ex-1", 90);
    const draft = buildWorkoutDraft(useWorkoutStore.getState())!;
    draft.restTimer = { ...draft.restTimer, endsAt: Date.now() - 1000 };

    useWorkoutStore.getState().endWorkout();
    useWorkoutStore.getState().restoreWorkout(draft);
    expect(useWorkoutStore.getState().restTimer.active).toBe(false);
  });

  test("rejects malformed drafts", () => {
    expect(isWorkoutDraft(null)).toBe(false);
    expect(isWorkoutDraft({ version: 2 })).toBe(false);
  });
});
