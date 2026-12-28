"use client";

import { useState } from "react";
import { Check, Play, Plus, Ruler, Square, Timer, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExerciseEditorCard } from "@/components/workout/exercise-editor-card";
import { WorkoutNotesInput } from "@/components/workout/workout-notes-input";
import type { ActiveExercise, ActiveSet } from "@/store/workout-store";
import type { LogType, ResultUnit, SetTag } from "@/types/database";
import {
  RESULT_UNITS,
  RIR_MAX,
  RIR_OPTIONS,
  SET_NOTE_MAX_LENGTH,
  SET_TAGS,
  formatRir,
  resultUnitLabel,
  tagLabel,
  tagShort,
} from "@/lib/set-details";

const REST_PRESETS = [
  { label: "30s", seconds: 30 },
  { label: "1m", seconds: 60 },
  { label: "1:30", seconds: 90 },
  { label: "2m", seconds: 120 },
  { label: "3m", seconds: 180 },
];

interface ActiveWorkoutExerciseCardProps {
  exercise: ActiveExercise;
  invalidSetIds: Set<string>;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onUpdateSet: (setId: string, updates: Partial<ActiveSet>) => void;
  onToggleComplete: (setId: string) => void;
  onRemoveExercise: () => void;
  onSetRestTime: (seconds: number) => void;
  onStartRest: (seconds: number) => void;
  onSetNotes: (notes: string) => void;
  onSetResultUnit: (unit: ResultUnit | null) => void;
  onUnlinkSuperset?: () => void;
}

function nowMs() {
  return Date.now();
}

/** "300" → "5:00", "90" → "1:30", "45" → "0:45" */
function secondsToDisplay(raw: string): string {
  const n = Number.parseInt(raw, 10);
  if (!raw || Number.isNaN(n) || n < 0) return raw;
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}

/** "5:00" → "300", "1:30" → "90", "45" → "45", "5" → "5" */
function displayToSeconds(input: string): string {
  const trimmed = input.trim();
  if (trimmed.includes(":")) {
    const [mins, secs] = trimmed.split(":").map((p) => Number.parseInt(p, 10) || 0);
    return String(mins * 60 + secs);
  }
  return trimmed;
}

function formatRest(seconds: number) {
  if (seconds === 0) return "Off";
  return seconds < 60
    ? `${seconds}s`
    : seconds % 60 === 0
      ? `${seconds / 60}m`
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ActiveWorkoutExerciseCard({
  exercise,
  invalidSetIds,
  onAddSet,
  onRemoveSet,
  onUpdateSet,
  onToggleComplete,
  onRemoveExercise,
  onSetRestTime,
  onStartRest,
  onSetNotes,
  onSetResultUnit,
  onUnlinkSuperset,
}: ActiveWorkoutExerciseCardProps) {
  const [picker, setPicker] = useState<"rest" | "result" | null>(null);
  const [expandedSetId, setExpandedSetId] = useState<string | null>(null);
  const resultUnit = exercise.resultUnit ?? null;
  const [durationTimers, setDurationTimers] = useState<Record<string, number>>({});
  const completedCount = exercise.sets.filter((setItem) => setItem.completed).length;

  function handleDurationTimer(setId: string) {
    const startedAt = durationTimers[setId];
    if (startedAt) {
      const elapsed = Math.max(1, Math.round((nowMs() - startedAt) / 1000));
      setDurationTimers((prev) => {
        const next = { ...prev };
        delete next[setId];
        return next;
      });
      onUpdateSet(setId, { durationSeconds: String(elapsed) });
      return;
    }

    setDurationTimers((prev) => ({ ...prev, [setId]: nowMs() }));
  }

  return (
    <ExerciseEditorCard
      id={exercise.exerciseId}
      name={exercise.exerciseName}
      gifUrl={exercise.gifUrl}
      supersetId={exercise.supersetId}
      setsCount={exercise.sets.length}
      completedCount={completedCount}
      onRemove={onRemoveExercise}
      onUnlinkSuperset={onUnlinkSuperset}
      footer={
        picker === "result" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="shrink-0 text-xs text-muted-foreground">Track result:</span>
            {[{ value: null, label: "Off" }, ...RESULT_UNITS].map((option) => (
              <button
                key={option.value ?? "off"}
                type="button"
                onClick={() => {
                  onSetResultUnit(option.value);
                  setPicker(null);
                }}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs transition-colors",
                  resultUnit === option.value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-muted",
                )}
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPicker(null)}
              className="ml-auto text-xs text-muted-foreground"
            >
              Done
            </button>
          </div>
        ) : picker === "rest" ? (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="shrink-0 text-xs text-muted-foreground">Rest timer:</span>
              {[{ label: "Off", seconds: 0 }, ...REST_PRESETS].map((preset) => (
                <button
                  key={preset.seconds}
                  type="button"
                  onClick={() => {
                    onSetRestTime(preset.seconds);
                    if (preset.seconds > 0) onStartRest(preset.seconds);
                    setPicker(null);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs transition-colors",
                    exercise.restSeconds === preset.seconds
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-muted",
                  )}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPicker(null)}
                className="ml-auto text-xs text-muted-foreground"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={onAddSet}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Set
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPicker("result")}
              className={cn(resultUnit && "border-primary/50 text-primary")}
              aria-label={resultUnit ? `Result tracked in ${resultUnitLabel(resultUnit)}` : "Track a result"}
            >
              <Ruler className="h-3.5 w-3.5" />
              {resultUnit && <span className="ml-1">{resultUnitLabel(resultUnit)}</span>}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPicker("rest")}
              className={cn(exercise.restSeconds > 0 && "border-primary/50 text-primary")}
            >
              <Timer className="mr-1 h-3.5 w-3.5" />
              {formatRest(exercise.restSeconds)}
            </Button>
            {exercise.sets.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRemoveSet(exercise.sets[exercise.sets.length - 1].id)}
                aria-label="Remove set"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )
      }
    >
      <SetColumnHeaders logType={exercise.logType} resultUnit={resultUnit} />
      {exercise.sets.map((setItem) => (
        <SetRow
          key={setItem.id}
          set={setItem}
          logType={exercise.logType}
          resultUnit={resultUnit}
          expanded={expandedSetId === setItem.id}
          onToggleExpanded={() => setExpandedSetId((current) => (current === setItem.id ? null : setItem.id))}
          invalid={invalidSetIds.has(setItem.id)}
          timerRunning={Boolean(durationTimers[setItem.id])}
          onUpdate={(updates) => onUpdateSet(setItem.id, updates)}
          onToggleComplete={() => onToggleComplete(setItem.id)}
          onToggleDurationTimer={exercise.logType === "duration" ? () => handleDurationTimer(setItem.id) : undefined}
        />
      ))}
      <WorkoutNotesInput value={exercise.notes} onChange={onSetNotes} />
    </ExerciseEditorCard>
  );
}

