import { awayKey, type HouseStore } from "./store.js";
import { getDueNotice } from "./policy.js";
import { noticeMessage, safeSend, sendPrivate, type SendPhotoToChat, type SendToChat } from "./notify.js";
import { runWeekendDigests } from "./digest.js";
import { runHabitReminders } from "./habits.js";
import { runWeeklySummaries } from "./weekly-summary.js";
import { defaultInsults, fillInsult, randomPick, type Chooser } from "./insults.js";
import { localWeekday } from "../utils/timezone.js";

/**
 * Controlla tutte le attivita' e gestisce i promemoria e i solleciti dovuti:
 * - preavvisi ("scade oggi" / "tra 3h" / "tra 30m"): MAI nel gruppo; in privato all'assegnatario
 *   (salvo che non abbia gia' una fascia abitudine proprio oggi per quell'attivita');
 * - scadenze e solleciti: nel gruppo della casa con l'insulto.
 */
export async function runDueChecks(
  store: HouseStore,
  send: SendToChat,
  now: Date = new Date(),
  pick: Chooser = randomPick,
): Promise<number> {
  // Scadenze vecchie (di prima dei periodi fissi): si allineano alla fine del loro periodo.
  await store.alignDeadlinesToPeriods(now);
  // Turni scaduti oltre il giorno di grazia: scorrono al coinquilino successivo.
  await store.rolloverExpiredTurns(now);
  const tasks = await store.listTasksWithHouses();
  const [away, emptyHouses] = await Promise.all([store.listAwayUsers(), store.listEmptyHouses()]);
  let sent = 0;

  for (const task of tasks) {
    // Chi e' fuori casa (assenza confermata) non riceve avvisi ne' insulti: le sue attivita' sono in pausa.
    if (task.assigneeId !== null && away.has(awayKey(task.house.id, task.assigneeId))) {
      continue;
    }
    // Casa vuota (tutti fuori): anche le attivita' di "chiunque" sono in pausa.
    if (task.assigneeId === null && emptyHouses.has(task.house.id)) {
      continue;
    }

    const due = getDueNotice(task, now, store.timezone);
    if (!due) {
      continue;
    }

    if (due.send.key === "three_hours" || due.send.key === "thirty_minutes") {
      if (task.assigneeId === null || !task.assigneeTelegramId) {
        await store.markNoticesHandled(task.id, due.markAsHandled, now);
        continue;
      }
      const hasHabitToday = await store.hasHabitOnWeekday(
        task.house.id,
        task.assigneeId,
        task.id,
        localWeekday(now, store.timezone),
      );
      if (hasHabitToday) {
        await store.markNoticesHandled(task.id, due.markAsHandled, now);
        continue;
      }

      const text = `${noticeMessage(task, due.send.key, now)} (${task.house.name})`;
      const outcome = await sendPrivate(send, task.assigneeTelegramId, text, [
        [{ text: "✅ Fatto", data: `pdone:${task.house.id}:${task.id}` }],
      ]);
      if (outcome === "sent" || outcome === "blocked") {
        await store.markNoticesHandled(task.id, due.markAsHandled, now);
        if (outcome === "sent") {
          sent += 1;
        }
      }
      continue;
    }

    let text = noticeMessage(task, due.send.key, now);
    // Scadenza e sollecito sono "infrazioni": il bot aggiunge un insulto a caso tra quelli scritti dagli altri
    // coinquilini (mai da chi lo riceve); se non ce ne sono usa i predefiniti.
    const pool = await store.insultPool(task.house.id, task.severity, task.assigneeId);
    const template = pick(pool.length ? pool : defaultInsults[task.severity]);
    if (template) {
      text += `\n${fillInsult(template, task)}`;
    }

    const delivered = await safeSend(send, task.house.chatId, text);
    if (delivered) {
      await store.markNoticesHandled(task.id, due.markAsHandled, now);
      sent += 1;
    }
  }

  return sent;
}

export class IntervalScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly store: HouseStore,
    private readonly send: SendToChat,
    private readonly intervalMs: number,
    private readonly timezone: string = "Europe/Rome",
    private readonly sendPhoto?: SendPhotoToChat,
    private readonly siteUrl?: string,
  ) {}

  start(): void {
    if (this.timer) {
      return;
    }

    const tick = async () => {
      if (this.running) {
        return;
      }
      this.running = true;
      try {
        const now = new Date();
        await runDueChecks(this.store, this.send, now);
        await runWeekendDigests(this.store, this.send, now, this.timezone);
        await runHabitReminders(this.store, this.send, now, this.timezone);
        if (this.sendPhoto) {
          await runWeeklySummaries(this.store, this.sendPhoto, now, this.timezone, this.siteUrl);
        }
      } catch (error) {
        console.error("Scheduler fallito:", error);
      } finally {
        this.running = false;
      }
    };

    void tick();
    this.timer = setInterval(() => void tick(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
