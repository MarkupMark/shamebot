import { describe, expect, it } from "vitest";
import { plainText } from "../src/utils/mention.js";
import { buildWeekendDigest, localMidnight, localParts, runWeekendDigests } from "../src/services/digest.js";
import { anchorAtCreation, createTestStore, day, hour } from "./helpers.js";

const tz = "Europe/Rome";

async function setup() {
  const { store, db } = createTestStore();
  const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
  const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
  await store.addMember(house.id, luca.id);
  return { store, house, luca, db };
}

function collector() {
  const sent: string[] = [];
  return { sent, send: async (_chatId: number, text: string) => void sent.push(plainText(text)) };
}

describe("Fuso orario", () => {
  it("calcola data locale e mezzanotte anche col cambio d'ora", () => {
    expect(localParts(new Date("2026-11-06T08:30:00.000Z"), tz)).toEqual({ date: "2026-11-06", minutes: 570 });
    expect(localMidnight(new Date("2026-11-06T08:30:00.000Z"), tz).toISOString()).toBe("2026-11-05T23:00:00.000Z");
    expect(localMidnight(new Date("2026-07-01T10:00:00.000Z"), tz).toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(localMidnight(new Date("2026-10-25T15:00:00.000Z"), tz).toISOString()).toBe("2026-10-24T22:00:00.000Z");
  });
});

describe("Testo del riepilogo weekend", () => {
  it("include ritardi, scadenze di oggi e domani e fino a 3 attivita' aperte per portarsi avanti", async () => {
    const { store, house, luca, db } = await setup();
    const now = new Date("2026-11-07T08:30:00.000Z"); // sabato 7, 09:30 a Roma
    await store.createTask(house.id, luca.id, "Umido", day, "high", new Date(now.getTime() - day - 5 * hour));
    await store.createTask(house.id, luca.id, "Lavatrice", 9 * hour, "medium", now, null, { mode: "single", userIds: [luca.id] });
    await store.createTask(house.id, luca.id, "Pavimenti", day + 2 * hour, "medium", now); // domenica 11:30
    await store.createTask(house.id, luca.id, "Bagno", 5 * day, "medium", now); // giovedi' 12
    await store.createTask(house.id, luca.id, "Vetri", 10 * day, "low", now); // martedi' 17
    await store.createTask(house.id, luca.id, "Frigo", 30 * day, "low", now); // lunedi' 7 dic
    await store.createTask(house.id, luca.id, "Forno", 40 * day, "low", now); // oltre le prime 3

    await anchorAtCreation(db);
    const message = buildWeekendDigest({ intro: "Buon sabato!" }, await store.listTasks(house.id), now, tz);
    expect(message.empty).toBe(false);
    expect(plainText(message.text)).toBe(
      [
        "Buon sabato!",
        "",
        "In ritardo",
        "• Umido · da 5h",
        "",
        "Oggi",
        "• Lavatrice · entro le 18:30 · 👤 Luca",
        "",
        "Domani",
        "• Pavimenti · entro le 11:30",
        "",
        "Se vuoi portarti avanti:",
        "• Bagno · entro gio 12",
        "• Vetri · entro mar 17",
        "• Frigo · entro lun 7",
      ].join("\n"),
    );
  });

  it("senza nulla nel weekend e' 'empty' ma suggerisce le prossime aperte", async () => {
    const { store, house, luca, db } = await setup();
    const now = new Date("2026-11-07T08:30:00.000Z");
    await store.createTask(house.id, luca.id, "Bagno", 5 * day, "medium", now);

    await anchorAtCreation(db);
    const message = buildWeekendDigest({ intro: null }, await store.listTasks(house.id), now, tz);
    expect(message.empty).toBe(true);
    expect(plainText(message.text)).toBe(
      [
        "☀️ Buon weekend! Ecco cosa resta da fare",
        "",
        "Questo weekend niente in scadenza 🎉",
        "",
        "Se vuoi portarti avanti:",
        "• Bagno · entro gio 12",
      ].join("\n"),
    );
  });

  it("con periodi fissi: sabato mostra domenica come 'Domani' ed esclude quelle gia' fatte", async () => {
    const { store, house, luca } = await setup();
    const bagno = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "medium", new Date("2026-11-02T09:00:00.000Z"));
    const vetri = await store.createTask(house.id, luca.id, "Vetri", 7 * day, "low", new Date("2026-11-02T09:00:00.000Z"));
    await store.completeTask(house.id, vetri.id, luca.id, new Date("2026-11-03T09:00:00.000Z"));
    expect(bagno.id).toBeGreaterThan(0);

    const saturday = new Date("2026-11-07T08:30:00.000Z"); // sabato 7, 09:30 a Roma
    const message = buildWeekendDigest({ intro: null }, await store.listTasks(house.id), saturday, tz);
    expect(plainText(message.text)).toBe(["☀️ Buon weekend! Ecco cosa resta da fare", "", "Domani", "• Bagno · entro fine giornata"].join("\n"));
  });
});

