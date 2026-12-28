import type { ResultUnit, SetTag } from "@/types/database";

export const RESULT_UNITS: Array<{ value: ResultUnit; label: string }> = [
  { value: "in", label: "in" },
  { value: "cm", label: "cm" },
  { value: "rsi", label: "RSI" },
];

export const SET_TAGS: Array<{ value: SetTag; label: string; short: string }> = [
  { value: "warmup", label: "Warm-up", short: "W" },
  { value: "test", label: "Test", short: "T" },
];

/** RIR choices offered per set; the last one means "this many or more". */
export const RIR_OPTIONS = [0, 1, 2, 3, 4, 5] as const;
export const RIR_MAX = RIR_OPTIONS[RIR_OPTIONS.length - 1];

export const SET_NOTE_MAX_LENGTH = 280;

export function isResultUnit(value: unknown): value is ResultUnit {
  return value === "in" || value === "cm" || value === "rsi";
}

export function isSetTag(value: unknown): value is SetTag {
  return value === "warmup" || value === "test";
}

export function resultUnitLabel(unit: ResultUnit): string {
  return RESULT_UNITS.find((option) => option.value === unit)?.label ?? unit;
}

export function formatResult(value: number, unit: ResultUnit): string {
  const rounded = Number(value.toFixed(2)).toString();
  return unit === "rsi" ? `RSI ${rounded}` : `${rounded} ${unit}`;
}

export function formatRir(rir: number): string {
  return rir >= RIR_MAX ? `${RIR_MAX}+ RIR` : `${rir} RIR`;
}

export function tagShort(tag: SetTag): string {
  return SET_TAGS.find((option) => option.value === tag)?.short ?? "";
}

export function tagLabel(tag: SetTag): string {
  return SET_TAGS.find((option) => option.value === tag)?.label ?? tag;
}

/** Results are only comparable within a unit family: in and cm convert, RSI stands alone. */
export function convertResult(value: number, from: ResultUnit, to: ResultUnit): number | null {
  if (from === to) return value;
  if (from === "in" && to === "cm") return value * 2.54;
  if (from === "cm" && to === "in") return value / 2.54;
  return null;
}
