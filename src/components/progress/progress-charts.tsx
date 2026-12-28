"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { Trophy } from "lucide-react";
import { useMemo } from "react";
import { reduceBests, toKg, type PersonalBest } from "@/lib/personal-bests";
import { convertResult, formatResult, formatRir, isResultUnit, resultUnitLabel } from "@/lib/set-details";
import type { ResultUnit, SetTag } from "@/types/database";

interface SetRow {
  id: string;
  weight: number | null;
  reps: number | null;
  duration_seconds: number | null;
  weight_unit: string;
  completed_at: string;
  result?: number | null;
  result_unit?: ResultUnit | string | null;
  rir?: number | null;
  tag?: SetTag | null;
  workout_sessions: { started_at: string; user_id: string } | { started_at: string; user_id: string }[] | null;
}

function sessionDate(s: SetRow): string {
  const ws = Array.isArray(s.workout_sessions) ? s.workout_sessions[0] : s.workout_sessions;
  return ws?.started_at ?? s.completed_at;
}

interface Props {
  sets: SetRow[];
  /** All-time bests from finished sessions; falls back to the charted sets when absent. */
  best: PersonalBest | null;
}

interface DayData {
  date: string;
  isoDate: string;
  maxWeight: number;
  volume: number;
  maxReps: number;
  maxDuration: number;
  /** Best result this day in the chart's result unit; null when none was logged. */
  bestResult: number | null;
  hasTest: boolean;
  setLabels: string[];
}

