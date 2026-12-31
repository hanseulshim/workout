"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface RoutineArchiveButtonProps {
  routineId: string;
  isArchived: boolean;
  routineName?: string;
  variant?: "header" | "inline";
}

export function RoutineArchiveButton({
  routineId,
  isArchived,
  routineName,
  variant = "header",
}: RoutineArchiveButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function updateArchiveState(archivedAt: string | null) {
    setPending(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("routines")
        .update({ archived_at: archivedAt })
        .eq("id", routineId)
        .select("id")
        .maybeSingle();

      if (error || !data) {
        toast.error(archivedAt ? "Failed to archive routine" : "Failed to restore routine");
        setPending(false);
        return;
      }

      toast.success(archivedAt ? "Routine archived" : "Routine restored");
      setOpen(false);
      setPending(false);
      router.refresh();
    } catch {
      toast.error(archivedAt ? "Failed to archive routine" : "Failed to restore routine");
      setPending(false);
    }
  }

  if (isArchived) {
    const isInline = variant === "inline";
    return (
      <Button
        type="button"
        variant={isInline ? "outline" : "default"}
        size={isInline ? "sm" : "default"}
        className={
          isInline
            ? "min-h-[44px] px-3 sm:min-h-0 sm:h-8 shrink-0"
            : "h-11 px-4 sm:h-8 sm:px-3"
        }
        onClick={() => void updateArchiveState(null)}
        disabled={pending}
        aria-label={routineName ? `Restore ${routineName}` : "Restore routine"}
      >
        {pending ? (
          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
        ) : (
          <ArchiveRestore className="mr-1.5 h-3.5 w-3.5" />
        )}
        <span>{pending ? "Restoring…" : "Restore"}</span>
      </Button>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 sm:h-8 sm:w-auto sm:px-3 text-muted-foreground hover:text-foreground"
            aria-label="Archive routine"
          >
            <Archive className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline ml-1.5">Archive</span>
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive routine?</AlertDialogTitle>
          <AlertDialogDescription>
            This routine will be hidden from your schedule and routine list. Its days, exercises, notes, and workout history will be kept, and you can restore it anytime.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => void updateArchiveState(new Date().toISOString())}
            disabled={pending}
          >
            {pending ? "Archiving…" : "Archive"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
