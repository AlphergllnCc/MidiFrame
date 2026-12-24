import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import midiPkg from "@tonejs/midi";
import { KitError, errorMessage } from "../errors.js";
import type { AudioOutSpec, BarData, LyricLine, NoteData, SectionData, SongData, TrackData } from "../spec/types.js";
import { midiToName } from "./gm.js";
import { SPEC_VERSION } from "../version.js";
import { anchorError } from "../spec/audio-sync.js";

const MidiCtor: new (data: Uint8Array | ArrayBuffer) => any = (midiPkg as any).Midi ?? (midiPkg as any).default?.Midi ?? (midiPkg as any);

export interface ParseMidiInput {
  midi?: string;
  midiBase64?: string;
  meta?: string | Record<string, any>;
  out?: string;
  cwd?: string;
}

export interface ParseMidiOutput {
  song: SongData;
  midi: Record<string, any>;
  warnings: string[];
  logs: string[];
  artifacts: Array<Record<string, any>>;
}

const round = (n: number, digits = 4): number => {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
};
const roundBpm = (n: number): number => Math.round(n * 1000) / 1000;

function slugify(input: string, fallback: string): string {
  const s = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || fallback;
}

function normalizeAudio(input: any): AudioOutSpec | null {
  if (input == null) return null;
  if (typeof input === "string") return { path: input, offsetSec: 0, gainDb: 0 };
  if (typeof input === "object" && typeof input.path === "string" && input.path.length > 0) {
    const error = anchorError(input.anchors);
    if (error || !Number.isFinite(input.offsetSec ?? 0)) throw new KitError("META_INVALID", error ?? "Invalid audio offset.");
    const out: AudioOutSpec = {
      path: input.path,
      offsetSec: input.offsetSec ?? 0,
      ...(input.anchors ? { anchors: input.anchors } : {}),
      gainDb: typeof input.gainDb === "number" ? input.gainDb : 0,
    };
    if (typeof input.bitrate === "string") out.bitrate = input.bitrate;
    if (typeof input.loop === "boolean") out.loop = input.loop;
    return out;
  }
  return null;
}

function normalizeMetaInput(meta: string | Record<string, any> | undefined, cwd: string): Record<string, any> | null {
  if (meta == null) return null;
  if (typeof meta === "string") {
    const p = isAbsolute(meta) ? meta : resolve(cwd, meta);
    if (!existsSync(p)) throw new KitError("META_NOT_FOUND", `meta file not found: ${p}`);
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch (err) {
      throw new KitError("META_INVALID", `meta file is not valid JSON (${p}): ${errorMessage(err)}`);
    }
  }
  if (typeof meta === "object" && !Array.isArray(meta)) return meta;
  throw new KitError("META_INVALID", "meta must be a file path or a JSON object");
}

