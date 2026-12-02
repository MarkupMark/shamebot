/**
 * Anteprima del portale con dati finti, senza login Telegram ne' database:
 *   npm run preview  ->  http://localhost:8790
 * Le modifiche (Fatto, Salva...) vengono solo stampate in console, i dati non cambiano.
 * Si riavvia da solo quando modifichi i file in src/.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { isPortalPath, renderAppPage } from "../src/web/page.js";
import { renderContributePage } from "../src/web/contribute.js";
import { renderAdminPage } from "../src/web/admin.js";
import { defaultInsults } from "../src/services/insults.js";
import { renderStatsChartPng } from "../src/services/chart-png.js";
import type { HouseStatsPayload, StatsPeriod } from "../src/types/domain.js";

const port = Number(process.env.PORT ?? 8790);

// Impostazioni dei promemoria: le modifiche dal portale restano in memoria finche' il server gira.
let weekendDigest = { enabled: true, weekday: 6, time: "09:30", intro: null as string | null, skipIfEmpty: true };
let habits: Array<{ id: number; taskId: number; weekday: number; band: "morning" | "afternoon" | "evening" }> = [
  { id: 1, taskId: 1, weekday: 3, band: "evening" },
  { id: 2, taskId: 6, weekday: 6, band: "morning" },
  { id: 3, taskId: 3, weekday: 0, band: "afternoon" },
];
let weeklySummary = { enabled: true, weekday: 0, time: "20:00" };
// I "tuoi" insulti; quelli degli altri coinquilini sono simulati solo come numero (sono segreti).
const insults: Record<string, string[]> = { low: [], medium: ["{nome}, {attivita} ti aspetta da ore"], high: [] };
// Fuori casa: Marco e' via da 2 giorni (confermato), Anna ha appena chiesto.
type PreviewAbsence = { id: number; userId: number; userName: string; status: string; startsAt: string; approvedByName: string | null };
let absences: PreviewAbsence[] = [
  { id: 1, userId: 3, userName: "Marco", status: "active", startsAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), approvedByName: "Tu" },
  { id: 2, userId: 2, userName: "Anna", status: "pending", startsAt: new Date(Date.now() - 20 * 60_000).toISOString(), approvedByName: null },
];
const insultsByOthers: Record<string, number> = { low: 0, medium: 2, high: 5 };

const weekendDigestDefaultIntro = "☀️ Buon weekend! Ecco cosa resta da fare";
const weekendDigestBody =
  "In ritardo\n• Buttare l'umido · da 5h · 👤 Tu\n\nOggi\n• Lavatrice · entro le 21:00 · 👤 Anna\n\nSe vuoi portarti avanti:\n• Pavimenti · entro dom 8\n• Pulire il bagno · entro mer 11 · 👤 Marco\n• Superfici cucina · entro gio 12";
// Scambi di turno in attesa: Anna chiede a te di scambiarvi "Buttare l'umido".
type PreviewSwap = { id: number; kind: "swap" | "handoff"; taskId: number; taskName: string; requesterId: number; requesterName: string; targetId: number; targetName: string };
let swaps: PreviewSwap[] = [
  { id: 1, kind: "swap", taskId: 1, taskName: "Buttare l'umido", requesterId: 2, requesterName: "Anna", targetId: 1, targetName: "Tu" },
];
// Rotazioni "a turno" cambiate dagli scambi accettati (il primo e' di turno).
const rotations: Record<number, number[]> = { 1: [1, 2], 8: [2, 1, 3] };
const names: Record<number, string> = { 1: "Tu", 2: "Anna", 3: "Marco", 4: "Giulia" };
// Spostamenti fatti dal centro di comando (/admin), per id attivita'.
const shifts: Record<number, number> = {};
const H = 3_600_000;
const D = 24 * H;

function buildPreviewStats(iso: (ms: number) => string): HouseStatsPayload {
  const s7 = {
    period: "7d" as const,
    totalDone: 15,
    onTimeDone: 11,
    onHabitDone: 6,
    lateDone: 4,
    openLateCount: 1,
    totalLate: 5,
    onTimeRate: 73,
    avgDone: 3.8,
    members: [
      { userId: 2, displayName: "Anna", done: 9, doneOnTime: 8, doneOnHabit: 4, doneLate: 1, bySeverity: { high: 4, medium: 3, low: 2 }, lateCount: 0, openLateCount: 0, helpedOthers: 2, delta: 3, awayDays: 0, tasks: [{ taskName: "Pulire il bagno", count: 3, late: 0, severity: "high" as const }, { taskName: "Buttare l'umido", count: 4, late: 1, severity: "high" as const }, { taskName: "Lavatrice", count: 2, late: 0, severity: "medium" as const }] },
      { userId: 1, displayName: "Tu", done: 5, doneOnTime: 3, doneOnHabit: 2, doneLate: 2, bySeverity: { high: 1, medium: 3, low: 1 }, lateCount: 2, openLateCount: 1, helpedOthers: 0, delta: -1, awayDays: 0, tasks: [{ taskName: "Pavimenti", count: 2, late: 1, severity: "medium" as const }, { taskName: "Pulizia cucina", count: 2, late: 1, severity: "medium" as const }, { taskName: "Vetri", count: 1, late: 0, severity: "low" as const }] },
      { userId: 3, displayName: "Marco", done: 1, doneOnTime: 0, doneOnHabit: 0, doneLate: 1, bySeverity: { high: 0, medium: 0, low: 1 }, lateCount: 0, openLateCount: 0, helpedOthers: 0, delta: 0, awayDays: 2, tasks: [{ taskName: "Superfici cucina", count: 1, late: 1, severity: "low" as const }] },
      { userId: 4, displayName: "Giulia", done: 0, doneOnTime: 0, doneOnHabit: 0, doneLate: 0, bySeverity: { high: 0, medium: 0, low: 0 }, lateCount: 3, openLateCount: 0, helpedOthers: 0, delta: -2, awayDays: 0, tasks: [] },
    ],
    byTask: [
      { taskName: "Buttare l'umido", severity: "high" as const, total: 4, byMember: [{ userId: 2, displayName: "Anna", count: 4 }, { userId: 1, displayName: "Tu", count: 0 }, { userId: 3, displayName: "Marco", count: 0 }, { userId: 4, displayName: "Giulia", count: 0 }] },
      { taskName: "Pulire il bagno", severity: "high" as const, total: 3, byMember: [{ userId: 2, displayName: "Anna", count: 3 }, { userId: 1, displayName: "Tu", count: 0 }, { userId: 3, displayName: "Marco", count: 0 }, { userId: 4, displayName: "Giulia", count: 0 }] },
      { taskName: "Pavimenti", severity: "medium" as const, total: 2, byMember: [{ userId: 1, displayName: "Tu", count: 2 }, { userId: 2, displayName: "Anna", count: 0 }, { userId: 3, displayName: "Marco", count: 0 }, { userId: 4, displayName: "Giulia", count: 0 }] },
    ],
    lateItems: [
      { taskName: "Buttare l'umido", severity: "high" as const, assigneeName: "Tu", completedByName: null, overdueMs: 5 * H, open: true, at: iso(-5 * H) },
      { taskName: "Pulire il bagno", severity: "high" as const, assigneeName: "Giulia", completedByName: "Anna", overdueMs: 14 * H, open: false, at: iso(-D) },
    ],
  };
  return {
    "7d": s7,
    "30d": { ...s7, period: "30d", totalDone: 42, onTimeDone: 35, onHabitDone: 18, lateDone: 7, totalLate: 8, onTimeRate: 83, avgDone: 10.5 },
    all: { ...s7, period: "all", totalDone: 96, onTimeDone: 81, onHabitDone: 41, lateDone: 15, totalLate: 16, onTimeRate: 84, avgDone: 24 },
  };
}

function buildData() {
  const now = Date.now();
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const task = (id: number, name: string, dueIn: number, extra: Record<string, unknown> = {}) => ({
    id, name, intervalMs: 7 * D, frequency: "ogni settimana", severity: "medium",
    dueAt: iso(dueIn + (shifts[id] ?? 0)), startAt: iso(dueIn + (shifts[id] ?? 0) - 7 * D), lastCompletedByName: "Anna", completedCount: 3,
    assignMode: "anyone", assignUserIds: [], assigneeId: null, assigneeName: null, slots: [], ...extra,
  });
  return {
    house: { id: 1, name: "Casa di prova", notifyChanges: true },
    viewerId: 1,
    now: iso(0),
    members: [
      { id: 1, displayName: "Tu", username: "tu" },
      { id: 2, displayName: "Anna", username: null },
      { id: 3, displayName: "Marco", username: null },
      { id: 4, displayName: "Giulia", username: null },
    ],
    weekendDigest: {
      ...weekendDigest,
      defaultIntro: weekendDigestDefaultIntro,
      preview: `${weekendDigest.intro || weekendDigestDefaultIntro}\n\n${weekendDigestBody}`,
      previewEmpty: false,
    },
    habits,
    weeklySummary,
    stats: buildPreviewStats(iso),
    timezone: "Europe/Rome",
    absences,
    swaps,
    insults: (["low", "medium", "high"] as const).map((severity) => ({
      severity,
      mine: insults[severity],
      byOthers: insultsByOthers[severity],
      defaults: defaultInsults[severity],
    })),
    log: [
      { id: 1, houseId: 1, userId: 2, userName: "Anna", taskId: 2, taskName: "Lavatrice", kind: "done", detail: null, restorable: false, createdAt: iso(-3 * H) },
      { id: 2, houseId: 1, userId: 3, userName: "Marco", taskId: 4, taskName: "Pulire il bagno", kind: "updated", detail: "assegnazione chiunque → personalizzata (2 turni)", restorable: false, createdAt: iso(-D) },
    ],
    tasks: ([
      task(1, "Buttare l'umido", -5 * H, { assignMode: "alternate", assignUserIds: rotations[1], assigneeId: rotations[1]![0], assigneeName: names[rotations[1]![0]!], severity: "high" }),
      task(8, "Pulizia cucina", 1.4 * D, { assignMode: "alternate", assignUserIds: rotations[8], assigneeId: rotations[8]![0], assigneeName: names[rotations[8]![0]!] }),
      task(2, "Lavatrice", 9 * H, { assignMode: "single", assignUserIds: [2], assigneeId: 2, assigneeName: "Anna" }),
      task(3, "Pavimenti", 2.2 * D),
      task(4, "Pulire il bagno", 4.5 * D, {
        assignMode: "custom", assigneeId: 3, assigneeName: "Marco",
        slots: [
          { id: 1, userId: 3, userName: "Marco", kind: "week", startsAt: iso(-2.5 * D), dueAt: iso(4.5 * D) },
          { id: 2, userId: 1, userName: "Tu", kind: "day", startsAt: iso(10 * D), dueAt: iso(11 * D) },
        ],
      }),
      // Gia' fatta per questo periodo: si riapre tra 2 giorni (periodi fissi).
      task(5, "Superfici cucina", 9 * D, { startAt: iso(2 * D), lastCompletedByName: "Marco" }),
      task(6, "Vetri", 19 * D, { assignMode: "single", assignUserIds: [1], assigneeId: 1, assigneeName: "Tu" }),
      task(7, "Frigo", 52 * D),
    ] as Array<ReturnType<typeof task>>).map((t) => ({
      ...t,
      paused: t.assigneeId !== null && absences.some((a) => a.status === "active" && a.userId === t.assigneeId),
    })),
  };
}

createServer((req, res) => {
  const url = req.url ?? "/";
  const pathname = new URL(url, "http://localhost").pathname;
  if (isPortalPath(pathname)) {
    res.setHeader("content-type", "text/html; charset=utf-8");
    return res.end(renderAppPage({ botUsername: "vergognati_bot", siteUrl: "" }));
  }
  if (pathname === "/admin") {
    res.setHeader("content-type", "text/html; charset=utf-8");
    return res.end(renderAdminPage());
  }
  if (pathname === "/contribuisci") {
    res.setHeader("content-type", "text/html; charset=utf-8");
    return res.end(renderContributePage({ repoUrl: "https://github.com/MarkupMark/shamebot" }));
  }
  if (pathname === "/favicon.png") {
    res.setHeader("content-type", "image/png");
    return res.end(readFileSync(new URL("../favicon.png", import.meta.url)));
  }
  if (url.startsWith("/api/houses/1/stats/chart.png")) {
    const parsedUrl = new URL(url, "http://localhost");
    const p = (parsedUrl.searchParams.get("period") ?? "7d") as StatsPeriod;
    const stats = buildData().stats[p] ?? buildData().stats["7d"];
    void renderStatsChartPng("Casa di prova", stats).then((png) => {
      res.setHeader("content-type", "image/png");
      res.end(png);
    });
    return;
  }

  res.setHeader("content-type", "application/json");
  if (url === "/api/me") {
    return res.end(JSON.stringify({ user: { id: 1, displayName: "Tu", username: "tu" }, houses: [{ id: 1, name: "Casa di prova" }] }));
  }
  const absenceAction = url.match(/^\/api\/houses\/1\/absences(?:\/(\d+)\/(approve|cancel|end))?$/);
  if (absenceAction && req.method === "POST") {
    const [, id, action] = absenceAction;
    if (!id && !absences.some((a) => a.userId === 1)) {
      absences.push({ id: Date.now(), userId: 1, userName: "Tu", status: "pending", startsAt: new Date().toISOString(), approvedByName: null });
    } else if (action === "approve") {
      absences = absences.map((a) => (a.id === Number(id) ? { ...a, status: "active", approvedByName: "Tu" } : a));
    } else if (action) {
      absences = absences.filter((a) => a.id !== Number(id));
    }
    console.log(`[anteprima] POST ${url}`);
    return res.end(JSON.stringify(buildData()));
  }
  if (url.startsWith("/api/houses/1") || url === "/logout") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      if (req.method !== "GET") console.log(`[anteprima] ${req.method} ${url} ${body}`);
      if (req.method === "PATCH" && url === "/api/houses/1") {
        const parsed = JSON.parse(body || "{}") as {
          weekendDigest?: Partial<typeof weekendDigest>;
          weeklySummary?: Partial<typeof weeklySummary>;
          insults?: Record<string, string[]>;
        };
        for (const [severity, messages] of Object.entries(parsed.insults ?? {})) {
          insults[severity] = messages.map((m) => m.trim()).filter(Boolean);
        }
        if (parsed.weekendDigest) {
          weekendDigest = {
            ...weekendDigest,
            ...parsed.weekendDigest,
            intro: parsed.weekendDigest.intro !== undefined ? (parsed.weekendDigest.intro?.trim() || null) : weekendDigest.intro,
          };
        }
        if (parsed.weeklySummary) {
          weeklySummary = { ...weeklySummary, ...parsed.weeklySummary };
        }
        return res.end(JSON.stringify(buildData()));
      }
      if (req.method === "POST" && url === "/api/houses/1/habits/toggle") {
        const parsed = JSON.parse(body || "{}") as { taskId: number; weekday: number; band: "morning" | "afternoon" | "evening" };
        const idx = habits.findIndex((h) => h.taskId === parsed.taskId && h.weekday === parsed.weekday && h.band === parsed.band);
        const added = idx < 0;
        if (idx >= 0) habits.splice(idx, 1);
        else habits.push({ id: Date.now(), taskId: parsed.taskId, weekday: parsed.weekday, band: parsed.band });
        return res.end(JSON.stringify({ ok: true, added, habits }));
      }
      if (req.method === "POST" && url === "/api/houses/1/habits/move") {
        const parsed = JSON.parse(body || "{}") as {
          taskId: number;
          fromWeekday: number;
          fromBand: "morning" | "afternoon" | "evening";
          toWeekday: number;
          toBand: "morning" | "afternoon" | "evening";
        };
        if (parsed.fromWeekday !== parsed.toWeekday || parsed.fromBand !== parsed.toBand) {
          const srcIdx = habits.findIndex(
            (h) => h.taskId === parsed.taskId && h.weekday === parsed.fromWeekday && h.band === parsed.fromBand,
          );
          if (srcIdx >= 0) {
            const targetExists = habits.some(
              (h) => h.taskId === parsed.taskId && h.weekday === parsed.toWeekday && h.band === parsed.toBand,
            );
            if (targetExists) habits.splice(srcIdx, 1);
            else {
              habits[srcIdx]!.weekday = parsed.toWeekday;
              habits[srcIdx]!.band = parsed.toBand;
            }
          }
        }
        return res.end(JSON.stringify({ ok: true, habits }));
      }
      const swapReq = url.match(/^\/api\/houses\/1\/tasks\/(\d+)\/(swap|handoff)$/);
      const swapAct = url.match(/^\/api\/houses\/1\/swaps\/(\d+)\/(accept|reject|cancel)$/);
      if (req.method === "POST" && swapReq) {
        const taskId = Number(swapReq[1]);
        const targetId = (JSON.parse(body || "{}") as { targetId?: number }).targetId ?? 0;
        const taskName = buildData().tasks.find((t) => t.id === taskId)?.name ?? "?";
        swaps.push({ id: Date.now(), kind: swapReq[2] === "handoff" ? "handoff" : "swap", taskId, taskName, requesterId: 1, requesterName: "Tu", targetId, targetName: names[targetId] ?? "?" });
        return res.end(JSON.stringify(buildData()));
      }
      if (req.method === "POST" && swapAct) {
        const swap = swaps.find((w) => w.id === Number(swapAct[1]));
        if (swap && swap.kind === "swap" && swapAct[2] === "accept") {
          const ids = rotations[swap.taskId]!;
          const a = ids.indexOf(swap.requesterId);
          const b = ids.indexOf(swap.targetId);
          [ids[a], ids[b]] = [ids[b]!, ids[a]!];
        }
        swaps = swaps.filter((w) => w.id !== Number(swapAct[1]));
        return res.end(JSON.stringify(buildData()));
      }
      if (req.method === "POST" && url === "/api/houses/1/tasks/shift") {
        // Centro di comando: sposta davvero le scadenze finte (restano in memoria).
        const parsed = JSON.parse(body || "{}") as { taskIds?: number[]; days?: number };
        for (const id of parsed.taskIds ?? []) shifts[id] = (shifts[id] ?? 0) + (parsed.days ?? 0) * D;
        return res.end(JSON.stringify({ ok: true, shifted: parsed.taskIds?.length ?? 0, tasks: [] }));
      }
      res.end(JSON.stringify(req.method === "GET" ? buildData() : { ok: true }));
    });
    return;
  }
  res.statusCode = 404;
  res.end("{}");
}).listen(port, () => console.log(`Anteprima portale: http://localhost:${port}  (contribuisci: /contribuisci, centro di comando: /admin)`));
