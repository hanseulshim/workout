"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { AddExerciseSheet } from "@/components/workout/add-exercise-sheet";
import { ActiveWorkoutExerciseGroups } from "@/components/workout/active-workout-exercise-groups";
import { ActiveWorkoutHeader } from "@/components/workout/active-workout-header";
import { ActiveWorkoutRestTimer } from "@/components/workout/active-workout-rest-timer";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import {
  discardActiveWorkout,
  saveActiveWorkout,
} from "@/components/workout/active-workout-session-actions";
import { FinishWorkoutDialog } from "@/components/workout/finish-workout-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2 } from "lucide-react";
import {
  buildWorkoutDraft,
  isWorkoutDraft,
  useWorkoutStore,
  type ActiveExercise,
  type ActiveSet,
  type RestTimerState,
} from "@/store/workout-store";
import { keepAudioAlive, playRestChime, unlockAudio } from "@/lib/audio";
import { EMPTY_BEST, fetchPersonalBests } from "@/lib/personal-bests";
import type { Exercise, LogType, ResultUnit, SetTag, SetTarget } from "@/types/database";
import { isSetTag } from "@/lib/set-details";

const DRAFT_SYNC_DELAY_MS = 1000;

function getRemainingSeconds(restTimer: RestTimerState, now: number | null) {
  if (!restTimer.active) return 0;
  if (restTimer.paused || restTimer.endsAt === null || now === null) return Math.ceil(restTimer.seconds);
  return Math.max(0, Math.ceil((restTimer.endsAt - now) / 1000));
}

/** Persist the current in-progress workout to the session row so it survives local storage loss. */
async function syncWorkoutDraft() {
  const state = useWorkoutStore.getState();
  const draft = buildWorkoutDraft(state);
  const sessionId = draft?.workout.sessionId;
  if (!draft || !sessionId) return;
  const supabase = createClient();
  const { error } = await supabase
    .from("workout_sessions")
    .update({ draft: JSON.parse(JSON.stringify(draft)) })
    .eq("id", sessionId)
    .is("finished_at", null);
  if (error) console.warn("Failed to sync workout draft:", error);
}

interface ActiveWorkoutScreenProps {
  sessionId?: string;
}

