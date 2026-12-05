/**
 * Timezone-aware "now" for server-rendered pages. The browser stores its IANA
 * timezone in TIMEZONE_COOKIE (see components/timezone-sync.tsx); server pages
 * use it so "today" and greetings follow the user's clock, not the server's.
 */
export const TIMEZONE_COOKIE = "tz";

export function isValidTimeZone(timeZone: string | undefined | null): timeZone is string {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Day of week (0 = Sunday … 6 = Saturday, matching routines.days) and hour
 * (0–23) at `now` in `timeZone`. Falls back to the runtime's timezone when the
 * value is missing or invalid.
 */
export function getLocalDayAndHour(
  timeZone: string | undefined | null,
  now: Date = new Date()
): { day: number; hour: number } {
  if (!isValidTimeZone(timeZone)) {
    return { day: now.getDay(), hour: now.getHours() };
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  return { day: WEEKDAYS.indexOf(weekday), hour: Number.isFinite(hour) ? hour : now.getHours() };
}

export function getTimeOfDay(hour: number): "morning" | "afternoon" | "evening" {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}
