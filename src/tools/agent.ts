import fs from "node:fs";
import path from "node:path";
import { KitError } from "../errors.js";
import { artifactOf, success } from "../result.js";
import { deepMerge, isPlainObject } from "../spec/merge.js";
import { resolveSpec } from "../spec/resolve.js";
import { validateSpecObject, formatIssues } from "../spec/validate.js";
import type { SongData, SpecInput } from "../spec/types.js";

export type SongSource = { song: SongData; songPath?: never } | { songPath: string; song?: never };
export type SpecSource = { spec: SpecInput; specPath?: string } | { specPath: string; spec?: never };
export type PatchArgs = SpecSource & { patch: SpecInput; out?: string };
export type RangeArgs = SongSource & (
  | { startSec: number; endSec: number; startBar?: never; endBar?: never }
  | { startBar: number; endBar: number; startSec?: never; endSec?: never }
) & { trackIds?: string[]; limit?: number; offset?: number };

export function summarize(song: SongData) {
  const counts = { tracks: song.tracks.length, notes: song.notes.length, bars: song.bars.length,
    sections: song.sections?.length ?? 0, lyrics: song.lyrics?.length ?? 0, durationSec: song.durationSec };
  const byTrack = new Map<string, { noteCount: number; minMidi: number; maxMidi: number; firstSec: number; lastSec: number }>();
  for (const n of song.notes) {
    const stats = byTrack.get(n.trackId) ?? { noteCount: 0, minMidi: n.midi, maxMidi: n.midi, firstSec: n.time, lastSec: n.time };
    stats.noteCount++;
    stats.minMidi = Math.min(stats.minMidi, n.midi);
    stats.maxMidi = Math.max(stats.maxMidi, n.midi);
    stats.firstSec = Math.min(stats.firstSec, n.time);
    stats.lastSec = Math.max(stats.lastSec, n.time + n.duration);
    byTrack.set(n.trackId, stats);
  }
  const meters = new Map<string, number>();
  for (const b of song.bars) {
    const key = `${b.beats}/${b.beatUnit}`;
    meters.set(key, (meters.get(key) ?? 0) + 1);
  }
  return {
    counts, durationSec: song.durationSec, meters: Object.fromEntries(meters),
    title: song.meta?.title, artist: song.meta?.artist, initialBpm: song.tempo?.initialBpm ?? song.bars[0]?.bpm,
    tracks: song.tracks.map(({ id, name, instrument, isDrum }) => ({
      id, name, instrument, isDrum, ...(byTrack.get(id) ?? { noteCount: 0 }),
    })),
    sections: (song.sections ?? []).slice(0, 64).map(({ label, startSec, endSec }) => ({ label, startSec, endSec })),
    sectionsTruncated: counts.sections > 64,
  };
}

function invalid(message: string): never {
  throw new KitError("VALIDATION_ERROR", message);
}

export function rangeOf(song: SongData, args: RangeArgs) {
  let startSec: number, endSec: number;
  if (args.startBar !== undefined) {
    if (args.startSec !== undefined || args.endSec !== undefined) invalid("Select either bars or seconds.");
    const first = song.bars[args.startBar - 1], last = song.bars[args.endBar - 1];
    if (!first || !last || args.endBar < args.startBar) invalid("Use inclusive bar numbers between 1 and " + song.bars.length);
    startSec = first.startSec;
    endSec = last.endSec;
  } else {
    if (args.endBar !== undefined) invalid("Select either bars or seconds.");
    startSec = args.startSec;
    endSec = args.endSec;
  }
  if (!(startSec < endSec)) invalid("startSec must be less than endSec.");
  const ids = new Set(args.trackIds ?? song.tracks.map((t) => t.id));
  const tracks = song.tracks.filter((t) => ids.has(t.id));
  if (tracks.length !== ids.size) invalid("Unknown track id. Check get_song_summary first.");
  const offset = args.offset ?? 0, limit = args.limit ?? 100;
  const notes: SongData["notes"] = [];
  let totalNotes = 0;
  // Half-open range. A held note arriving from the previous bar remains visible.
  for (const n of song.notes) {
    if (!ids.has(n.trackId) || n.time >= endSec || (n.time < startSec && n.time + n.duration <= startSec)) continue;
    if (totalNotes++ >= offset && notes.length < limit) notes.push(n);
  }
  const overlaps = (v: { startSec: number; endSec: number }) => v.startSec < endSec && v.endSec > startSec;
  const bars = song.bars.filter(overlaps), sections = (song.sections ?? []).filter(overlaps);
  const lines = song.lyrics ?? [];
  const lyrics = lines.filter((line, i) => overlaps({
    startSec: line.startSec, endSec: line.endSec ?? lines[i + 1]?.startSec ?? song.durationSec,
  }));
  const warnings: string[] = [];
  const bounded = <T>(items: T[], label: string) => {
    if (items.length > 128) warnings.push(`${label} limited to 128. Narrow the time range for more detail.`);
    return items.slice(0, 128);
  };
  return success({
    range: {
      startSec, endSec, trackIds: [...ids], notes, totalNotes, offset, limit,
      nextOffset: offset + notes.length < totalNotes ? offset + notes.length : null,
      bars: bounded(bars, "bars"), sections: bounded(sections, "sections"), lyrics: bounded(lyrics, "lyrics"),
    },
    metrics: { notes: notes.length, totalNotes, bars: bars.length, sections: sections.length, lyrics: lyrics.length },
    warnings,
  });
}

// Reject unsafe keys at every depth in both input trees, including objects nested in arrays.
function checkTree(value: unknown, depth = 0): void {
  if (depth > 96) invalid("Spec or patch exceeds maximum nesting depth.");
  if (value === null || typeof value !== "object") return;
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) invalid("Only plain JSON objects are supported.");
  for (const [key, child] of Object.entries(value)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") invalid("Forbidden key: " + key);
    checkTree(child, depth + 1);
  }
}

export function patched(raw: unknown, specPath: string | null, args: PatchArgs, cwd: string) {
  if (!isPlainObject(raw)) invalid("The source spec must be a JSON object.");
  checkTree(raw);
  checkTree(args.patch);
  const spec = deepMerge(raw, args.patch);
  const check = validateSpecObject(spec);
  if (!check.valid) throw new KitError("SPEC_INVALID", formatIssues(check.issues), { issues: check.issues });
  resolveSpec(spec); // Also check semantics after defaults (layout, profile, blocks).
  const artifacts = [];
  if (args.out !== undefined) {
    const out = path.resolve(cwd, args.out);
    if (path.extname(out).toLowerCase() !== ".json" || out === specPath) invalid("Use a new .json path for the patched spec.");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    // Exclusive creation also guards against symlinks, name aliases and concurrent writers.
    try {
      fs.writeFileSync(out, JSON.stringify(spec, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") invalid("Output exists. Pick a new path for the patched spec.");
      throw e;
    }
    artifacts.push(artifactOf(out, "json"));
  }
  return success({
    spec, valid: true, artifacts, issues: check.issues, metrics: { keys: Object.keys(args.patch).length },
    ...(artifacts[0]?.path?{specPath:artifacts[0].path,nextStep:{tool:"render_still",argumentsPartial:{specPath:artifacts[0].path},requires:["songPath (from parse_midi)","out (new PNG path)"],note:"Design validated. Render a preview still first."}}:{}),

    warnings: check.issues.filter(i => i.severity === "warning").map(i => i.path + ": " + i.message),
  });
}
