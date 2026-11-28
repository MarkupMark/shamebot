import type { PeriodStats, StatsPeriod } from "../types/domain.js";
import { loadChartFonts, sanitizeChartText, type FontAtlas, type FontFaceName } from "./chart-font.js";

type RGBA = readonly [number, number, number, number];

const C = {
  bg: [245, 244, 241, 255] as RGBA,
  card: [255, 255, 255, 255] as RGBA,
  border: [228, 226, 220, 255] as RGBA,
  divider: [236, 234, 228, 255] as RGBA,
  grid: [240, 238, 232, 255] as RGBA,
  axis: [198, 194, 184, 255] as RGBA,
  text: [29, 29, 31, 255] as RGBA,
  muted: [107, 107, 112, 255] as RGBA,
  stub: [232, 230, 224, 255] as RGBA,
  high: [47, 111, 94, 255] as RGBA,
  medium: [95, 184, 159, 255] as RGBA,
  low: [168, 216, 202, 255] as RGBA,
  late: [192, 57, 43, 255] as RGBA,
  warn: [183, 121, 31, 255] as RGBA,
  pillOkBg: [234, 244, 240, 255] as RGBA,
  pillNeutralBg: [243, 242, 238, 255] as RGBA,
  pillLateBg: [251, 235, 233, 255] as RGBA,
  meanLine: [47, 111, 94, 155] as RGBA,
  rowHover: [250, 249, 246, 255] as RGBA,
};

const PERIOD_TITLES: Record<StatsPeriod, string> = {
  "7d": "Ultimi 7 giorni",
  "30d": "Ultimi 30 giorni",
  all: "Da sempre",
};

