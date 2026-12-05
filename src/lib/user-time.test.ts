import { describe, expect, test } from "bun:test";
import { getLocalDayAndHour, getTimeOfDay, isValidTimeZone } from "./user-time";

describe("getLocalDayAndHour", () => {
  // 2026-12-05T03:30Z is Saturday in UTC but still Friday evening in Los Angeles.
  const now = new Date("2026-12-05T03:30:00Z");

  test("uses the given timezone, not the server's", () => {
    expect(getLocalDayAndHour("UTC", now)).toEqual({ day: 6, hour: 3 });
    expect(getLocalDayAndHour("America/Los_Angeles", now)).toEqual({ day: 5, hour: 19 });
    expect(getLocalDayAndHour("Asia/Tokyo", now)).toEqual({ day: 6, hour: 12 });
  });

  test("falls back to runtime time for missing or invalid zones", () => {
    const fallback = { day: now.getDay(), hour: now.getHours() };
    expect(getLocalDayAndHour(undefined, now)).toEqual(fallback);
    expect(getLocalDayAndHour("Not/AZone", now)).toEqual(fallback);
  });

  test("reports midnight as hour 0", () => {
    expect(getLocalDayAndHour("UTC", new Date("2026-12-06T00:15:00Z"))).toEqual({ day: 0, hour: 0 });
  });
});

describe("isValidTimeZone / getTimeOfDay", () => {
  test("validates IANA names", () => {
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("garbage")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
  test("buckets hours", () => {
    expect(getTimeOfDay(0)).toBe("morning");
    expect(getTimeOfDay(12)).toBe("afternoon");
    expect(getTimeOfDay(17)).toBe("evening");
  });
});
