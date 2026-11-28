import { describe, expect, it } from "vitest";
import { renderStatsChartPng } from "../src/services/chart-png.js";
import type { PeriodStats } from "../src/types/domain.js";

function readPngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe("Generazione grafico PNG", () => {
  it("produce un PNG valido con intestazione IHDR e chiusura IEND anche con accenti ed emoji", async () => {
    const stats: PeriodStats = {
      period: "7d",
      totalDone: 10,
      onTimeDone: 8,
      onHabitDone: 3,
      lateDone: 2,
      openLateCount: 1,
      totalLate: 3,
      onTimeRate: 80,
      avgDone: 3.3,
      members: [
        { userId: 1, displayName: "Nicolò 🧹", done: 6, doneOnTime: 5, doneOnHabit: 2, doneLate: 1, bySeverity: { high: 2, medium: 3, low: 1 }, lateCount: 0, openLateCount: 0, helpedOthers: 1, delta: 2, awayDays: 0, tasks: [] },
        { userId: 2, displayName: "Èlena", done: 4, doneOnTime: 3, doneOnHabit: 1, doneLate: 1, bySeverity: { high: 1, medium: 2, low: 1 }, lateCount: 2, openLateCount: 1, helpedOthers: 0, delta: -1, awayDays: 3, tasks: [] },
        { userId: 3, displayName: "Giulia", done: 0, doneOnTime: 0, doneOnHabit: 0, doneLate: 0, bySeverity: { high: 0, medium: 0, low: 0 }, lateCount: 1, openLateCount: 0, helpedOthers: 0, delta: 0, awayDays: 0, tasks: [] },
      ],
      byTask: [],
      lateItems: [],
    };

    const png = await renderStatsChartPng("Casa Città 🏠", stats);
    // Firma PNG
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(String.fromCharCode(...png.slice(12, 16))).toBe("IHDR");
    expect(String.fromCharCode(...png.slice(-8, -4))).toBe("IEND");
    const size = readPngSize(png);
    expect(size.width).toBe(880);
    expect(size.height).toBeGreaterThan(300);
  });

  it("gestisce una casa senza coinquilini senza errori", async () => {
    const empty: PeriodStats = {
      period: "all",
      totalDone: 0,
      onTimeDone: 0,
      onHabitDone: 0,
      lateDone: 0,
      openLateCount: 0,
      totalLate: 0,
      onTimeRate: null,
      avgDone: 0,
      members: [],
      byTask: [],
      lateItems: [],
    };
    const png = await renderStatsChartPng("Vuota", empty);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});