class Canvas {
  readonly data: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
    fill: RGBA,
  ) {
    this.data = new Uint8Array(width * height * 4);
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = fill[0];
      this.data[i + 1] = fill[1];
      this.data[i + 2] = fill[2];
      this.data[i + 3] = fill[3];
    }
  }

  blendPixel(x: number, y: number, r: number, g: number, b: number, a: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || a <= 0) {
      return;
    }
    const idx = (y * this.width + x) * 4;
    if (a >= 255) {
      this.data[idx] = r;
      this.data[idx + 1] = g;
      this.data[idx + 2] = b;
      this.data[idx + 3] = 255;
      return;
    }
    const inv = 255 - a;
    this.data[idx] = Math.round((r * a + this.data[idx]! * inv) / 255);
    this.data[idx + 1] = Math.round((g * a + this.data[idx + 1]! * inv) / 255);
    this.data[idx + 2] = Math.round((b * a + this.data[idx + 2]! * inv) / 255);
    this.data[idx + 3] = 255;
  }

  fillRect(x: number, y: number, w: number, h: number, color: RGBA): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.blendPixel(px, py, color[0], color[1], color[2], color[3]);
      }
    }
  }

  fillRoundedRect(x: number, y: number, w: number, h: number, radius: number, color: RGBA): void {
    if (w <= 0 || h <= 0) return;
    const r = Math.min(radius, w / 2, h / 2);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.ceil(x + w);
    const y1 = Math.ceil(y + h);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const cov = roundedCoverage(px + 0.5, py + 0.5, x, y, w, h, r);
        if (cov > 0) {
          this.blendPixel(px, py, color[0], color[1], color[2], Math.round(color[3] * cov));
        }
      }
    }
  }

  strokeRoundedRect(x: number, y: number, w: number, h: number, radius: number, color: RGBA): void {
    const r = Math.min(radius, w / 2, h / 2);
    const x0 = Math.floor(x) - 1;
    const y0 = Math.floor(y) - 1;
    const x1 = Math.ceil(x + w) + 1;
    const y1 = Math.ceil(y + h) + 1;
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const outer = roundedCoverage(px + 0.5, py + 0.5, x, y, w, h, r);
        const inner = roundedCoverage(px + 0.5, py + 0.5, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1));
        const cov = Math.max(0, outer - inner);
        if (cov > 0) {
          this.blendPixel(px, py, color[0], color[1], color[2], Math.round(color[3] * cov));
        }
      }
    }
  }

  /** Barra orizzontale con angoli arrotondati alle estremita' e segmenti colorati contigui. */
  fillSegmentedBar(
    x: number,
    y: number,
    totalW: number,
    h: number,
    radius: number,
    segments: Array<{ width: number; color: RGBA }>,
  ): void {
    if (totalW <= 0 || h <= 0) return;
    const r = Math.min(radius, totalW / 2, h / 2);
    const bounds: Array<{ end: number; color: RGBA }> = [];
    let cursor = x;
    for (const seg of segments) {
      if (seg.width <= 0) continue;
      cursor += seg.width;
      bounds.push({ end: cursor, color: seg.color });
    }
    if (bounds.length === 0) return;
    bounds[bounds.length - 1]!.end = x + totalW;

    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.ceil(x + totalW);
    const y1 = Math.ceil(y + h);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const cov = roundedCoverage(px + 0.5, py + 0.5, x, y, totalW, h, r);
        if (cov <= 0) continue;
        const cx = px + 0.5;
        let color = bounds[bounds.length - 1]!.color;
        for (const b of bounds) {
          if (cx <= b.end) {
            color = b.color;
            break;
          }
        }
        this.blendPixel(px, py, color[0], color[1], color[2], Math.round(color[3] * cov));
      }
    }
  }

  drawDashedVLine(x: number, y0: number, y1: number, dash: number, gap: number, color: RGBA, width = 2): void {
    let y = y0;
    while (y < y1) {
      const len = Math.min(dash, y1 - y);
      this.fillRect(x, y, width, len, color);
      y += dash + gap;
    }
  }

  /** Freccia orizzontale disegnata in vettoriale (evita caratteri mancanti nel font). */
  drawArrow(x: number, centerY: number, dir: "left" | "right", color: RGBA): void {
    const cy = Math.round(centerY);
    if (dir === "left") {
      this.fillRect(x + 2, cy - 1, 9, 2, color);
      for (let i = 0; i < 4; i++) {
        this.fillRect(x + i, cy - i, 1, i * 2 + 1, color);
      }
    } else {
      this.fillRect(x, cy - 1, 9, 2, color);
      for (let i = 0; i < 4; i++) {
        this.fillRect(x + 10 - i, cy - i, 1, i * 2 + 1, color);
      }
    }
  }

  measure(atlas: FontAtlas, rawText: string): number {
    const text = sanitizeChartText(rawText, atlas.glyphs);
    let w = 0;
    for (const ch of text) {
      const g = atlas.glyphs[ch] ?? atlas.glyphs[" "];
      if (g) w += g[2];
    }
    return w;
  }

  fitText(atlas: FontAtlas, rawText: string, maxWidth: number): string {
    const clean = sanitizeChartText(rawText, atlas.glyphs);
    if (this.measure(atlas, clean) <= maxWidth) {
      return clean;
    }
    const ellipsis = atlas.glyphs["…"] ? "…" : "...";
    let trimmed = clean;
    while (trimmed.length > 1 && this.measure(atlas, trimmed + ellipsis) > maxWidth) {
      trimmed = trimmed.slice(0, -1).trimEnd();
    }
    return trimmed + ellipsis;
  }

  drawText(
    atlas: FontAtlas,
    rawText: string,
    x: number,
    baselineY: number,
    color: RGBA,
    align: "left" | "center" | "right" = "left",
  ): number {
    const text = sanitizeChartText(rawText, atlas.glyphs);
    const totalW = this.measure(atlas, text);
    let cursorX = align === "center" ? Math.round(x - totalW / 2) : align === "right" ? Math.round(x - totalW) : Math.round(x);
    const by = Math.round(baselineY);

    for (const ch of text) {
      const g = atlas.glyphs[ch] ?? atlas.glyphs[" "];
      if (!g) continue;
      const [gw, gh, adv, ox, oy, offset] = g;
      if (gw > 0 && gh > 0) {
        const drawX = cursorX + ox;
        const drawY = by + oy;
        const totalPx = gw * gh;
        for (let i = 0; i < totalPx; i++) {
          const byte = atlas.pixels[offset + (i >> 1)] ?? 0;
          const nibble = (i & 1) === 0 ? (byte >> 4) & 0x0f : byte & 0x0f;
          if (nibble === 0) continue;
          const alpha = Math.round((nibble * 255 * color[3]) / (15 * 255));
          const px = drawX + (i % gw);
          const py = drawY + Math.floor(i / gw);
          this.blendPixel(px, py, color[0], color[1], color[2], alpha);
        }
      }
      cursorX += adv;
    }
    return totalW;
  }
}

