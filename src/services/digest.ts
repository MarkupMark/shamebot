import type { House, Task, WeekendDigestSettings } from "../types/domain.js";
import type { HouseStore } from "./store.js";
import { getDueAt } from "./policy.js";
import { isTooEarly } from "./periods.js";
import { assigneeTag, deadlineDay, safeSend, type SendToChat } from "./notify.js";
import { mention } from "../utils/mention.js";
import { formatShortDuration } from "../utils/duration.js";
import { sortTasksByDueDate } from "../utils/tasks.js";

export const defaultWeekendDigestIntro = "☀️ Buon weekend! Ecco cosa resta da fare";

/** Quante attivita' future suggerisce il riepilogo ("se vuoi portarti avanti"). */
const suggestionsLimit = 3;

/** Oltre questo ritardo rispetto all'orario impostato il riepilogo del giorno viene saltato (es. dopo uno stop). */
const lateGraceMs = 60 * 60 * 1000;
const dayMs = 24 * 60 * 60 * 1000;

// ---- Fuso orario (in utils/timezone.ts) ----

export { endOfLocalDay, localMidnight, localParts } from "../utils/timezone.js";
import { localMidnight, localParts, localWeekday } from "../utils/timezone.js";

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function clock(at: Date, timezone: string): string {
  return new Intl.DateTimeFormat("it-IT", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(at);
}

/** "entro le 18:00", oppure "entro fine giornata" per le scadenze a mezzanotte (fine del periodo). */
function until(at: Date, timezone: string): string {
  return localParts(at, timezone).minutes === 0 ? "entro fine giornata" : `entro le ${clock(at, timezone)}`;
}

// ---- Testo ----

/**
 * A chi tocca. Per le attivita' di "chiunque" non tagga nessuno, salvo quando qualcuno e' fuori casa:
 * allora tagga chi e' rimasto (`present`), perche' tocca a loro.
 */
function who(task: Task, present?: string[]): string {
  const assignee = assigneeTag(task) ?? (present?.length ? present.join(", ") : null);
  return assignee ? ` · 👤 ${assignee}` : "";
}

export type DigestMessage = {
  text: string;
  /** true se non c'e' niente da segnalare (con skipIfEmpty il messaggio non parte). */
  empty: boolean;
  /** true se sono tutti fuori casa: il messaggio non parte mai. */
  nobodyHome?: boolean;
};

/**
 * Riepilogo unico di inizio weekend: cosa e' in ritardo, cosa scade oggi (sabato) e domani (domenica),
 * piu' le prossime 3 attivita' aperte se vuoi portarti avanti.
 */
export function buildWeekendDigest(
  settings: Pick<WeekendDigestSettings, "intro">,
  tasks: Task[],
  now: Date,
  timezone: string,
  /** Tag di chi e' in casa, solo quando qualcuno e' fuori: usati per le attivita' di "chiunque". */
  present?: string[],
): DigestMessage {
  const midnight = localMidnight(now, timezone);
  const endOfToday = localMidnight(new Date(midnight.getTime() + dayMs + 2 * 60 * 60 * 1000), timezone);
  const endOfTomorrow = localMidnight(new Date(endOfToday.getTime() + dayMs + 2 * 60 * 60 * 1000), timezone);

  const sorted = sortTasksByDueDate(tasks);
  const sections: string[] = [];

  const late = sorted.filter((task) => getDueAt(task) < now);
  // Una scadenza a mezzanotte (fine periodo) conta per il giorno che finisce: "<=" e ">".
  const today = sorted.filter((task) => getDueAt(task) >= now && getDueAt(task) <= endOfToday);
  const tomorrow = sorted.filter((task) => getDueAt(task) > endOfToday && getDueAt(task) <= endOfTomorrow);
  // Tra i suggerimenti solo quelle che si possono gia' fare (non quelle gia' fatte per questo periodo).
  const later = sorted
    .filter((task) => getDueAt(task) > endOfTomorrow && !isTooEarly(getDueAt(task), now, task.intervalMs, timezone))
    .slice(0, suggestionsLimit);

  if (late.length) {
    sections.push(["In ritardo", ...late.map((t) => `• ${t.name} · da ${formatShortDuration(now.getTime() - getDueAt(t).getTime())}${who(t, present)}`)].join("\n"));
  }
  if (today.length) {
    sections.push(["Oggi", ...today.map((t) => `• ${t.name} · ${until(getDueAt(t), timezone)}${who(t, present)}`)].join("\n"));
  }
  if (tomorrow.length) {
    sections.push(["Domani", ...tomorrow.map((t) => `• ${t.name} · ${until(getDueAt(t), timezone)}${who(t, present)}`)].join("\n"));
  }

  const empty = sections.length === 0;
  if (empty) {
    sections.push("Questo weekend niente in scadenza 🎉");
  }
  if (later.length) {
    sections.push(["Se vuoi portarti avanti:", ...later.map((t) => `• ${t.name} · entro ${deadlineDay(getDueAt(t), timezone, now)}${who(t, present)}`)].join("\n"));
  }

  const intro = settings.intro?.trim() || defaultWeekendDigestIntro;
  return { text: `${intro}\n\n${sections.join("\n\n")}`, empty };
}

/** Testo del riepilogo weekend per una casa, come uscirebbe adesso (usato anche per l'anteprima nel portale). */
export async function composeWeekendDigest(
  store: HouseStore,
  house: Pick<House, "id">,
  settings: Pick<WeekendDigestSettings, "intro">,
  now: Date,
  timezone: string,
): Promise<DigestMessage> {
  // Le attivita' di chi e' fuori casa sono in pausa: non compaiono nel riepilogo.
  const [tasks, away, members] = await Promise.all([
    store.listTasks(house.id),
    store.awayUserIds(house.id),
    store.listMembers(house.id),
  ]);
  const present = members.filter((member) => !away.has(member.userId));
  if (members.length > 0 && present.length === 0) {
    return { text: "🧳 Sono tutti fuori casa: niente riepilogo", empty: true, nobodyHome: true };
  }
  return buildWeekendDigest(
    settings,
    tasks.filter((task) => task.assigneeId === null || !away.has(task.assigneeId)),
    now,
    timezone,
    away.size ? present.map((member) => mention(member.displayName, member.telegramId)) : undefined,
  );
}

// ---- Invio pianificato ----

/**
 * Da chiamare ogni minuto: invia nel gruppo il riepilogo unico di inizio weekend nel giorno e all'orario impostati.
 * Se il bot e' rimasto fermo oltre un'ora dopo l'orario, il riepilogo di quel giorno viene saltato.
 */
export async function runWeekendDigests(store: HouseStore, send: SendToChat, now: Date, timezone: string): Promise<number> {
  const { date, minutes } = localParts(now, timezone);
  const weekday = localWeekday(now, timezone);
  let sent = 0;

  for (const house of await store.listHouses()) {
    const settings = await store.getWeekendDigest(house.id);
    if (!settings.enabled || settings.lastSentDate === date || settings.weekday !== weekday) {
      continue;
    }

    const lateBy = (minutes - timeToMinutes(settings.time)) * 60_000;
    if (lateBy < 0) {
      continue;
    }
    if (lateBy > lateGraceMs) {
      await store.markWeekendDigestHandled(house.id, date);
      continue;
    }

    const message = await composeWeekendDigest(store, house, settings, now, timezone);
    if (message.nobodyHome || (message.empty && settings.skipIfEmpty)) {
      await store.markWeekendDigestHandled(house.id, date);
      continue;
    }

    if (await safeSend(send, house.chatId, message.text)) {
      await store.markWeekendDigestHandled(house.id, date);
      sent += 1;
    }
  }

  return sent;
}
