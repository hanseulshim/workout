import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LogType, ResultUnit, SetTag, WeightUnit } from "@/types/database";
import { toKg, type PersonalBest } from "@/lib/personal-bests";

export interface ActiveSet {
  id: string;
  setNumber: number;
  reps: string;
  weight: string;
  weightUnit: WeightUnit;
  isBodyweight: boolean;
  durationSeconds: string;
  completed: boolean;
  /** Measured result in the exercise's `resultUnit`. Optional so older drafts still load. */
  result?: string;
  /** Reps in reserve; null/undefined = not recorded. */
  rir?: number | null;
  note?: string;
  /** Null/undefined = a normal working set. */
  tag?: SetTag | null;
}

export interface ActiveExercise {
  exerciseId: string;
  exerciseName: string;
  gifUrl: string | null;
  logType: LogType;
  supersetId: string | null;
  restSeconds: number;
  notes: string;
  /**
   * Unit for the per-set Result column. Undefined = not decided yet this workout (it is
   * remembered from history once personal bests load); null = result tracking is off.
   */
  resultUnit?: ResultUnit | null;
  /** All-time bests from previously finished sessions (baseline for PR detection; null = no history). */
  bestWeightKg: number | null;
  bestReps: number | null;
  bestDuration: number | null;
  sets: ActiveSet[];
}

export interface ActiveWorkout {
  sessionId: string | null;
  name: string;
  routineId: string | null;
  startedAt: string;
  exercises: ActiveExercise[];
}

export interface RestTimerState {
  active: boolean;
  paused: boolean;
  /** Full duration while running; exact (fractional) seconds left while paused. */
  seconds: number;
  exerciseId: string | null;
  endsAt: number | null;
}

/** Snapshot of everything needed to restore an in-progress workout. */
export interface WorkoutDraft {
  version: 1;
  workout: ActiveWorkout;
  workoutPaused: boolean;
  totalPausedMs: number;
  pausedAt: number | null;
  restTimer: RestTimerState;
}

interface WorkoutStore {
  activeWorkout: ActiveWorkout | null;
  defaultWeightUnit: WeightUnit;
  restTimer: RestTimerState;
  newPr: { exerciseName: string; value: string } | null;
  workoutPaused: boolean;
  totalPausedMs: number;
  pausedAt: number | null;

  startWorkout: (workout: ActiveWorkout) => void;
  restoreWorkout: (draft: WorkoutDraft) => void;
  endWorkout: () => void;
  pauseWorkout: () => void;
  resumeWorkout: () => void;
  addExercise: (exercise: ActiveExercise) => void;
  removeExercise: (exerciseId: string) => void;
  reorderExercises: (orderedIds: string[]) => void;
  addSet: (exerciseId: string) => void;
  removeSet: (exerciseId: string, setId: string) => void;
  updateSet: (exerciseId: string, setId: string, updates: Partial<ActiveSet>) => void;
  toggleSetComplete: (exerciseId: string, setId: string) => boolean;
  setExerciseRestTime: (exerciseId: string, seconds: number) => void;
  setExerciseNotes: (exerciseId: string, notes: string) => void;
  setExerciseResultUnit: (exerciseId: string, unit: ResultUnit | null) => void;
  setSessionId: (id: string) => void;
  setDefaultWeightUnit: (unit: WeightUnit) => void;
  convertWeightUnit: (unit: WeightUnit) => void;
  startRestTimer: (exerciseId: string, seconds?: number) => void;
  pauseRestTimer: () => void;
  stopRestTimer: () => void;
  clearPr: () => void;
  /** Fill in all-time bests (e.g. after loading history for a resumed workout or an added exercise). */
  setPersonalBests: (bests: Record<string, PersonalBest>) => void;
  linkSuperset: (exerciseId1: string, exerciseId2: string) => void;
  unlinkSuperset: (exerciseId: string) => void;
}

const DEFAULT_REST_SECONDS = 90;

function makeSetId() {
  return Math.random().toString(36).slice(2);
}