describe("runWeekendDigests", () => {
  it("invia una sola volta di sabato alle 09:30 (default) e tace negli altri giorni", async () => {
    const { store, house, luca } = await setup();
    await store.createTask(house.id, luca.id, "Lavatrice", 9 * hour, "medium", new Date("2026-11-07T07:00:00.000Z"));
    const { sent, send } = collector();

    // Venerdi' alle 09:30: giorno sbagliato
    expect(await runWeekendDigests(store, send, new Date("2026-11-06T08:30:00.000Z"), tz)).toBe(0);
    // Sabato 09:29: troppo presto
    expect(await runWeekendDigests(store, send, new Date("2026-11-07T08:29:00.000Z"), tz)).toBe(0);
    // Sabato 09:30: parte una volta sola
    expect(await runWeekendDigests(store, send, new Date("2026-11-07T08:30:00.000Z"), tz)).toBe(1);
    expect(await runWeekendDigests(store, send, new Date("2026-11-07T08:35:00.000Z"), tz)).toBe(0);
    expect(sent[0]).toContain("☀️ Buon weekend!");
  });

  it("salta se vuoto con skipIfEmpty e se in ritardo oltre un'ora", async () => {
    const { store, house, luca } = await setup();
    const { sent, send } = collector();

    // Nessuna attivita': saltato ma segnato per la data
    expect(await runWeekendDigests(store, send, new Date("2026-11-07T08:30:00.000Z"), tz)).toBe(0);
    expect((await store.getWeekendDigest(house.id)).lastSentDate).toBe("2026-11-07");

    // Con skipIfEmpty=false e giorno personalizzato (venerdi' alle 18:00) parte anche vuoto
    await store.updateWeekendDigest(house.id, { weekday: 5, time: "18:00", skipIfEmpty: false, intro: "Weekend!" });
    expect(await runWeekendDigests(store, send, new Date("2026-11-13T17:00:00.000Z"), tz)).toBe(1);
    expect(sent[0]).toContain("Weekend!");

    // Oltre un'ora dopo (19:30) viene saltato
    await store.createTask(house.id, luca.id, "Umido", hour, "high", new Date("2026-11-20T00:00:00.000Z"));
    expect(await runWeekendDigests(store, send, new Date("2026-11-20T18:30:00.000Z"), tz)).toBe(0);
    expect(sent.length).toBe(1);
  });

  it("se sono tutti fuori casa non parte; altrimenti le attivita' di chiunque taggano i presenti", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
    const anna = await store.upsertUser({ telegramId: 2, username: null, displayName: "Anna" });
    const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
    await store.addMember(house.id, luca.id);
    await store.addMember(house.id, anna.id);
    await store.updateWeekendDigest(house.id, { enabled: true, weekday: 6, time: "09:30", skipIfEmpty: false });

    const sat = new Date("2026-11-07T08:30:00.000Z"); // sabato 09:30 a Roma
    await store.createTask(house.id, luca.id, "Umido", 3 * hour, "high", sat);
    await store.createTask(house.id, luca.id, "Bagno", 5 * hour, "high", sat, null, { mode: "single", userIds: [luca.id] });
    await anchorAtCreation(db);

    await store.requestAbsence(house.id, luca.id, sat);
    const { sent, send } = collector();
    expect(await runWeekendDigests(store, send, sat, tz)).toBe(1);
    expect(sent[0]).toContain("Umido · entro le 12:30 · 👤 Anna");
    expect(sent[0]).not.toContain("Bagno");

    // Anche Anna fuori: non parte
    await store.requestAbsence(house.id, anna.id, sat);
    await store.updateWeekendDigest(house.id, { weekday: 0 });
    expect(await runWeekendDigests(store, send, new Date("2026-11-08T08:30:00.000Z"), tz)).toBe(0);
    expect(sent.length).toBe(1);
  });
});
