import type { MovedTask, NoticeStageKey, Task } from "../types/domain.js";
import { formatFrequencyShort, formatShortDuration } from "../utils/duration.js";
import { severityToItalian } from "../utils/labels.js";
import { getDueAt } from "./policy.js";
import { localParts } from "../utils/timezone.js";
import { mention, plainText } from "../utils/mention.js";

const dayMs = 24 * 60 * 60 * 1000;

/**
 * Nome del giorno di `at` visto da `now`: "oggi", "domani", "dopodomani", altrimenti "dom 22".
 * Senza `now` sempre la data.
 */
export function dayName(at: Date, timezone = "Europe/Rome", now?: Date): string {
  if (now) {
    const toDay = (d: Date) => {
      const [y, m, day] = localParts(d, timezone).date.split("-").map(Number);
      return Math.round(Date.UTC(y!, m! - 1, day!) / dayMs);
    };
    const diff = toDay(at) - toDay(now);
    if (diff === 0) return "oggi";
    if (diff === 1) return "domani";
    if (diff === 2) return "dopodomani";
  }
  return new Intl.DateTimeFormat("it-IT", { timeZone: timezone, weekday: "short", day: "numeric" }).format(at);
}

/** "dom 22" (o "oggi"/"domani"/"dopodomani" se c'e' `now`): l'ultimo giorno utile per una scadenza a fine periodo (mezzanotte = fine del giorno prima). */
export function deadlineDay(dueAt: Date, timezone = "Europe/Rome", now?: Date): string {
  return dayName(new Date(dueAt.getTime() - 1), timezone, now);
}

/** Pulsanti sotto un messaggio: righe di [testo, dato del callback]. */
export type MessageButtons = Array<Array<{ text: string; data: string }>>;

/** Pulsanti URL sotto una foto o messaggio (es. link al portale). */
export type PhotoButton = { text: string; url: string };

/** Invia un messaggio di testo a una chat Telegram. Implementato da bot.api, sostituibile nei test. */
export type SendToChat = (chatId: number, text: string, buttons?: MessageButtons) => Promise<unknown>;

/** Invia una foto PNG a una chat Telegram. Implementato da bot.api, sostituibile nei test. */
export type SendPhotoToChat = (chatId: number, photo: Uint8Array, caption: string, buttons?: PhotoButton[][]) => Promise<unknown>;

export async function safeSend(send: SendToChat, chatId: number, text: string, buttons?: MessageButtons): Promise<boolean> {
  return (await sendAndGetId(send, chatId, text, buttons)) !== false;
}

/**
 * Invia un messaggio in chat privata distinguendo gli errori permanenti (es. bot bloccato o chat mai avviata)
 * da quelli temporanei, cosi' lo scheduler non ripete all'infinito un invio impossibile.
 */
export async function sendPrivate(
  send: SendToChat,
  chatId: number,
  text: string,
  buttons?: MessageButtons,
): Promise<"sent" | "blocked" | "failed"> {
  try {
    await send(chatId, text, buttons);
    return "sent";
  } catch (error) {
    const code = (error as { error_code?: unknown })?.error_code;
    const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    const permanent =
      code === 403 ||
      message.includes("blocked") ||
      message.includes("chat not found") ||
      message.includes("bot can't initiate") ||
      message.includes("user is deactivated");
    console.error(`Invio privato Telegram fallito verso ${chatId}:`, error);
    return permanent ? "blocked" : "failed";
  }
}

export async function safeSendPhoto(
  sendPhoto: SendPhotoToChat,
  chatId: number,
  photo: Uint8Array,
  caption: string,
  buttons?: PhotoButton[][],
): Promise<boolean> {
  try {
    await sendPhoto(chatId, photo, caption, buttons);
    return true;
  } catch (error) {
    console.error(`Invio foto Telegram fallito verso ${chatId}:`, error);
    return false;
  }
}

/** Pulsante "Scopri di più" verso /bilancio se `siteUrl` e' un URL pubblico HTTP(S) valido per Telegram. */
export function statsMoreButtons(siteUrl?: string): PhotoButton[][] | undefined {
  const trimmed = siteUrl?.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      return undefined;
    }
    return [[{ text: "📊 Scopri di più", url: `${trimmed}/bilancio` }]];
  } catch {
    return undefined;
  }
}

/** Come safeSend ma restituisce l'id del messaggio inviato (null se sconosciuto), false se l'invio fallisce. */
export async function sendAndGetId(send: SendToChat, chatId: number, text: string, buttons?: MessageButtons): Promise<number | null | false> {
  try {
    const result = await send(chatId, text, buttons);
    const id = (result as { message_id?: unknown } | undefined)?.message_id;
    return typeof id === "number" ? id : null;
  } catch (error) {
    console.error(`Invio Telegram fallito verso ${chatId}:`, error);
    return false;
  }
}

/** Quante attivita' mostra /attivita prima del pulsante "Mostra altre". */
export const compactTaskCount = 5;

/** Riga compatta per /attivita: solo nome ed entro quando va fatta. */
export function formatTaskBullet(task: Task, now: Date, away: Set<number> = new Set(), timezone = "Europe/Rome"): string {
  if (task.assigneeId !== null && away.has(task.assigneeId)) {
    return `• ${task.name} · ⏸ in pausa, ${task.assigneeName} è fuori casa`;
  }
  const dueAt = getDueAt(task);
  const leftMs = dueAt.getTime() - now.getTime();
  const state =
    leftMs < 0
      ? `⚠️ in ritardo di ${formatShortDuration(leftMs)}`
      : task.intervalMs >= dayMs
        ? `entro ${deadlineDay(dueAt, timezone, now)}`
        : `entro ${formatShortDuration(leftMs)}`;
  return `• ${task.name} · ${state}`;
}