interface SetField {
  key: "weight" | "reps" | "durationSeconds" | "result";
  label: string;
}

/** The input columns a set row shows, in order, for a log type plus optional result. */
function getSetFields(logType: LogType, resultUnit: ResultUnit | null): SetField[] {
  const weightLabel = logType === "weighted_bodyweight" ? "+Weight" : logType === "assisted_bodyweight" ? "Assist" : "Weight";
  const fields: SetField[] =
    logType === "duration"
      ? [{ key: "durationSeconds", label: "Duration" }]
      : logType === "bodyweight_reps"
        ? [{ key: "reps", label: "Reps" }]
        : [{ key: "weight", label: weightLabel }, { key: "reps", label: "Reps" }];
  if (resultUnit) fields.push({ key: "result", label: `Result (${resultUnitLabel(resultUnit)})` });
  return fields;
}

function gridTemplate(logType: LogType, fieldCount: number) {
  const stopwatch = logType === "duration" ? " 36px" : "";
  return `32px repeat(${fieldCount}, minmax(0, 1fr))${stopwatch} 48px`;
}

function SetColumnHeaders({ logType, resultUnit }: { logType: LogType; resultUnit: ResultUnit | null }) {
  const fields = getSetFields(logType, resultUnit);
  return (
    <div className="grid gap-2 px-1" style={{ gridTemplateColumns: gridTemplate(logType, fields.length) }}>
      <span className="text-center text-xs text-muted-foreground">Set</span>
      {fields.map((field) => (
        <span key={field.key} className="truncate text-center text-xs text-muted-foreground">{field.label}</span>
      ))}
      {logType === "duration" && <span />}
      <span />
    </div>
  );
}

function tagColor(tag: SetTag | null | undefined) {
  return tag === "warmup" ? "text-warning" : tag === "test" ? "text-primary" : undefined;
}

