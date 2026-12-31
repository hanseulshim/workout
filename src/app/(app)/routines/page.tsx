import { createClient, getAuthUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RoutineListWithFilter } from "@/components/routines/routine-list-with-filter";
import { getUserLocalTime } from "@/lib/user-time-server";
import {
  partitionRoutinesByArchive,
  sortArchivedRoutines,
  sortRoutinesByRecentActivity,
} from "@/lib/routines/routine-filters";
export const metadata = { title: "Routines | Workout" };

export default async function RoutinesPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) redirect("/auth/login");

  const { data: routinesRaw, error } = await supabase
    .from("routines")
    .select("id, name, days, updated_at, last_used_at, archived_at, routine_exercises(count)")
    .eq("user_id", user.id);

  if (error) throw error;

  const { active: activeRaw, archived: archivedRaw } = partitionRoutinesByArchive(routinesRaw ?? []);

  const toListRoutine = (r: (typeof activeRaw)[number]) => ({
    id: r.id,
    name: r.name,
    days: (r.days as number[]) ?? [],
    exerciseCount: (r.routine_exercises as unknown as { count: number }[])?.[0]?.count ?? 0,
    archived_at: r.archived_at,
  });

  const activeRoutines = sortRoutinesByRecentActivity(activeRaw).map(toListRoutine);
  const archivedRoutines = sortArchivedRoutines(archivedRaw).map(toListRoutine);

  const { day: today } = await getUserLocalTime();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Routines</h1>
        <Link href="/routines/new" className={cn(buttonVariants({ size: "sm" }))}>
          <Plus className="mr-1 h-4 w-4" />
          New
        </Link>
      </div>

      <RoutineListWithFilter
        routines={activeRoutines}
        archivedRoutines={archivedRoutines}
        today={today}
      />
    </div>
  );
}