/** Elenco puntato delle attivita' (gia' ordinate per scadenza); `limit` taglia alle prime N. */
export function formatTaskList(tasks: Task[], now: Date, limit?: number, away: Set<number> = new Set(), timezone = "Europe/Rome"): string {
  const shown = limit === undefined ? tasks : tasks.slice(0, limit);
  return shown.map((task) => formatTaskBullet(task, now, away, timezone)).join("\n");
}

/** Chi tocca, taggato (null = chiunque). */
export function assigneeTag(task: Pick<Task, "assigneeName" | "assigneeTelegramId">): string | null {
  return task.assigneeName ? mention(task.assigneeName, task.assigneeTelegramId) : null;
}

export function taskCreatedMessage(actorName: string, task: Task): string {
  const who = task.assigneeName ? ` · 👤 ${assigneeTag(task)}` : "";
  return `➕ ${actorName}: ${task.name} · ${formatFrequencyShort(task.intervalMs)} · ${severityToItalian(task.severity)}${who}`;
}

export function taskUpdatedMessage(actorName: string, task: Task, changes: string[]): string {
  return [`✏️ ${actorName} · ${task.name}`, ...changes].join("\n");
}

export function taskDeletedMessage(actorName: string, task: Pick<Task, "name">): string {
  return `🗑 ${actorName}: ${task.name}`;
}

export function taskRestoredMessage(actorName: string, task: Task): string {
  return `♻️ ${actorName}: ${task.name} · ${formatFrequencyShort(task.intervalMs)}`;
}

/** "Fatto" quando la finestra successiva non e' ancora aperta. */
export function tooEarlyMessage(task: Pick<Task, "name">, opensAt: Date, timezone = "Europe/Rome", now?: Date): string {
  return `👌 ${task.name} è già fatta per questo periodo · si riapre ${dayName(opensAt, timezone, now)}`;
}

/** Chiede agli altri coinquilini (taggati) se `name` e' davvero fuori casa. */
export function awayRequestedMessage(name: string, others: string[] = []): string {
  return `🧳 ${others.length ? `${others.join(", ")}: ` : ""}${name} è davvero fuori casa?\nIntanto le sue attività sono in pausa.`;
}

export function awayRejectedMessage(name: string, rejecter: string): string {
  return `🧳 ${name} non è fuori casa · secondo ${rejecter}\nLe sue attività ripartono.`;
}

export function awayApprovedMessage(name: string, approver: string): string {
  return `🧳 ${name} è fuori casa · ok di ${approver}\nLe sue attività sono in pausa fino al rientro.`;
}

/** "a Luca" ma "ad Anna". */
export function toName(name: string): string {
  return `${/^[aA]/.test(plainText(name)) ? "ad" : "a"} ${name}`;
}

export function swapRequestedMessage(requester: string, target: string, taskName: string, effect: string | null): string {
  return `🔄 ${requester} chiede ${toName(target)} di scambiarsi il turno di "${taskName}"${effect ? `\n${effect}` : ""}`;
}

export function swapAcceptedMessage(target: string, taskName: string, assignee: string | null): string {
  return `🔄 Turno scambiato · ok di ${target}\n"${taskName}": ora tocca ${toName(assignee ?? "?")}`;
}

export function swapRejectedMessage(target: string, taskName: string, requester?: string): string {
  return `🔄 ${requester ? `${requester}, ` : ""}${target} non accetta lo scambio di turno di "${taskName}"`;
}

export function handoffRequestedMessage(requester: string, target: string, taskName: string): string {
  return `🤝 ${requester} chiede ${toName(target)} di fare "${taskName}" al posto suo, solo per questa volta`;
}

export function handoffAcceptedMessage(target: string, taskName: string, requester: string): string {
  return `🤝 "${taskName}": questa volta la fa ${target} al posto di ${requester}`;
}

export function handoffRejectedMessage(target: string, taskName: string, requester?: string): string {
  return `🤝 ${requester ? `${requester}, ` : ""}${target} non accetta di fare "${taskName}" al posto tuo`;
}

export function awayEndedMessage(name: string, endedBy: string | null, moved: MovedTask[], now: Date): string {
  const lines = [`🏠 ${name} è rientrato${endedBy && endedBy !== name ? ` (segnato da ${endedBy})` : ""}`];
  for (const item of moved) {
    lines.push(
      item.overdue
        ? `• ${item.task.name} · da fare oggi`
        : `• ${item.task.name} · tra ${formatShortDuration(item.dueAt.getTime() - now.getTime())} (+${formatShortDuration(item.shiftMs)} regalati)`,
    );
  }
  return lines.join("\n");
}

export function noticeMessage(task: Task, stage: NoticeStageKey, now: Date): string {
  const overdueMs = now.getTime() - getDueAt(task).getTime();
  const last = task.lastCompletedByName ? ` · ultima: ${task.lastCompletedByName}` : "";
  const assignee = assigneeTag(task);
  const who = assignee ? ` · tocca a ${assignee}` : "";

  switch (stage) {
    case "three_hours":
      return task.intervalMs >= dayMs ? `⏰ ${task.name} · scade oggi${who}` : `⏰ ${task.name} · tra 3h${who}`;
    case "thirty_minutes":
      return `⏰ ${task.name} · tra 30m${who}`;
    case "overdue":
      return assignee
        ? `😬 ${task.name} · scaduta · doveva farla ${assignee}`
        : `😬 ${task.name} · scaduta${last}`;
    case "nudge":
      return assignee
        ? `🚨 ${task.name} · ${assignee} è in ritardo di ${formatShortDuration(overdueMs)}`
        : `🚨 ${task.name} · ritardo ${formatShortDuration(overdueMs)}${last}`;
  }
}
