"use client";

import { Plus } from "lucide-react";
import { ExerciseList } from "@/components/exercises/exercise-list";
import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useVisualViewport } from "@/lib/use-visual-viewport";
import type { Exercise } from "@/types/database";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercises: Exercise[];
  userId: string;
  onSelect: (exercises: Exercise[]) => void;
}

export function RoutineExercisePickerSheet({ open, onOpenChange, exercises, userId, onSelect }: Props) {
  // Fill exactly the visible area so the search keyboard can't push the sheet off screen.
  const viewport = useVisualViewport(open);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
        <Plus className="h-4 w-4 mr-2" />
        Add Exercise
      </SheetTrigger>
      <SheetContent
        side="bottom"
        style={viewport ? { top: viewport.top, bottom: "auto", height: viewport.height } : undefined}
        className="flex flex-col h-dvh overscroll-contain p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] [--sheet-inset-top:env(safe-area-inset-top)]"
      >
        <SheetHeader className="px-4 pt-4 pb-2 shrink-0 border-b">
          <SheetTitle>Add Exercise</SheetTitle>
        </SheetHeader>
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <ExerciseList exercises={exercises} userId={userId} selectable selectLabel="Add to Routine" onSelect={onSelect} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
