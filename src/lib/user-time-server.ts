import { cookies } from "next/headers";
import { getLocalDayAndHour, TIMEZONE_COOKIE } from "@/lib/user-time";

/** The user's current weekday/hour, using the timezone cookie set by TimezoneSync. */
export async function getUserLocalTime(now: Date = new Date()) {
  const cookieStore = await cookies();
  return getLocalDayAndHour(cookieStore.get(TIMEZONE_COOKIE)?.value, now);
}
