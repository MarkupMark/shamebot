import { describe, expect, it } from "vitest";
import { anchorAtCreation, createTestStore, day, hour } from "./helpers.js";
import { buildStatsCaption, computeHouseStats, computeSinglePeriodStats } from "../src/services/stats.js";

describe("Statistiche della casa", () => {
  it("attribuisce il completamento a chi preme Fatto e il ritardo a chi toccava il turno", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
    const anna = await store.upsertUser({ telegramId: 2, username: "anna", displayName: "Anna" });
    const marco = await store.upsertUser({ telegramId: 3, username: "marco", displayName: "Marco" });
    const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
    await store.addMember(house.id, luca.id);
    await store.addMember(house.id, anna.id);
    await store.addMember(house.id, marco.id);

    const t0 = new Date("2026-11-01T10:00:00.000Z");
    const bagno = await store.createTask(house.id, luca.id, "Pulire il bagno", 2 * day, "high", t0, null, {
      mode: "single",
      userIds: [luca.id],
    });
    const umido = await store.createTask(house.id, anna.id, "Umido", day, "low", t0, null, {
      mode: "anyone",
    });
    await anchorAtCreation(db);

    // Luca aveva il bagno in scadenza il 3 nov alle 10:00; Anna lo fa in ritardo il 4 nov.
    await store.completeTask(house.id, bagno.id, anna.id, new Date("2026-11-04T12:00:00.000Z"));
    // Anna fa anche l'umido in tempo il 1 nov.
    await store.completeTask(house.id, umido.id, anna.id, new Date("2026-11-01T18:00:00.000Z"));

    const now = new Date("2026-11-04T20:00:00.000Z");
    const stats = await computeSinglePeriodStats(store, house.id, "7d", now);

    const annaStats = stats.members.find((m) => m.userId === anna.id)!;
    const lucaStats = stats.members.find((m) => m.userId === luca.id)!;
    const marcoStats = stats.members.find((m) => m.userId === marco.id)!;

    expect(annaStats.done).toBe(2);
    expect(annaStats.doneOnTime).toBe(1);
    expect(annaStats.doneLate).toBe(1);
    expect(annaStats.helpedOthers).toBe(1);
    expect(annaStats.lateCount).toBe(0);
    expect(annaStats.bySeverity).toEqual({ high: 1, medium: 0, low: 1 });

    // Luca ha 0 completamenti ma 1 ritardo (quello del bagno fatto da Anna in ritardo) + 1 ritardo aperto (nuova finestra non ancora scaduta? No, nextDue = 5 nov? Controlliamo: 4 nov + 1d = 5 nov 23:00? Verifichiamo solo lateCount >= 1).
    expect(lucaStats.done).toBe(0);
    expect(lucaStats.lateCount).toBe(1);
    expect(marcoStats.done).toBe(0);
    expect(marcoStats.lateCount).toBe(0);

    // "Chi fa cosa"
    const bagnoRow = stats.byTask.find((r) => r.taskName === "Pulire il bagno")!;
    expect(bagnoRow.total).toBe(1);
    expect(bagnoRow.byMember.find((b) => b.userId === anna.id)?.count).toBe(1);
  });

  it("esclude dai ritardi aperti chi e' fuori casa e calcola awayDays e delta", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: null, displayName: "Luca" });
    const anna = await store.upsertUser({ telegramId: 2, username: null, displayName: "Anna" });
    const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
    await store.addMember(house.id, luca.id);
    await store.addMember(house.id, anna.id);

    const t0 = new Date("2026-11-01T10:00:00.000Z");
    const taskLuca = await store.createTask(house.id, luca.id, "Vetri", 2 * day, "medium", t0, null, {
      mode: "single",
      userIds: [luca.id],
    });
    const taskAnna = await store.createTask(house.id, anna.id, "Pavimenti", 2 * day, "medium", t0, null, {
      mode: "single",
      userIds: [anna.id],
    });
    await anchorAtCreation(db);

    // Finestra precedente (2 nov): Luca completa 2 volte
    await store.completeTask(house.id, taskLuca.id, luca.id, new Date("2026-11-02T10:00:00.000Z"));
    await store.completeTask(house.id, taskLuca.id, luca.id, new Date("2026-11-02T12:00:00.000Z"));
    // Finestra corrente (10 nov): Luca completa 1 volta
    await store.completeTask(house.id, taskLuca.id, luca.id, new Date("2026-11-10T10:00:00.000Z"));

    // Anna e' fuori casa da 3 giorni -> il suo task scaduto e' in pausa, non conta come ritardo aperto
    const absence = await store.requestAbsence(house.id, anna.id, new Date("2026-11-09T10:00:00.000Z"));
    await store.approveAbsence(house.id, absence.absence.id, luca.id, new Date("2026-11-09T10:05:00.000Z"));

    const now = new Date("2026-11-12T10:00:00.000Z");
    const payload = await computeHouseStats(store, house.id, now);
    const s7 = payload["7d"];
    const luca7 = s7.members.find((m) => m.userId === luca.id)!;
    const anna7 = s7.members.find((m) => m.userId === anna.id)!;

    expect(luca7.done).toBe(1);
    expect(luca7.delta).toBe(-1); // 1 nella finestra corrente - 2 nella precedente
    expect(anna7.awayDays).toBe(3);
    expect(anna7.openLateCount).toBe(0);
    expect(payload.all.members.find((m) => m.userId === luca.id)?.delta).toBeNull();
    expect(payload.all.totalDone).toBe(3);
  });

  it("gestisce i completamenti storici senza due_at e con un solo task di chiunque in ritardo", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: null, displayName: "Luca" });
    const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
    await store.addMember(house.id, luca.id);

    const t0 = new Date("2026-11-01T10:00:00.000Z");
    const task = await store.createTask(house.id, luca.id, "Cucina", day, "medium", t0);
    await anchorAtCreation(db);
    // Inserimento legacy senza due_at ne' assignee_id
    await db.run(
      `INSERT INTO house_log (house_id, user_id, task_id, task_name, kind, created_at)
       VALUES (?, ?, ?, 'Cucina', 'done', ?)`,
      [house.id, luca.id, task.id, new Date("2026-11-03T10:00:00.000Z").toISOString()],
    );

    const now = new Date("2026-11-04T12:00:00.000Z");
    const stats = await computeSinglePeriodStats(store, house.id, "7d", now);
    const lucaStats = stats.members[0]!;
    expect(lucaStats.done).toBe(1);
    expect(lucaStats.doneOnTime).toBe(1);
    // Il task "chiunque" in ritardo conta nei totali casa ma non viene addebitato al singolo
    expect(stats.openLateCount).toBe(1);
    expect(lucaStats.lateCount).toBe(0);
    expect(stats.lateItems[0]?.open).toBe(true);
    expect(stats.lateItems[0]?.overdueMs).toBeGreaterThan(hour);
  });

  it("conta i punti abitudine (doneOnHabit / onHabitDone) solo quando fatte in tempo nella fascia scelta", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: null, displayName: "Luca" });
    const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
    await store.addMember(house.id, luca.id);

    const t0 = new Date("2026-11-02T09:00:00.000Z"); // lunedi'
    const bagno = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "high", t0);
    const vetri = await store.createTask(house.id, luca.id, "Vetri", 7 * day, "low", t0);
    const umido = await store.createTask(house.id, luca.id, "Umido", day, "high", t0);
    await anchorAtCreation(db);

    // Mercoledi' sera (weekday=3, evening) per Bagno; Sabato mattina (weekday=6, morning) per Umido
    await store.toggleHabit(house.id, luca.id, bagno.id, 3, "evening", t0);
    await store.toggleHabit(house.id, luca.id, umido.id, 6, "morning", t0);

    // Bagno fatto mercoledi' 4 nov alle 20:00 a Roma (19:00Z) -> nella fascia + in tempo => +1 abitudine
    await store.completeTask(house.id, bagno.id, luca.id, new Date("2026-11-04T19:00:00.000Z"));
    // Vetri fatto in tempo ma senza fascia => 0 abitudine
    await store.completeTask(house.id, vetri.id, luca.id, new Date("2026-11-04T19:05:00.000Z"));
    // Umido scaduto il 3 nov, fatto sabato mattina 7 nov nella fascia => in ritardo, niente punto abitudine
    await store.completeTask(house.id, umido.id, luca.id, new Date("2026-11-07T09:00:00.000Z"));

    const stats = await computeSinglePeriodStats(store, house.id, "7d", new Date("2026-11-07T12:00:00.000Z"));
    expect(stats.onHabitDone).toBe(1);
    expect(stats.members[0]?.doneOnHabit).toBe(1);
    expect(stats.members[0]?.doneOnTime).toBe(2);
    expect(buildStatsCaption(stats)).toContain("⭐ 1 abitudine");
  });
});
