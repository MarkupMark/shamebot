import type {
  Absence,
  DoneLogEvent,
  HouseMember,
  HouseStatsPayload,
  LateItem,
  MemberStats,
  PeriodStats,
  StatsPeriod,
  Task,
  TaskSeverity,
  TaskStatsRow,
} from "../types/domain.js";
import { getDueAt } from "./policy.js";
import type { HouseStore } from "./store.js";

const dayMs = 24 * 60 * 60 * 1000;
const halfDayMs = 12 * 60 * 60 * 1000;
const maxLateItems = 20;

const severityRank: Record<TaskSeverity, number> = { high: 3, medium: 2, low: 1 };

const periodLabels: Record<StatsPeriod, string> = {
  "7d": "Ultimi 7 giorni",
  "30d": "Ultimi 30 giorni",
  all: "Da sempre",
};

function periodWindow(period: StatsPeriod, now: Date): { fromMs: number | null; prevFromMs: number | null } {
  const nowMs = now.getTime();
  if (period === "7d") {
    return { fromMs: nowMs - 7 * dayMs, prevFromMs: nowMs - 14 * dayMs };
  }
  if (period === "30d") {
    return { fromMs: nowMs - 30 * dayMs, prevFromMs: nowMs - 60 * dayMs };
  }
  return { fromMs: null, prevFromMs: null };
}

type MutableMember = MemberStats & {
  taskMap: Map<string, { taskName: string; count: number; late: number; severity: TaskSeverity }>;
};

