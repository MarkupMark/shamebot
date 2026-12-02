import Database from "better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import worker from "../src/worker.js";
import { HouseStore } from "../src/services/store.js";
import { createD1Db } from "../src/services/db.js";

/** D1 finto basato su SQLite in memoria. */
function createFakeD1() {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(new URL(file, dir), "utf8"));
  }

  const statement = (sql: string, params: unknown[] = []): D1PreparedStatement => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async <T>() => ((sqlite.prepare(sql).get(...params) as T | undefined) ?? null),
    all: async <T>() => ({ results: sqlite.prepare(sql).all(...params) as T[] }),
    run: async () => {
      const result = sqlite.prepare(sql).run(...params);
      return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
    },
  });

  return {
    prepare: (sql: string) => statement(sql),
    batch: async () => [],
    exec: async () => ({}),
  } as unknown as D1Database;
}

async function setup() {
  const d1 = createFakeD1();
  const store = new HouseStore(createD1Db(d1));
  const luca = await store.upsertUser({ telegramId: 1, username: "luca", displayName: "Luca" });
  const anna = await store.upsertUser({ telegramId: 2, username: null, displayName: "Anna" });
  const { house } = await store.getOrCreateHouse(-100, "Via Roma", luca.id);
  await store.addMember(house.id, luca.id);
  const lucaSession = await store.createWebSession(luca.id);
  const annaSession = await store.createWebSession(anna.id);

  const env = { BOT_TOKEN: "1:test", WEBHOOK_SECRET: "s", SHAMEBOT_DB: d1, BOT_PAUSED: "true", SITE_URL: "https://example.test" };
  const call = async (session: string | null, method: string, path: string, body?: unknown) => {
    const response = await worker.fetch(
      new Request(`https://example.test${path}`, {
        method,
        headers: { ...(session ? { Cookie: `shamebot_session=${session}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    const text = await response.text();
    return { status: response.status, json: text.startsWith("{") ? JSON.parse(text) : text };
  };

  return { store, house, luca, anna, lucaSession, annaSession, call };
}

describe("portale", () => {
  it("serve la pagina e richiede l'autenticazione per le API", async () => {
    const { call } = await setup();
    const page = await call(null, "GET", "/");
    expect(page.status).toBe(200);
    expect(page.json).toContain("ShameBot");
    expect((await call(null, "GET", "/api/me")).status).toBe(401);
  });

  it("mostra solo le case di cui l'utente e' membro", async () => {
    const { call, lucaSession, annaSession, house } = await setup();
    const me = await call(lucaSession, "GET", "/api/me");
    expect(me.json.houses).toEqual([{ id: house.id, name: "Via Roma" }]);

    expect((await call(annaSession, "GET", "/api/me")).json.houses).toEqual([]);
    expect((await call(annaSession, "GET", `/api/houses/${house.id}`)).status).toBe(404);
  });

  it("crea, modifica, completa ed elimina attivita' scrivendo il registro", async () => {
    // Giorno fisso (martedi'): di mercoledi' e domenica, dopo il passaggio a 2×/sett, il "Fatto" arriverebbe troppo presto.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-17T10:00:00.000Z") });
    onTestFinished(() => void vi.useRealTimers());
    const { call, lucaSession, house } = await setup();
    const base = `/api/houses/${house.id}`;

    const created = await call(lucaSession, "POST", `${base}/tasks`, { name: "Lavare il bagno", interval: "1 volta a settimana", severity: "importante", notify: false });
    expect(created.status).toBe(201);
    const taskId = created.json.task.id as number;
    expect(created.json.task.frequency).toBe("1 volta a settimana");

    const patched = await call(lucaSession, "PATCH", `${base}/tasks/${taskId}`, { interval: "2 volte a settimana", notify: false });
    expect(patched.json.changes).toEqual(["frequenza 1×/sett → 2×/sett"]);

    expect((await call(lucaSession, "POST", `${base}/tasks/${taskId}/complete`)).status).toBe(200);

    const detail = await call(lucaSession, "GET", base);
    expect(detail.json.tasks[0]).toMatchObject({ name: "Lavare il bagno", lastCompletedByName: "Luca", frequency: "2 volte a settimana" });
    expect(detail.json.log.map((entry: { kind: string }) => entry.kind)).toEqual(["done", "updated", "created"]);

    expect((await call(lucaSession, "DELETE", `${base}/tasks/${taskId}?notify=0`)).status).toBe(200);
    expect((await call(lucaSession, "GET", base)).json.tasks).toEqual([]);
  });

  it("ripristina dal registro un'attivita' eliminata", async () => {
    const { call, lucaSession, house } = await setup();
    const base = `/api/houses/${house.id}`;
    const created = await call(lucaSession, "POST", `${base}/tasks`, { name: "Cucina", interval: "3 giorni", severity: "medio", notify: false });
    await call(lucaSession, "DELETE", `${base}/tasks/${created.json.task.id}?notify=0`);

    const log = (await call(lucaSession, "GET", base)).json.log as Array<{ id: number; kind: string; restorable: boolean }>;
    const deleted = log.find((entry) => entry.kind === "deleted")!;
    expect(deleted.restorable).toBe(true);

    const restored = await call(lucaSession, "POST", `${base}/log/${deleted.id}/restore`);
    expect(restored.status).toBe(201);
    expect(restored.json.task).toMatchObject({ name: "Cucina", frequency: "ogni 3 giorni" });
    expect((await call(lucaSession, "GET", base)).json.tasks.length).toBe(1);

    expect((await call(lucaSession, "POST", `${base}/log/${deleted.id}/restore`)).status).toBe(409);
  });

  it("rifiuta dati non validi", async () => {
    const { call, lucaSession, house } = await setup();
    const base = `/api/houses/${house.id}/tasks`;
    expect((await call(lucaSession, "POST", base, { name: "", interval: "1 settimana" })).status).toBe(400);
    expect((await call(lucaSession, "POST", base, { name: "Bagno", interval: "boh" })).status).toBe(400);
    expect((await call(lucaSession, "POST", base, { name: "Bagno", interval: "1 settimana", severity: "?" })).status).toBe(400);
  });

  it("aggiorna l'impostazione degli avvisi della casa", async () => {
    const { call, lucaSession, house } = await setup();
    const result = await call(lucaSession, "PATCH", `/api/houses/${house.id}`, { notifyChanges: false });
    expect(result.json.house.notifyChanges).toBe(false);
  });
});

describe("Centro di comando /admin", () => {
  it("serve la pagina e sposta le scadenze solo ai membri, validando i giorni", async () => {
    const { call, lucaSession, annaSession, house } = await setup();
    const page = await call(null, "GET", "/admin");
    expect(page.status).toBe(200);
    expect(page.json).toContain("Centro di comando");

    const base = `/api/houses/${house.id}`;
    const created = await call(lucaSession, "POST", `${base}/tasks`, { name: "Bagno", interval: "1 settimana", notify: false });
    const taskId = created.json.task.id as number;
    const before = new Date(created.json.task.dueAt).getTime();

    expect((await call(null, "POST", `${base}/tasks/shift`, { taskIds: [taskId], days: 2 })).status).toBe(401);
    expect((await call(annaSession, "POST", `${base}/tasks/shift`, { taskIds: [taskId], days: 2 })).status).toBe(404);
    expect((await call(lucaSession, "POST", `${base}/tasks/shift`, { taskIds: [taskId], days: 0 })).status).toBe(400);
    expect((await call(lucaSession, "POST", `${base}/tasks/shift`, { taskIds: [taskId], days: 1.5 })).status).toBe(400);
    expect((await call(lucaSession, "POST", `${base}/tasks/shift`, { taskIds: [], days: 2 })).status).toBe(400);

    const shifted = await call(lucaSession, "POST", `${base}/tasks/shift`, { taskIds: [taskId], days: -3 });
    expect(shifted.json.shifted).toBe(1);
    expect(new Date(shifted.json.tasks[0].dueAt).getTime()).toBe(before - 3 * 86_400_000);
  });
});

describe("Scambio di turno dal portale", () => {
  it("richiesta, elenco in attesa e risposta di chi la riceve", async () => {
    const { call, store, house, luca, anna, lucaSession, annaSession } = await setup();
    await store.addMember(house.id, anna.id);
    const base = `/api/houses/${house.id}`;
    const created = await call(lucaSession, "POST", `${base}/tasks`, {
      name: "Bagno", interval: "1 settimana", notify: false, assignment: { mode: "alternate", userIds: [luca.id, anna.id] },
    });
    const taskId = created.json.task.id as number;

    expect((await call(lucaSession, "POST", `${base}/tasks/${taskId}/swap`, {})).status).toBe(400);
    const requested = await call(lucaSession, "POST", `${base}/tasks/${taskId}/swap`, { targetId: anna.id });
    expect(requested.json.swaps).toMatchObject([{ taskId, requesterName: "Luca", targetName: "Anna" }]);
    const swapId = requested.json.swaps[0].id as number;

    expect((await call(lucaSession, "POST", `${base}/swaps/${swapId}/accept`)).status).toBe(409);
    const accepted = await call(annaSession, "POST", `${base}/swaps/${swapId}/accept`);
    expect(accepted.json.swaps).toEqual([]);
    expect(accepted.json.tasks[0]).toMatchObject({ assigneeName: "Anna", assignUserIds: [anna.id, luca.id] });
  });
});

describe("Pagina /contribuisci", () => {
  it("e' pubblica e punta al repository con fork e prompt", async () => {
    const { call } = await setup();
    const { status, json } = await call(null, "GET", "/contribuisci");
    expect(status).toBe(200);
    expect(json).toContain("https://github.com/MarkupMark/shamebot/fork");
    expect(json).toContain("AGENTS.md");
  });
});

describe("Promemoria weekend e abitudini dal portale", () => {
  it("restituisce le impostazioni weekend con anteprima e le salva validandole", async () => {
    const { lucaSession, house, call } = await setup();
    const initial = await call(lucaSession, "GET", `/api/houses/${house.id}`);
    expect(initial.json.weekendDigest).toMatchObject({ enabled: true, weekday: 6, time: "09:30", skipIfEmpty: true });
    expect(initial.json.weekendDigest.preview).toContain("Buon weekend");
    expect(initial.json.habits).toEqual([]);

    const saved = await call(lucaSession, "PATCH", `/api/houses/${house.id}`, {
      weekendDigest: { enabled: true, weekday: 5, time: "18:15", intro: "  Buon venerdì!  " },
    });
    expect(saved.status).toBe(200);
    expect(saved.json.weekendDigest).toMatchObject({ enabled: true, weekday: 5, time: "18:15", intro: "Buon venerdì!" });
    expect(saved.json.weekendDigest.preview.startsWith("Buon venerdì!")).toBe(true);

    expect((await call(lucaSession, "PATCH", `/api/houses/${house.id}`, { weekendDigest: { time: "25:00" } })).status).toBe(400);
    expect((await call(lucaSession, "PATCH", `/api/houses/${house.id}`, { weekendDigest: { weekday: 9 } })).status).toBe(400);
  });

  it("aggiunge e rimuove fasce di abitudine con validazione", async () => {
    const { store, luca, lucaSession, house, call } = await setup();
    const base = `/api/houses/${house.id}`;
    const created = await call(lucaSession, "POST", `${base}/tasks`, { name: "Bagno", interval: "1 settimana", notify: false });
    const taskId = created.json.task.id as number;

    expect((await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId, weekday: 7, band: "morning" })).status).toBe(400);
    expect((await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId, weekday: 3, band: "night" })).status).toBe(400);
    expect((await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId: 9999, weekday: 3, band: "evening" })).status).toBe(404);

    const added = await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId, weekday: 3, band: "evening" });
    expect(added.status).toBe(200);
    expect(added.json.added).toBe(true);
    expect(added.json.habits).toMatchObject([{ taskId, weekday: 3, band: "evening" }]);

    const detail = await call(lucaSession, "GET", base);
    expect(detail.json.habits).toMatchObject([{ taskId, weekday: 3, band: "evening" }]);

    const removed = await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId, weekday: 3, band: "evening" });
    expect(removed.status).toBe(200);
    expect(removed.json.added).toBe(false);
    expect(removed.json.habits).toEqual([]);
    void store;
    void luca;
  });

  it("sposta un'abitudine da una fascia all'altra (drag & drop)", async () => {
    const { lucaSession, house, call } = await setup();
    const base = `/api/houses/${house.id}`;
    const created = await call(lucaSession, "POST", `${base}/tasks`, { name: "Bagno", interval: "1 settimana", notify: false });
    const taskId = created.json.task.id as number;

    expect((await call(lucaSession, "POST", `${base}/habits/move`, {
      taskId, fromWeekday: 7, fromBand: "evening", toWeekday: 5, toBand: "morning",
    })).status).toBe(400);
    expect((await call(lucaSession, "POST", `${base}/habits/move`, {
      taskId, fromWeekday: 3, fromBand: "night", toWeekday: 5, toBand: "morning",
    })).status).toBe(400);
    expect((await call(lucaSession, "POST", `${base}/habits/move`, {
      taskId: 9999, fromWeekday: 3, fromBand: "evening", toWeekday: 5, toBand: "morning",
    })).status).toBe(404);

    await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId, weekday: 3, band: "evening" });

    // Stessa casella: nessun cambiamento
    const noop = await call(lucaSession, "POST", `${base}/habits/move`, {
      taskId, fromWeekday: 3, fromBand: "evening", toWeekday: 3, toBand: "evening",
    });
    expect(noop.status).toBe(200);
    expect(noop.json.habits).toMatchObject([{ taskId, weekday: 3, band: "evening" }]);

    // Spostamento su cella vuota
    const moved = await call(lucaSession, "POST", `${base}/habits/move`, {
      taskId, fromWeekday: 3, fromBand: "evening", toWeekday: 5, toBand: "morning",
    });
    expect(moved.status).toBe(200);
    expect(moved.json.habits).toMatchObject([{ taskId, weekday: 5, band: "morning" }]);

    // Spostamento su cella che ha gia' la stessa attivita': elimina il duplicato sorgente
    await call(lucaSession, "POST", `${base}/habits/toggle`, { taskId, weekday: 1, band: "afternoon" });
    const merged = await call(lucaSession, "POST", `${base}/habits/move`, {
      taskId, fromWeekday: 5, fromBand: "morning", toWeekday: 1, toBand: "afternoon",
    });
    expect(merged.status).toBe(200);
    expect(merged.json.habits).toMatchObject([{ taskId, weekday: 1, band: "afternoon" }]);
  });
});

describe("Insulti dal portale", () => {
  it("ognuno vede e modifica solo i propri; degli altri vede solo quanti sono", async () => {
    const { store, lucaSession, annaSession, house, anna, call } = await setup();
    await store.addMember(house.id, anna.id);

    const saved = await call(lucaSession, "PATCH", `/api/houses/${house.id}`, { insults: { high: ["  {nome}, vergogna!  ", ""] } });
    expect(saved.status).toBe(200);
    expect(saved.json.insults[2]).toMatchObject({ severity: "high", mine: ["{nome}, vergogna!"], byOthers: 0 });

    const annaView = await call(annaSession, "GET", `/api/houses/${house.id}`);
    expect(annaView.json.insults[2]).toMatchObject({ mine: [], byOthers: 1 });
    expect(JSON.stringify(annaView.json)).not.toContain("vergogna");

    // Anna non puo' toccare quelli di Luca: salva i suoi e quelli di Luca restano.
    await call(annaSession, "PATCH", `/api/houses/${house.id}`, { insults: { high: [] } });
    const lucaView = await call(lucaSession, "GET", `/api/houses/${house.id}`);
    expect(lucaView.json.insults[2].mine).toEqual(["{nome}, vergogna!"]);

    expect((await call(lucaSession, "PATCH", `/api/houses/${house.id}`, { insults: { altissima: ["x"] } })).status).toBe(400);
  });
});

describe("Fuori casa dal portale", () => {
  it("richiesta, conferma di un altro, attivita' in pausa e rientro", async () => {
    const { store, lucaSession, annaSession, house, luca, anna, call } = await setup();
    await store.addMember(house.id, anna.id);
    await store.createTask(house.id, luca.id, "Bagno", 7 * 24 * 3600 * 1000, "high", new Date(), null, { mode: "single", userIds: [luca.id] });

    const requested = await call(lucaSession, "POST", `/api/houses/${house.id}/absences`);
    expect(requested.status).toBe(201);
    const absence = requested.json.absences[0];
    expect(absence).toMatchObject({ userId: luca.id, status: "pending" });

    expect((await call(lucaSession, "POST", `/api/houses/${house.id}/absences/${absence.id}/approve`)).status).toBe(409);
    const approved = await call(annaSession, "POST", `/api/houses/${house.id}/absences/${absence.id}/approve`);
    expect(approved.json.absences[0].status).toBe("active");
    expect(approved.json.tasks[0].paused).toBe(true);

    const ended = await call(annaSession, "POST", `/api/houses/${house.id}/absences/${absence.id}/end`);
    expect(ended.json.absences).toEqual([]);
    expect(ended.json.tasks[0].paused).toBe(false);
  });
});

describe("Statistiche, grafico PNG e riepilogo settimanale dal portale", () => {
  it("restituisce stats, valida weeklySummary e serve il PNG del grafico", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-17T10:00:00.000Z") });
    onTestFinished(() => void vi.useRealTimers());
    const { lucaSession, annaSession, house, luca, call } = await setup();
    const base = `/api/houses/${house.id}`;
    const created = await call(lucaSession, "POST", `${base}/tasks`, { name: "Bagno", interval: "1 settimana", severity: "importante", notify: false });
    await call(lucaSession, "POST", `${base}/tasks/${created.json.task.id}/complete`);

    const detail = await call(lucaSession, "GET", base);
    expect(detail.json.stats["7d"].totalDone).toBe(1);
    expect(detail.json.stats["7d"].members.find((m: { userId: number }) => m.userId === luca.id).done).toBe(1);
    expect(detail.json.weeklySummary).toMatchObject({ enabled: true, weekday: 0, time: "20:00" });

    const updated = await call(lucaSession, "PATCH", base, { weeklySummary: { enabled: false, weekday: 5, time: "18:30" } });
    expect(updated.status).toBe(200);
    expect(updated.json.weeklySummary).toMatchObject({ enabled: false, weekday: 5, time: "18:30" });
    expect((await call(lucaSession, "PATCH", base, { weeklySummary: { weekday: 9 } })).status).toBe(400);

    // Endpoint PNG autenticato solo per i membri
    expect((await call(null, "GET", `${base}/stats/chart.png`)).status).toBe(401);
    expect((await call(annaSession, "GET", `${base}/stats/chart.png`)).status).toBe(404);
    expect((await call(lucaSession, "GET", `${base}/stats/chart.png?period=boh`)).status).toBe(400);

    const pngRes = await call(lucaSession, "GET", `${base}/stats/chart.png?period=7d`);
    expect(pngRes.status).toBe(200);
  });
});
