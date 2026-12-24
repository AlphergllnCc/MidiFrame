import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { getTimeline } from "../engine/timeline.js";
import { KitError } from "../errors.js";
import { renderStillTool } from "../render/index.js";
import { success, artifactOf } from "../result.js";
import type { ResolvedSpec, SongData } from "../spec/types.js";
import type { SpecSource } from "./agent.js";

export type ContactSheetArgs = SpecSource & {
  song?: SongData;
  songPath?: string;
  out: string;
  timesSec?: number[];
  columns?: number;
  tileWidth?: number;
  entry?: string;
};

// Numeric stamps stay readable without a system font, canvas or an extra browser render.
const DIGITS: Record<string, number[]> = {
  "0": [7,5,5,5,7], "1": [2,6,2,2,7], "2": [7,1,7,4,7], "3": [7,1,7,1,7], "4": [5,5,7,1,1],
  "5": [7,4,7,1,7], "6": [7,4,7,5,7], "7": [7,1,1,1,1], "8": [7,5,7,5,7], "9": [7,5,7,1,7],
  ":": [0,2,0,2,0], ".": [0,0,0,0,2], "F": [7,4,7,4,4],
};
function stamp(output: PNG, x: number, y: number, text: string) {
  for (const c of text) {
    DIGITS[c].forEach((mask, row) => {
      for (let col = 0; col < 3; col++) {
        if (!(mask & (4 >> col))) continue;
        for (let dy = 0; dy < 2; dy++) {
          const pos = ((y + row * 2 + dy) * output.width + x + col * 2) * 4;
          output.data.fill(32, pos, pos + 3);
          output.data.fill(32, pos + 4, pos + 7);
        }
      }
    });
    x += 8;
  }
}

function clock(sec: number) {
  const ms = Math.round(sec * 1000);
  const pad = (v: number, n = 2) => String(v).padStart(n, "0");
  return pad(Math.floor(ms / 60000)) + ":" + pad(Math.floor(ms / 1000) % 60) + "." + pad(ms % 1000, 3);
}

// Box-filter thumbnails so hairlines and thin note bars survive reduction.
function thumbnail(input: PNG, output: PNG, left: number, top: number, w: number, h: number) {
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * input.height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * input.height / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * input.width / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * input.width / w));
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const p = 4 * (j * input.width + i);
          r += input.data[p]; g += input.data[p + 1]; b += input.data[p + 2]; a += input.data[p + 3];
        }
      }
      const count = (x1 - x0) * (y1 - y0);
      const p = 4 * ((top + y) * output.width + left + x);
      output.data[p] = Math.round(r / count);
      output.data[p + 1] = Math.round(g / count);
      output.data[p + 2] = Math.round(b / count);
      output.data[p + 3] = Math.round(a / count);
    }
  }
}

type Prepared = { spec: ResolvedSpec; song: SongData; specPath: string | null; warnings: string[] };
export async function makeSheet(pre: Prepared, args: ContactSheetArgs, cwd: string) {
  const { spec, song, specPath } = pre;
  const out = path.resolve(cwd, args.out);
  if (path.extname(out).toLowerCase() !== ".png") throw new KitError("OUT_EXTENSION_UNSUPPORTED", "Use .png for a contact sheet.");
  if (spec.output.profile !== "preview" || spec.layout.width * spec.layout.height > 1920 * 1080) {
    throw new KitError("VALIDATION_ERROR", "Contact sheets require a preview spec up to 1920×1080.");
  }
  const timeline = getTimeline(spec, song);
  const { totalFrames, fps, coverFrames, contentFrames } = timeline;
  const frames = args.timesSec?.map(t => {
    if (t >= timeline.totalSeconds) throw new KitError("VALIDATION_ERROR", "timesSec must be inside the film timeline.");
    return Math.min(totalFrames - 1, Math.round(t * fps));
  }) ?? [...new Set([0, Math.floor(totalFrames / 3), Math.floor(totalFrames * 2 / 3), totalFrames - 1])];
  const columns = Math.min(args.columns ?? Math.ceil(Math.sqrt(frames.length)), frames.length);
  const rows = Math.ceil(frames.length / columns), gap = 16, caption = 28;
  const tileWidth = args.tileWidth ?? 480;
  const tileHeight = Math.max(1, Math.round(tileWidth * spec.layout.height / spec.layout.width));
  const width = gap + columns * (tileWidth + gap), height = gap + rows * (tileHeight + caption + gap);
  if (width * height > 16_000_000) throw new KitError("VALIDATION_ERROR", "Sheet too large. Reduce tileWidth or sample count.");
  const sheet = new PNG({ width, height });
  sheet.data.fill(255);
  const samples = [];
  const warnings = new Set(pre.warnings);
  const root = path.resolve(cwd, "out", "tmp");
  fs.mkdirSync(root, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(root, "sheet-"));
  try {
    for (const [i, frame] of frames.entries()) {
      const file = path.join(tmp, "still.png");
      const result = await renderStillTool({ cwd, spec, specPath, song, frame, out: file, entry: args.entry });
      if (!result.ok) return result;
      result.warnings.forEach(w => warnings.add(w));
      const left = gap + (i % columns) * (tileWidth + gap);
      const top = gap + Math.floor(i / columns) * (tileHeight + caption + gap);
      const atSec = frame / fps, label = clock(atSec), tag = "F" + frame;
      const phase = frame < coverFrames ? "cover" : frame < coverFrames + contentFrames ? "content" : "end";
      const png = PNG.sync.read(fs.readFileSync(file));
      thumbnail(png, sheet, left, top, tileWidth, tileHeight);
      stamp(sheet, left, top + tileHeight + 10, label);
      stamp(sheet, left + tileWidth - 8 * tag.length, top + tileHeight + 10, tag);
      samples.push({ frame, atSec, label, phase, left, top, width: tileWidth, height: tileHeight });
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, PNG.sync.write(sheet));
    return success({ samples, warnings: [...warnings], artifacts: [artifactOf(out, "png", { width, height, role: "contact_sheet" })],
      metrics: { width, height, tileWidth, tileHeight, rows, columns, frames: samples.length, fps, profile: "preview" } });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
