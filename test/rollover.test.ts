import { describe, expect, it } from "vitest";
import { formatLogEntry } from "../src/bot/handlers.js";
import { HouseService } from "../src/services/houses.js";
import { runHabitReminders } from "../src/services/habits.js";
import { getDueAt } from "../src/services/policy.js";
import { runDueChecks } from "../src/services/scheduler.js";
import { computeSinglePeriodStats } from "../src/services/stats.js";
import { plainText } from "../src/utils/mention.js";
import { anchorAtCreation, createTestStore, day, hour } from "./helpers.js";

const tz = "Europe/Rome";
const first = <T>(items: T[]) => items[0];

async function setup() {
  const { store, db } = createTestStore();
  const giacomo = await store.upsertUser({ telegramId: 101, username: "giacomo", displayName: "Giacomo" });
  const marco = await store.upsertUser({ telegramId: 102, username: "marco", displayName: "Marco" });
  const luca = await store.upsertUser({ telegramId: 103, username: "luca", displayName: "Luca" });
  const { house } = await store.getOrCreateHouse(-555, "Casa", giacomo.id, new Date("2026-11-01T10:00:00.000Z"));
  await store.addMember(house.id, giacomo.id);
  await store.addMember(house.id, marco.id);
  await store.addMember(house.id, luca.id);
  return { store, db, house, giacomo, marco, luca };
}