export function parseMidi(input: ParseMidiInput): ParseMidiOutput {
  const cwd = input.cwd ?? process.cwd();
  const warnings: string[] = [];
  const logs: string[] = [];
  const artifacts: Array<Record<string, any>> = [];
  let bytes: Buffer;
  let midiPath: string | null = null;
  if (input.midi) {
    midiPath = isAbsolute(input.midi) ? input.midi : resolve(cwd, input.midi);
    if (!existsSync(midiPath)) throw new KitError("MIDI_NOT_FOUND", `MIDI file not found: ${midiPath}`);
    bytes = readFileSync(midiPath);
  } else if (input.midiBase64) {
    try {
      bytes = Buffer.from(input.midiBase64, "base64");
    } catch (err) {
      throw new KitError("MIDI_PARSE_ERROR", `midiBase64 is not valid base64: ${errorMessage(err)}`);
    }
  } else {
    throw new KitError("MIDI_NOT_FOUND", "parse_midi needs either midi (path) or midiBase64");
  }
  if (bytes.length < 14 || bytes.subarray(0, 4).toString("ascii") !== "MThd") {
    throw new KitError("MIDI_PARSE_ERROR", "Input is not a Standard MIDI File (missing MThd header)");
  }

  let midi: any;
  try {
    midi = new MidiCtor(new Uint8Array(bytes));
  } catch (err) {
    throw new KitError("MIDI_PARSE_ERROR", `@tonejs/midi could not parse this file: ${errorMessage(err)}`);
  }

  const ppq: number = midi.header.ppq || 480;
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  // ---- tempo map (normalized so tick 0 always has a tempo) ----
  const rawTempos: Array<{ ticks: number; bpm: number }> = (midi.header.tempos ?? [])
    .filter((t: any) => typeof t.bpm === "number" && t.bpm > 0 && typeof t.ticks === "number")
    .map((t: any) => ({ ticks: Math.max(0, Math.round(t.ticks)), bpm: t.bpm }))
    .sort((a: any, b: any) => a.ticks - b.ticks);
  const tempos: Array<{ ticks: number; bpm: number }> = [];
  if (rawTempos.length === 0) {
    tempos.push({ ticks: 0, bpm: 120 });
    warnings.push("MIDI has no set_tempo event; assuming 120 BPM.");
  } else {
    if (rawTempos[0].ticks > 0) {
      tempos.push({ ticks: 0, bpm: 120 });
      warnings.push("First set_tempo is after tick 0; assuming 120 BPM before it.");
    }
    for (const t of rawTempos) {
      const prev = tempos[tempos.length - 1];
      if (prev && prev.ticks === t.ticks) tempos[tempos.length - 1] = { ...t };
      else tempos.push({ ...t });
    }
  }
  const tempoTimes: number[] = [];
  {
    let elapsed = 0;
    for (let i = 0; i < tempos.length; i++) {
      if (i > 0) elapsed += ((tempos[i].ticks - tempos[i - 1].ticks) / ppq) * (60 / tempos[i - 1].bpm);
      tempoTimes.push(elapsed);
    }
  }
  const tempoIndexAt = (tick: number): number => {
    let idx = 0;
    for (let i = 0; i < tempos.length; i++) {
      if (tempos[i].ticks <= tick) idx = i;
      else break;
    }
    return idx;
  };
  const tickToSec = (tick: number): number => {
    const i = tempoIndexAt(tick);
    return tempoTimes[i] + ((tick - tempos[i].ticks) / ppq) * (60 / tempos[i].bpm);
  };
  const bpmAtTick = (tick: number): number => tempos[tempoIndexAt(tick)].bpm;

  // ---- time-signature map ----
  const rawTs: Array<{ ticks: number; numerator: number; denominator: number }> = (midi.header.timeSignatures ?? [])
    .filter((t: any) => Array.isArray(t.timeSignature) && t.timeSignature.length >= 2 && t.timeSignature[0] > 0 && t.timeSignature[1] > 0)
    .map((t: any) => ({ ticks: Math.max(0, Math.round(t.ticks)), numerator: t.timeSignature[0], denominator: t.timeSignature[1] }))
    .sort((a: any, b: any) => a.ticks - b.ticks);
  const timeSignatures: Array<{ ticks: number; numerator: number; denominator: number }> = [];
  if (rawTs.length === 0) {
    timeSignatures.push({ ticks: 0, numerator: 4, denominator: 4 });
    warnings.push("MIDI has no time_signature event; assuming 4/4.");
  } else {
    if (rawTs[0].ticks > 0) {
      timeSignatures.push({ ticks: 0, numerator: 4, denominator: 4 });
      warnings.push("First time_signature is after tick 0; assuming 4/4 before it.");
    }
    for (const t of rawTs) {
      const prev = timeSignatures[timeSignatures.length - 1];
      if (prev && prev.ticks === t.ticks) timeSignatures[timeSignatures.length - 1] = { ...t };
      else timeSignatures.push({ ...t });
    }
  }
  const tsIndexAt = (tick: number): number => {
    let idx = 0;
    for (let i = 0; i < timeSignatures.length; i++) {
      if (timeSignatures[i].ticks <= tick) idx = i;
      else break;
    }
    return idx;
  };

  // ---- notes and tracks ----
  const tracks: TrackData[] = [];
  const notes: NoteData[] = [];
  const usedIds = new Set<string>();
  let rawTrackCount = 0;
  for (let ti = 0; ti < midi.tracks.length; ti++) {
    const t = midi.tracks[ti];
    rawTrackCount++;
    const rawNotes: any[] = t.notes ?? [];
    if (rawNotes.length === 0) continue;
    const name: string = (t.name ?? "").toString().trim();
    let id = slugify(name, `track-${tracks.length + 1}`);
    let suffix = 2;
    while (usedIds.has(id)) id = `${slugify(name, `track-${tracks.length + 1}`)}-${suffix++}`;
    usedIds.add(id);
    const isDrum = Number(t.channel) === 9 || Boolean(t.instrument?.percussion);
    const track: TrackData = {
      id,
      name: name || `Track ${tracks.length + 1}`,
      index: ti,
      channel: Number.isFinite(Number(t.channel)) ? Number(t.channel) : 0,
      isDrum,
      instrument: t.instrument?.name ? String(t.instrument.name) : null,
      noteCount: rawNotes.length,
    };
    tracks.push(track);
    for (const n of rawNotes) {
      // Use the same normalized tempo map as bars, including an implicit 120 BPM lead-in.
      const tick = Math.max(0, Number(n.ticks) || 0);
      const time = tickToSec(tick);
      const duration = tickToSec(tick + Math.max(0, Number(n.durationTicks) || 0)) - time;
      const midiNum = Math.max(0, Math.min(127, Math.round(Number(n.midi) || 0)));
      notes.push({
        trackId: id,
        midi: midiNum,
        time: round(time),
        duration: round(duration),
        velocity: round(Math.max(0, Math.min(1, Number(n.velocity) || 0)), 3),
        name: midiToName(midiNum),
      });
    }
  }
  notes.sort((a, b) => a.time - b.time || b.midi - a.midi || a.trackId.localeCompare(b.trackId));
  if (notes.length === 0) warnings.push("MIDI contains no note events; SongData has no tracks or bars.");

  const maxTick = (() => {
    let m = 0;
    for (let ti = 0; ti < midi.tracks.length; ti++) {
      for (const n of midi.tracks[ti].notes ?? []) {
        const end = Math.max(0, Number(n.ticks) || 0) + Math.max(0, Number(n.durationTicks) || 0);
        if (end > m) m = end;
      }
    }
    return m;
  })();

  // ---- bars: real time signatures (never a single fixed grid for the whole song) ----
  const bars: BarData[] = [];
  {
    let tick = 0;
    let guard = 0;
    while (tick < maxTick - 1e-6 && guard++ < 20000) {
      const ts = timeSignatures[tsIndexAt(tick)];
      const barTicks = ts.numerator * ppq * (4 / ts.denominator);
      if (!(barTicks > 0)) break;
      let endTick = tick + barTicks;
      const nextTs = timeSignatures.find((x) => x.ticks > tick);
      if (nextTs && nextTs.ticks < endTick) endTick = nextTs.ticks;
      if (endTick <= tick) break;
      const beatTicks = barTicks / ts.numerator;
      const beatStartsSec: number[] = [];
      for (let b = 0; b < ts.numerator; b++) {
        const bt = tick + b * beatTicks;
        if (bt < endTick - 1e-6) beatStartsSec.push(round(tickToSec(bt)));
      }
      bars.push({
        index: bars.length,
        startSec: round(tickToSec(tick)),
        endSec: round(tickToSec(endTick)),
        beats: ts.numerator,
        beatUnit: ts.denominator,
        bpm: roundBpm(bpmAtTick(tick)),
        beatStartsSec,
      });
      tick = endTick;
    }
  }
  // Round the musical duration up to the end of the final bar so the last bar
  // is shown in full even if its last note ends a few ticks early.
  const durationSec = round(Math.max(maxTick > 0 ? tickToSec(maxTick) : 0, bars.length ? bars[bars.length - 1].endSec : 0));
  // Keep only notes inside the computed duration.
  const keptNotes = notes.filter((n) => n.time < durationSec + 1e-6 || notes.length === 1);
  if (keptNotes.length !== notes.length) notes.length = 0, notes.push(...keptNotes);

  // ---- MIDI markers (Tone.js exposes markers/text from the first track in header.meta) ----
  const rawMarkers: Array<{ ticks: number; text: string }> = (midi.header.meta ?? [])
    .filter((m: any) => m && m.type === "marker" && typeof m.text === "string" && m.text.trim().length > 0)
    .map((m: any) => ({ ticks: Math.max(0, Math.round(m.ticks)), text: m.text.trim() }))
    .sort((a: any, b: any) => a.ticks - b.ticks);
  const markers = rawMarkers.map((m) => ({ text: m.text, ticks: m.ticks, timeSec: round(tickToSec(m.ticks)) }));

  // ---- optional meta.json ----
  const metaInput = normalizeMetaInput(input.meta, cwd);
  const meta: Record<string, any> = {};
  if (metaInput) {
    for (const k of ["title", "artist", "album", "offsetSec"]) if (metaInput[k] !== undefined) meta[k] = metaInput[k];
    if (metaInput.audio !== undefined) meta.audio = normalizeAudio(metaInput.audio);
    logs.push(`meta applied: ${Object.keys(metaInput).join(", ") || "(empty)"}`);
  }
  const audio: AudioOutSpec | null = meta.audio ?? null;

  // ---- sections: meta.sections wins; otherwise derive from real MIDI markers; never invent ----
  const sections: SectionData[] = [];
  if (Array.isArray(metaInput?.sections)) {
    for (const s of metaInput.sections) {
      if (!s || typeof s !== "object") continue;
      let startBar = typeof s.startBar === "number" ? Math.trunc(s.startBar) : undefined;
      let endBar = typeof s.endBar === "number" ? Math.trunc(s.endBar) : undefined;
      let startSec = typeof s.startSec === "number" ? s.startSec : undefined;
      let endSec = typeof s.endSec === "number" ? s.endSec : undefined;
      if (startBar === undefined && startSec !== undefined && bars.length) {
        startBar = bars.findIndex((b) => startSec! >= b.startSec && startSec! < b.endSec);
        if (startBar < 0) startBar = bars.length - 1;
      }
      if (endBar === undefined && endSec !== undefined && bars.length) {
        endBar = bars.findIndex((b) => endSec! > b.startSec && endSec! <= b.endSec + 1e-6);
        if (endBar < 0) endBar = bars.length - 1;
      }
      if (startBar === undefined && endBar !== undefined) startBar = endBar;
      if (endBar === undefined && startBar !== undefined) endBar = startBar;
      if (startBar === undefined || endBar === undefined || !bars.length) continue;
      startBar = Math.max(0, Math.min(bars.length - 1, startBar));
      endBar = Math.max(startBar, Math.min(bars.length - 1, endBar));
      const label = typeof s.label === "string" && s.label.trim() ? s.label.trim() : `Section ${sections.length + 1}`;
      sections.push({
        label,
        startBar,
        endBar,
        startSec: startSec !== undefined ? round(startSec) : bars[startBar].startSec,
        endSec: endSec !== undefined ? round(endSec) : bars[endBar].endSec,
        source: "meta",
      });
    }
    sections.sort((a, b) => a.startSec - b.startSec);
  } else if (rawMarkers.length > 0 && bars.length > 0) {
    const byBar = new Map<number, string>();
    for (const m of rawMarkers) {
      const time = tickToSec(m.ticks);
      if (time >= durationSec + 1e-6) {
        warnings.push(`MIDI marker "${m.text}" at ${round(time)}s is after the last note and was ignored.`);
        continue;
      }
      const idx = bars.findIndex((b) => time >= b.startSec - 1e-6 && time < b.endSec - 1e-6);
      if (idx >= 0) byBar.set(idx, m.text);
    }
    const entries = [...byBar.entries()].sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < entries.length; i++) {
      const [startBar, label] = entries[i];
      const endBar = i + 1 < entries.length ? entries[i + 1][0] - 1 : bars.length - 1;
      if (endBar < startBar) continue;
      sections.push({
        label,
        startBar,
        endBar,
        startSec: bars[startBar].startSec,
        endSec: bars[endBar].endSec,
        source: "midi-marker",
      });
    }
  }

  // ---- lyrics (from meta only; never invented) ----
  const lyrics: LyricLine[] = [];
  if (Array.isArray(metaInput?.lyrics)) {
    for (const l of metaInput.lyrics) {
      if (!l || typeof l !== "object") continue;
      const start = typeof l.startSec === "number" ? l.startSec : typeof l.time === "number" ? l.time : undefined;
      if (start === undefined || typeof l.text !== "string") continue;
      const end = typeof l.endSec === "number" ? l.endSec : typeof l.duration === "number" ? start + l.duration : null;
      lyrics.push({
        startSec: round(start),
        endSec: end === null ? null : round(end),
        text: l.text,
        translation: typeof l.translation === "string" ? l.translation : null,
      });
    }
    lyrics.sort((a, b) => a.startSec - b.startSec);
  }

  const title = typeof metaInput?.title === "string" ? metaInput.title : meta.title;
  const artist = typeof metaInput?.artist === "string" ? metaInput.artist : undefined;
  const album = typeof metaInput?.album === "string" ? metaInput.album : undefined;
  if (metaInput && title !== undefined) meta.title = title;
  if (artist !== undefined) meta.artist = artist;
  if (album !== undefined) meta.album = album;

  const song: SongData = {
    schemaVersion: SPEC_VERSION,
    durationSec,
    tracks,
    notes,
    bars,
    sections,
    lyrics,
    audio,
    meta,
    tempo: { initialBpm: roundBpm(tempos[0].bpm), changes: tempos.map((t, i) => ({ tick: t.ticks, timeSec: round(tempoTimes[i]), bpm: roundBpm(t.bpm) })) },
    source: {
      format: "midi",
      ppq,
      rawTrackCount,
      keptTrackCount: tracks.length,
      noteCount: notes.length,
      markerCount: rawMarkers.length,
      metaApplied: Boolean(metaInput),
    },
  };

  if (input.out) {
    const outAbs = isAbsolute(input.out) ? input.out : resolve(cwd, input.out);
    mkdirSync(dirname(outAbs), { recursive: true });
    const text = JSON.stringify(song, null, 2) + "\n";
    writeFileSync(outAbs, text, "utf8");
    artifacts.push({ kind: "json", path: outAbs, bytes: Buffer.byteLength(text, "utf8"), sha256: createHash("sha256").update(text).digest("hex") });
  }

  const midiInfo = {
    path: midiPath,
    bytes: bytes.length,
    sha256,
    ppq,
    rawTrackCount,
    keptTrackCount: tracks.length,
    noteCount: notes.length,
    barCount: bars.length,
    sectionCount: sections.length,
    lyricCount: lyrics.length,
    markerCount: rawMarkers.length,
    tempos: tempos.map((t) => ({ ticks: t.ticks, bpm: roundBpm(t.bpm) })),
    timeSignatures: timeSignatures.map((t) => ({ ticks: t.ticks, numerator: t.numerator, denominator: t.denominator })),
    markers,
  };
  return { song, midi: midiInfo, warnings, logs, artifacts };
}
