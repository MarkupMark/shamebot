import { describe, expect, it } from "vitest";
import type { Update } from "grammy/types";
import { createBotApp } from "../src/bot/handlers.js";
import { buildHabitReminderMessage, habitBandForMinutes, habitSlotAt, runHabitReminders } from "../src/services/habits.js";
import { plainText } from "../src/utils/mention.js";
import { anchorAtCreation, createTestStore, day } from "./helpers.js";

const tz = "Europe/Rome";

describe("Fasce abitudine", () => {
  it("mappa i minuti nelle fasce Mattina (8-13), Pomeriggio (13-18) e Sera (18-24)", () => {
    expect(habitBandForMinutes(7 * 60 + 59)).toBeNull();
    expect(habitBandForMinutes(8 * 60)).toBe("morning");
    expect(habitBandForMinutes(12 * 60 + 59)).toBe("morning");
    expect(habitBandForMinutes(13 * 60)).toBe("afternoon");
    expect(habitBandForMinutes(17 * 60 + 59)).toBe("afternoon");
    expect(habitBandForMinutes(18 * 60)).toBe("evening");
    expect(habitBandForMinutes(23 * 60 + 59)).toBe("evening");

    // 2026-11-04 e' mercoledi' (weekday 3): 17:00Z = 18:00 a Roma -> Sera
    expect(habitSlotAt(new Date("2026-11-04T17:00:00.000Z"), tz)).toEqual({ weekday: 3, band: "evening" });
    expect(habitSlotAt(new Date("2026-11-04T06:30:00.000Z"), tz)).toBeNull(); // 07:30 a Roma
  });
});

describe("Punteggio abitudini e store", () => {
  it("assegna on_habit solo se completata in tempo dentro la fascia scelta", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: null, displayName: "Luca" });
    const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
    await store.addMember(house.id, luca.id);

    const mon = new Date("2026-11-02T09:00:00.000Z"); // lunedi'
    const bagno = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "high", mon);
    await anchorAtCreation(db);

    await store.toggleHabit(house.id, luca.id, bagno.id, 3, "evening", mon); // mercoledi' sera
    // Mercoledi' 4 alle 19:00 UTC = 20:00 Roma (sera, in tempo) -> onHabit = true
    await store.completeTask(house.id, bagno.id, luca.id, new Date("2026-11-04T19:00:00.000Z"));

    // Ciclo successivo scade il 16 nov; completato mercoledi' 11 alle 10:00 Roma (mattina, fuori fascia) -> onHabit = false
    await store.completeTask(house.id, bagno.id, luca.id, new Date("2026-11-11T09:00:00.000Z"));

    const events = await store.listDoneEvents(house.id);
    expect(events[0]?.onHabit).toBe(false);
    expect(events[1]?.onHabit).toBe(true);
  });
});