describe("Scorrimento automatico dei turni", () => {
  it("manda l'avviso di scadenza lunedi' e scorre silenziosamente martedi' a mezzanotte attivando le abitudini di chi subentra", async () => {
    const { store, house, giacomo, marco } = await setup();
    const created = new Date("2026-11-23T10:00:00.000Z"); // lunedi' 23 nov -> scade domenica 29 nov 24:00 (23:00Z)
    const task = await store.createTask(house.id, giacomo.id, "Pulire il bagno", 7 * day, "high", created, null, {
      mode: "alternate",
      userIds: [giacomo.id, marco.id],
    });
    expect(task.assigneeId).toBe(giacomo.id);
    expect(getDueAt(task).toISOString()).toBe("2026-11-29T23:00:00.000Z");

    // Marco ha impostato il martedi' mattina (weekday = 2, morning)
    await store.toggleHabit(house.id, marco.id, task.id, 2, "morning", created);

    const sent: Array<{ chatId: number; text: string }> = [];
    const send = async (chatId: number, text: string) => {
      sent.push({ chatId, text: plainText(text) });
    };

    // Lunedi' 30 nov 09:00 a Roma (dueAt + 9h < 24h): parte solo l'avviso di scadenza, niente scorrimento.
    expect(await runDueChecks(store, send, new Date("2026-11-30T08:00:00.000Z"), first)).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.chatId).toBe(-555);
    expect(sent[0]?.text).toContain("Pulire il bagno · scaduta · doveva farla Giacomo");
    expect((await store.getTask(house.id, task.id))?.assigneeId).toBe(giacomo.id);

    // Martedi' 1 dic 00:00 a Roma (dueAt + 24h): scorre silenziosamente a Marco, niente nudge nel gruppo.
    expect(await runDueChecks(store, send, new Date("2026-11-30T23:00:00.000Z"), first)).toBe(0);
    expect(sent).toHaveLength(1);

    const rolled = (await store.getTask(house.id, task.id))!;
    expect(rolled.assigneeId).toBe(marco.id);
    expect(getDueAt(rolled).toISOString()).toBe("2026-12-06T23:00:00.000Z");
    expect(rolled.reminderThreeHoursSentAt).toBeNull();
    expect(rolled.reminderThirtyMinutesSentAt).toBeNull();
    expect(rolled.overdueNoticeSentAt).toBeNull();
    expect(rolled.nudgeSentAt).toBeNull();

    // Voce neutra nel registro + formattazione Telegram con ⏭
    const log = await store.listLog(house.id);
    const entry = log[0]!;
    expect(entry).toMatchObject({
      userId: null,
      kind: "updated",
      taskId: task.id,
      taskName: "Pulire il bagno",
      detail: "turno passato: Giacomo → Marco",
    });
    expect(formatLogEntry(entry, tz)).toContain("⏭ Pulire il bagno (turno passato: Giacomo → Marco)");

    // Nessuna penalita' in Bilancio dopo lo scorrimento
    const stats = await computeSinglePeriodStats(store, house.id, "7d", new Date("2026-12-01T00:00:00.000Z"));
    const giacomoStats = stats.members.find((m) => m.userId === giacomo.id)!;
    expect(giacomoStats.done).toBe(0);
    expect(giacomoStats.lateCount).toBe(0);
    expect(giacomoStats.openLateCount).toBe(0);

    // Martedi' 1 dic 08:00 a Roma: Marco riceve regolarmente il promemoria abitudine!
    const habitSent: Array<{ chatId: number; text: string }> = [];
    const habitCount = await runHabitReminders(
      store,
      async (chatId, text) => void habitSent.push({ chatId, text: plainText(text) }),
      new Date("2026-12-01T07:00:00.000Z"),
      tz,
    );
    expect(habitCount).toBe(1);
    expect(habitSent[0]?.chatId).toBe(marco.telegramId);
    expect(habitSent[0]?.text).toContain("Pulire il bagno");
  });

  it("e' idempotente se chiamato piu' volte allo stesso istante", async () => {
    const { store, house, giacomo, marco } = await setup();
    const created = new Date("2026-11-23T10:00:00.000Z");
    const task = await store.createTask(house.id, giacomo.id, "Umido", 7 * day, "medium", created, null, {
      mode: "alternate",
      userIds: [giacomo.id, marco.id],
    });

    const at = new Date("2026-11-30T23:00:00.000Z");
    expect(await store.rolloverExpiredTurns(at)).toBe(1);
    expect(await store.rolloverExpiredTurns(at)).toBe(0);
    expect((await store.getTask(house.id, task.id))?.assigneeId).toBe(marco.id);
  });

  it("non scorre se chi e' di turno e' fuori casa (sia richiesta in attesa che confermata)", async () => {
    const { store, house, giacomo, marco } = await setup();
    const created = new Date("2026-11-23T10:00:00.000Z");
    const taskPending = await store.createTask(house.id, giacomo.id, "Bagno", 7 * day, "high", created, null, {
      mode: "alternate",
      userIds: [giacomo.id, marco.id],
    });
    const taskActive = await store.createTask(house.id, marco.id, "Cucina", 7 * day, "medium", created, null, {
      mode: "alternate",
      userIds: [marco.id, giacomo.id],
    });

    await store.requestAbsence(house.id, giacomo.id, new Date("2026-11-28T10:00:00.000Z"));
    const activeReq = await store.requestAbsence(house.id, marco.id, new Date("2026-11-28T10:00:00.000Z"));
    await store.approveAbsence(house.id, activeReq.absence.id, giacomo.id, new Date("2026-11-28T10:05:00.000Z"));

    expect(await store.rolloverExpiredTurns(new Date("2026-12-01T10:00:00.000Z"))).toBe(0);
    expect((await store.getTask(house.id, taskPending.id))?.assigneeId).toBe(giacomo.id);
    expect((await store.getTask(house.id, taskActive.id))?.assigneeId).toBe(marco.id);
  });

  it("non scorre le attivita' non a turno (anyone, single, custom)", async () => {
    const { store, house, giacomo, marco } = await setup();
    const created = new Date("2026-11-23T10:00:00.000Z");
    const anyone = await store.createTask(house.id, giacomo.id, "Spesa", 7 * day, "low", created);
    const single = await store.createTask(house.id, giacomo.id, "Letto", 7 * day, "low", created, null, {
      mode: "single",
      userIds: [giacomo.id],
    });
    const custom = await store.createTask(house.id, giacomo.id, "Vetri", 7 * day, "low", created, null, {
      mode: "custom",
      slots: [
        { userId: giacomo.id, kind: "week", startsAt: "2026-11-22T23:00:00.000Z", dueAt: "2026-11-29T23:00:00.000Z" },
        { userId: marco.id, kind: "week", startsAt: "2026-11-29T23:00:00.000Z", dueAt: "2026-12-06T23:00:00.000Z" },
      ],
    });

    expect(await store.rolloverExpiredTurns(new Date("2026-12-01T10:00:00.000Z"))).toBe(0);
    expect((await store.getTask(house.id, anyone.id))?.assigneeId).toBeNull();
    expect((await store.getTask(house.id, single.id))?.assigneeId).toBe(giacomo.id);
    expect((await store.getTask(house.id, custom.id))?.assigneeId).toBe(giacomo.id);
  });

  it("con 'Passa a...' attivo su un'attivita' a turno, azzera il passaggio e passa al successivo della rotazione", async () => {
    const { store, house, giacomo, marco, luca } = await setup();
    const created = new Date("2026-11-23T10:00:00.000Z");
    const task = await store.createTask(house.id, giacomo.id, "Bagno", 7 * day, "high", created, null, {
      mode: "alternate",
      userIds: [giacomo.id, marco.id],
    });
    const service = new HouseService(store, async () => ({ message_id: 1 }), async () => undefined);
    const req = await service.requestHandoff(house, giacomo, task.id, luca.id);
    await service.answerSwap(house, luca, req.id, true);
    expect((await store.getTask(house.id, task.id))?.assigneeId).toBe(luca.id);

    expect(await store.rolloverExpiredTurns(new Date("2026-11-30T23:00:00.000Z"))).toBe(1);
    const after = (await store.getTask(house.id, task.id))!;
    expect(after.handoffUserId).toBeNull();
    expect(after.assigneeId).toBe(marco.id);
  });

  it("usa come grazia l'intera frequenza se inferiore a un giorno (es. 6h)", async () => {
    const { store, db, house, giacomo, marco } = await setup();
    const created = new Date("2026-11-23T00:00:00.000Z");
    const task = await store.createTask(house.id, giacomo.id, "Lettiera", 6 * hour, "medium", created, null, {
      mode: "alternate",
      userIds: [giacomo.id, marco.id],
    });
    await anchorAtCreation(db); // scade alle 06:00Z; grazia = 6h -> scorre alle 12:00Z

    expect(await store.rolloverExpiredTurns(new Date("2026-11-23T11:59:00.000Z"))).toBe(0);
    expect(await store.rolloverExpiredTurns(new Date("2026-11-23T12:00:00.000Z"))).toBe(1);
    expect((await store.getTask(house.id, task.id))?.assigneeId).toBe(marco.id);
  });
});