function formatSetCore(s: SetRow): string | null {
  if (s.duration_seconds) {
    const sec = s.duration_seconds;
    return sec >= 60
      ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`
      : `${sec}s`;
  }
  if (s.weight) return s.reps != null ? `${s.weight} ${s.weight_unit} × ${s.reps}` : `${s.weight} ${s.weight_unit}`;
  if (s.reps != null) return `${s.reps} reps`;
  return null;
}

function formatSet(s: SetRow): string {
  const parts = [
    formatSetCore(s),
    s.result != null && isResultUnit(s.result_unit) ? formatResult(Number(s.result), s.result_unit) : null,
    s.rir != null ? formatRir(s.rir) : null,
  ].filter(Boolean);
  return `${parts.join(" · ") || "—"}${s.tag === "test" ? " (test)" : ""}`;
}

/**
 * The number a retest is judged on, as a comparable value plus how to show a change:
 * result first (it's what tests measure), then load, hold time, reps.
 */
function testMetric(s: SetRow, resultUnit: ResultUnit | null): { kind: string; value: number; format: (delta: number) => string } | null {
  if (s.result != null && isResultUnit(s.result_unit) && resultUnit) {
    const value = convertResult(Number(s.result), s.result_unit, resultUnit);
    if (value !== null) {
      return { kind: "result", value, format: (d) => (resultUnit === "rsi" ? d.toFixed(2) : `${Number(d.toFixed(1))} ${resultUnit}`) };
    }
  }
  if (s.weight) {
    return { kind: "weight", value: toKg(Number(s.weight), s.weight_unit), format: (d) => `${Number((s.weight_unit === "lbs" ? d * 2.20462 : d).toFixed(1))} ${s.weight_unit}` };
  }
  if (s.duration_seconds) return { kind: "duration", value: s.duration_seconds, format: (d) => `${Math.round(d)}s` };
  if (s.reps != null) return { kind: "reps", value: s.reps, format: (d) => `${d} reps` };
  return null;
}

function TestDot(props: { cx?: number; cy?: number; payload?: DayData }) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || payload?.bestResult == null) return null;
  return payload.hasTest
    ? <circle cx={cx} cy={cy} r={5} fill="var(--primary)" stroke="var(--background)" strokeWidth={2} />
    : <circle cx={cx} cy={cy} r={3} fill="var(--background)" stroke="var(--primary)" strokeWidth={2} />;
}

function SetsTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: DayData }> }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border bg-card p-2.5 text-xs shadow-md min-w-[120px]">
      <p className="font-semibold mb-1">{d.date}</p>
      {d.setLabels.map((label, i) => (
        <p key={i} className="text-muted-foreground">Set {i + 1}: {label}</p>
      ))}
    </div>
  );
}

export function ProgressCharts({ sets: allSets, best }: Props) {
  const {
    data, allTimeMaxReps, allTimeMaxDuration, bestWeightSet, hasWeight, hasDuration, hasReps,
    resultUnit, bestResult, tests, warmupCount,
  } = useMemo(() => {
    // Warm-ups never feed trends or records.
    const warmupCount = allSets.filter((s) => s.tag === "warmup").length;
    const sets = allSets.filter((s) => s.tag !== "warmup");
    if (sets.length === 0) {
      return {
        data: [], allTimeMaxReps: 0, allTimeMaxDuration: 0, bestWeightSet: null, hasWeight: false, hasDuration: false,
        hasReps: false, resultUnit: null, bestResult: null, tests: [], warmupCount,
      };
    }

    // Chart results in the unit used most recently; older sets in a convertible unit (in ↔ cm) are converted.
    const resultUnit = [...sets].reverse().map((s) => s.result_unit).find(isResultUnit) ?? null;
    const resultOf = (s: SetRow) =>
      resultUnit && s.result != null && isResultUnit(s.result_unit)
        ? convertResult(Number(s.result), s.result_unit, resultUnit)
        : null;

    // Group by calendar day (keyed with the year so e.g. Dec 4 of different
    // years stay separate) — preserve insertion order (sets are ordered by completed_at asc)
    const byDate = new Map<string, DayData>();
    const years = new Set(sets.map((s) => new Date(sessionDate(s)).getFullYear()));
    const labelFormat = years.size > 1 ? "MMM d, yy" : "MMM d";

    for (const s of sets) {
      const isoDate = sessionDate(s);
      const day = new Date(isoDate);
      const key = format(day, "yyyy-MM-dd");
      const date = format(day, labelFormat);
      const weight = s.weight ?? 0;
      const reps = s.reps ?? 0;
      const vol = weight * reps;
      const result = resultOf(s);

      if (!byDate.has(key)) {
        byDate.set(key, {
          date, isoDate, maxWeight: weight, volume: vol, maxReps: reps, maxDuration: s.duration_seconds ?? 0,
          bestResult: result, hasTest: s.tag === "test", setLabels: [formatSet(s)],
        });
      } else {
        const existing = byDate.get(key)!;
        byDate.set(key, {
          ...existing,
          maxWeight: Math.max(existing.maxWeight, weight),
          volume: existing.volume + vol,
          maxReps: Math.max(existing.maxReps, reps),
          maxDuration: Math.max(existing.maxDuration, s.duration_seconds ?? 0),
          bestResult: result === null ? existing.bestResult : Math.max(existing.bestResult ?? result, result),
          hasTest: existing.hasTest || s.tag === "test",
          setLabels: [...existing.setLabels, formatSet(s)],
        });
      }
    }

    // Each test compared with the previous test measured the same way.
    const lastByKind = new Map<string, number>();
    const tests = sets
      .filter((s) => s.tag === "test")
      .map((s) => {
        const metric = testMetric(s, resultUnit);
        const previous = metric ? lastByKind.get(metric.kind) : undefined;
        if (metric) lastByKind.set(metric.kind, metric.value);
        const delta = metric && previous !== undefined ? metric.value - previous : null;
        return {
          id: s.id,
          date: format(new Date(sessionDate(s)), labelFormat),
          label: formatSet(s).replace(/ \(test\)$/, ""),
          change: delta === null || !metric
            ? null
            : Math.abs(delta) < 1e-9
              ? "no change"
              : `${delta > 0 ? "+" : "−"}${metric.format(Math.abs(delta))}`,
          improved: delta !== null && delta > 1e-9,
        };
      })
      .reverse();

    const results = sets.map(resultOf).filter((value): value is number => value !== null);

    const computed = [...byDate.values()];
    const hasWeightVal = sets.some((s) => s.weight);
    const hasDurationVal = !hasWeightVal && sets.some((s) => s.duration_seconds);
    return {
      data: computed,
      hasReps: sets.some((s) => s.reps != null && s.reps > 0),
      resultUnit,
      bestResult: results.length > 0 ? Math.max(...results) : null,
      tests,
      warmupCount,
      allTimeMaxReps: Math.max(...computed.map((d) => d.maxReps)),
      allTimeMaxDuration: Math.max(...computed.map((d) => d.maxDuration)),
      bestWeightSet: reduceBests(sets.map((setRow) => ({ ...setRow, exercise_id: "x" }))).x?.weightSet ?? null,
      hasWeight: hasWeightVal,
      hasDuration: hasDurationVal,
    };
  }, [allSets]);

  if (data.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-center py-12">
        No data yet. Log this exercise to see progress!
      </p>
    );
  }

  function formatDuration(sec: number) {
    return sec >= 60
      ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`
      : `${sec}s`;
  }

  const chartColor = "var(--primary)";
  const weightRecord = best?.weightSet ?? bestWeightSet;

  return (
    <div className="space-y-4">
      {/* PR Badge */}
      <div className="flex gap-2 flex-wrap">
        {(hasWeight || hasDuration || hasReps) && (
          <Badge className="flex items-center gap-1">
            <Trophy className="h-3 w-3" />
            {hasWeight && weightRecord
              ? `Best: ${weightRecord.weight} ${weightRecord.unit}${weightRecord.reps != null ? ` × ${weightRecord.reps} reps` : ""}`
              : hasDuration
                ? `Best hold: ${formatDuration(Math.max(best?.duration ?? 0, allTimeMaxDuration))}`
                : `Best: ${Math.max(best?.reps ?? 0, allTimeMaxReps)} reps`}
          </Badge>
        )}
        {resultUnit && bestResult !== null && (
          <Badge className="flex items-center gap-1">
            <Trophy className="h-3 w-3" />
            Best result: {formatResult(bestResult, resultUnit)}
          </Badge>
        )}
      </div>
      {warmupCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {warmupCount} warm-up set{warmupCount === 1 ? "" : "s"} left out of these charts.
        </p>
      )}

      {/* Result Over Time */}
      {resultUnit && bestResult !== null && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Best Result per Session ({resultUnitLabel(resultUnit)})</CardTitle>
            {tests.length > 0 && (
              <p className="text-xs text-muted-foreground">Filled dots are test days.</p>
            )}
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} />
                <Tooltip content={<SetsTooltip />} />
                <Line type="monotone" dataKey="bestResult" stroke={chartColor} strokeWidth={2} dot={<TestDot />} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Retests */}
      {tests.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Test Results</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {tests.map((test) => (
              <div key={test.id} className="flex items-baseline justify-between gap-3 text-xs">
                <span className="w-14 shrink-0 text-muted-foreground">{test.date}</span>
                <span className="flex-1 tabular-nums">{test.label}</span>
                {test.change && (
                  <span className={test.improved ? "shrink-0 font-medium text-primary" : "shrink-0 text-muted-foreground"}>
                    {test.change}
                  </span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Max Weight Over Time */}
      {hasWeight && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Max Weight per Session</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<SetsTooltip />} />
                <Line type="monotone" dataKey="maxWeight" stroke={chartColor} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Volume Over Time */}
      {hasWeight && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Total Volume per Session</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<SetsTooltip />} />
                <Line type="monotone" dataKey="volume" stroke={chartColor} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Reps Over Time (bodyweight) */}
      {!hasWeight && !hasDuration && hasReps && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Max Reps per Session</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<SetsTooltip />} />
                <Line type="monotone" dataKey="maxReps" stroke={chartColor} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Duration Over Time */}
      {hasDuration && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Max Hold Duration per Session</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="opacity-20" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={formatDuration} width={36} />
                <Tooltip content={<SetsTooltip />} />
                <Line type="monotone" dataKey="maxDuration" stroke={chartColor} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Session history */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Session History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {[...data].reverse().map((d) => (
            <div key={d.isoDate} className="flex items-start justify-between gap-4">
              <span className="text-xs text-muted-foreground shrink-0 pt-0.5 w-14">{d.date}</span>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 flex-1">
                {d.setLabels.map((label, i) => (
                  <span key={i} className="text-xs">
                    <span className="text-muted-foreground">S{i + 1}</span> {label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
