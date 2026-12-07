"use client";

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

interface FinishWorkoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  completedSets: number;
  totalSets: number;
  finishing: boolean;
  onConfirm: () => void;
}

export function FinishWorkoutDialog({
  open,
  onOpenChange,
  completedSets,
  totalSets,
  finishing,
  onConfirm,
}: FinishWorkoutDialogProps) {
  const incomplete = totalSets - completedSets;
  return (
    <AlertDialog open={open} onOpenChange={(next) => !finishing && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Finish workout?</AlertDialogTitle>
          <AlertDialogDescription>
            This will save {completedSets} completed set{completedSets === 1 ? "" : "s"} and close the workout.
            {incomplete > 0 && (
              <span className="mt-2 block text-warning">
                {incomplete} incomplete set{incomplete === 1 ? "" : "s"} will be discarded.
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={finishing}>Keep logging</AlertDialogCancel>
          <AlertDialogAction disabled={finishing} onClick={onConfirm}>
            {finishing ? "Saving…" : "Finish workout"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
