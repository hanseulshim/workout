import { createClient, getAuthUser } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Calendar } from "lucide-react";
import { differenceInMinutes, format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ResultUnit, SetTag, WorkoutSession } from "@/types/database";
import { formatResult, formatRir, tagLabel, tagShort } from "@/lib/set-details";
import { WorkoutDurationEditor } from "./workout-duration-editor";
export const metadata = { title: "Workout Detail | Workout" };

export default async function WorkoutDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) redirect("/auth/login");

  const { data: sessionRaw, error: sessionError } = await supabase
    .from("workout_sessions")
    .select("id, name, started_at, finished_at, notes")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (sessionError && sessionError.code !== "PGRST116") throw sessionError;
  if (!sessionRaw) notFound();
  const session = sessionRaw as WorkoutSession;

  type SetWithExercise = {
    id: string;
    exercise_id: string;
    set_number: number;
    weight: number | null;
    reps: number | null;
    weight_unit: string;
    is_bodyweight: boolean;
    duration_seconds: number | null;
    completed_at: string;
    result: number | null;
    result_unit: ResultUnit | null;
    rir: number | null;
    note: string | null;
    tag: SetTag | null;
    exercises: { name: string; muscle_group: string; log_type: string } | null;
  };

  const { data: setsRaw, error: setsError } = await supabase
    .from("workout_sets")
    .select("id, exercise_id, set_number, weight, reps, weight_unit, is_bodyweight, duration_seconds, completed_at, result, result_unit, rir, note, tag, exercises(name, muscle_group, log_type)")
    .eq("session_id", id)
    .order("completed_at");

  if (setsError) throw setsError;

  const sets = setsRaw as unknown as SetWithExercise[] | null;
  const byExercise = new Map<string, SetWithExercise[]>();
  for (const setItem of sets ?? []) {
    const key = setItem.exercise_id;
    if (!byExercise.has(key)) byExercise.set(key, []);
    byExercise.get(key)!.push(setItem);
  }

  const duration = session.finished_at
    ? differenceInMinutes(new Date(session.finished_at), new Date(session.started_at))
    : null;
  const volumeUnit = (sets ?? []).find((setItem) => setItem.weight != null)?.weight_unit ?? "lbs";
  const KG_TO_LBS = 2.20462;
  const totalVolume = Math.round(
    (sets ?? []).reduce((sum, setItem) => {
      const weight = setItem.weight ?? 0;
      const convertedWeight =
        setItem.weight_unit === volumeUnit
          ? weight
          : setItem.weight_unit === "kg"
            ? weight * KG_TO_LBS
            : weight / KG_TO_LBS;
      return sum + convertedWeight * (setItem.reps ?? 0);
    }, 0)
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/history" aria-label="Back to history" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "h-8 w-8")}>
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <h1 className="truncate text-xl font-bold">{session.name}</h1>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <Badge variant="secondary" className="flex items-center gap-1">
          <Calendar className="h-3 w-3" />
          {format(new Date(session.started_at), "MMM d, yyyy")}
        </Badge>
        <WorkoutDurationEditor
          sessionId={session.id}
          startedAt={session.started_at}
          initialDurationMin={duration}
        />
        {totalVolume > 0 && <Badge variant="secondary">{totalVolume.toLocaleString()} {volumeUnit} total volume</Badge>}
      </div>

      {sets?.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">No sets logged for this workout.</p>
      )}

      <div className="space-y-3">
        {[...byExercise.entries()].map(([exerciseId, exerciseSets]) => {
          const exerciseName = exerciseSets[0]?.exercises?.name ?? "Unknown";
          const logType = exerciseSets[0]?.exercises?.log_type ?? "weight_reps";
          const isDuration = logType === "duration";
          const isBodyweightOnly = logType === "bodyweight_reps";
          const showWeight = !isDuration && !isBodyweightOnly;
          const showResult = exerciseSets.some((setItem) => setItem.result != null);
          const colClass = [
            "grid-cols-[2rem_1fr]",
            "grid-cols-[2rem_1fr_1fr]",
            "grid-cols-[2rem_1fr_1fr_1fr]",
          ][Number(showWeight) + Number(showResult)];
          const weightLabel = logType === "weighted_bodyweight" ? "+Weight" : logType === "assisted_bodyweight" ? "Assist" : "Weight";

          const formatDuration = (s: number) =>
            s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}s`;

          return (
            <Card key={exerciseId}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{exerciseName}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1.5">
                  <div className={`grid ${colClass} gap-2 px-1 text-xs font-medium text-muted-foreground`}>
                    <span className="text-center">Set</span>
                    {showWeight && <span className="text-center">{weightLabel}</span>}
                    <span className="text-center">{isDuration ? "Duration" : "Reps"}</span>
                    {showResult && <span className="text-center">Result</span>}
                  </div>
                  {exerciseSets.map((setItem) => {
                    const details = [
                      setItem.rir != null ? formatRir(setItem.rir) : null,
                      setItem.note,
                    ].filter(Boolean).join(" · ");
                    return (
                    <div key={setItem.id}>
                    <div className={`grid ${colClass} gap-2 items-center`}>
                      <span
                        className={cn(
                          "text-xs font-medium text-center",
                          setItem.tag === "warmup" ? "text-warning" : setItem.tag === "test" ? "text-primary" : "text-muted-foreground",
                        )}
                        title={setItem.tag ? tagLabel(setItem.tag) : undefined}
                      >
                        {setItem.tag ? tagShort(setItem.tag) : setItem.set_number}
                      </span>
                      {showWeight && (
                        <span className="h-8 flex items-center justify-center text-sm border rounded-md bg-muted/30 tabular-nums">
                          {setItem.weight != null ? `${setItem.weight} ${setItem.weight_unit}` : setItem.is_bodyweight ? "BW" : "—"}
                        </span>
                      )}
                      <span className="h-8 flex items-center justify-center text-sm border rounded-md bg-muted/30 tabular-nums">
                        {isDuration
                          ? (setItem.duration_seconds != null ? formatDuration(setItem.duration_seconds) : "—")
                          : (setItem.reps ?? "—")}
                      </span>
                      {showResult && (
                        <span className="h-8 flex items-center justify-center text-sm border rounded-md bg-muted/30 tabular-nums">
                          {setItem.result != null && setItem.result_unit ? formatResult(setItem.result, setItem.result_unit) : "—"}
                        </span>
                      )}
                    </div>
                    {details && <p className="pl-10 pt-0.5 text-xs text-muted-foreground">{details}</p>}
                    </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {session.notes && (
        <Card>
          <CardContent className="py-4">
            <p className="text-sm text-muted-foreground">{session.notes}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