function roundedCoverage(px: number, py: number, x: number, y: number, w: number, h: number, r: number): number {
  if (px < x || px > x + w || py < y || py > y + h) return 0;
  if (r <= 0) return 1;
  const cx = px < x + r ? x + r : px > x + w - r ? x + w - r : px;
  const cy = py < y + r ? y + r : py > y + h - r ? y + h - r : py;
  if (cx === px || cy === py) return 1;
  const dist = Math.hypot(px - cx, py - cy);
  if (dist <= r - 0.5) return 1;
  if (dist >= r + 0.5) return 0;
  return r + 0.5 - dist;
}

function niceTickStep(maxVal: number, maxTicks = 4): number {
  if (maxVal <= maxTicks) return 1;
  const raw = maxVal / maxTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 3, 5, 10]) {
    if (m * mag >= raw) return m * mag;
  }
  return Math.ceil(raw);
}

function allocateSegmentWidths(counts: [number, number, number], totalW: number): [number, number, number] {
  const sum = counts[0] + counts[1] + counts[2];
  if (sum <= 0 || totalW <= 0) return [0, 0, 0];
  const widths: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    if (counts[i]! > 0) {
      widths[i] = Math.max(4, Math.round((counts[i]! / sum) * totalW));
    }
  }
  const diff = totalW - (widths[0] + widths[1] + widths[2]);
  if (diff !== 0) {
    let largest = 0;
    for (let i = 1; i < 3; i++) {
      if (widths[i]! > widths[largest]!) largest = i;
    }
    widths[largest] = Math.max(4, widths[largest]! + diff);
  }
  return widths;
}