describe("Copertura turno altrui in completeTask", () => {
  it("lascia il turno a chi doveva farlo se la fa un altro, e avanza quando la fa l'assegnatario (o chi ha passato)", async () => {
    const { store, house, giacomo, marco, luca } = await setup();
    const created = new Date("2026-11-23T10:00:00.000Z");
    const task = await store.createTask(house.id, giacomo.id, "Pulire il bagno", 7 * day, "high", created, null, {
      mode: "alternate",
      userIds: [giacomo.id, marco.id],
    });
    expect(task.assigneeName).toBe("Giacomo");

    // Marco la fa al posto di Giacomo nella stessa finestra: il prossimo turno resta a Giacomo,
    // e in Bilancio Marco ottiene done=1 e helpedOthers=1.
    const covered = await store.completeTask(house.id, task.id, marco.id, new Date("2026-11-25T10:00:00.000Z"));
    expect(covered?.assigneeName).toBe("Giacomo");

    const stats = await computeSinglePeriodStats(store, house.id, "7d", new Date("2026-11-26T10:00:00.000Z"));
    const marcoStats = stats.members.find((m) => m.userId === marco.id)!;
    expect(marcoStats.done).toBe(1);
    expect(marcoStats.helpedOthers).toBe(1);

    // Nel ciclo successivo tocca ancora a Giacomo; quando la fa lui, il turno passa a Marco.
    const byOwner = await store.completeTask(house.id, task.id, giacomo.id, new Date("2026-12-01T10:00:00.000Z"));
    expect(byOwner?.assigneeName).toBe("Marco");

    // Se Marco la passa a Luca ma alla fine la fa Marco stesso, il turno avanza comunque a Giacomo.
    const service = new HouseService(store, async () => ({ message_id: 2 }), async () => undefined);
    const req = await service.requestHandoff(house, marco, task.id, luca.id);
    await service.answerSwap(house, luca, req.id, true);
    expect((await store.getTask(house.id, task.id))?.assigneeName).toBe("Luca");

    const doneByOriginal = await store.completeTask(house.id, task.id, marco.id, new Date("2026-12-08T10:00:00.000Z"));
    expect(doneByOriginal?.handoffUserId).toBeNull();
    expect(doneByOriginal?.assigneeName).toBe("Giacomo");
  });
});