describe("runHabitReminders", () => {
  it("raggruppa le attivita' della stessa fascia in un unico messaggio privato con pulsanti Fatto", async () => {
    const { store, db } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 101, username: "luca", displayName: "Luca" });
    const anna = await store.upsertUser({ telegramId: 102, username: "anna", displayName: "Anna" });
    const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
    await store.addMember(house.id, luca.id);
    await store.addMember(house.id, anna.id);

    const mon = new Date("2026-11-02T09:00:00.000Z");
    const bagno = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "high", mon, null, {
      mode: "single",
      userIds: [luca.id],
    });
    const umido = await store.createTask(house.id, luca.id, "Umido", 7 * day, "medium", mon); // chiunque
    const vetri = await store.createTask(house.id, anna.id, "Vetri", 7 * day, "low", mon, null, {
      mode: "single",
      userIds: [anna.id],
    });
    const cucina = await store.createTask(house.id, luca.id, "Cucina", 7 * day, "low", mon);
    await anchorAtCreation(db);
    // Cucina gia' fatta per questo periodo -> chiusa, non va ricordata
    await store.completeTask(house.id, cucina.id, luca.id, new Date("2026-11-03T10:00:00.000Z"));

    // Luca imposta tutte e 4 per mercoledi' sera (weekday = 3)
    for (const t of [bagno, umido, vetri, cucina]) {
      await store.toggleHabit(house.id, luca.id, t.id, 3, "evening", mon);
    }

    const sent: Array<{ chatId: number; text: string; buttons?: unknown }> = [];
    const send = async (chatId: number, text: string, buttons?: unknown) => {
      sent.push({ chatId, text: plainText(text), buttons });
    };

    // Mercoledi' 4 novembre alle 18:05 a Roma (17:05Z)
    const wedEvening = new Date("2026-11-04T17:05:00.000Z");
    expect(await runHabitReminders(store, send, wedEvening, tz)).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.chatId).toBe(101);
    expect(sent[0]?.text).toContain("🌟 Abitudine · Sera (Via Roma)");
    expect(sent[0]?.text).toContain("Bagno");
    expect(sent[0]?.text).toContain("Umido");
    expect(sent[0]?.text).not.toContain("Vetri");
    expect(sent[0]?.text).not.toContain("Cucina");
    expect(sent[0]?.text).toContain("Falle entro mezzanotte per +1 punto abitudine!");
    expect(sent[0]?.buttons).toEqual([
      [{ text: "✅ Fatto: Bagno", data: `pdone:${house.id}:${bagno.id}` }],
      [{ text: "✅ Fatto: Umido", data: `pdone:${house.id}:${umido.id}` }],
    ]);

    // Non ripete nello stesso giorno
    expect(await runHabitReminders(store, send, new Date("2026-11-04T17:10:00.000Z"), tz)).toBe(0);
  });

  it("rispetta la finestra di tolleranza (60 min), le assenze e gli errori 403 permanenti", async () => {
    const { store } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 101, username: null, displayName: "Luca" });
    const anna = await store.upsertUser({ telegramId: 102, username: null, displayName: "Anna" });
    const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
    await store.addMember(house.id, luca.id);
    await store.addMember(house.id, anna.id);

    const mon = new Date("2026-11-02T09:00:00.000Z");
    const tLuca = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "medium", mon);
    const tAnna = await store.createTask(house.id, anna.id, "Vetri", 7 * day, "medium", mon);
    await store.toggleHabit(house.id, luca.id, tLuca.id, 3, "evening", mon);
    await store.toggleHabit(house.id, anna.id, tAnna.id, 4, "morning", mon);

    // Oltre 60 minuti dall'inizio della fascia (19:15 a Roma) -> saltato ma segnato per oggi
    const sent: number[] = [];
    expect(await runHabitReminders(store, async (id) => void sent.push(id), new Date("2026-11-04T18:15:00.000Z"), tz)).toBe(0);
    expect((await store.listMyHabits(house.id, luca.id))[0]?.lastRemindedDate).toBe("2026-11-04");

    // Errore 403 permanente su Anna -> viene segnata come gestita per non ritentare ogni minuto
    const err403 = Object.assign(new Error("Forbidden: bot was blocked by the user"), { error_code: 403 });
    expect(
      await runHabitReminders(
        store,
        async () => {
          throw err403;
        },
        new Date("2026-11-05T07:10:00.000Z"), // giovedi' 08:10 a Roma
        tz,
      ),
    ).toBe(0);
    expect((await store.listMyHabits(house.id, anna.id))[0]?.lastRemindedDate).toBe("2026-11-05");
  });

  it("buildHabitReminderMessage usa il singolare per una sola attivita'", async () => {
    const { store } = createTestStore();
    const luca = await store.upsertUser({ telegramId: 1, username: null, displayName: "Luca" });
    const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
    const task = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "medium", new Date("2026-11-02T09:00:00.000Z"));
    const built = buildHabitReminderMessage("Casa", "morning", [task], new Date("2026-11-04T07:05:00.000Z"), tz);
    expect(built.text).toContain("Falla entro le 13:00 per +1 punto abitudine!");
  });
});

describe("Callback privato pdone:", () => {
  it("completa l'attivita', assegna il punto abitudine e rimuove solo il pulsante cliccato", async () => {
    const { store, db } = createTestStore();
    const { bot } = createBotApp({ store, botToken: "1:test", siteUrl: "https://shame.test", timezone: tz });
    bot.botInfo = {
      id: 999, is_bot: true, first_name: "ShameBot", username: "vergognati_bot",
      can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false,
      can_connect_to_business: false, has_main_web_app: false,
    } as typeof bot.botInfo;

    const calls: Array<{ method: string; payload: Record<string, unknown> }> = [];
    bot.api.config.use(async (_prev, method, payload) => {
      calls.push({ method, payload: payload as Record<string, unknown> });
      return { ok: true, result: true } as never;
    });

    const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
    const { house } = await store.getOrCreateHouse(-100, "Casa", luca.id);
    await store.addMember(house.id, luca.id);
    const now = new Date();
    const start = new Date(now.getTime() - 2 * 3600_000);
    const t1 = await store.createTask(house.id, luca.id, "Bagno", 7 * day, "high", start);
    const t2 = await store.createTask(house.id, luca.id, "Umido", 7 * day, "medium", start);
    await anchorAtCreation(db);

    const slot = habitSlotAt(now, tz);
    if (slot) {
      await store.toggleHabit(house.id, luca.id, t1.id, slot.weekday, slot.band, now);
    }

    await bot.handleUpdate({
      update_id: 1,
      callback_query: {
        id: "cb1",
        from: { id: 1, is_bot: false, first_name: "Luca" },
        chat_instance: "priv",
        data: `pdone:${house.id}:${t1.id}`,
        message: {
          message_id: 50,
          date: 0,
          chat: { id: 1, type: "private", first_name: "Luca" },
          text: "Promemoria",
          reply_markup: {
            inline_keyboard: [
              [{ text: "✅ Fatto: Bagno", callback_data: `pdone:${house.id}:${t1.id}` }],
              [{ text: "✅ Fatto: Umido", callback_data: `pdone:${house.id}:${t2.id}` }],
            ],
          },
        },
      },
    } as Update);

    const answer = calls.find((c) => c.method === "answerCallbackQuery");
    expect(answer?.payload.text).toBe(slot ? "✓ Fatto! ⭐ +1 abitudine" : "✓ Fatto!");
    const edit = calls.find((c) => c.method === "editMessageReplyMarkup");
    expect(edit?.payload.reply_markup).toEqual({
      inline_keyboard: [[{ text: "✅ Fatto: Umido", callback_data: `pdone:${house.id}:${t2.id}` }]],
    });
    const events = await store.listDoneEvents(house.id);
    expect(events[0]?.onHabit).toBe(Boolean(slot));
  });
});
