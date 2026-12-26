"use client";

import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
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
import { cn } from "@/lib/utils";
import { Search, Plus, Dumbbell, ArrowLeft, Info, Check, Pencil, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import type { Exercise, MuscleGroup, EquipmentType, LogType } from "@/types/database";

const MUSCLE_GROUPS: MuscleGroup[] = [
  "chest", "back", "shoulders", "biceps", "triceps", "forearms",
  "core", "glutes", "quads", "hamstrings", "calves", "full_body", "other",
];
const EQUIPMENT_TYPES: { value: EquipmentType; label: string }[] = [
  { value: "barbell", label: "Barbell" },
  { value: "dumbbell", label: "Dumbbell" },
  { value: "bodyweight", label: "Bodyweight" },
  { value: "machine", label: "Machine" },
  { value: "cable", label: "Cable" },
  { value: "ez_bar", label: "EZ Bar" },
  { value: "kettlebell", label: "Kettlebell" },
  { value: "band", label: "Band" },
  { value: "plate", label: "Plate" },
  { value: "other", label: "Other" },
];
const LOG_TYPES: { value: LogType; label: string; description: string }[] = [
  { value: "weight_reps", label: "Weight & Reps", description: "Log weight + reps each set" },
  { value: "bodyweight_reps", label: "Bodyweight Reps", description: "Log reps only" },
  { value: "weighted_bodyweight", label: "Weighted Bodyweight", description: "Log added weight + reps" },
  { value: "assisted_bodyweight", label: "Assisted Bodyweight", description: "Log assistance weight + reps" },
  { value: "duration", label: "Duration", description: "Log time (seconds)" },
];

const muscleLabel = (m: MuscleGroup) =>
  m.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

type View = "list" | "add" | "detail" | "edit";

interface Props {
  exercises: Exercise[];
  userId: string;
  onSelect?: (exercises: Exercise[]) => void;
  selectable?: boolean;
  selectLabel?: string;
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 py-2">{label}</p>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function ExerciseRow({ ex, isSelected, selectable, onToggle, onOpenDetail }: {
  ex: Exercise;
  isSelected: boolean;
  selectable: boolean;
  onToggle: (ex: Exercise) => void;
  onOpenDetail: (ex: Exercise) => void;
}) {
  return (
    <Card
      className={cn(
        "cursor-pointer transition-colors",
        selectable
          ? isSelected
            ? "bg-primary/10 border-primary/40 hover:bg-primary/15"
            : "hover:bg-muted/50 active:bg-muted"
          : "hover:bg-muted/50 active:bg-muted",
      )}
      onClick={() => {
        if (selectable) onToggle(ex);
        else onOpenDetail(ex);
      }}
    >
      <CardContent className="flex items-center gap-3 py-3">
        <div className="shrink-0 w-10 h-10 rounded overflow-hidden bg-muted flex items-center justify-center relative">
          {ex.gif_url ? (
            <Image
              src={ex.gif_url}
              alt={ex.name}
              width={40}
              height={40}
              loading="lazy"
              sizes="40px"
              unoptimized
              className="object-cover w-full h-full"
            />
          ) : (
            <Dumbbell className="h-4 w-4 text-muted-foreground" />
          )}
          {isSelected && (
            <div className="absolute inset-0 bg-primary/80 flex items-center justify-center">
              <Check className="h-5 w-5 text-primary-foreground" />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-sm truncate">{ex.name}</p>
          <p className="text-xs text-muted-foreground">
            {muscleLabel(ex.muscle_group)}{" · "}{EQUIPMENT_TYPES.find(e => e.value === ex.equipment_type)?.label ?? ex.equipment_type}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Badge variant="outline" className="text-xs hidden sm:inline-flex">
            {LOG_TYPES.find(t => t.value === ex.log_type)?.label ?? ex.log_type}
          </Badge>
          {ex.is_custom && <Badge variant="secondary" className="text-xs">Custom</Badge>}
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-muted text-muted-foreground"
            aria-label={`View details for ${ex.name}`}
            onClick={(e) => { e.stopPropagation(); onOpenDetail(ex); }}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}

export function ExerciseList({ exercises: initial, userId, onSelect, selectable = false, selectLabel = "Add to Workout" }: Props) {
  const [exercises, setExercises] = useState(initial);
  const [search, setSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | "all">("all");
  const [recentIds, setRecentIds] = useState<string[]>([]);

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Navigation state — single active view, no nested dialogs
  const [view, setView] = useState<View>("list");
  const [detailExercise, setDetailExercise] = useState<Exercise | null>(null);

  // Add-exercise form state
  const [newName, setNewName] = useState("");
  const [newMuscle, setNewMuscle] = useState<MuscleGroup>("other");
  const [newEquipment, setNewEquipment] = useState<EquipmentType>("other");
  const [newLogType, setNewLogType] = useState<LogType>("weight_reps");
  const [newGifUrl, setNewGifUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const savedScrollY = useRef(0);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    (async () => {
      const { data: sessions } = await supabase
        .from("workout_sessions")
        .select("id")
        .eq("user_id", userId);
      const sessionIds = sessions?.map((s) => s.id) ?? [];
      if (sessionIds.length === 0) return;
      const { data: sets } = await supabase
        .from("workout_sets")
        .select("exercise_id, completed_at")
        .in("session_id", sessionIds)
        .order("completed_at", { ascending: false })
        .limit(200);
      const seen = new Set<string>();
      const ids: string[] = [];
      for (const s of sets ?? []) {
        if (!seen.has(s.exercise_id)) {
          seen.add(s.exercise_id);
          ids.push(s.exercise_id);
        }
      }
      setRecentIds(ids.slice(0, 10));
    })();
  }, [userId]);

  const filtered = useMemo(() => exercises.filter((ex) => {
    const matchesSearch = ex.name.toLowerCase().includes(search.toLowerCase());
    const matchesMuscle = muscleFilter === "all" || ex.muscle_group === muscleFilter;
    return matchesSearch && matchesMuscle;
  }), [exercises, search, muscleFilter]);

  // When searching or filtering, show flat sorted list; otherwise show sections
  const isFiltering = search.trim() !== "" || muscleFilter !== "all";

  const recentExercises = useMemo(() =>
    !isFiltering
      ? filtered.filter((ex) => recentIds.includes(ex.id)).sort((a, b) => recentIds.indexOf(a.id) - recentIds.indexOf(b.id))
      : [],
    [isFiltering, filtered, recentIds]
  );
  const customExercises = useMemo(() =>
    !isFiltering
      ? filtered.filter((ex) => ex.is_custom && !recentIds.includes(ex.id))
      : [],
    [isFiltering, filtered, recentIds]
  );
  const allExercises = useMemo(() =>
    !isFiltering
      ? filtered.filter((ex) => !ex.is_custom && !recentIds.includes(ex.id))
      : filtered,
    [isFiltering, filtered, recentIds]
  );

  // Page mode only: the window scrolls, so remember/restore position across views.
  function saveScroll() {
    if (!selectable && view === "list") savedScrollY.current = window.scrollY;
  }

  useLayoutEffect(() => {
    if (selectable) return;
    if (view === "list") {
      window.scrollTo(0, savedScrollY.current);
      const raf = requestAnimationFrame(() => window.scrollTo(0, savedScrollY.current));
      return () => cancelAnimationFrame(raf);
    }
    window.scrollTo(0, 0);
  }, [view, selectable]);

  function openDetail(ex: Exercise) {
    saveScroll();
    setDetailExercise(ex);
    setView("detail");
  }

  function goBack() {
    setView("list");
    setDetailExercise(null);
  }

  function toggleSelect(ex: Exercise) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ex.id)) next.delete(ex.id);
      else next.add(ex.id);
      return next;
    });
  }

  function confirmSelection() {
    const chosen = exercises.filter((ex) => selectedIds.has(ex.id));
    onSelect?.(chosen);
    setSelectedIds(new Set());
  }

  async function handleAddExercise(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("exercises")
      .insert({
        name: newName,
        muscle_group: newMuscle,
        equipment_type: newEquipment,
        log_type: newLogType,
        gif_url: newGifUrl.trim() || null,
        is_custom: true,
        user_id: userId,
      })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add exercise");
    } else {
      setExercises((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName("");
      setNewGifUrl("");
      setView("list");
      toast.success(`${data.name} added!`);
    }
    setSaving(false);
  }

  function openEdit(ex: Exercise) {
    setNewName(ex.name);
    setNewMuscle(ex.muscle_group);
    setNewEquipment(ex.equipment_type);
    setNewLogType(ex.log_type);
    setNewGifUrl(ex.gif_url ?? "");
    setDetailExercise(ex);
    setView("edit");
  }

  async function handleUpdateExercise(e: React.FormEvent) {
    e.preventDefault();
    if (!detailExercise) return;
    setSaving(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("exercises")
      .update({
        name: newName,
        muscle_group: newMuscle,
        equipment_type: newEquipment,
        gif_url: newGifUrl.trim() || null,
      })
      .eq("id", detailExercise.id)
      .select()
      .single();
    if (error) {
      toast.error("Failed to update exercise");
    } else {
      setExercises((prev) =>
        prev.map((ex) => (ex.id === data.id ? data : ex)).sort((a, b) => a.name.localeCompare(b.name))
      );
      setDetailExercise(data);
      setView("detail");
      toast.success(`${data.name} updated!`);
    }
    setSaving(false);
  }

  async function handleDeleteExercise(ex: Exercise) {
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("exercises").delete().eq("id", ex.id);
    if (error) {
      toast.error("Failed to delete exercise");
    } else {
      setExercises((prev) => prev.filter((e) => e.id !== ex.id));
      setDeleteConfirmOpen(false);
      goBack();
      toast.success(`${ex.name} deleted`);
    }
    setSaving(false);
  }
  if (view === "detail" && detailExercise) {
    const ex = detailExercise;
    const isSelected = selectedIds.has(ex.id);
    return (
      <div className="flex min-h-0 flex-col h-full">
        {/* Sub-header */}
        <div className={cn("flex items-center gap-2 py-3 border-b shrink-0", selectable && "px-4")}>
          <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={goBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="font-medium text-sm truncate flex-1">{ex.name}</span>
          {ex.is_custom && (
            <>
              <Button variant="ghost" size="icon-sm" aria-label="Edit exercise" onClick={() => openEdit(ex)}>
                <Pencil className="h-4 w-4" />
              </Button>
              <AlertDialog open={deleteConfirmOpen} onOpenChange={(next) => !saving && setDeleteConfirmOpen(next)}>
                <AlertDialogTrigger
                  render={
                    <Button variant="ghost" size="icon-sm" aria-label="Delete exercise">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  }
                />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete exercise?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will permanently delete &ldquo;{ex.name}&rdquo;.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => handleDeleteExercise(ex)}
                      disabled={saving}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {saving ? "Deleting…" : "Delete"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 space-y-4", selectable && "px-4")}>
          {ex.gif_url ? (
            <Image
              src={ex.gif_url}
              alt={ex.name}
              width={400}
              height={400}
              loading="lazy"
              sizes="(max-width: 768px) 100vw, 400px"
              unoptimized
              className="rounded-xl object-contain w-full max-h-64"
            />
          ) : (
            <div className="rounded-xl bg-muted flex items-center justify-center h-48">
              <Dumbbell className="h-10 w-10 text-muted-foreground" />
            </div>
          )}
          <div className="rounded-xl border divide-y text-sm">
            <div className="flex justify-between px-4 py-3">
              <span className="text-muted-foreground">Muscle</span>
              <span className="font-medium">{muscleLabel(ex.muscle_group)}</span>
            </div>
            <div className="flex justify-between px-4 py-3">
              <span className="text-muted-foreground">Equipment</span>
              <span className="font-medium">{EQUIPMENT_TYPES.find(e => e.value === ex.equipment_type)?.label ?? ex.equipment_type}</span>
            </div>
            <div className="flex justify-between px-4 py-3">
              <span className="text-muted-foreground">Exercise type</span>
              <span className="font-medium">{LOG_TYPES.find(t => t.value === ex.log_type)?.label ?? ex.log_type}</span>
            </div>
            {ex.is_custom && (
              <div className="flex justify-between px-4 py-3">
                <span className="text-muted-foreground">Source</span>
                <span className="font-medium">Custom</span>
              </div>
            )}
          </div>
        </div>
        {/* Sticky select button — only in selectable mode */}
        {selectable && (
          <div className="shrink-0 px-4 pt-3 pb-6 bg-background shadow-[0_-8px_16px_-4px_var(--background)]">
            <Button
              className="w-full"
              variant={isSelected ? "secondary" : "default"}
              onClick={() => toggleSelect(ex)}
            >
              {isSelected ? <><Check className="h-4 w-4 mr-2" />Selected — tap to remove</> : selectLabel}
            </Button>
          </div>
        )}
      </div>
    );
  }

  // ── Edit custom exercise view ─────────────────────────────────────────────
  if (view === "edit" && detailExercise) {
    return (
      <div className="flex min-h-0 flex-col h-full">
        <div className={cn("flex items-center gap-2 py-3 border-b shrink-0", selectable && "px-4")}>
          <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={() => setView("detail")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="font-medium text-sm">Edit Exercise</span>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 pb-safe", selectable && "px-4")}>
          <form onSubmit={handleUpdateExercise} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Name</Label>
              <Input id="edit-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Cable Curl" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-muscle">Muscle Group</Label>
              <Select value={newMuscle} onValueChange={(v) => setNewMuscle(v as MuscleGroup)}>
                <SelectTrigger id="edit-muscle"><span>{muscleLabel(newMuscle)}</span></SelectTrigger>
                <SelectContent>
                  {MUSCLE_GROUPS.map((m) => (
                    <SelectItem key={m} value={m}>{muscleLabel(m)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-equipment">Equipment</Label>
              <Select value={newEquipment} onValueChange={(v) => setNewEquipment(v as EquipmentType)}>
                <SelectTrigger id="edit-equipment"><span>{EQUIPMENT_TYPES.find(e => e.value === newEquipment)?.label}</span></SelectTrigger>
                <SelectContent>
                  {EQUIPMENT_TYPES.map((e) => (
                    <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Exercise Type</Label>
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm bg-muted/40">
                <span>{LOG_TYPES.find(t => t.value === detailExercise.log_type)?.label ?? detailExercise.log_type}</span>
                <span className="text-xs text-muted-foreground">locked</span>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-gif-url">Image URL <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                id="edit-gif-url"
                value={newGifUrl}
                onChange={(e) => setNewGifUrl(e.target.value)}
                placeholder="https://… (GIF or image URL)"
                type="url"
              />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Saving…" : "Save Changes"}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // ── Add custom exercise view ──────────────────────────────────────────────
  if (view === "add") {
    return (
      <div className="flex min-h-0 flex-col h-full">
        {/* Sub-header */}
        <div className={cn("flex items-center gap-2 py-3 border-b shrink-0", selectable && "px-4")}>
          <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={goBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="font-medium text-sm">New Exercise</span>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 pb-safe", selectable && "px-4")}>
          <form onSubmit={handleAddExercise} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="add-name">Name</Label>
              <Input id="add-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Cable Curl" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-muscle">Muscle Group</Label>
              <Select value={newMuscle} onValueChange={(v) => setNewMuscle(v as MuscleGroup)}>
                <SelectTrigger id="add-muscle"><span>{muscleLabel(newMuscle)}</span></SelectTrigger>
                <SelectContent>
                  {MUSCLE_GROUPS.map((m) => (
                    <SelectItem key={m} value={m}>{muscleLabel(m)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-equipment">Equipment</Label>
              <Select value={newEquipment} onValueChange={(v) => setNewEquipment(v as EquipmentType)}>
                <SelectTrigger id="add-equipment"><span>{EQUIPMENT_TYPES.find(e => e.value === newEquipment)?.label}</span></SelectTrigger>
                <SelectContent>
                  {EQUIPMENT_TYPES.map((e) => (
                    <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-log-type">Exercise Type</Label>
              <Select value={newLogType} onValueChange={(v) => setNewLogType(v as LogType)}>
                <SelectTrigger id="add-log-type"><span>{LOG_TYPES.find(t => t.value === newLogType)?.label}</span></SelectTrigger>
                <SelectContent>
                  {LOG_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      <div>
                        <p className="font-medium">{t.label}</p>
                        <p className="text-xs text-muted-foreground">{t.description}</p>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-gif-url">Image URL <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                id="add-gif-url"
                value={newGifUrl}
                onChange={(e) => setNewGifUrl(e.target.value)}
                placeholder="https://… (GIF or image URL)"
                type="url"
              />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Adding…" : "Add Exercise"}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // ── Exercise list view (default) ─────────────────────────────────────────
  return (
    <div className="flex min-h-0 flex-col h-full">
      <div
        className={cn(
          "shrink-0",
          !selectable && "sticky z-30 bg-background top-[var(--app-sticky-h,0px)] -mx-4 px-4 md:-mx-8 md:px-8",
        )}
      >
      {/* Search + add button */}
      <div className={cn("flex gap-2 pt-3 pb-2 shrink-0", selectable && "px-4")}>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search exercises…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button variant="outline" size="icon" aria-label="Add exercise" onClick={() => { saveScroll(); setView("add"); }}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {/* Muscle group filter */}
      <div className={cn("flex gap-2 overflow-x-auto pb-2 scrollbar-hide shrink-0", selectable && "px-4")}>
        <button
          type="button"
          aria-pressed={muscleFilter === "all"}
          className={cn(
            badgeVariants({ variant: muscleFilter === "all" ? "default" : "outline" }),
            "cursor-pointer shrink-0 h-8 px-3"
          )}
          onClick={() => setMuscleFilter("all")}
        >
          All
        </button>
        {MUSCLE_GROUPS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={muscleFilter === m}
            className={cn(
              badgeVariants({ variant: muscleFilter === m ? "default" : "outline" }),
              "cursor-pointer shrink-0 h-8 px-3"
            )}
            onClick={() => setMuscleFilter(m)}
          >
            {muscleLabel(m)}
          </button>
        ))}
      </div>
      </div>

      {/* Exercise list */}
      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain pb-safe", selectable && "px-4")}>
        {exercises.length === 0 && search.trim() === "" ? (
          <p className="text-muted-foreground text-sm text-center py-8">No exercises found.</p>
        ) : filtered.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-8">No exercises found.</p>
        ) : isFiltering ? (
          <div className="space-y-1 py-2">
            {allExercises.map((ex) => <ExerciseRow key={ex.id} ex={ex} isSelected={selectedIds.has(ex.id)} selectable={selectable} onToggle={toggleSelect} onOpenDetail={openDetail} />)}
          </div>
        ) : (
          <div className="pb-4">
            {recentExercises.length > 0 && (
              <Section label="Recent">
                {recentExercises.map((ex) => <ExerciseRow key={ex.id} ex={ex} isSelected={selectedIds.has(ex.id)} selectable={selectable} onToggle={toggleSelect} onOpenDetail={openDetail} />)}
              </Section>
            )}
            {customExercises.length > 0 && (
              <Section label="My Exercises">
                {customExercises.map((ex) => <ExerciseRow key={ex.id} ex={ex} isSelected={selectedIds.has(ex.id)} selectable={selectable} onToggle={toggleSelect} onOpenDetail={openDetail} />)}
              </Section>
            )}
            {allExercises.length > 0 && (
              <Section label="All Exercises">
                {allExercises.map((ex) => <ExerciseRow key={ex.id} ex={ex} isSelected={selectedIds.has(ex.id)} selectable={selectable} onToggle={toggleSelect} onOpenDetail={openDetail} />)}
              </Section>
            )}
          </div>
        )}
      </div>

      {/* Sticky confirm button — selectable mode only */}
      {selectable && selectedIds.size > 0 && (
        <div className="shrink-0 px-4 pt-3 pb-6 bg-background shadow-[0_-8px_16px_-4px_var(--background)]">
          <Button className="w-full" onClick={confirmSelection}>
            Add {selectedIds.size} Exercise{selectedIds.size !== 1 ? "s" : ""}
          </Button>
        </div>
      )}
    </div>
  );
}
