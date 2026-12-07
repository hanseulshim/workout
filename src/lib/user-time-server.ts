import { cookies } from "next/headers";
import { getLocalDayAndHour, isValidTimeZone, TIMEZONE_COOKIE } from "@/lib/user-time";

/** The user's current weekday/hour, using the timezone cookie set by TimezoneSync. */
export async function getUserLocalTime(now: Date = new Date()) {
  const cookieStore = await cookies();
  return getLocalDayAndHour(cookieStore.get(TIMEZONE_COOKIE)?.value, now);
}

/** Today's date (M/D/YYYY) in the user's timezone, for default workout names. */
export async function getUserLocalDateLabel(now: Date = new Date()) {
  const cookieStore = await cookies();
  const tz = cookieStore.get(TIMEZONE_COOKIE)?.value;
  return new Intl.DateTimeFormat("en-US", isValidTimeZone(tz) ? { timeZone: tz } : {}).format(now);
}
