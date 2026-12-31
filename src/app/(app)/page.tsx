import { createClient, getAuthUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Clock, Play, Plus } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getTimeOfDay } from "@/lib/user-time";
import { getUserLocalTime } from "@/lib/user-time-server";
import { splitTodayAndOtherRoutines } from "@/lib/routines/routine-filters";
export const metadata = { title: "Dashboard | Workout" };

export default async function DashboardPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) redirect("/auth/login");

  // Weekday/hour in the user's timezone (cookie from TimezoneSync), not the server's.
  const { day: today, hour } = await getUserLocalTime();

  const [
    { data: recentWorkouts, error: workoutsError },
    { data: routinesRaw, error: routinesError },
  ] = await Promise.all([
    supabase
      .from("workout_sessions")
      .select("id, name, started_at")
      .eq("user_id", user.id)
      .not("finished_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(3),
    supabase
      .from("routines")
      .select("id, name, days, archived_at")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .order("last_used_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false }),
  ]);

  if (workoutsError) throw workoutsError;
  if (routinesError) throw routinesError;

  const routines = (routinesRaw ?? []).map((r) => ({
    ...r,
    days: (r.days as number[]) ?? [],
  }));
  const { todayRoutines, otherRoutines } = splitTodayAndOtherRoutines(routines, today, 4);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Good {getTimeOfDay(hour)}</h1>
        <p className="text-sm text-muted-foreground">Ready to train?</p>
      </div>

      {/* Today's routines */}
      {todayRoutines.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Today</h2>
          {todayRoutines.map((routine) => (
            <Card key={routine.id} className="border-primary/40 bg-primary/5">
              <CardContent className="flex items-center justify-between gap-2 py-3">
                <Link href={`/routines/${routine.id}`} className="min-w-0 flex-1 font-medium truncate">
                  {routine.name}
                </Link>
                <Link
                  href={`/workout/start?routine=${routine.id}`}
                  className={cn(buttonVariants({ size: "sm" }), "shrink-0")}
                >
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  Start
                </Link>
              </CardContent>
            </Card>
          ))}
          <Link href="/workout/start" className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
            <Plus className="mr-2 h-4 w-4" />
            Start empty workout
          </Link>
        </section>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Link href="/workout/start" className={cn(buttonVariants({ size: "lg" }), "h-16 text-base")}>
            <Play className="mr-2 h-5 w-5" />
            Start Workout
          </Link>
          <Link href="/routines/new" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-16 text-base")}>
            <Plus className="mr-2 h-5 w-5" />
            New Routine
          </Link>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {otherRoutines.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">My Routines</h2>
              <Link href="/routines" className="text-xs text-muted-foreground hover:text-foreground">View all</Link>
            </div>
            <div className="space-y-2">
              {otherRoutines.map((routine) => (
                <Card key={routine.id} className="cursor-pointer transition-colors hover:bg-muted/50">
                  <Link href={`/routines/${routine.id}`}>
                    <CardContent className="flex items-center justify-between py-4">
                      <span className="font-medium">{routine.name}</span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </CardContent>
                  </Link>
                </Card>
              ))}
            </div>
          </section>
        )}

        {recentWorkouts && recentWorkouts.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Recent Workouts</h2>
              <Link href="/history" className="text-xs text-muted-foreground hover:text-foreground">View all</Link>
            </div>
            <div className="space-y-2">
              {recentWorkouts.map((session) => (
                <Card key={session.id} className="cursor-pointer transition-colors hover:bg-muted/50">
                  <Link href={`/history/${session.id}`}>
                    <CardContent className="flex items-center justify-between py-4">
                      <div>
                        <p className="font-medium">{session.name}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {formatDistanceToNow(new Date(session.started_at), { addSuffix: true })}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardContent>
                  </Link>
                </Card>
              ))}
            </div>
          </section>
        )}
      </div>

      {!routines.length && !recentWorkouts?.length && (
        <Card>
          <CardHeader>
            <CardTitle>Welcome! 👋</CardTitle>
            <CardDescription>
              Create your first routine or start a blank workout to get going.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}
