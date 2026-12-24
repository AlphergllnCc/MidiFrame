import type { ChordCue, NoteData, ResolvedSpec, ShotCue, TrackData, VideoEffects } from "../spec/types.js";
import { blockActive } from "../spec/defaults.js";
import { activeNarrationCue } from "./blocks/NarrationBlock.js";
import { clamp, clamp01, lerp, seededRandom } from "./motion.js";
import { rollPageGeometry, type PageTransition } from "./timeline.js";

function active<T extends ShotCue | ChordCue>(entries: T[] | undefined, t: number): T | undefined {
  return entries?.find(e => t >= e.startSec - 1e-6 && t < e.endSec - 1e-6);
}

/** Editorial cues are global. No generated annotations, fuzzy matching or inferred chords. */
export function effectsAt(spec: ResolvedSpec, tracks: TrackData[], timeSec: number) {
  const effects = spec.effects ?? {};
  const focus = effects.focus;
  const shot = active(effects.shots, timeSec);
  const chord = active(effects.chords, timeSec);
  const cue = focus?.followNarration && blockActive(spec, "narration") ? activeNarrationCue(spec, timeSec) : undefined;
  let ids = focus?.trackIds;
  if (cue) {
    const text = cue.text.toLowerCase();
    const mentions = cue.focusTracks ?? tracks.filter(t => t.name.trim() && text.includes(t.name.toLowerCase())).map(t => t.id);
    if (mentions.length || cue.focusTracks) ids = mentions;
  }
  const focused = new Set(tracks.filter(t => ids?.includes(t.id)).map(t => t.id));
  return { shot, chord, focused, dim: clamp01(focus?.dim ?? 0.32), zoom: clamp(shot?.zoom ?? 1, 1, 8) };
}

/** Keep the same origin for notes, grid, particles and playhead. Interpolate scale,
 * never whole-page opacity, across meter changes and short final pages. */
export function rollViewport(spec: ResolvedSpec, page: PageTransition, t: number, zoom = 1) {
  if (!page.current) return null;
  const geom = rollPageGeometry(spec, page.current);
  const prev = page.previous && page.progress < 1 ? rollPageGeometry(spec, page.previous) : geom;
  const pxPerSec = zoom * lerp(prev.pxPerSec, geom.pxPerSec, page.progress);
  const localX = clamp(spec.rules.playheadX, 0, geom.noteWidth);
  const playhead = geom.noteLeft + localX;
  const t0 = t - localX / pxPerSec;
  const t1 = t0 + geom.noteWidth / pxPerSec;
  const xOf = (time: number) => playhead + (time - t) * pxPerSec;
  return { geom, pxPerSec, playhead, t0, t1, xOf };
}

/** Coincident onsets on distinct tracks. Only past onsets may trigger a pulse.
 * matchPitch restricts the group to a shared MIDI number. */
export function unisonAt(notes: NoteData[], t: number, rule: VideoEffects["unison"]) {
  const pulse = new Map<string, number>();
  if (!rule?.enabled) return pulse;
  const tolerance = rule.windowSec ?? 0.04;
  const life = 0.22;
  const hits = notes.filter(n => n.time >= t - life - tolerance && n.time <= t + 1e-6)
    .sort((a, b) => a.time - b.time);
  const groups = new Map<number, Map<string, number>>();
  for (const n of hits) {
    const key = rule.matchPitch ? n.midi : -1;
    const group = groups.get(key) ?? new Map<string, number>();
    groups.set(key, group);
    for (const [id, start] of group) if (start < n.time - tolerance - 1e-6) group.delete(id);
    group.set(n.trackId, n.time);
    if (group.size >= (rule.minTracks ?? 2) && n.time > t - life) {
      const brightness = clamp01(1 - (t - n.time) / life);
      for (const id of group.keys()) pulse.set(id, brightness);
    }
  }
  return pulse;
}

export const burstLifetime = 0.32;
export function noteBrightness(n: NoteData): number {
  return lerp(0.55, 1.18, clamp01(n.velocity));
}

/** Seed each onset by score data so scrubbing, parallel renders and resumed exports agree. */
export function hitParticles(n: NoteData, t: number, seed: number) {
  const age = (t - n.time) / burstLifetime;
  if (age < 0 || age >= 1 || n.velocity <= 0) return [];
  let key = (seed | 0) ^ Math.round(n.time * 1000) ^ (n.midi << 10);
  for (const ch of n.trackId) key = Math.imul(key ^ ch.charCodeAt(0), 16777619);
  const rng = seededRandom(key);
  const v = clamp01(n.velocity);
  return Array.from({ length: 1 + Math.round(6 * v) }, () => ({
    x: -age * (18 + 65 * rng()) * (0.45 + v),
    y: age * (rng() - 0.5) * 48 + 8 * age * age,
    width: (1 + 3 * rng()) * (0.7 + v),
    opacity: (1 - age) * (0.45 + v * 0.55),
  }));
}
