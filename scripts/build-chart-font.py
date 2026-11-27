#!/usr/bin/env python3
"""
Genera src/services/chart-font.ts con un atlante 4-bit alpha pre-renderizzato di Helvetica Neue
per il grafico PNG su Cloudflare Workers (zero dipendenze esterne / zero WASM).
"""
import base64
import json
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FONT_PATH = "/System/Library/Fonts/HelveticaNeue.ttc"
CHARS = (
    "".join(chr(c) for c in range(0x20, 0x7F))
    + "àèéìòùÀÈÉÌÒÙáíóúÁÍÓÚ·—–←→°€±×…’‘“”"
)
# Deduplica mantenendo l'ordine
CHARS = "".join(dict.fromkeys(CHARS))

FACES = [
    ("title", 1, 26),    # Bold
    ("bold", 1, 17),     # Bold
    ("regular", 0, 15),  # Regular
    ("small", 0, 12),    # Regular
]


def bake_face(index: int, size: int):
    font = ImageFont.truetype(FONT_PATH, size, index=index)
    ascent, descent = font.getmetrics()
    glyphs: dict[str, list[int]] = {}
    packed = bytearray()

    for ch in CHARS:
        bbox = font.getbbox(ch, anchor="ls")
        adv = int(round(font.getlength(ch)))
        if bbox is None or ch == " ":
            glyphs[ch] = [0, 0, adv, 0, 0, 0]
            continue

        left, top, right, bottom = bbox
        w = max(0, right - left)
        h = max(0, bottom - top)
        if w == 0 or h == 0:
            glyphs[ch] = [0, 0, adv, 0, 0, 0]
            continue

        img = Image.new("L", (w, h), 0)
        draw = ImageDraw.Draw(img)
        # Disegna rispetto alla baseline: (0 - left, 0 - top)
        draw.text((-left, -top), ch, fill=255, font=font, anchor="ls")
        pixels = img.tobytes()

        offset = len(packed)
        # Impacchetta 2 pixel alpha (4-bit ciascuno) per byte
        for i in range(0, len(pixels), 2):
            hi = (pixels[i] + 8) >> 4
            if hi > 15:
                hi = 15
            lo = ((pixels[i + 1] + 8) >> 4) if i + 1 < len(pixels) else 0
            if lo > 15:
                lo = 15
            packed.append((hi << 4) | lo)

        # ox = left, oy = top (offset rispetto alla baseline y)
        glyphs[ch] = [w, h, adv, left, top, offset]

    compressed = zlib.compress(bytes(packed), 9)
    return {
        "size": size,
        "ascent": ascent,
        "descent": descent,
        "data": base64.b64encode(compressed).decode("ascii"),
        "glyphs": glyphs,
    }


def main():
    faces = {name: bake_face(index, size) for name, index, size in FACES}
    out_path = Path(__file__).resolve().parent.parent / "src" / "services" / "chart-font.ts"
    lines = [
        "// Generato da scripts/build-chart-font.py — non modificare a mano.",
        "export type FontFaceName = \"title\" | \"bold\" | \"regular\" | \"small\";",
        "",
        "/** Tupla per glifo: [width, height, advance, offsetX, offsetYFromBaseline, nibbleByteOffset]. */",
        "export type GlyphMetrics = readonly [number, number, number, number, number, number];",
        "",
        "export type FontAtlas = {",
        "  size: number;",
        "  ascent: number;",
        "  descent: number;",
        "  pixels: Uint8Array;",
        "  glyphs: Record<string, GlyphMetrics>;",
        "};",
        "",
        "type RawFace = {",
        "  size: number;",
        "  ascent: number;",
        "  descent: number;",
        "  data: string;",
        "  glyphs: Record<string, GlyphMetrics>;",
        "};",
        "",
        f"const RAW_FACES: Record<FontFaceName, RawFace> = {json.dumps(faces, ensure_ascii=False)};",
        "",
        "let cachedFonts: Promise<Record<FontFaceName, FontAtlas>> | null = null;",
        "",
        "async function inflateBase64(b64: string): Promise<Uint8Array> {",
        "  const bin = atob(b64);",
        "  const bytes = new Uint8Array(bin.length);",
        "  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);",
        "  const stream = new DecompressionStream(\"deflate\");",
        "  const writer = stream.writable.getWriter();",
        "  await writer.write(bytes);",
        "  await writer.close();",
        "  return new Uint8Array(await new Response(stream.readable).arrayBuffer());",
        "}",
        "",
        "export function loadChartFonts(): Promise<Record<FontFaceName, FontAtlas>> {",
        "  if (!cachedFonts) {",
        "    cachedFonts = (async () => {",
        "      const entries = await Promise.all(",
        "        (Object.keys(RAW_FACES) as FontFaceName[]).map(async (name) => {",
        "          const raw = RAW_FACES[name];",
        "          const pixels = await inflateBase64(raw.data);",
        "          return [name, { size: raw.size, ascent: raw.ascent, descent: raw.descent, pixels, glyphs: raw.glyphs }] as const;",
        "        }),",
        "      );",
        "      return Object.fromEntries(entries) as Record<FontFaceName, FontAtlas>;",
        "    })();",
        "  }",
        "  return cachedFonts;",
        "}",
        "",
        "const FALLBACK_GLYPH_MAP: Record<string, string> = {",
        "  \"â\": \"a\", \"ä\": \"a\", \"ã\": \"a\", \"å\": \"a\", \"Â\": \"A\", \"Ä\": \"A\",",
        "  \"ê\": \"e\", \"ë\": \"e\", \"Ê\": \"E\", \"Ë\": \"E\",",
        "  \"î\": \"i\", \"ï\": \"i\", \"Î\": \"I\", \"Ï\": \"I\",",
        "  \"ô\": \"o\", \"ö\": \"o\", \"õ\": \"o\", \"Ô\": \"O\", \"Ö\": \"O\",",
        "  \"û\": \"u\", \"ü\": \"u\", \"Û\": \"U\", \"Ü\": \"U\",",
        "  \"ç\": \"c\", \"Ç\": \"C\", \"ñ\": \"n\", \"Ñ\": \"N\",",
        "};",
        "",
        "/** Mantiene solo caratteri presenti nell'atlante, sostituendo accenti non coperti e rimuovendo emoji. */",
        "export function sanitizeChartText(text: string, glyphs: Record<string, GlyphMetrics>): string {",
        "  let out = \"\";",
        "  for (const ch of text) {",
        "    if (glyphs[ch]) {",
        "      out += ch;",
        "    } else if (FALLBACK_GLYPH_MAP[ch] && glyphs[FALLBACK_GLYPH_MAP[ch]]) {",
        "      out += FALLBACK_GLYPH_MAP[ch];",
        "    }",
        "  }",
        "  return out.replace(/\\s{2,}/g, \" \").trim();",
        "}",
        "",
    ]
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
