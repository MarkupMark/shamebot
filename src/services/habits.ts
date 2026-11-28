import type { HabitBand, Task } from "../types/domain.js";
import { localParts, localWeekday } from "../utils/timezone.js";
import { sortTasksByDueDate } from "../utils/tasks.js";
import { isTooEarly } from "./periods.js";
import { getDueAt } from "./policy.js";
import { formatTaskBullet, sendPrivate, type MessageButtons, type SendToChat } from "./notify.js";
import { awayKey, type HouseStore } from "./store.js";

export type HabitBandInfo = {
  startMin: number;
  endMin: number;
  label: string;
  range: string;
  untilLabel: string;
};

export const HABIT_BANDS: Record<HabitBand, HabitBandInfo> = {
  morning: { startMin: 8 * 60, endMin: 13 * 60, label: "Mattina", range: "8–13", untilLabel: "le 13:00" },
  afternoon: { startMin: 13 * 60, endMin: 18 * 60, label: "Pomeriggio", range: "13–18", untilLabel: "le 18:00" },
  evening: { startMin: 18 * 60, endMin: 24 * 60, label: "Sera", range: "18–24", untilLabel: "mezzanotte" },
};

/** Oltre questo ritardo dall'inizio della fascia il promemoria del giorno viene saltato. */
const lateGraceMinutes = 60;

/** Fascia oraria corrispondente ai minuti dalla mezzanotte locale (null tra 00:00 e 07:59). */
export function habitBandForMinutes(minutes: number): HabitBand | null {
  if (minutes >= HABIT_BANDS.morning.startMin && minutes < HABIT_BANDS.morning.endMin) {
    return "morning";
  }
  if (minutes >= HABIT_BANDS.afternoon.startMin && minutes < HABIT_BANDS.afternoon.endMin) {
    return "afternoon";
  }
  if (minutes >= HABIT_BANDS.evening.startMin && minutes < HABIT_BANDS.evening.endMin) {
    return "evening";
  }
  return null;
}

/** Slot settimanale (giorno + fascia) di un istante nel fuso orario indicato, oppure null di notte. */
export function habitSlotAt(at: Date, timezone: string): { weekday: number; band: HabitBand } | null {
  const { minutes } = localParts(at, timezone);
  const band = habitBandForMinutes(minutes);
  if (!band) {
    return null;
  }
  return { weekday: localWeekday(at, timezone), band };
}

/** Messaggio privato raggruppato per l'inizio di una fascia di abitudine, con i pulsanti "Fatto". */
export function buildHabitReminderMessage(
  houseName: string,
  band: HabitBand,
  tasks: Task[],
  now: Date,
  timezone: string,
): { text: string; buttons: MessageButtons } {
  const info = HABIT_BANDS[band];
  const bullets = tasks.map((task) => formatTaskBullet(task, now, new Set(), timezone));
  const verb = tasks.length === 1 ? "Falla" : "Falle";
  const text = [
    `🌟 Abitudine · ${info.label} (${houseName})`,
    ...bullets,
    "",
    `${verb} entro ${info.untilLabel} per +1 punto abitudine!`,
  ].join("\n");
  const buttons: MessageButtons = tasks.map((task) => [
    { text: `✅ Fatto: ${task.name}`, data: `pdone:${task.houseId}:${task.id}` },
  ]);
  return { text, buttons };
}

/**
 * Invia in chat privata i promemoria delle abitudini all'inizio della fascia scelta da ogni utente.
 * Raggruppa tutte le attivita' della stessa casa e stessa fascia in un unico messaggio.
 */
export async function runHabitReminders(
  store: HouseStore,
  send: SendToChat,
  now: Date,
  timezone: string,
): Promise<number> {
  const { date, minutes } = localParts(now, timezone);
  const band = habitBandForMinutes(minutes);
  if (!band) {
    return 0;
  }

  const weekday = localWeekday(now, timezone);
  const pending = await store.listPendingHabitReminders(weekday, band, date);
  if (pending.length === 0) {
    return 0;
  }

  if (minutes - HABIT_BANDS[band].startMin > lateGraceMinutes) {
    await store.markHabitsReminded(
      pending.map((item) => item.habitId),
      date,
    );
    return 0;
  }

  const [away, emptyHouses] = await Promise.all([store.listAwayUsers(), store.listEmptyHouses()]);
  const groups = new Map<string, typeof pending>();
  for (const item of pending) {
    const key = `${item.userId}:${item.house.id}`;
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }

  const skippedIds: number[] = [];
  let sent = 0;

  for (const items of groups.values()) {
    const first = items[0]!;
    const houseId = first.house.id;
    const userId = first.userId;
    const userAway = away.has(awayKey(houseId, userId));
    const houseEmpty = emptyHouses.has(houseId);

    const actionable: typeof pending = [];
    for (const item of items) {
      const task = item.task;
      const paused = userAway || (task.assigneeId === null && houseEmpty);
      const touchesUser = task.assigneeId === null || task.assigneeId === userId;
      const closed = !task.slotDueAt && isTooEarly(getDueAt(task), now, task.intervalMs, timezone);
      if (paused || !touchesUser || closed) {
        skippedIds.push(item.habitId);
      } else {
        actionable.push(item);
      }
    }

    if (actionable.length === 0) {
      continue;
    }

    const sortedTasks = sortTasksByDueDate(actionable.map((item) => item.task));
    const { text, buttons } = buildHabitReminderMessage(first.house.name, band, sortedTasks, now, timezone);
    const outcome = await sendPrivate(send, first.telegramId, text, buttons);
    if (outcome === "sent" || outcome === "blocked") {
      await store.markHabitsReminded(
        actionable.map((item) => item.habitId),
        date,
      );
      if (outcome === "sent") {
        sent += 1;
      }
    }
  }

  if (skippedIds.length > 0) {
    await store.markHabitsReminded(skippedIds, date);
  }

  return sent;
}
