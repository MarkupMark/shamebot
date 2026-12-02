import { describe, expect, it } from "vitest";
import { createTestStore } from "./helpers.js";
import { runWeeklySummaries } from "../src/services/weekly-summary.js";
import type { PhotoButton, SendPhotoToChat } from "../src/services/notify.js";

describe("Riepilogo settimanale con foto", () => {
  it("invia una sola volta nel giorno e orario impostati con il bottone Scopri di piu'", async () => {
    const { store } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
    const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
    await store.addMember(house.id, luca.id);
    const task = await store.createTask(house.id, luca.id, "Bagno", 7 * 24 * 3600 * 1000, "high", new Date("2026-11-22T10:00:00.000Z"));
    await store.completeTask(house.id, task.id, luca.id, new Date("2026-11-22T12:00:00.000Z"));

    const sent: Array<{ chatId: number; photoLen: number; caption: string; buttons?: PhotoButton[][] }> = [];
    const sendPhoto: SendPhotoToChat = async (chatId, photo, caption, buttons) => {
      sent.push({ chatId, photoLen: photo.length, caption, buttons });
    };

    // 2026-11-22 e' domenica (Europe/Rome: 20:05 locale = 19:05Z)
    const sundayMorning = new Date("2026-11-22T09:00:00.000Z");
    expect(await runWeeklySummaries(store, sendPhoto, sundayMorning, "Europe/Rome", "https://shame.test")).toBe(0);

    // Lunedi' alla stessa ora: giorno sbagliato
    const mondayEvening = new Date("2026-11-23T19:05:00.000Z");
    expect(await runWeeklySummaries(store, sendPhoto, mondayEvening, "Europe/Rome", "https://shame.test")).toBe(0);

    // Domenica alle 20:05 locali: parte una volta sola
    const sundayEvening = new Date("2026-11-22T19:05:00.000Z");
    expect(await runWeeklySummaries(store, sendPhoto, sundayEvening, "Europe/Rome", "https://shame.test")).toBe(1);
    expect(await runWeeklySummaries(store, sendPhoto, sundayEvening, "Europe/Rome", "https://shame.test")).toBe(0);

    expect(sent).toHaveLength(1);
    expect(sent[0]?.chatId).toBe(-100);
    expect(sent[0]?.photoLen).toBeGreaterThan(500);
    expect(sent[0]?.caption).toContain("1 fatta");
    expect(sent[0]?.buttons).toEqual([[{ text: "📊 Scopri di più", url: "https://shame.test/bilancio" }]]);
  });

  it("rispetta enabled=false e casa vuota (tutti fuori casa)", async () => {
    const { store } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: null, displayName: "Luca" });
    const anna = await store.upsertUser({ telegramId: 2, username: null, displayName: "Anna" });
    const { house } = await store.getOrCreateHouse(-200, "Casa", luca.id);
    await store.addMember(house.id, luca.id);
    await store.addMember(house.id, anna.id);
    await store.createTask(house.id, luca.id, "Bagno", 7 * 24 * 3600 * 1000, "high", new Date("2026-11-22T10:00:00.000Z"));

    const sent: unknown[] = [];
    const sendPhoto: SendPhotoToChat = async (...args) => sent.push(args);

    await store.updateWeeklySummary(house.id, { enabled: false });
    const sundayEvening = new Date("2026-11-22T19:05:00.000Z");
    expect(await runWeeklySummaries(store, sendPhoto, sundayEvening, "Europe/Rome")).toBe(0);

    // Riattiva, ma entrambi fuori casa
    await store.updateWeeklySummary(house.id, { enabled: true });
    await store.requestAbsence(house.id, luca.id, new Date("2026-11-21T10:00:00.000Z"));
    await store.requestAbsence(house.id, anna.id, new Date("2026-11-21T10:00:00.000Z"));
    expect(await runWeeklySummaries(store, sendPhoto, sundayEvening, "Europe/Rome")).toBe(0);
    expect(sent).toHaveLength(0);
  });
});