export async function renderStatsChartPng(houseName: string, stats: PeriodStats): Promise<Uint8Array> {
  const fonts = await loadChartFonts();
  const fTitle = fonts.title;
  const fBold = fonts.bold;
  const fReg = fonts.regular;
  const fSmall = fonts.small;

  const width = 880;
  const cardPad = 20;
  const cardX = cardPad;
  const cardY = cardPad;
  const cardW = width - cardPad * 2;
  const rows = Math.max(1, stats.members.length);
  const rowH = 58;
  const plotTop = 166;
  const plotBottom = plotTop + rows * rowH;
  const legendY = plotBottom + 44;
  const cardH = legendY + 34 - cardY;
  const height = cardY + cardH + cardPad;

  const canvas = new Canvas(width, height, C.bg);
  canvas.fillRoundedRect(cardX, cardY, cardW, cardH, 18, C.card);
  canvas.strokeRoundedRect(cardX, cardY, cardW, cardH, 18, C.border);

  const innerLeft = cardX + 28;
  const innerRight = cardX + cardW - 28;

  // ---- Intestazione e KPI ----
  const titleText = PERIOD_TITLES[stats.period];
  canvas.drawText(fTitle, titleText, innerLeft, 66, C.text);
  const subText = canvas.fitText(fReg, houseName || "Casa", 300);
  canvas.drawText(fReg, subText, innerLeft, 90, C.muted);

  const kpis: Array<{ text: string; bg: RGBA; fg: RGBA }> = [
    {
      text: stats.totalDone === 1 ? "1 fatta" : `${stats.totalDone} fatte`,
      bg: C.pillOkBg,
      fg: C.high,
    },
    {
      text: stats.onTimeRate !== null ? `${stats.onTimeRate}% in tempo` : "— in tempo",
      bg: C.pillNeutralBg,
      fg: C.text,
    },
    ...(stats.onHabitDone > 0
      ? [
          {
            text: stats.onHabitDone === 1 ? "1 in fascia" : `${stats.onHabitDone} in fascia`,
            bg: C.pillOkBg,
            fg: C.high,
          },
        ]
      : []),
    {
      text: stats.totalLate === 1 ? "1 ritardo" : `${stats.totalLate} ritardi`,
      bg: stats.totalLate > 0 ? C.pillLateBg : C.pillNeutralBg,
      fg: stats.totalLate > 0 ? C.late : C.muted,
    },
  ];
  let pillRight = innerRight;
  for (let i = kpis.length - 1; i >= 0; i--) {
    const kpi = kpis[i]!;
    const tw = canvas.measure(fBold, kpi.text);
    const pw = tw + 24;
    const px = pillRight - pw;
    canvas.fillRoundedRect(px, 50, pw, 34, 10, kpi.bg);
    canvas.drawText(fBold, kpi.text, px + 12, 73, kpi.fg);
    pillRight = px - 8;
  }

  canvas.fillRect(innerLeft, 108, innerRight - innerLeft, 1, C.divider);

  if (stats.members.length === 0) {
    canvas.drawText(fReg, "Nessun coinquilino registrato.", width / 2, plotTop + 34, C.muted, "center");
    return encodePng(canvas.width, canvas.height, canvas.data);
  }

  // ---- Coordinate grafico divergente (Ritardi <- 0 -> Fatte) ----
  const nameMaxW = 136;
  const leftEnd = 362;
  const zeroX = 364;
  const rightStart = 368;
  const leftBarMax = 114;
  const rightBarMax = 356;

  const maxLate = Math.max(3, ...stats.members.map((m) => m.lateCount));
  const maxDone = Math.max(4, ...stats.members.map((m) => m.done));

  // Intestazioni colonne con frecce vettoriali nitide
  const ritardiW = canvas.measure(fSmall, "Ritardi");
  canvas.drawText(fSmall, "Ritardi", leftEnd - 8, 138, C.late, "right");
  canvas.drawArrow(leftEnd - 8 - ritardiW - 15, 134, "left", C.late);
  canvas.drawText(fSmall, "0", zeroX + 1, 138, C.muted, "center");
  const fatteW = canvas.drawText(fSmall, "Fatte", rightStart + 8, 138, C.high, "left");
  canvas.drawArrow(rightStart + 8 + fatteW + 5, 134, "right", C.high);

  // Griglia verticale destra
  const rightStep = niceTickStep(maxDone, 4);
  let lastTick = 0;
  for (let tick = rightStep; tick <= maxDone; tick += rightStep) {
    const tx = rightStart + Math.round((tick / maxDone) * rightBarMax);
    canvas.fillRect(tx, plotTop, 1, plotBottom - plotTop, C.grid);
    canvas.drawText(fSmall, String(tick), tx, plotBottom + 20, C.muted, "center");
    lastTick = tick;
  }
  if (maxDone % rightStep !== 0) {
    const tx = rightStart + rightBarMax;
    canvas.fillRect(tx, plotTop, 1, plotBottom - plotTop, C.grid);
    if (maxDone - lastTick >= Math.max(1, rightStep * 0.45)) {
      canvas.drawText(fSmall, String(maxDone), tx, plotBottom + 20, C.muted, "center");
    }
  }

  // Griglia verticale sinistra (tacca maxLate)
  const leftTickX = leftEnd - leftBarMax;
  canvas.fillRect(leftTickX, plotTop, 1, plotBottom - plotTop, C.grid);
  canvas.drawText(fSmall, String(maxLate), leftTickX, plotBottom + 20, C.muted, "center");
  canvas.drawText(fSmall, "0", zeroX + 1, plotBottom + 20, C.muted, "center");

  // Linea tratteggiata della media
  if (stats.avgDone > 0) {
    const meanX = rightStart + Math.round((stats.avgDone / maxDone) * rightBarMax);
    canvas.drawDashedVLine(meanX, plotTop, plotBottom, 5, 4, C.meanLine, 2);
    const meanText = `media ${String(stats.avgDone).replace(".", ",")}`;
    const meanLabelX = Math.max(rightStart + 74, Math.min(innerRight - 36, meanX));
    canvas.drawText(fSmall, meanText, meanLabelX, 155, C.high, "center");
  }

  // Asse 0
  canvas.fillRect(zeroX, plotTop - 4, 2, plotBottom - plotTop + 8, C.axis);

  // ---- Righe coinquilini ----
  stats.members.forEach((member, idx) => {
    const rowTop = plotTop + idx * rowH;
    if (idx % 2 === 1) {
      canvas.fillRect(innerLeft, rowTop, innerRight - innerLeft, rowH, C.rowHover);
    }
    canvas.fillRect(innerLeft, rowTop + rowH - 1, innerRight - innerLeft, 1, C.grid);

    const name = canvas.fitText(fBold, member.displayName, nameMaxW);
    if (member.awayDays > 0 || member.doneOnHabit > 0) {
      canvas.drawText(fBold, name, innerLeft, rowTop + 26, C.text);
      if (member.awayDays > 0 && member.doneOnHabit > 0) {
        const awayW = canvas.drawText(fSmall, `fuori ${member.awayDays}g`, innerLeft, rowTop + 44, C.warn);
        canvas.drawText(fSmall, ` · ${member.doneOnHabit} in fascia`, innerLeft + awayW, rowTop + 44, C.high);
      } else if (member.awayDays > 0) {
        canvas.drawText(fSmall, `fuori ${member.awayDays}g`, innerLeft, rowTop + 44, C.warn);
      } else {
        canvas.drawText(fSmall, `${member.doneOnHabit} in fascia`, innerLeft, rowTop + 44, C.high);
      }
    } else {
      canvas.drawText(fBold, name, innerLeft, rowTop + 34, C.text);
    }

    const barY = rowTop + Math.floor((rowH - 22) / 2);
    const barH = 22;

    // Barra sinistra (ritardi)
    if (member.lateCount > 0) {
      const lw = Math.max(10, Math.round((member.lateCount / maxLate) * leftBarMax));
      canvas.fillRoundedRect(leftEnd - lw, barY, lw, barH, 6, C.late);
      canvas.drawText(fBold, String(member.lateCount), leftEnd - lw - 8, rowTop + 35, C.late, "right");
    }

    // Barra destra (fatte per gravita')
    let labelX = rightStart;
    if (member.done > 0) {
      const rw = Math.max(12, Math.round((member.done / maxDone) * rightBarMax));
      const [wHigh, wMed, wLow] = allocateSegmentWidths(
        [member.bySeverity.high, member.bySeverity.medium, member.bySeverity.low],
        rw,
      );
      canvas.fillSegmentedBar(rightStart, barY, rw, barH, 6, [
        { width: wHigh, color: C.high },
        { width: wMed, color: C.medium },
        { width: wLow, color: C.low },
      ]);
      labelX = rightStart + rw + 10;
    } else {
      canvas.fillRoundedRect(rightStart, barY, 6, barH, 3, C.stub);
      labelX = rightStart + 14;
    }

    const countW = canvas.drawText(fBold, String(member.done), labelX, rowTop + 35, member.done > 0 ? C.text : C.muted);
    if (member.delta !== null) {
      const deltaStr = member.delta > 0 ? `+${member.delta}` : member.delta < 0 ? String(member.delta) : "=";
      const deltaColor = member.delta > 0 ? C.high : member.delta < 0 ? C.late : C.muted;
      canvas.drawText(fSmall, deltaStr, labelX + countW + 8, rowTop + 34, deltaColor);
    }
  });

  // ---- Legenda inferiore ----
  const legendItems: Array<{ label: string; color: RGBA; dashed?: boolean }> = [
    { label: "Ritardi sui turni", color: C.late },
    { label: "Importanti", color: C.high },
    { label: "Medie", color: C.medium },
    { label: "Poco imp.", color: C.low },
    { label: "Media", color: C.meanLine, dashed: true },
  ];
  let lx = innerLeft;
  for (const item of legendItems) {
    if (item.dashed) {
      canvas.drawDashedVLine(lx + 4, legendY - 11, legendY + 1, 4, 2, item.color, 2);
      lx += 14;
    } else {
      canvas.fillRoundedRect(lx, legendY - 10, 11, 11, 3, item.color);
      lx += 17;
    }
    const lw = canvas.drawText(fSmall, item.label, lx, legendY, C.muted);
    lx += lw + 22;
  }

  return encodePng(canvas.width, canvas.height, canvas.data);
}

// ---- Encoder PNG puro TypeScript (Web Standard CompressionStream) ----

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, payload.length);
  out[4] = type.charCodeAt(0);
  out[5] = type.charCodeAt(1);
  out[6] = type.charCodeAt(2);
  out[7] = type.charCodeAt(3);
  out.set(payload, 8);
  view.setUint32(8 + payload.length, crc32(out.subarray(4, 8 + payload.length)));
  return out;
}

async function deflateZlib(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  await writer.write(new Uint8Array(raw));
  await writer.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

async function encodePng(width: number, height: number, rgba: Uint8Array): Promise<Uint8Array> {
  const stride = width * 4 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const dst = y * stride;
    raw[dst] = 0; // Filter type 0 (None)
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), dst + 1);
  }
  const compressed = await deflateZlib(raw);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width);
  ihdrView.setUint32(4, height);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", compressed), pngChunk("IEND", new Uint8Array(0))];
  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
