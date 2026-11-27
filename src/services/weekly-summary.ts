import type { HouseStore } from "./store.js";
import { safeSendPhoto, statsMoreButtons, type SendPhotoToChat } from "./notify.js";
import { buildStatsCaption, computeSinglePeriodStats } from "./stats.js";
import { renderStatsChartPng } from "./chart-png.js";
import { localParts, localWeekday } from "../utils/timezone.js";

/** Oltre questo ritardo rispetto all'orario impostato il riepilogo settimanale viene saltato. */
const lateGraceMs = 60 * 60 * 1000;

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/**
 * Invia una volta a settimana (nel giorno e all'orario impostati) la foto del grafico ultimi 7 giorni
 * con il pulsante "Scopri di più" verso il portale.
 */
export async function runWeeklySummaries(
  store: HouseStore,
  sendPhoto: SendPhotoToChat,
  now: Date,
  timezone: string,
  siteUrl?: string,
): Promise<number> {
  const { date, minutes } = localParts(now, timezone);
  const weekday = localWeekday(now, timezone);
  const buttons = statsMoreButtons(siteUrl);
  let sent = 0;

  for (const house of await store.listHouses()) {
    const settings = await store.getWeeklySummary(house.id);
    if (!settings.enabled || settings.lastSentDate === date || settings.weekday !== weekday) {
      continue;
    }

    const lateBy = (minutes - timeToMinutes(settings.time)) * 60_000;
    if (lateBy < 0) {
      continue;
    }
    if (lateBy > lateGraceMs) {
      await store.markWeeklySummaryHandled(house.id, date);
      continue;
    }

    const [members, away, tasks] = await Promise.all([
      store.listMembers(house.id),
      store.awayUserIds(house.id),
      store.listTasks(house.id),
    ]);
    const nobodyHome = members.length > 0 && members.every((member) => away.has(member.userId));
    if (nobodyHome) {
      await store.markWeeklySummaryHandled(house.id, date);
      continue;
    }

    const stats = await computeSinglePeriodStats(store, house.id, "7d", now);
    if (tasks.length === 0 && stats.totalDone === 0 && stats.totalLate === 0) {
      await store.markWeeklySummaryHandled(house.id, date);
      continue;
    }

    const photo = await renderStatsChartPng(house.name, stats);
    const caption = buildStatsCaption(stats);
    if (await safeSendPhoto(sendPhoto, house.chatId, photo, caption, buttons)) {
      await store.markWeeklySummaryHandled(house.id, date);
      sent += 1;
    }
  }

  return sent;
}