export function computePeriodStats(
  period: StatsPeriod,
  members: HouseMember[],
  tasks: Task[],
  doneEvents: DoneLogEvent[],
  absences: Absence[],
  awayIds: Set<number>,
  now: Date = new Date(),
): PeriodStats {
  const nowMs = now.getTime();
  const { fromMs, prevFromMs } = periodWindow(period, now);

  const taskSeverityById = new Map<number, TaskSeverity>();
  for (const task of tasks) {
    taskSeverityById.set(task.id, task.severity);
  }

  const memberMap = new Map<number, MutableMember>();
  const joinedMap = new Map<number, number>();
  for (const member of members) {
    joinedMap.set(member.userId, new Date(member.joinedAt).getTime());
    memberMap.set(member.userId, {
      userId: member.userId,
      displayName: member.displayName,
      done: 0,
      doneOnTime: 0,
      doneOnHabit: 0,
      doneLate: 0,
      bySeverity: { high: 0, medium: 0, low: 0 },
      lateCount: 0,
      openLateCount: 0,
      helpedOthers: 0,
      delta: prevFromMs !== null ? 0 : null,
      awayDays: 0,
      tasks: [],
      taskMap: new Map(),
    });
  }

  const prevDoneCount = new Map<number, number>();
  const byTaskMap = new Map<
    string,
    { taskName: string; severity: TaskSeverity; total: number; counts: Map<number, { userId: number; displayName: string; count: number }> }
  >();
  const ensureTaskRow = (taskName: string, severity: TaskSeverity) => {
    let row = byTaskMap.get(taskName);
    if (!row) {
      row = { taskName, severity, total: 0, counts: new Map() };
      byTaskMap.set(taskName, row);
    } else if (severityRank[severity] > severityRank[row.severity]) {
      row.severity = severity;
    }
    return row;
  };

  let totalDone = 0;
  let onTimeDone = 0;
  let onHabitDone = 0;
  let lateDone = 0;
  let openLateCount = 0;
  const lateItems: LateItem[] = [];

  for (const event of doneEvents) {
    const atMs = new Date(event.createdAt).getTime();
    if (atMs > nowMs) {
      continue;
    }
    if (fromMs === null || atMs >= fromMs) {
      const sev: TaskSeverity = event.severity ?? (event.taskId !== null ? taskSeverityById.get(event.taskId) : undefined) ?? "medium";
      const dueMs = event.dueAt !== null ? new Date(event.dueAt).getTime() : null;
      const isLate = dueMs !== null && atMs > dueMs;
      const isHabit = !isLate && Boolean(event.onHabit);

      totalDone += 1;
      if (isLate) {
        lateDone += 1;
        lateItems.push({
          taskName: event.taskName,
          severity: sev,
          assigneeName: event.assigneeName,
          completedByName: event.userName,
          overdueMs: atMs - dueMs,
          open: false,
          at: event.createdAt,
        });
      } else {
        onTimeDone += 1;
        if (isHabit) onHabitDone += 1;
      }

      if (event.userId !== null) {
        const member = memberMap.get(event.userId);
        if (member) {
          member.done += 1;
          if (isLate) member.doneLate += 1;
          else {
            member.doneOnTime += 1;
            if (isHabit) member.doneOnHabit += 1;
          }
          member.bySeverity[sev] += 1;
          if (event.assigneeId !== null && event.assigneeId !== event.userId) {
            member.helpedOthers += 1;
          }
          const existingTask = member.taskMap.get(event.taskName);
          if (existingTask) {
            existingTask.count += 1;
            if (isLate) existingTask.late += 1;
            if (severityRank[sev] > severityRank[existingTask.severity]) existingTask.severity = sev;
          } else {
            member.taskMap.set(event.taskName, { taskName: event.taskName, count: 1, late: isLate ? 1 : 0, severity: sev });
          }

          const taskRow = ensureTaskRow(event.taskName, sev);
          taskRow.total += 1;
          const prev = taskRow.counts.get(member.userId);
          if (prev) prev.count += 1;
          else taskRow.counts.set(member.userId, { userId: member.userId, displayName: member.displayName, count: 1 });
        }
      }

      if (isLate && event.assigneeId !== null) {
        const responsible = memberMap.get(event.assigneeId);
        if (responsible) {
          responsible.lateCount += 1;
        }
      }
    } else if (prevFromMs !== null && atMs >= prevFromMs && event.userId !== null) {
      prevDoneCount.set(event.userId, (prevDoneCount.get(event.userId) ?? 0) + 1);
    }
  }

  const everyoneAway = members.length > 0 && members.every((member) => awayIds.has(member.userId));
  for (const task of tasks) {
    const paused = task.assigneeId === null ? everyoneAway : awayIds.has(task.assigneeId);
    if (paused) {
      continue;
    }
    const due = getDueAt(task);
    const dueMs = due.getTime();
    if (dueMs < nowMs) {
      openLateCount += 1;
      lateItems.push({
        taskName: task.name,
        severity: task.severity,
        assigneeName: task.assigneeName,
        completedByName: null,
        overdueMs: nowMs - dueMs,
        open: true,
        at: due.toISOString(),
      });
      if (task.assigneeId !== null) {
        const responsible = memberMap.get(task.assigneeId);
        if (responsible) {
          responsible.lateCount += 1;
          responsible.openLateCount += 1;
        }
      }
    }
  }

  // Calcola i giorni fuori casa nella finestra (per giustificare barre piu' corte).
  const awayOverlapByUser = new Map<number, number>();
  for (const absence of absences) {
    const startMs = new Date(absence.startsAt).getTime();
    const endMs = absence.endedAt ? new Date(absence.endedAt).getTime() : nowMs;
    const winStart = fromMs ?? Math.min(startMs, joinedMap.get(absence.userId) ?? startMs);
    const overlap = Math.max(0, Math.min(endMs, nowMs) - Math.max(startMs, winStart));
    if (overlap > 0) {
      awayOverlapByUser.set(absence.userId, (awayOverlapByUser.get(absence.userId) ?? 0) + overlap);
    }
  }

  const sortedMembers: MemberStats[] = Array.from(memberMap.values()).map((member) => {
    const overlap = awayOverlapByUser.get(member.userId) ?? 0;
    const awayDays = overlap >= halfDayMs ? Math.max(1, Math.round(overlap / dayMs)) : 0;
    const delta = prevFromMs !== null ? member.done - (prevDoneCount.get(member.userId) ?? 0) : null;
    const memberTasks = Array.from(member.taskMap.values()).sort(
      (a, b) => b.count - a.count || a.taskName.localeCompare(b.taskName, "it"),
    );
    return {
      userId: member.userId,
      displayName: member.displayName,
      done: member.done,
      doneOnTime: member.doneOnTime,
      doneOnHabit: member.doneOnHabit,
      doneLate: member.doneLate,
      bySeverity: member.bySeverity,
      lateCount: member.lateCount,
      openLateCount: member.openLateCount,
      helpedOthers: member.helpedOthers,
      delta,
      awayDays,
      tasks: memberTasks,
    };
  });

  sortedMembers.sort(
    (a, b) => b.done - a.done || a.lateCount - b.lateCount || a.displayName.localeCompare(b.displayName, "it"),
  );

  // Includi anche le attivita' correnti della casa con totale 0 se non sono ancora state fatte nel periodo.
  for (const task of tasks) {
    ensureTaskRow(task.name, task.severity);
  }
  const byTask: TaskStatsRow[] = Array.from(byTaskMap.values())
    .map((row) => {
      const byMember = members
        .map((member) => ({
          userId: member.userId,
          displayName: member.displayName,
          count: row.counts.get(member.userId)?.count ?? 0,
        }))
        .sort((a, b) => b.count - a.count || a.displayName.localeCompare(b.displayName, "it"));
      return {
        taskName: row.taskName,
        severity: row.severity,
        total: row.total,
        byMember,
      };
    })
    .sort((a, b) => b.total - a.total || severityRank[b.severity] - severityRank[a.severity] || a.taskName.localeCompare(b.taskName, "it"));

  lateItems.sort((a, b) => {
    if (a.open !== b.open) return a.open ? -1 : 1;
    if (a.open) return b.overdueMs - a.overdueMs;
    return new Date(b.at).getTime() - new Date(a.at).getTime();
  });

  const avgDone = members.length ? Number((totalDone / members.length).toFixed(1)) : 0;
  const onTimeRate = totalDone > 0 ? Math.round((onTimeDone / totalDone) * 100) : null;

  return {
    period,
    totalDone,
    onTimeDone,
    onHabitDone,
    lateDone,
    openLateCount,
    totalLate: lateDone + openLateCount,
    onTimeRate,
    avgDone,
    members: sortedMembers,
    byTask,
    lateItems: lateItems.slice(0, maxLateItems),
  };
}

