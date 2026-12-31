import { describe, expect, test } from "bun:test";
import {
  buildRoutineIdMapByName,
  filterActiveRoutines,
  filterRoutinesByDay,
  isRoutineArchived,
  partitionRoutinesByArchive,
  sortArchivedRoutines,
  sortRoutinesByRecentActivity,
  splitTodayAndOtherRoutines,
} from "./routine-filters";

describe("routine archive filters", () => {
  test("isRoutineArchived treats non-null timestamps as archived and null/undefined as active", () => {
    expect(isRoutineArchived({ archived_at: null })).toBe(false);
    expect(isRoutineArchived({})).toBe(false);
    expect(isRoutineArchived({ archived_at: "2026-12-30T10:00:00.000Z" })).toBe(true);
  });

  test("partitionRoutinesByArchive and filterActiveRoutines preserve relative order", () => {
    const routines = [
      { id: "r1", archived_at: null },
      { id: "r2", archived_at: "2026-12-01T00:00:00.000Z" },
      { id: "r3", archived_at: null },
      { id: "r4", archived_at: "2026-12-15T00:00:00.000Z" },
    ];

    expect(filterActiveRoutines(routines).map((r) => r.id)).toEqual(["r1", "r3"]);

    const { active, archived } = partitionRoutinesByArchive(routines);
    expect(active.map((r) => r.id)).toEqual(["r1", "r3"]);
    expect(archived.map((r) => r.id)).toEqual(["r2", "r4"]);
  });

  test("sortRoutinesByRecentActivity sorts by last_used_at with updated_at fallback", () => {
    const routines = [
      { id: "older-used", last_used_at: "2026-12-10T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
      { id: "never-used-new", last_used_at: null, updated_at: "2026-12-18T00:00:00.000Z" },
      { id: "most-recent-used", last_used_at: "2026-12-25T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    ];

    expect(sortRoutinesByRecentActivity(routines).map((r) => r.id)).toEqual([
      "most-recent-used",
      "never-used-new",
      "older-used",
    ]);
  });

  test("sortArchivedRoutines puts the most recently archived routine first", () => {
    const routines = [
      { id: "old", archived_at: "2026-10-01T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
      { id: "newest", archived_at: "2026-12-28T00:00:00.000Z", updated_at: "2026-10-01T00:00:00.000Z" },
      { id: "mid", archived_at: "2026-11-15T00:00:00.000Z", updated_at: "2026-11-15T00:00:00.000Z" },
    ];

    expect(sortArchivedRoutines(routines).map((r) => r.id)).toEqual(["newest", "mid", "old"]);
  });

  test("filterRoutinesByDay hides archived routines even when scheduled for the selected day", () => {
    const routines = [
      { id: "mon-active", days: [1, 4], archived_at: null },
      { id: "mon-archived", days: [1], archived_at: "2026-12-10T00:00:00.000Z" },
      { id: "tue-active", days: [2], archived_at: null },
    ];

    expect(filterRoutinesByDay(routines, null).map((r) => r.id)).toEqual(["mon-active", "tue-active"]);
    expect(filterRoutinesByDay(routines, 1).map((r) => r.id)).toEqual(["mon-active"]);
    expect(filterRoutinesByDay(routines, 3)).toEqual([]);
  });

  test("splitTodayAndOtherRoutines excludes archived routines from both today and other buckets and honors limit", () => {
    const routines = [
      { id: "today-archived", days: [4], archived_at: "2026-12-01T00:00:00.000Z" },
      { id: "today-active", days: [4], archived_at: null },
      { id: "other-1", days: [1], archived_at: null },
      { id: "other-archived", days: [2], archived_at: "2026-12-02T00:00:00.000Z" },
      { id: "other-2", days: [3], archived_at: null },
      { id: "other-3", days: [], archived_at: null },
    ];

    const limited = splitTodayAndOtherRoutines(routines, 4, 2);
    expect(limited.todayRoutines.map((r) => r.id)).toEqual(["today-active"]);
    expect(limited.otherRoutines.map((r) => r.id)).toEqual(["other-1", "other-2"]);

    const unlimited = splitTodayAndOtherRoutines(routines, 4);
    expect(unlimited.otherRoutines.map((r) => r.id)).toEqual(["other-1", "other-2", "other-3"]);
  });

  test("buildRoutineIdMapByName prefers active routines over archived ones and links to archived only when no active match exists", () => {
    const map = buildRoutineIdMapByName([
      { id: "push-archived-old", name: "Push", archived_at: "2026-10-01T00:00:00.000Z" },
      { id: "push-active", name: "Push", archived_at: null },
      { id: "push-archived-new", name: "Push", archived_at: "2026-12-20T00:00:00.000Z" },
      { id: "legs-archived-old", name: "Legs", archived_at: "2026-09-01T00:00:00.000Z" },
      { id: "legs-archived-new", name: "Legs", archived_at: "2026-11-01T00:00:00.000Z" },
      { id: "pull-active", name: "Pull", archived_at: null },
    ]);

    expect(map.get("Push")).toBe("push-active");
    expect(map.get("Legs")).toBe("legs-archived-new");
    expect(map.get("Pull")).toBe("pull-active");
  });
});
