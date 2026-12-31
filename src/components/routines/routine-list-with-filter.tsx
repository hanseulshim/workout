"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ChevronDown, ChevronRight, Pencil, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RoutineArchiveButton } from "@/components/routines/routine-archive-button";
import { filterRoutinesByDay } from "@/lib/routines/routine-filters";
import { cn } from "@/lib/utils";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface Routine {
  id: string;
  name: string;
  days: number[];
  exerciseCount: number;
  archived_at?: string | null;
}

interface Props {
  routines: Routine[];
  archivedRoutines?: Routine[];
  today: number;
}

export function RoutineListWithFilter({ routines, archivedRoutines = [], today }: Props) {
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const filtered = filterRoutinesByDay(routines, activeDay);

  return (
    <div className="space-y-4">
      {/* Day filter chips */}
      <div className="flex gap-1.5 flex-wrap">
        {DAY_LABELS.map((label, i) => {
          const isToday = i === today;
          const isActive = activeDay === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setActiveDay(isActive ? null : i)}
              className={cn(
                "min-h-[36px] rounded-full border px-3 text-xs font-medium transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground border-primary"
                  : isToday
                  ? "border-primary text-primary hover:bg-primary/10"
                  : "border-input hover:bg-muted"
              )}
            >
              {label}
              {isToday && !isActive && <span className="ml-1 inline-block h-1 w-1 rounded-full bg-primary align-middle" />}
            </button>
          );
        })}
        {activeDay !== null && (
          <button
            type="button"
            onClick={() => setActiveDay(null)}
            className="min-h-[36px] rounded-full border border-input px-3 text-xs text-muted-foreground hover:bg-muted"
          >
            Clear
          </button>
        )}
      </div>

      {filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {activeDay !== null
            ? `No routines scheduled for ${DAY_LABELS[activeDay]}s`
            : archivedRoutines.length > 0
            ? "No active routines. Restore an archived routine below or create a new one."
            : "No routines yet. Create one to get started!"}
        </p>
      )}

      {filtered.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((routine) => (
            <Card key={routine.id} className="transition-colors hover:bg-muted/30">
              <CardContent className="flex items-center justify-between gap-2 py-4">
                <Link href={`/routines/${routine.id}`} className="min-w-0 flex-1">
                  <p className="truncate font-medium">{routine.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {routine.exerciseCount} exercises
                    {routine.days.length > 0 && (
                      <> · {[...routine.days].sort((a, b) => a - b).map((d) => DAY_LABELS[d]).join(", ")}</>
                    )}
                  </p>
                </Link>
                <div className="flex shrink-0 items-center gap-1">
                  <Link
                    href={`/routines/${routine.id}/edit`}
                    className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "h-10 w-10 sm:h-8 sm:w-8")}
                    aria-label="Edit routine"
                  >
                    <Pencil className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </Link>
                  <Link
                    href={`/workout/start?routine=${routine.id}`}
                    className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "h-10 w-10 sm:h-8 sm:w-8 text-primary hover:text-primary")}
                    aria-label="Start workout"
                  >
                    <Play className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {archivedRoutines.length > 0 && (
        <section className="pt-2 space-y-3">
          <button
            type="button"
            onClick={() => setShowArchived((prev) => !prev)}
            aria-expanded={showArchived}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-border/60 bg-muted/30 px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          >
            <span className="flex items-center gap-2">
              <Archive className="h-4 w-4 shrink-0" />
              Archived ({archivedRoutines.length})
            </span>
            {showArchived ? (
              <ChevronDown className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0" />
            )}
          </button>

          {showArchived && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {archivedRoutines.map((routine) => (
                <Card key={routine.id} className="border-dashed bg-muted/20 transition-colors hover:bg-muted/40">
                  <CardContent className="flex items-center justify-between gap-2 py-3.5">
                    <Link href={`/routines/${routine.id}`} className="min-w-0 flex-1 py-1">
                      <p className="truncate font-medium text-muted-foreground">{routine.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {routine.exerciseCount} exercises
                        {routine.days.length > 0 && (
                          <> · {[...routine.days].sort((a, b) => a - b).map((d) => DAY_LABELS[d]).join(", ")}</>
                        )}
                      </p>
                    </Link>
                    <RoutineArchiveButton
                      routineId={routine.id}
                      isArchived={true}
                      routineName={routine.name}
                      variant="inline"
                    />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