export async function computeHouseStats(store: HouseStore, houseId: number, now: Date = new Date()): Promise<HouseStatsPayload> {
  const [members, tasks, doneEvents, absences, awayIds] = await Promise.all([
    store.listMembers(houseId),
    store.listTasks(houseId),
    store.listDoneEvents(houseId),
    store.listAbsencesForStats(houseId),
    store.awayUserIds(houseId),
  ]);

  return {
    "7d": computePeriodStats("7d", members, tasks, doneEvents, absences, awayIds, now),
    "30d": computePeriodStats("30d", members, tasks, doneEvents, absences, awayIds, now),
    all: computePeriodStats("all", members, tasks, doneEvents, absences, awayIds, now),
  };
}

export async function computeSinglePeriodStats(
  store: HouseStore,
  houseId: number,
  period: StatsPeriod,
  now: Date = new Date(),
): Promise<PeriodStats> {
  const since = period === "7d" ? new Date(now.getTime() - 14 * dayMs) : period === "30d" ? new Date(now.getTime() - 60 * dayMs) : undefined;
  const [members, tasks, doneEvents, absences, awayIds] = await Promise.all([
    store.listMembers(houseId),
    store.listTasks(houseId),
    store.listDoneEvents(houseId, since),
    store.listAbsencesForStats(houseId),
    store.awayUserIds(houseId),
  ]);
  return computePeriodStats(period, members, tasks, doneEvents, absences, awayIds, now);
}

export function buildStatsCaption(stats: PeriodStats): string {
  const title = periodLabels[stats.period];
  if (stats.totalDone === 0 && stats.totalLate === 0) {
    return `📊 ${title} · nessuna attività completata`;
  }
  const donePart = stats.totalDone === 1 ? "1 fatta" : `${stats.totalDone} fatte`;
  const ratePart = stats.onTimeRate !== null ? ` (${stats.onTimeRate}% in tempo)` : "";
  const habitPart =
    stats.onHabitDone > 0 ? ` · ⭐ ${stats.onHabitDone} ${stats.onHabitDone === 1 ? "abitudine" : "abitudini"}` : "";
  const latePart = stats.totalLate === 1 ? "1 ritardo" : `${stats.totalLate} ritardi`;
  return `📊 ${title} · ${donePart}${ratePart}${habitPart} · ${latePart}`;
}
