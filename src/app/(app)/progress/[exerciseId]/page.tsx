import { createClient, getAuthUser } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ProgressCharts } from "@/components/progress/progress-charts";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchPersonalBests } from "@/lib/personal-bests";
export const metadata = { title: "Exercise Progress | Workout" };

export default async function ExerciseProgressPage({ params }: { params: Promise<{ exerciseId: string }> }) {
  const { exerciseId } = await params;
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) redirect("/auth/login");

  const { data: exercise } = await supabase
    .from("exercises")
    .select("id, name, log_type, category")
    .eq("id", exerciseId)
    .single();

  if (!exercise) notFound();

  // Fetch the newest 200 sets, then flip to chronological order for the charts.
  const [{ data: latestSets }, bests] = await Promise.all([
    supabase
      .from("workout_sets")
      .select("id, weight, reps, duration_seconds, completed_at, weight_unit, is_bodyweight, result, result_unit, rir, tag, workout_sessions!inner(started_at, user_id)")
      .eq("exercise_id", exerciseId)
      .eq("workout_sessions.user_id", user.id)
      .order("completed_at", { ascending: false })
      .limit(200),
    // All-time record across every finished session, not just the charted 200 sets.
    fetchPersonalBests(supabase, user.id, [exerciseId]),
  ]);
  const sets = (latestSets ?? []).reverse();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/progress" aria-label="Back to progress" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "h-8 w-8")}>
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <h1 className="text-xl font-bold">{exercise.name}</h1>
      </div>
      <p className="text-xs text-muted-foreground">Showing the latest 200 logged sets for readability.</p>
      <ProgressCharts sets={sets} best={bests[exerciseId] ?? null} category={exercise.category} />
    </div>
  );
}
