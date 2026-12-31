export interface ArchivableRoutine {
  archived_at?: string | null;
}

export interface SchedulableRoutine extends ArchivableRoutine {
  days: number[];
}

export interface ActivitySortableRoutine {
  last_used_at: string | null;
  updated_at: string;
}

export interface ArchiveSortableRoutine {
  archived_at: string | null;
  updated_at: string;
}

export interface NamedRoutineCandidate extends ArchivableRoutine {
  id: string;
  name: string;
}

export function isRoutineArchived(routine: ArchivableRoutine): boolean {
  return routine.archived_at != null;
}

export function filterActiveRoutines<T extends ArchivableRoutine>(routines: readonly T[]): T[] {
  return routines.filter((routine) => !isRoutineArchived(routine));
}

export function partitionRoutinesByArchive<T extends ArchivableRoutine>(
  routines: readonly T[],
): { active: T[]; archived: T[] } {
  const active: T[] = [];
  const archived: T[] = [];

  for (const routine of routines) {
    if (isRoutineArchived(routine)) {
      archived.push(routine);
    } else {
      active.push(routine);
    }
  }

  return { active, archived };
}

export function sortRoutinesByRecentActivity<T extends ActivitySortableRoutine>(
  routines: readonly T[],
): T[] {
  return routines.slice().sort((left, right) => {
    const leftTime = left.last_used_at ?? left.updated_at;
    const rightTime = right.last_used_at ?? right.updated_at;
    return new Date(rightTime).getTime() - new Date(leftTime).getTime();
  });
}

export function sortArchivedRoutines<T extends ArchiveSortableRoutine>(
  routines: readonly T[],
): T[] {
  return routines.slice().sort((left, right) => {
    const leftTime = left.archived_at ?? left.updated_at;
    const rightTime = right.archived_at ?? right.updated_at;
    return new Date(rightTime).getTime() - new Date(leftTime).getTime();
  });
}

export function filterRoutinesByDay<T extends SchedulableRoutine>(
  routines: readonly T[],
  day: number | null,
): T[] {
  const active = filterActiveRoutines(routines);
  if (day === null) return active;
  return active.filter((routine) => routine.days.includes(day));
}

export function splitTodayAndOtherRoutines<T extends SchedulableRoutine>(
  routines: readonly T[],
  today: number,
  otherLimit?: number,
): { todayRoutines: T[]; otherRoutines: T[] } {
  const active = filterActiveRoutines(routines);
  const todayRoutines: T[] = [];
  const otherRoutines: T[] = [];

  for (const routine of active) {
    if (routine.days.includes(today)) {
      todayRoutines.push(routine);
    } else {
      otherRoutines.push(routine);
    }
  }

  return {
    todayRoutines,
    otherRoutines: otherLimit === undefined ? otherRoutines : otherRoutines.slice(0, otherLimit),
  };
}

/**
 * Maps routine names to IDs for importers that match existing routines by name.
 * Prefers active routines over archived ones when both share a name; if only
 * archived routines match, links to the most recently archived one so re-imports
 * stay idempotent without resurrecting or duplicating archived routines.
 */
export function buildRoutineIdMapByName<T extends NamedRoutineCandidate>(
  routines: readonly T[],
): Map<string, string> {
  const selectedByName = new Map<string, T>();

  for (const candidate of routines) {
    const existing = selectedByName.get(candidate.name);
    if (!existing) {
      selectedByName.set(candidate.name, candidate);
      continue;
    }

    const existingArchived = isRoutineArchived(existing);
    const candidateArchived = isRoutineArchived(candidate);

    if (existingArchived && !candidateArchived) {
      selectedByName.set(candidate.name, candidate);
    } else if (existingArchived && candidateArchived) {
      const existingTime = new Date(existing.archived_at ?? 0).getTime();
      const candidateTime = new Date(candidate.archived_at ?? 0).getTime();
      if (candidateTime > existingTime) {
        selectedByName.set(candidate.name, candidate);
      }
    }
  }

  return new Map(Array.from(selectedByName.entries()).map(([name, routine]) => [name, routine.id]));
}
