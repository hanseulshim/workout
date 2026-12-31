import { createClient, getAuthUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getUserLocalDateLabel, getUserLocalTime } from "@/lib/user-time-server";
import { WorkoutStartClient } from "@/components/workout/workout-start-client";
export const metadata = { title: "Start Workout | Workout" };

export default async function WorkoutStartPage({
  searchParams,
}: {
  searchParams: Promise<{ routine?: string }>;
}) {
  const { routine: routineId } = await searchParams;
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) redirect("/auth/login");

  const [{ data: routines, error: routinesError }, { data: preselectedRoutine }] = await Promise.all([
    supabase
      .from("routines")
      .select("id, name, days")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .order("last_used_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false }),
    routineId
      ? supabase
          .from("routines")
          .select(`id, name, days, routine_exercises(id, exercise_id, position, default_sets, default_reps, set_targets, superset_id, rest_seconds, notes, exercises(id, name, log_type, gif_url))`)
          .eq("id", routineId)
          .eq("user_id", user.id)
          .is("archived_at", null)
          .single()
      : Promise.resolve({ data: null }),
  ]);

  if (routinesError) throw routinesError;

  type LastSet = {
    exercise_id: string;
    set_number: number;
    weight: number | null;
    reps: number | null;
    weight_unit: string;
    duration_seconds: number | null;
  };

  let lastSets: LastSet[] = [];
  if (preselectedRoutine) {
    const { data: lastSession } = await supabase
      .from("workout_sessions")
      .select("id")
      .eq("routine_id", preselectedRoutine.id)
      .eq("user_id", user.id)
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false })
      .limit(1)
      .single();

    if (lastSession) {
      const { data: sets } = await supabase
        .from("workout_sets")
        .select("exercise_id, set_number, weight, reps, weight_unit, duration_seconds")
        .eq("session_id", lastSession.id)
        .order("set_number");
      lastSets = (sets ?? []) as LastSet[];
    }
  }

  const normalizedPreselectedRoutine = preselectedRoutine
    ? {
        ...preselectedRoutine,
        routine_exercises: preselectedRoutine.routine_exercises.map((exercise) => ({
          ...exercise,
          exercises: Array.isArray(exercise.exercises) ? exercise.exercises[0] ?? null : exercise.exercises,
        })),
      }
    : null;

  const [{ day: today }, dateLabel] = await Promise.all([getUserLocalTime(), getUserLocalDateLabel()]);

  return (
    <WorkoutStartClient
      routines={routines ?? []}
      preselectedRoutine={normalizedPreselectedRoutine}
      userId={user.id}
      lastSets={lastSets}
      today={today}
      defaultWorkoutName={`Workout ${dateLabel}`}
    />
  );
}