export function ActiveWorkoutScreen({ sessionId }: ActiveWorkoutScreenProps) {
  const router = useRouter();
  const {
    activeWorkout,
    addExercise,
    removeExercise,
    addSet,
    removeSet,
    updateSet,
    toggleSetComplete,
    reorderExercises,
    startWorkout,
    restoreWorkout,
    endWorkout,
    restTimer,
    stopRestTimer,
    pauseRestTimer,
    startRestTimer,
    linkSuperset,
    unlinkSuperset,
    setExerciseRestTime,
    setExerciseNotes,
    setExerciseResultUnit,
    defaultWeightUnit,
    newPr,
    clearPr,
    setPersonalBests,
    workoutPaused,
    totalPausedMs,
    pausedAt,
    pauseWorkout,
    resumeWorkout,
  } = useWorkoutStore();

  const [finishing, setFinishing] = useState(false);
  const [hydratedSessionId, setHydratedSessionId] = useState<string | null>(null);
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [userId, setUserId] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const [invalidSetIds, setInvalidSetIds] = useState<Set<string>>(new Set());
  const viewport = useVisualViewport(restTimer.active);
  const restTimerPausedByWorkout = useRef(false);

  useEffect(() => {
    if (!sessionId) return;
    if (useWorkoutStore.getState().activeWorkout?.sessionId === sessionId) return;

    const targetSessionId = sessionId;
    let cancelled = false;
    async function hydrateSession() {
      const supabase = createClient();
      const { data: session } = await supabase
        .from("workout_sessions")
        .select("id, name, routine_id, started_at, finished_at, draft")
        .eq("id", sessionId)
        .maybeSingle();

      if (cancelled) return;

      if (!session || session.finished_at !== null) {
        if (useWorkoutStore.getState().activeWorkout?.sessionId === sessionId) {
          endWorkout();
        }
        setHydratedSessionId(targetSessionId);
        return;
      }

      // Prefer the synced snapshot: it carries completed toggles, edited values,
      // notes, added/removed exercises, pause state and the rest timer.
      if (isWorkoutDraft(session.draft) && session.draft.workout.sessionId === session.id) {
        restoreWorkout(session.draft);
        setHydratedSessionId(targetSessionId);
        return;
      }

      // Fallback for sessions without a snapshot: rebuild from the routine template.
      // Fetch routine exercises if attached to a routine
      let routineExercises: Array<{
        id: string;
        exercise_id: string;
        position: number;
        default_sets: number;
        default_reps: number | null;
        set_targets: SetTarget[] | null;
        superset_id: string | null;
        rest_seconds: number | null;
        notes: string | null;
        exercises: { id: string; name: string; log_type: string; gif_url: string | null } | null;
      }> = [];

      if (session.routine_id) {
        const { data: routineData } = await supabase
          .from("routines")
          .select(`routine_exercises(id, exercise_id, position, default_sets, default_reps, set_targets, superset_id, rest_seconds, notes, exercises(id, name, log_type, gif_url))`)
          .eq("id", session.routine_id)
          .maybeSingle();

        if (routineData?.routine_exercises) {
          routineExercises = (routineData.routine_exercises as unknown as typeof routineExercises).map((ex) => ({
            ...ex,
            exercises: Array.isArray(ex.exercises) ? ex.exercises[0] ?? null : ex.exercises,
          }));
        }
      }

      const { data: loggedSetsRaw } = await supabase
        .from("workout_sets")
        .select("id, exercise_id, set_number, reps, weight, weight_unit, is_bodyweight, duration_seconds, rest_seconds, completed_at, result, result_unit, rir, note, tag")
        .eq("session_id", session.id)
        .order("set_number");

      if (cancelled) return;

      type LoggedSet = {
        id: string;
        exercise_id: string;
        set_number: number;
        reps: number | null;
        weight: number | null;
        weight_unit: "kg" | "lbs";
        is_bodyweight: boolean;
        duration_seconds: number | null;
        result: number | null;
        result_unit: ResultUnit | null;
        rir: number | null;
        note: string | null;
        tag: SetTag | null;
      };
      const loggedSets = (loggedSetsRaw ?? []) as LoggedSet[];
      const loggedDetails = (logged: LoggedSet) => ({
        result: logged.result?.toString() ?? "",
        rir: logged.rir,
        note: logged.note ?? "",
        tag: logged.tag,
      });
      const loggedResultUnit = (sets: LoggedSet[]) =>
        sets.find((logged) => logged.result_unit)?.result_unit ?? undefined;

      const routineExIds = new Set(routineExercises.map((re) => re.exercise_id));
      const extraExIds = Array.from(new Set(loggedSets.map((s) => s.exercise_id))).filter((id) => !routineExIds.has(id));

      const extraExercisesMap = new Map<string, { id: string; name: string; log_type: string; gif_url: string | null }>();
      if (extraExIds.length > 0) {
        const { data: extraExData } = await supabase
          .from("exercises")
          .select("id, name, log_type, gif_url")
          .in("id", extraExIds);
        (extraExData ?? []).forEach((ex) => extraExercisesMap.set(ex.id, ex));
      }

      const activeExercises: ActiveExercise[] = [];

      routineExercises
        .sort((a, b) => a.position - b.position)
        .forEach((re) => {
          const exMeta = re.exercises;
          const logType = (exMeta?.log_type ?? "weight_reps") as LogType;
          const setTemplates: SetTarget[] = re.set_targets ?? Array.from({ length: re.default_sets }, () => ({ reps: re.default_reps?.toString() ?? "", weight: "" }));
          const isDuration = logType === "duration";
          const exLoggedSets = loggedSets.filter((s) => s.exercise_id === re.exercise_id);

          const sets: ActiveSet[] = setTemplates.map((setTemplate, index) => {
            const logged = exLoggedSets.find((s) => s.set_number === index + 1);
            return {
              id: logged?.id ?? Math.random().toString(36).slice(2),
              setNumber: index + 1,
              reps: logged ? (logged.reps?.toString() ?? "") : (isDuration ? (setTemplate.reps ?? "") : (setTemplate.reps ?? "")),
              weight: logged ? (logged.weight?.toString() ?? "") : (setTemplate.weight ?? ""),
              weightUnit: logged ? logged.weight_unit : defaultWeightUnit,
              isBodyweight: ["bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight"].includes(logType),
              durationSeconds: logged ? (logged.duration_seconds?.toString() ?? "") : (isDuration ? (setTemplate.reps ?? "") : ""),
              completed: Boolean(logged),
              ...(logged ? loggedDetails(logged) : { tag: isSetTag(setTemplate.tag) ? setTemplate.tag : null }),
            };
          });

          if (exLoggedSets.length > setTemplates.length) {
            exLoggedSets.slice(setTemplates.length).forEach((logged) => {
              sets.push({
                id: logged.id,
                setNumber: logged.set_number,
                reps: logged.reps?.toString() ?? "",
                weight: logged.weight?.toString() ?? "",
                weightUnit: logged.weight_unit,
                isBodyweight: ["bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight"].includes(logType),
                durationSeconds: logged.duration_seconds?.toString() ?? "",
                completed: true,
                ...loggedDetails(logged),
              });
            });
          }

          activeExercises.push({
            exerciseId: re.exercise_id,
            exerciseName: exMeta?.name ?? "Unknown",
            gifUrl: exMeta?.gif_url ?? null,
            logType,
            supersetId: re.superset_id ?? null,
            restSeconds: re.rest_seconds ?? 90,
            notes: re.notes ?? "",
            resultUnit: loggedResultUnit(exLoggedSets),
            bestWeightKg: null,
            bestReps: null,
            bestDuration: null,
            sets,
          });
        });

      extraExIds.forEach((exId) => {
        const exMeta = extraExercisesMap.get(exId);
        const exLoggedSets = loggedSets.filter((s) => s.exercise_id === exId);
        const logType = (exMeta?.log_type ?? "weight_reps") as LogType;

        activeExercises.push({
          exerciseId: exId,
          exerciseName: exMeta?.name ?? "Unknown",
          gifUrl: exMeta?.gif_url ?? null,
          logType,
          supersetId: null,
          restSeconds: 90,
          notes: "",
          resultUnit: loggedResultUnit(exLoggedSets),
          bestWeightKg: null,
          bestReps: null,
          bestDuration: null,
          sets: exLoggedSets.map((logged) => ({
            id: logged.id,
            setNumber: logged.set_number,
            reps: logged.reps?.toString() ?? "",
            weight: logged.weight?.toString() ?? "",
            weightUnit: logged.weight_unit,
            isBodyweight: ["bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight"].includes(logType),
            durationSeconds: logged.duration_seconds?.toString() ?? "",
            completed: true,
            ...loggedDetails(logged),
          })),
        });
      });

      startWorkout({
        sessionId: session.id,
        name: session.name,
        routineId: session.routine_id ?? null,
        startedAt: session.started_at,
        exercises: activeExercises,
      });

      setHydratedSessionId(targetSessionId);
    }

    void hydrateSession();
    return () => {
      cancelled = true;
    };
  }, [sessionId, activeWorkout?.sessionId, defaultWeightUnit, startWorkout, restoreWorkout, endWorkout]);

  // Keep the DB snapshot of this workout current (debounced) so returning to the
  // app after local storage was cleared restores exactly what was on screen.
  const isCurrentSession = Boolean(sessionId && activeWorkout?.sessionId === sessionId);
  const loadingSession = Boolean(sessionId) && !isCurrentSession && hydratedSessionId !== sessionId;
  useEffect(() => {
    if (!isCurrentSession || loadingSession) return undefined;
    const timeout = window.setTimeout(() => void syncWorkoutDraft(), DRAFT_SYNC_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [isCurrentSession, loadingSession, activeWorkout, workoutPaused, totalPausedMs, pausedAt, restTimer]);

  // Flush immediately when the app is backgrounded; iOS may kill it before the debounce fires.
  useEffect(() => {
    if (!isCurrentSession || loadingSession) return undefined;
    function flush() {
      if (document.visibilityState === "hidden") void syncWorkoutDraft();
    }
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [isCurrentSession, loadingSession]);

  // Unlock the Web Audio API on every user gesture so iOS Safari/PWA keeps
  // the AudioContext running. iOS can close the context when backgrounded, so
  // listeners stay active (not removed after first use) and we also try to
  // re-unlock when the app returns to the foreground.
  useEffect(() => {
    function handleGesture() {
      unlockAudio();
    }
    document.addEventListener("pointerdown", handleGesture, { passive: true });
    document.addEventListener("touchstart", handleGesture, { passive: true });
    document.addEventListener("mousedown", handleGesture, { passive: true });
    document.addEventListener("keydown", handleGesture);

    function handleVisibilityChange() {
      if (!document.hidden) {
        unlockAudio();
        setNow(Date.now()); // snap stale timer to current time on foreground return
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("pointerdown", handleGesture);
      document.removeEventListener("touchstart", handleGesture);
      document.removeEventListener("mousedown", handleGesture);
      document.removeEventListener("keydown", handleGesture);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    async function loadExercises() {
      const supabase = createClient();
      const [{ data }, { data: { user } }] = await Promise.all([
        supabase
          .from("exercises")
          .select("id, name, muscle_group, category, equipment_type, log_type, gif_url, is_custom, user_id, created_at")
          .order("name"),
        supabase.auth.getUser(),
      ]);
      setExercises(data ?? []);
      setUserId(user?.id ?? "");
    }

    void loadExercises();
  }, []);

  // Load all-time bests (finished sessions only) for every exercise in this workout,
  // including resumed sessions and exercises added mid-workout, so PR detection
  // always compares against real history instead of an empty baseline.
  const exerciseIdsKey = isCurrentSession
    ? (activeWorkout?.exercises.map((exercise) => exercise.exerciseId).sort().join(",") ?? "")
    : "";
  const loadedBestIds = useRef(new Set<string>());
  useEffect(() => {
    loadedBestIds.current = new Set();
  }, [sessionId]);
  useEffect(() => {
    if (!userId || !exerciseIdsKey) return;
    const missing = exerciseIdsKey.split(",").filter((id) => !loadedBestIds.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => loadedBestIds.current.add(id));
    fetchPersonalBests(createClient(), userId, missing)
      .then((bests) => {
        setPersonalBests(Object.fromEntries(missing.map((id) => [id, bests[id] ?? EMPTY_BEST])));
      })
      .catch(() => {
        missing.forEach((id) => loadedBestIds.current.delete(id));
      });
  }, [userId, exerciseIdsKey, setPersonalBests]);

  const remainingSeconds = useMemo(() => getRemainingSeconds(restTimer, now), [now, restTimer]);

  const restRunning = restTimer.active && !restTimer.paused && restTimer.endsAt !== null;
  const restEndsAt = restRunning ? restTimer.endsAt : null;
  const workoutStartMs = activeWorkout ? new Date(activeWorkout.startedAt).getTime() : null;
  const needsTick = (!workoutPaused && workoutStartMs !== null) || restRunning;
  useEffect(() => {
    if (!needsTick) return undefined;

    // Schedule each tick right after the next whole-second boundary of whichever
    // clock is visible, instead of a free-running 1s interval that can lag the
    // real time by up to a second (and fire the rest chime late).
    function msUntilNextTick(current: number) {
      let delay = 1000;
      if (restEndsAt !== null) {
        const msLeft = restEndsAt - current;
        if (msLeft > 0) delay = Math.min(delay, msLeft % 1000 || 1000);
      }
      if (!workoutPaused && workoutStartMs !== null) {
        const elapsed = current - workoutStartMs - totalPausedMs;
        delay = Math.min(delay, 1000 - (((elapsed % 1000) + 1000) % 1000));
      }
      return delay + 10;
    }

    let timeout = 0;
    function tick() {
      const currentTime = Date.now();
      setNow(currentTime);

      // Keep audio context alive during active rest timer (every 10 seconds)
      if (restEndsAt !== null) {
        const remaining = Math.max(0, Math.ceil((restEndsAt - currentTime) / 1000));
        if (remaining > 0 && remaining % 10 === 0) {
          keepAudioAlive();
        }
      }
      timeout = window.setTimeout(tick, msUntilNextTick(Date.now()));
    }
    // Tick immediately so a freshly started timer never renders from a stale clock.
    timeout = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timeout);
  }, [needsTick, restEndsAt, workoutPaused, workoutStartMs, totalPausedMs]);

  useEffect(() => {
    if (!restTimer.active || restTimer.paused || remainingSeconds > 0) return;
    stopRestTimer();
    playRestChime();
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([200, 100, 200]);
    }
    toast.info("Rest over! Time for your next set.", { duration: 3000 });
  }, [remainingSeconds, restTimer.active, restTimer.paused, stopRestTimer]);

  useEffect(() => {
    if (!newPr) return;
    toast.success(`🏆 New PR! ${newPr.exerciseName}: ${newPr.value}`);
    clearPr();
  }, [newPr, clearPr]);

  if (loadingSession) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-24">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading active workout…</p>
      </div>
    );
  }

  if (!activeWorkout) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-muted-foreground">No active workout.</p>
        <Button onClick={() => router.push("/workout/start")}>Start a Workout</Button>
      </div>
    );
  }

  const totalSets = activeWorkout.exercises.reduce((count, exercise) => count + exercise.sets.length, 0);
  const completedSets = activeWorkout.exercises.reduce(
    (count, exercise) => count + exercise.sets.filter((setItem) => setItem.completed).length,
    0,
  );
  const progress = totalSets > 0 ? (completedSets / totalSets) * 100 : 0;

  function handleAddExercise(selectedExercises: Exercise[]) {
    const toAdd = selectedExercises.filter((e) => !activeWorkout?.exercises.some((x) => x.exerciseId === e.id));
    if (toAdd.length < selectedExercises.length) {
      toast.info(toAdd.length === 0 ? "Already in this workout" : "Some exercises already added");
    }
    if (toAdd.length === 0) {
      setAddExerciseOpen(false);
      return;
    }

    toAdd.forEach((exercise) => {
      addExercise({
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        gifUrl: exercise.gif_url ?? null,
        logType: exercise.log_type,
        supersetId: null,
        restSeconds: 90,
        notes: "",
        bestWeightKg: null,
        bestReps: null,
        bestDuration: null,
        sets: [{
          id: Math.random().toString(36).slice(2),
          setNumber: 1,
          reps: "",
          weight: "",
          weightUnit: defaultWeightUnit,
          isBodyweight: ["bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight"].includes(exercise.log_type),
          durationSeconds: "",
          completed: false,
        }],
      });
    });

    setAddExerciseOpen(false);
    toast.success(
      toAdd.length === 1
        ? `${toAdd[0].name} added`
        : `${toAdd.length} exercises added`,
    );
  }

  function handleRemoveExercise(exerciseId: string) {
    const removed = activeWorkout?.exercises.find((exercise) => exercise.exerciseId === exerciseId);
    removeExercise(exerciseId);
    if (removed) {
      toast(`${removed.exerciseName} removed`, {
        action: {
          label: "Undo",
          onClick: () => addExercise(removed),
        },
      });
    }
  }

  function handleSetUpdate(exerciseId: string, setId: string, updates: Partial<ActiveSet>) {
    setInvalidSetIds((prev) => {
      if (!prev.has(setId)) return prev;
      const next = new Set(prev);
      next.delete(setId);
      return next;
    });
    updateSet(exerciseId, setId, updates);
  }

  function handleToggleSetComplete(exerciseId: string, setId: string) {
    if (toggleSetComplete(exerciseId, setId)) {
      setInvalidSetIds((prev) => {
        if (!prev.has(setId)) return prev;
        const next = new Set(prev);
        next.delete(setId);
        return next;
      });
      return;
    }

    setInvalidSetIds((prev) => new Set(prev).add(setId));
    toast.error("Enter valid set values before marking it complete.");
  }

  function handleTimerToggle() {
    // User is manually toggling the rest timer — clear the auto-pause flag
    // so that resuming the workout doesn't force-resume it.
    restTimerPausedByWorkout.current = false;
    pauseRestTimer();
  }

  function handlePauseToggle() {
    if (!workoutPaused) {
      pauseWorkout();
      if (restTimer.active && !restTimer.paused) {
        restTimerPausedByWorkout.current = true;
        pauseRestTimer();
      }
    } else {
      resumeWorkout();
      // Only auto-resume the rest timer if the workout was the one that paused it
      // and the user hasn't manually toggled it since.
      if (restTimerPausedByWorkout.current) {
        restTimerPausedByWorkout.current = false;
        if (restTimer.paused) {
          pauseRestTimer();
        }
        // If the timer is already running (user manually resumed it), leave it alone.
      }
    }
  }

  async function handleFinish() {
    const currentWorkout = activeWorkout;
    if (!currentWorkout?.sessionId) return;
    setFinishing(true);

    try {
      const finishedAt = new Date().toISOString();
      const { routineSyncWarning } = await saveActiveWorkout(currentWorkout, finishedAt);
      if (routineSyncWarning) {
        toast.info("Workout saved, but routine defaults could not be fully updated.");
      }
      endWorkout();
      toast.success("Workout saved! 💪");
      router.refresh();
      router.push("/history");
      setFinishConfirmOpen(false);
    } catch (error) {
      console.error("handleFinish error:", error);
      toast.error("Failed to save workout. Please try again.");
      setFinishing(false);
    }
  }

  async function handleDiscard() {
    const currentWorkout = activeWorkout;
    if (discarding) return;
    setDiscarding(true);
    if (!currentWorkout?.sessionId) {
      endWorkout();
      router.push("/");
      return;
    }
    try {
      await discardActiveWorkout(currentWorkout.sessionId);
    } catch (error) {
      console.error("Failed to discard session in DB:", error);
      toast.error("Failed to discard workout. Please try again.");
      setDiscarding(false);
      return;
    }
    endWorkout();
    setDiscarding(false);
    router.push("/");
  }

  return (
    <>
      <FinishWorkoutDialog
        open={finishConfirmOpen}
        onOpenChange={setFinishConfirmOpen}
        completedSets={completedSets}
        totalSets={totalSets}
        finishing={finishing}
        onConfirm={handleFinish}
      />
      <AlertDialog open={discardConfirmOpen} onOpenChange={(next) => !discarding && setDiscardConfirmOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard workout?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to discard this active workout? This will delete all sets and progress from this session. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discarding}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDiscard}
              disabled={discarding}
            >
              {discarding ? "Discarding…" : "Discard Workout"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className={restTimer.active ? "pb-28" : "pb-4"}>
        <div className="sticky top-0 z-20 bg-background border-b border-border/40 shadow-sm px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] md:px-8 space-y-3">
          <ActiveWorkoutHeader
            name={activeWorkout.name}
            startedAt={activeWorkout.startedAt}
            now={now}
            totalPausedMs={totalPausedMs}
            pausedAt={pausedAt}
            paused={workoutPaused}
            finishing={finishing}
            completedSets={completedSets}
            totalSets={totalSets}
            progress={progress}
            onDiscard={() => setDiscardConfirmOpen(true)}
            onFinishClick={() => setFinishConfirmOpen(true)}
            onPauseToggle={handlePauseToggle}
            onMinimize={() => router.push("/")}
          />
        </div>
        {restTimer.active && (
          <div
            className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md md:left-[calc(14rem+2rem)] md:right-8"
            style={
              viewport === null
                ? undefined
                : { top: viewport.top + viewport.height, bottom: "auto", transform: "translateY(calc(-100% - 1rem - env(safe-area-inset-bottom)))" }
            }
          >
            <div className="animate-in fade-in slide-in-from-bottom-4">
              <ActiveWorkoutRestTimer
                remainingSeconds={remainingSeconds}
                paused={restTimer.paused}
                onTogglePause={handleTimerToggle}
                onStop={stopRestTimer}
              />
            </div>
          </div>
        )}
        <div className="mt-4 px-4 md:px-8">
          <ActiveWorkoutExerciseGroups
            exercises={activeWorkout.exercises}
            invalidSetIds={invalidSetIds}
            onAddSet={addSet}
            onRemoveSet={removeSet}
            onUpdateSet={handleSetUpdate}
            onToggleComplete={handleToggleSetComplete}
            onRemoveExercise={handleRemoveExercise}
            onSetRestTime={setExerciseRestTime}
            onStartRest={startRestTimer}
            onSetNotes={setExerciseNotes}
            onSetResultUnit={setExerciseResultUnit}
            onLinkSuperset={linkSuperset}
            onUnlinkSuperset={unlinkSuperset}
            onReorderExercises={reorderExercises}
          />
          <AddExerciseSheet
            open={addExerciseOpen}
            onOpenChange={setAddExerciseOpen}
            exercises={exercises}
            userId={userId}
            onSelect={handleAddExercise}
          />
        </div>
      </div>
    </>
  );
}
