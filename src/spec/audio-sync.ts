import type { AudioAnchor, AudioOutSpec } from "./types.js";

/** Shared by Studio, validation and the encoder. Do not pass Node APIs into this module. */
export function audioConfig(spec: any, song?: any): AudioOutSpec | null {
  if (spec?.output?.includeAudio === false) return null;
  const selected = spec?.output?.audio ?? spec?.audio ?? song?.audio ?? spec?.song?.audio;
  return typeof selected === "string" ? { path: selected } : selected ?? null;
}

export function anchorError(anchors: unknown): string | null {
  if (anchors === undefined) return null;
  if (!Array.isArray(anchors)) return "anchors must be an array";
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i], prev = anchors[i - 1];
    if (!a || !Number.isFinite(a.videoSec) || !Number.isFinite(a.audioSec) || a.videoSec < 0 || a.audioSec < 0)
      return `anchors[${i}] must contain finite non-negative videoSec and audioSec`;
    if (prev && (a.videoSec <= prev.videoSec || a.audioSec <= prev.audioSec))
      return `anchors[${i}] must strictly increase in both videoSec and audioSec`;
    if (prev) {
      const speed = (a.audioSec - prev.audioSec) / (a.videoSec - prev.videoSec);
      if (!Number.isFinite(speed) || speed <= 0) return `anchors[${i}] has an invalid playback rate`;
    }
  }
  return null;
}

/** Return the source time and local derivative. A negative source time precedes playback.
 * The segments are half-open. Seeking exactly to an anchor uses the following rate. */
function mapping(videoSec: number, cfg?: Partial<AudioOutSpec> | null) {
  const t = videoSec - (cfg?.offsetSec ?? 0);
  const a: AudioAnchor[] = cfg?.anchors ?? [];
  if (!a.length) return { time: t, rate: 1 };
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (a[mid].videoSec <= t) lo = mid + 1;
    else hi = mid;
  }
  const from = a[Math.max(0, lo - 1)], to = a[lo];
  const rate = lo > 0 && to ? (to.audioSec - from.audioSec) / (to.videoSec - from.videoSec) : 1;
  return { time: from.audioSec + (t - from.videoSec) * rate, rate };
}

export function audioTimeAt(videoSec: number, cfg?: Partial<AudioOutSpec> | null): number {
  return mapping(videoSec, cfg).time;
}

export function audioRateAt(videoSec: number, cfg?: Partial<AudioOutSpec> | null): number {
  return mapping(videoSec, cfg).rate;
}