function parsePositiveInt(value: string) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseNonNegativeFloat(value: string) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** A finite number, possibly negative (e.g. a sit-and-reach short of the toes). */
function parseResult(value: string | undefined) {
  if (!value || value.trim() === "") return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function hasResult(exercise: ActiveExercise, setItem: ActiveSet) {
  return Boolean(exercise.resultUnit) && parseResult(setItem.result) !== null;
}

/** v2 drafts stored `bestWeight` in an unknown unit; assume the unit the exercise's sets use. */
function migrateBestWeight(workout: ActiveWorkout | null | undefined): ActiveWorkout | null {
  if (!workout) return null;
  return {
    ...workout,
    exercises: workout.exercises.map((current) => {
      const exercise = current as ActiveExercise & { bestWeight?: number | null };
      if (exercise.bestWeightKg !== undefined) return exercise;
      const { bestWeight, ...rest } = exercise;
      const unit = exercise.sets[0]?.weightUnit ?? "lbs";
      return { ...rest, bestWeightKg: bestWeight == null ? null : toKg(bestWeight, unit) };
    }),
  };
}

const PR_EPSILON = 1e-6;

/**
 * Returns a PR label when completing `target` beats both the all-time best from
 * finished sessions and every other set already completed this session. No history
 * means no PR, so a first-ever session doesn't fire a toast on every set.
 */
function detectPr(exercise: ActiveExercise, target: ActiveSet): string | null {
  if (target.tag === "warmup") return null;
  const others = exercise.sets.filter(
    (setItem) => setItem.completed && setItem.id !== target.id && setItem.tag !== "warmup",
  );
  const maxOf = (values: Array<number | null>, baseline: number | null) =>
    values.reduce<number | null>((max, value) => (value !== null && (max === null || value > max) ? value : max), baseline);

  if (exercise.logType === "weight_reps" || exercise.logType === "weighted_bodyweight") {
    const weight = parseNonNegativeFloat(target.weight);
    if (weight === null || exercise.bestWeightKg === null) return null;
    const threshold = maxOf(
      others.map((setItem) => {
        const w = parseNonNegativeFloat(setItem.weight);
        return w === null ? null : toKg(w, setItem.weightUnit);
      }),
      exercise.bestWeightKg,
    )!;
    return toKg(weight, target.weightUnit) > threshold + PR_EPSILON ? `${formatWeight(weight)} ${target.weightUnit}` : null;
  }

  if (exercise.logType === "bodyweight_reps") {
    const reps = parsePositiveInt(target.reps);
    if (reps === null || exercise.bestReps === null) return null;
    const threshold = maxOf(others.map((setItem) => parsePositiveInt(setItem.reps)), exercise.bestReps)!;
    return reps > threshold ? `${reps} reps` : null;
  }

  if (exercise.logType === "duration") {
    const duration = parsePositiveInt(target.durationSeconds);
    if (duration === null || exercise.bestDuration === null) return null;
    const threshold = maxOf(others.map((setItem) => parsePositiveInt(setItem.durationSeconds)), exercise.bestDuration)!;
    return duration > threshold ? `${duration}s` : null;
  }

  return null;
}

function formatWeight(value: number) {
  return value.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

function convertWeightValue(value: string, unit: WeightUnit) {
  if (value.trim() === "") return value;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return value;
  const converted = unit === "kg" ? parsed * 0.453592 : parsed * 2.20462;
  return formatWeight(converted);
}

function getExactRemainingSeconds(timer: RestTimerState, now = Date.now()) {
  if (!timer.active) return 0;
  if (timer.paused || timer.endsAt === null) return timer.seconds;
  return Math.max(0, (timer.endsAt - now) / 1000);
}

const INACTIVE_REST_TIMER: RestTimerState = {
  active: false,
  paused: false,
  seconds: DEFAULT_REST_SECONDS,
  exerciseId: null,
  endsAt: null,
};

export function buildWorkoutDraft(state: {
  activeWorkout: ActiveWorkout | null;
  workoutPaused: boolean;
  totalPausedMs: number;
  pausedAt: number | null;
  restTimer: RestTimerState;
}): WorkoutDraft | null {
  if (!state.activeWorkout) return null;
  return {
    version: 1,
    workout: state.activeWorkout,
    workoutPaused: state.workoutPaused,
    totalPausedMs: state.totalPausedMs,
    pausedAt: state.pausedAt,
    restTimer: state.restTimer,
  };
}

export function isWorkoutDraft(value: unknown): value is WorkoutDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<WorkoutDraft>;
  return (
    draft.version === 1 &&
    !!draft.workout &&
    Array.isArray(draft.workout.exercises) &&
    typeof draft.totalPausedMs === "number" &&
    !!draft.restTimer
  );
}

const WEIGHT_REQUIRED_LOG_TYPES: LogType[] = ["weight_reps", "weighted_bodyweight"];

/**
 * A blank weight on a weighted set means 0 — the input shows "0" as its placeholder.
 * Sets that log a result (a jump, a stretch) are left alone: they don't need a load.
 */
function withDefaultWeight(exercise: ActiveExercise, setItem: ActiveSet): ActiveSet {
  return WEIGHT_REQUIRED_LOG_TYPES.includes(exercise.logType)
    && setItem.weight.trim() === ""
    && !hasResult(exercise, setItem)
    ? { ...setItem, weight: "0" }
    : setItem;
}

/** A logged result is enough on its own; otherwise the log type's fields are required. */
function isSetValid(exercise: ActiveExercise, setItem: ActiveSet) {
  if (hasResult(exercise, setItem)) return true;
  return isLogTypeValid(exercise.logType, setItem);
}

function isLogTypeValid(logType: LogType, setItem: ActiveSet) {
  const reps = parsePositiveInt(setItem.reps);
  const weight = parseNonNegativeFloat(setItem.weight);
  const duration = parsePositiveInt(setItem.durationSeconds);

  switch (logType) {
    case "weight_reps":
      return weight !== null && reps !== null;
    case "bodyweight_reps":
      return reps !== null;
    case "weighted_bodyweight":
      return reps !== null && weight !== null;
    case "duration":
      return duration !== null;
    case "assisted_bodyweight":
      return reps !== null;
    default:
      return true;
  }
}

export const useWorkoutStore = create<WorkoutStore>()(
  persist(
    (set, get) => ({
      activeWorkout: null,
      defaultWeightUnit: "lbs",
      restTimer: {
        active: false,
        paused: false,
        seconds: DEFAULT_REST_SECONDS,
        exerciseId: null,
        endsAt: null,
      },
      newPr: null,
      workoutPaused: false,
      totalPausedMs: 0,
      pausedAt: null,

      startWorkout: (workout) => set({ activeWorkout: workout }),
      restoreWorkout: (draft) => {
        const timer = draft.restTimer;
        // A running rest timer that already ran out while the app was gone is dropped
        // rather than restored, so the chime doesn't fire on return.
        const timerExpired = timer.active && !timer.paused && timer.endsAt !== null && timer.endsAt <= Date.now();
        set({
          activeWorkout: migrateBestWeight(draft.workout),
          workoutPaused: draft.workoutPaused,
          totalPausedMs: draft.totalPausedMs,
          pausedAt: draft.workoutPaused ? draft.pausedAt ?? Date.now() : null,
          restTimer: timer.active && !timerExpired ? timer : INACTIVE_REST_TIMER,
        });
      },
      endWorkout: () =>
        set({
          activeWorkout: null,
          restTimer: INACTIVE_REST_TIMER,
          newPr: null,
          workoutPaused: false,
          totalPausedMs: 0,
          pausedAt: null,
        }),

      pauseWorkout: () =>
        set((state) => {
          if (state.workoutPaused) return {};
          return {
            workoutPaused: true,
            pausedAt: Date.now(),
          };
        }),

      resumeWorkout: () =>
        set((state) => {
          if (!state.workoutPaused) return {};
          const pausedDuration = state.pausedAt != null ? Date.now() - state.pausedAt : 0;
          return {
            workoutPaused: false,
            totalPausedMs: state.totalPausedMs + pausedDuration,
            pausedAt: null,
          };
        }),

      addExercise: (exercise) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? { ...state.activeWorkout, exercises: [...state.activeWorkout.exercises, exercise] }
            : null,
        })),

      removeExercise: (exerciseId) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.filter((exercise) => exercise.exerciseId !== exerciseId),
              }
            : null,
        })),

      reorderExercises: (orderedIds) =>
        set((state) => {
          if (!state.activeWorkout) return {};
          const exerciseMap = new Map(state.activeWorkout.exercises.map((exercise) => [exercise.exerciseId, exercise]));
          return {
            activeWorkout: {
              ...state.activeWorkout,
              exercises: orderedIds.map((id) => exerciseMap.get(id)).filter((ex): ex is ActiveExercise => ex !== undefined),
            },
          };
        }),

      addSet: (exerciseId) =>
        set((state) => {
          if (!state.activeWorkout) return {};
          return {
            activeWorkout: {
              ...state.activeWorkout,
              exercises: state.activeWorkout.exercises.map((exercise) => {
                if (exercise.exerciseId !== exerciseId) return exercise;
                const lastSet = exercise.sets[exercise.sets.length - 1];
                const newSet: ActiveSet = {
                  id: makeSetId(),
                  setNumber: exercise.sets.length + 1,
                  reps: lastSet?.reps ?? "",
                  weight: lastSet?.weight ?? "",
                  weightUnit: lastSet?.weightUnit ?? get().defaultWeightUnit,
                  isBodyweight: lastSet?.isBodyweight ?? false,
                  durationSeconds: lastSet?.durationSeconds ?? "",
                  completed: false,
                };
                return { ...exercise, sets: [...exercise.sets, newSet] };
              }),
            },
          };
        }),

      removeSet: (exerciseId, setId) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.map((exercise) =>
                  exercise.exerciseId !== exerciseId
                    ? exercise
                    : {
                        ...exercise,
                        sets: exercise.sets
                          .filter((setItem) => setItem.id !== setId)
                          .map((setItem, index) => ({ ...setItem, setNumber: index + 1 })),
                      }
                ),
              }
            : null,
        })),

      updateSet: (exerciseId, setId, updates) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.map((exercise) =>
                  exercise.exerciseId !== exerciseId
                    ? exercise
                    : {
                        ...exercise,
                        sets: exercise.sets.map((setItem) =>
                          setItem.id === setId ? { ...setItem, ...updates } : setItem
                        ),
                      }
                ),
              }
            : null,
        })),

      toggleSetComplete: (exerciseId, setId) => {
        const { activeWorkout } = get();
        if (!activeWorkout) return false;

        const exercise = activeWorkout.exercises.find((item) => item.exerciseId === exerciseId);
        const setItem = exercise?.sets.find((item) => item.id === setId);
        if (!exercise || !setItem) return false;

        const completing = !setItem.completed;
        if (completing && !isSetValid(exercise, withDefaultWeight(exercise, setItem))) {
          return false;
        }

        set((state) => {
          if (!state.activeWorkout) return {};
          let nextPr = state.newPr;

          const exercises = state.activeWorkout.exercises.map((currentExercise) => {
            if (currentExercise.exerciseId !== exerciseId) return currentExercise;

            const found = currentExercise.sets.find((currentSet) => currentSet.id === setId);
            const target = found && completing ? withDefaultWeight(currentExercise, found) : found;
            if (completing && target) {
              const pr = detectPr(currentExercise, target);
              if (pr) nextPr = { exerciseName: currentExercise.exerciseName, value: pr };
            }

            return {
              ...currentExercise,
              sets: currentExercise.sets.map((currentSet) =>
                currentSet.id === setId && target ? { ...target, completed: completing } : currentSet
              ),
            };
          });

          return {
            activeWorkout: { ...state.activeWorkout, exercises },
            newPr: nextPr,
          };
        });

        if (completing && exercise.restSeconds > 0) {
          get().startRestTimer(exerciseId, exercise.restSeconds);
        }

        return true;
      },

      setExerciseRestTime: (exerciseId, seconds) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.map((exercise) =>
                  exercise.exerciseId === exerciseId ? { ...exercise, restSeconds: seconds } : exercise
                ),
              }
            : null,
        })),

      setExerciseNotes: (exerciseId, notes) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.map((exercise) =>
                  exercise.exerciseId === exerciseId ? { ...exercise, notes } : exercise
                ),
              }
            : null,
        })),

      setExerciseResultUnit: (exerciseId, unit) =>
        set((state) => ({
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.map((exercise) =>
                  exercise.exerciseId === exerciseId ? { ...exercise, resultUnit: unit } : exercise
                ),
              }
            : null,
        })),

      setSessionId: (id) =>
        set((state) => ({
          activeWorkout: state.activeWorkout ? { ...state.activeWorkout, sessionId: id } : null,
        })),

      setDefaultWeightUnit: (unit) => set({ defaultWeightUnit: unit }),

      convertWeightUnit: (unit) =>
        set((state) => ({
          defaultWeightUnit: unit,
          activeWorkout: state.activeWorkout
            ? {
                ...state.activeWorkout,
                exercises: state.activeWorkout.exercises.map((exercise) => ({
                  ...exercise,
                  sets: exercise.sets.map((setItem) => ({
                    ...setItem,
                    weight: convertWeightValue(setItem.weight, unit),
                    weightUnit: unit,
                  })),
                })),
              }
            : null,
        })),

      startRestTimer: (exerciseId, seconds = DEFAULT_REST_SECONDS) =>
        set({
          restTimer:
            seconds > 0
              ? {
                  active: true,
                  paused: false,
                  seconds,
                  exerciseId,
                  endsAt: Date.now() + seconds * 1000,
                }
              : {
                  active: false,
                  paused: false,
                  seconds: 0,
                  exerciseId: null,
                  endsAt: null,
                },
        }),

      pauseRestTimer: () =>
        set((state) => {
          if (!state.restTimer.active) return {};
          if (state.restTimer.paused) {
            return {
              restTimer: {
                ...state.restTimer,
                paused: false,
                endsAt: Date.now() + state.restTimer.seconds * 1000,
              },
            };
          }

          return {
            restTimer: {
              ...state.restTimer,
              paused: true,
              // Keep sub-second precision so repeated pause/resume doesn't drift.
              seconds: getExactRemainingSeconds(state.restTimer),
              endsAt: null,
            },
          };
        }),

      stopRestTimer: () => set({ restTimer: INACTIVE_REST_TIMER }),

      clearPr: () => set({ newPr: null }),

      setPersonalBests: (bests) =>
        set((state) => {
          if (!state.activeWorkout) return {};
          return {
            activeWorkout: {
              ...state.activeWorkout,
              exercises: state.activeWorkout.exercises.map((exercise) => {
                const best = bests[exercise.exerciseId];
                if (!best) return exercise;
                return {
                  ...exercise,
                  bestWeightKg: best.weightKg,
                  bestReps: best.reps,
                  bestDuration: best.duration,
                  // Remember result tracking from the last time this exercise logged one,
                  // unless it was already switched on or off during this workout.
                  resultUnit: exercise.resultUnit === undefined ? best.resultUnit ?? undefined : exercise.resultUnit,
                };
              }),
            },
          };
        }),

      linkSuperset: (exerciseId1, exerciseId2) =>
        set((state) => {
          if (!state.activeWorkout) return {};
          const exercise1 = state.activeWorkout.exercises.find((exercise) => exercise.exerciseId === exerciseId1);
          const exercise2 = state.activeWorkout.exercises.find((exercise) => exercise.exerciseId === exerciseId2);
          const supersetId = exercise1?.supersetId ?? exercise2?.supersetId ?? Math.random().toString(36).slice(2);

          return {
            activeWorkout: {
              ...state.activeWorkout,
              exercises: state.activeWorkout.exercises.map((exercise) =>
                exercise.exerciseId === exerciseId1 ||
                exercise.exerciseId === exerciseId2 ||
                (exercise1?.supersetId && exercise.supersetId === exercise1.supersetId) ||
                (exercise2?.supersetId && exercise.supersetId === exercise2.supersetId)
                  ? { ...exercise, supersetId }
                  : exercise
              ),
            },
          };
        }),

      unlinkSuperset: (exerciseId) =>
        set((state) => {
          if (!state.activeWorkout) return {};
          const exercise = state.activeWorkout.exercises.find((item) => item.exerciseId === exerciseId);
          const supersetId = exercise?.supersetId;
          const members = state.activeWorkout.exercises.filter((item) => item.supersetId === supersetId);

          return {
            activeWorkout: {
              ...state.activeWorkout,
              exercises: state.activeWorkout.exercises.map((item) =>
                item.supersetId === supersetId
                  ? { ...item, supersetId: members.length <= 2 ? null : item.exerciseId === exerciseId ? null : item.supersetId }
                  : item
              ),
            },
          };
        }),
    }),
    {
      name: "active-workout",
      version: 3,
      migrate: (state) => {
        const s = state as Record<string, unknown>;
        const workoutPaused = (s?.workoutPaused as boolean | undefined) ?? false;
        return {
          ...(s ?? {}),
          activeWorkout: migrateBestWeight(s?.activeWorkout as ActiveWorkout | null | undefined),
          workoutPaused,
          totalPausedMs: (s?.totalPausedMs as number | undefined) ?? 0,
          // Preserve pausedAt only if the workout was actually paused
          pausedAt: workoutPaused ? ((s?.pausedAt as number | null | undefined) ?? null) : null,
        };
      },
    }
  )
);