function SetRow({
  set,
  logType,
  resultUnit,
  expanded,
  invalid,
  timerRunning,
  onUpdate,
  onToggleComplete,
  onToggleExpanded,
  onToggleDurationTimer,
}: {
  set: ActiveSet;
  logType: LogType;
  resultUnit: ResultUnit | null;
  expanded: boolean;
  invalid: boolean;
  timerRunning: boolean;
  onUpdate: (updates: Partial<ActiveSet>) => void;
  onToggleComplete: () => void;
  onToggleExpanded: () => void;
  onToggleDurationTimer?: () => void;
}) {
  const fields = getSetFields(logType, resultUnit);
  const inputClass = cn(
    "h-9 text-center",
    invalid && "border-destructive ring-1 ring-destructive/20",
  );
  const summary = [
    set.rir != null ? formatRir(set.rir) : null,
    set.note?.trim() || null,
  ].filter(Boolean).join(" · ");

  function renderField(field: SetField) {
    switch (field.key) {
      case "durationSeconds":
        return (
          <Input
            key={field.key}
            type="text"
            inputMode="numeric"
            placeholder="0:00"
            aria-label="Duration"
            value={secondsToDisplay(set.durationSeconds)}
            onChange={(event) => onUpdate({ durationSeconds: displayToSeconds(event.target.value) })}
            onFocus={(event) => event.target.select()}
            className={inputClass}
          />
        );
      case "result":
        return (
          <Input
            key={field.key}
            type="text"
            inputMode="decimal"
            placeholder={resultUnit ? resultUnitLabel(resultUnit) : "—"}
            aria-label={field.label}
            value={set.result ?? ""}
            onChange={(event) => onUpdate({ result: event.target.value })}
            onFocus={(event) => event.target.select()}
            className={inputClass}
          />
        );
      default:
        return (
          <Input
            key={field.key}
            type="text"
            inputMode={field.key === "weight" ? "decimal" : "numeric"}
            placeholder="0"
            aria-label={field.label}
            value={set[field.key]}
            onChange={(event) => onUpdate({ [field.key]: event.target.value })}
            onFocus={(event) => event.target.select()}
            className={inputClass}
          />
        );
    }
  }

  return (
    <div className={cn("rounded-lg transition-colors", set.completed && "bg-primary/10")}>
      <div className="grid items-center gap-2 px-1 py-1" style={{ gridTemplateColumns: gridTemplate(logType, fields.length) }}>
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-label={`Set ${set.setNumber}${set.tag ? ` (${tagLabel(set.tag)})` : ""} details`}
          className={cn(
            "flex h-9 items-center justify-center rounded-md text-xs font-medium tabular-nums transition-colors hover:bg-muted",
            expanded && "bg-muted",
            tagColor(set.tag),
          )}
        >
          {set.tag ? tagShort(set.tag) : set.setNumber}
        </button>
        {fields.map(renderField)}
        {logType === "duration" && (
          <button
            type="button"
            onClick={onToggleDurationTimer}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg border border-input transition-colors hover:bg-muted",
              timerRunning && "border-primary text-primary",
            )}
            aria-label={timerRunning ? "Stop stopwatch" : "Start stopwatch"}
          >
            {timerRunning ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={onToggleComplete}
          aria-label={set.completed ? "Mark set incomplete" : "Mark set complete"}
          aria-pressed={set.completed}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
            set.completed ? "bg-primary text-primary-foreground" : "border border-input hover:bg-muted",
          )}
        >
          <Check className="h-4 w-4" />
        </button>
      </div>
      {expanded ? (
        <SetDetails set={set} onUpdate={onUpdate} />
      ) : summary ? (
        <button
          type="button"
          onClick={onToggleExpanded}
          className="block w-full truncate px-2 pb-1 pl-11 text-left text-xs text-muted-foreground"
        >
          {summary}
        </button>
      ) : null}
    </div>
  );
}

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      className={cn(
        "h-8 min-w-8 rounded-md border px-2 text-xs transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/** Tag, reps in reserve and a short note for one set, opened by tapping its number. */
function SetDetails({ set, onUpdate }: { set: ActiveSet; onUpdate: (updates: Partial<ActiveSet>) => void }) {
  return (
    <div className="space-y-2 px-2 pb-2 pt-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-9 shrink-0 text-xs text-muted-foreground">Type</span>
        <Chip active={!set.tag} onClick={() => onUpdate({ tag: null })}>Working</Chip>
        {SET_TAGS.map((tag) => (
          <Chip key={tag.value} active={set.tag === tag.value} onClick={() => onUpdate({ tag: tag.value })}>
            {tag.label}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-9 shrink-0 text-xs text-muted-foreground">RIR</span>
        {RIR_OPTIONS.map((rir) => (
          <Chip
            key={rir}
            active={set.rir === rir}
            label={`${rir === RIR_MAX ? `${rir} or more` : rir} reps in reserve`}
            onClick={() => onUpdate({ rir: set.rir === rir ? null : rir })}
          >
            {rir === RIR_MAX ? `${rir}+` : rir}
          </Chip>
        ))}
      </div>
      <Input
        type="text"
        placeholder="Note: band color, assistance, height…"
        aria-label={`Set ${set.setNumber} note`}
        maxLength={SET_NOTE_MAX_LENGTH}
        value={set.note ?? ""}
        onChange={(event) => onUpdate({ note: event.target.value })}
        className="h-9 text-base md:text-xs"
      />
    </div>
  );
}
