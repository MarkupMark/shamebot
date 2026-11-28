import { describe, expect, it } from "vitest";
import { plainText } from "../src/utils/mention.js";
import { getDueAt } from "../src/services/policy.js";
import { runDueChecks } from "../src/services/scheduler.js";
import { AbsenceError, HouseService } from "../src/services/houses.js";
import { composeWeekendDigest } from "../src/services/digest.js";
import { anchorAtCreation, createTestStore, day, hour } from "./helpers.js";

const tz = "Europe/Rome";
const first = <T>(items: T[]) => items[0];

async function setup() {
  const { store, db } = createTestStore();
  const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
  const anna = await store.upsertUser({ telegramId: 2, username: null, displayName: "Anna" });
  const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
  await store.addMember(house.id, luca.id);
  await store.addMember(house.id, anna.id);
  const sent: Array<{ text: string; buttons?: unknown }> = [];
  const edits: string[] = [];
  const service = new HouseService(
    store,
    async (_chatId, text, buttons) => {
      sent.push({ text: plainText(text), buttons });
      return { message_id: 42 };
    },
    async (_chatId, _messageId, text) => void edits.push(plainText(text)),
  );
  return { store, db, house, luca, anna, service, sent, edits };
}

describe("Fuori casa", () => {
  it("serve l'ok di un altro coinquilino, con il pulsante Confermo nel gruppo", async () => {
    const { store, house, luca, anna, service, sent, edits } = await setup();
    const absence = await service.requestAbsence(house, luca);
    expect(absence.status).toBe("pending");
    expect(sent[0]?.text).toBe("🧳 Anna: Luca è davvero fuori casa?\nIntanto le sue attività sono in pausa.");
    expect(sent[0]?.buttons).toEqual([
      [
        { text: "✅ Confermo", data: `away:${absence.id}` },
        { text: "❌ Non è vero", data: `away:${absence.id}:no` },
      ],
    ]);
    // Una seconda richiesta non ne crea un'altra.
    expect((await service.requestAbsence(house, luca)).id).toBe(absence.id);
    expect(sent.length).toBe(1);

    await expect(service.approveAbsence(house, luca, absence.id)).rejects.toBeInstanceOf(AbsenceError);
    const approved = await service.approveAbsence(house, anna, absence.id);
    expect(approved).toMatchObject({ status: "active", approvedByName: "Anna" });
    expect(edits[0]).toBe("🧳 Luca è fuori casa · ok di Anna\nLe sue attività sono in pausa fino al rientro.");
    expect([...(await store.awayUserIds(house.id))]).toEqual([luca.id]);
  });

  it("solo chi l'ha chiesta puo' annullare una richiesta non confermata", async () => {
    const { store, house, luca, anna, service } = await setup();
    const absence = await service.requestAbsence(house, luca);
    await expect(service.cancelAbsence(house, anna, absence.id)).rejects.toBeInstanceOf(AbsenceError);
    await service.cancelAbsence(house, luca, absence.id);
    expect(await store.listOpenAbsences(house.id)).toEqual([]);
  });

  it("mentre e' fuori non riceve avvisi ne' insulti; le attivita' di altri continuano", async () => {
    const { store, house, luca, anna } = await setup();
    const start = new Date("2026-11-01T10:00:00.000Z");
    await store.createTask(house.id, luca.id, "Bagno", day, "high", start, null, { mode: "single", userIds: [luca.id] });
    await store.createTask(house.id, luca.id, "Umido", day, "high", start, null, { mode: "single", userIds: [anna.id] });
    const { absence } = await store.requestAbsence(house.id, luca.id, start);
    await store.approveAbsence(house.id, absence.id, anna.id, start);

    const sent: string[] = [];
    await runDueChecks(store, async (_c, text) => void sent.push(plainText(text)), new Date("2026-11-03T10:00:00.000Z"), first);
    expect(sent.length).toBe(1);
    expect(sent[0]).toContain("Umido");
  });

  it("al rientro: scadute durante l'assenza -> oggi; le altre slittano dei giorni di assenza", async () => {
    const { store, db, house, luca, anna } = await setup();
    const created = new Date("2026-11-01T09:00:00.000Z");
    const late = await store.createTask(house.id, luca.id, "Gia' in ritardo", day, "low", new Date("2026-10-30T09:00:00.000Z"), null, { mode: "single", userIds: [luca.id] });
    const during = await store.createTask(house.id, luca.id, "Bagno", 2 * day, "high", created, null, { mode: "single", userIds: [luca.id] });
    const after = await store.createTask(house.id, luca.id, "Vetri", 10 * day, "low", created, null, { mode: "single", userIds: [luca.id] });
    const others = await store.createTask(house.id, luca.id, "Umido", 2 * day, "high", created, null, { mode: "single", userIds: [anna.id] });
    await anchorAtCreation(db);

    const leave = new Date("2026-11-02T09:00:00.000Z");
    const back = new Date("2026-11-06T15:00:00.000Z"); // 16:00 a Roma, 4 giorni e 6 ore dopo
    const { absence } = await store.requestAbsence(house.id, luca.id, leave);
    await store.approveAbsence(house.id, absence.id, anna.id, leave);
    const result = await store.endAbsence(house.id, absence.id, luca.id, back, tz);

    expect(result?.absence.status).toBe("ended");
    expect(result?.moved.map((m) => [m.task.name, m.overdue])).toEqual([
      ["Bagno", true],
      ["Vetri", false],
    ]);
    // Bagno (scaduta il 3 novembre) va fatta entro la fine del 6 novembre (mezzanotte di Roma).
    expect(getDueAt((await store.getTask(house.id, during.id))!).toISOString()).toBe("2026-11-06T23:00:00.000Z");
    // Vetri (scadenza 11 novembre 09:00) slitta di 4g 6h.
    expect(getDueAt((await store.getTask(house.id, after.id))!).toISOString()).toBe("2026-11-15T15:00:00.000Z");
    // Le altre non cambiano.
    expect(getDueAt((await store.getTask(house.id, late.id))!).toISOString()).toBe("2026-10-31T09:00:00.000Z");
    expect(getDueAt((await store.getTask(house.id, others.id))!).toISOString()).toBe("2026-11-03T09:00:00.000Z");
    expect(await store.awayUserIds(house.id)).toEqual(new Set());
  });

  it("il rientro lo puo' segnare anche un altro coinquilino e lo scrive nel gruppo", async () => {
    const { store, house, luca, anna, service, sent } = await setup();
    await store.createTask(house.id, luca.id, "Vetri", 10 * day, "low", new Date(Date.now() - hour), null, { mode: "single", userIds: [luca.id] });
    const absence = await service.requestAbsence(house, luca);
    await service.approveAbsence(house, anna, absence.id);
    const { moved } = await service.endAbsence(house, anna, absence.id, tz);
    expect(moved.length).toBe(1);
    expect(sent[sent.length - 1]?.text.split("\n")[0]).toBe("🏠 Luca è rientrato (segnato da Anna)");
    await expect(service.endAbsence(house, anna, absence.id, tz)).rejects.toBeInstanceOf(AbsenceError);
  });

  it("dalla richiesta il tempo e' fermo: niente avvisi ne' riepilogo serale mentre si aspetta l'ok", async () => {
    const { store, house, luca, anna } = await setup();
    const start = new Date("2026-11-01T10:00:00.000Z");
    await store.createTask(house.id, luca.id, "Bagno", day, "high", start, null, { mode: "single", userIds: [luca.id] });
    await store.createTask(house.id, luca.id, "Umido", day, "high", start, null, { mode: "single", userIds: [anna.id] });
    await store.requestAbsence(house.id, luca.id, start);

    const sent: string[] = [];
    await runDueChecks(store, async (_c, text) => void sent.push(plainText(text)), new Date("2026-11-03T10:00:00.000Z"), first);
    expect(sent.length).toBe(1);
    expect(sent[0]).toContain("Umido");
    const weekend = await composeWeekendDigest(store, house, { intro: "" }, new Date("2026-11-03T19:00:00.000Z"), tz);
    expect(weekend.text).not.toContain("Bagno");
  });

  it("se confermano, le scadenze slittano a partire dalla richiesta (non dall'ok)", async () => {
    const { store, db, house, luca, anna } = await setup();
    const created = new Date("2026-11-01T09:00:00.000Z");
    const task = await store.createTask(house.id, luca.id, "Vetri", 10 * day, "low", created, null, { mode: "single", userIds: [luca.id] });
    await anchorAtCreation(db);
    const asked = new Date("2026-11-02T09:00:00.000Z");
    const { absence } = await store.requestAbsence(house.id, luca.id, asked);
    await store.approveAbsence(house.id, absence.id, anna.id, new Date("2026-11-03T09:00:00.000Z"));
    await store.endAbsence(house.id, absence.id, luca.id, new Date("2026-11-05T09:00:00.000Z"), tz);
    // 3 giorni dalla richiesta, non 2 dall'ok.
    expect(getDueAt((await store.getTask(house.id, task.id))!).toISOString()).toBe("2026-11-14T09:00:00.000Z");
  });

  it("se un altro rifiuta, il tempo riparte come se nulla fosse e arrivano gli avvisi", async () => {
    const { store, house, luca, anna, service, edits } = await setup();
    const start = new Date(Date.now() - 2 * day);
    const task = await store.createTask(house.id, luca.id, "Bagno", day, "high", start, null, { mode: "single", userIds: [luca.id] });
    const dueBefore = getDueAt(task).toISOString();
    const absence = await service.requestAbsence(house, luca);
    await expect(service.rejectAbsence(house, luca, absence.id)).rejects.toBeInstanceOf(AbsenceError);
    await service.rejectAbsence(house, anna, absence.id);
    expect(edits[0]).toBe("🧳 Luca non è fuori casa · secondo Anna\nLe sue attività ripartono.");
    expect(await store.listOpenAbsences(house.id)).toEqual([]);
    expect(getDueAt((await store.getTask(house.id, task.id))!).toISOString()).toBe(dueBefore);
    await expect(service.approveAbsence(house, anna, absence.id)).rejects.toBeInstanceOf(AbsenceError);

    const sent: string[] = [];
    await runDueChecks(store, async (_c, text) => void sent.push(plainText(text)), new Date(), first);
    expect(sent.some((text) => text.includes("Bagno"))).toBe(true);
  });

  it("casa vuota: le attivita' di chiunque sono in pausa e al primo rientro slittano", async () => {
    const { store, db, house, luca, anna } = await setup();
    const created = new Date("2026-11-01T09:00:00.000Z");
    const umido = await store.createTask(house.id, luca.id, "Umido", 2 * day, "high", created);
    const vetri = await store.createTask(house.id, luca.id, "Vetri", 10 * day, "low", created);
    await anchorAtCreation(db);

    const lucaLeaves = new Date("2026-11-02T09:00:00.000Z");
    const annaLeaves = new Date("2026-11-02T15:00:00.000Z");
    const { absence: lucaAway } = await store.requestAbsence(house.id, luca.id, lucaLeaves);
    await store.approveAbsence(house.id, lucaAway.id, anna.id, lucaLeaves);
    expect(await store.emptySince(house.id)).toBeNull();
    await store.requestAbsence(house.id, anna.id, annaLeaves);
    expect(await store.emptySince(house.id)).toEqual(annaLeaves);

    // Umido scade il 3 mentre la casa e' vuota: nessun avviso.
    const sent: string[] = [];
    await runDueChecks(store, async (_c, text) => void sent.push(plainText(text)), new Date("2026-11-04T10:00:00.000Z"), first);
    expect(sent).toEqual([]);

    // Luca rientra il 6 alle 15:00: la casa e' stata vuota 4 giorni esatti (dalla partenza di Anna).
    const back = new Date("2026-11-06T15:00:00.000Z");
    const result = await store.endAbsence(house.id, lucaAway.id, luca.id, back, tz);
    expect(result?.moved.map((m) => [m.task.name, m.overdue])).toEqual([
      ["Umido", true],
      ["Vetri", false],
    ]);
    expect(getDueAt((await store.getTask(house.id, umido.id))!).toISOString()).toBe("2026-11-06T23:00:00.000Z");
    expect(getDueAt((await store.getTask(house.id, vetri.id))!).toISOString()).toBe("2026-11-15T09:00:00.000Z");
    expect(await store.emptySince(house.id)).toBeNull();
  });

  it("se c'e' ancora qualcuno in casa le attivita' di chiunque continuano", async () => {
    const { store, house, luca } = await setup();
    const start = new Date("2026-11-01T10:00:00.000Z");
    await store.createTask(house.id, luca.id, "Umido", day, "high", start);
    await store.requestAbsence(house.id, luca.id, start);
    const sent: string[] = [];
    await runDueChecks(store, async (_c, text) => void sent.push(plainText(text)), new Date("2026-11-03T10:00:00.000Z"), first);
    expect(sent.length).toBe(1);
  });
});
