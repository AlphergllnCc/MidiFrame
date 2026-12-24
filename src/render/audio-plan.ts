import type { AudioOutSpec } from "../spec/types.js";
import { anchorError, audioTimeAt } from "../spec/audio-sync.js";
import { KitError } from "../errors.js";

const SR = 48000;
const sample = (seconds: number) => Math.round(seconds * SR);

/** Absolute source samples and exact output sample count for one constant-rate stretch. */
export interface AudioSegment {
  start: number;
  end: number;
  length: number;
  rate: number;
}

export function planAudio(cfg: AudioOutSpec, startSec: number, durationSec: number) {
  const error = anchorError(cfg.anchors);
  const offset = cfg.offsetSec ?? 0;
  if (error || !Number.isFinite(offset) || !Number.isFinite(startSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    throw new KitError("SPEC_INVALID", error ?? "Audio timing must be finite and duration must be positive.");
  }
  const endSec = startSec + durationSec;
  // A negative time can only occur before anchor 0, where the rate is exactly one.
  const begin = Math.min(endSec, startSec + Math.max(0, -audioTimeAt(startSec, cfg)));
  const cuts = [begin, ...(cfg.anchors ?? []).map(a => a.videoSec + offset)
    .filter(t => t > begin && t < endSec), endSec];
  const total = sample(durationSec);
  const delay = Math.min(total, sample(begin - startSec));
  const segments: AudioSegment[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const t0 = cuts[i - 1], t1 = cuts[i];
    const length = sample(t1 - startSec) - sample(t0 - startSec);
    if (!length) continue;
    const left = audioTimeAt(t0, cfg), right = audioTimeAt(t1, cfg);
    const start = Math.max(0, sample(left)), end = sample(right);
    if (end <= start || !Number.isSafeInteger(end)) {
      throw new KitError("SPEC_INVALID", "Audio anchors must span at least one source sample at 48 kHz.");
    }
    const rate = (right - left) / (t1 - t0);
    const prev = segments[segments.length - 1];
    if (prev && prev.end === start && Math.abs(rate - prev.rate) < 1e-10) {
      prev.end = end;
      prev.length += length;
    } else {
      segments.push({ start, end, length, rate });
    }
  }
  return { delay, total, segments };
}

/** atempo accepts 0.5..2 without dropping samples. Chain filters for larger changes. */
function tempoFilters(rate: number): string[] {
  if (!Number.isFinite(rate) || rate <= 0) throw new KitError("SPEC_INVALID", "Invalid audio rate.");
  const filters: string[] = [];
  while (rate > 2) { filters.push("atempo=2"); rate /= 2; }
  while (rate < 0.5) { filters.push("atempo=0.5"); rate *= 2; }
  if (Math.abs(rate - 1) > 1e-10) filters.push("atempo=" + rate.toFixed(12));
  return filters;
}

/** Keep all anchors on the same global clock in full exports and partial reviews.
 * asegment splits once, avoiding one full-length input buffer per anchor.
 * Pin both sides of every stretch to sample counts so atempo rounding cannot drift. */
export function audioFilterGraph(cfg: AudioOutSpec, startSec: number, durationSec: number): string {
  const { delay, total, segments } = planAudio(cfg, startSec, durationSec);
  const first = segments[0]?.start ?? 0;
  const last = segments.at(-1)?.end ?? 1;
  const graph: string[] = [];
  const source = "[1:a:0]aresample=48000,atrim=start_sample=" + first + ":end_sample=" + last
    + ",asetpts=N/SR/TB,apad=whole_len=" + (last - first);
  let label = "[base]";
  if (segments.length > 1) {
    const cuts = segments.slice(1).map(s => s.start - first).join("|");
    graph.push(source + ",asegment=samples=" + cuts + segments.map((_, i) => "[s" + i + "]").join(""));
  } else graph.push(source + label);
  for (const [i, seg] of segments.entries()) {
    const filters = ["asetpts=N/SR/TB", ...tempoFilters(seg.rate), "apad=whole_len=" + seg.length,
      "atrim=end_sample=" + seg.length, "asetpts=N/SR/TB"];
    const input = segments.length === 1 ? label : "[s" + i + "]";
    graph.push(input + filters.join(",") + "[p" + i + "]");
  }
  if (segments.length > 1) {
    label = "[joined]";
    graph.push(segments.map((_, i) => "[p" + i + "]").join("") + "concat=n=" + segments.length + ":v=0:a=1" + label);
  } else if (segments.length) label = "[p0]";
  const tail = [];
  if (delay > 0) tail.push("adelay=" + delay + "S:all=1");
  if (Number.isFinite(cfg.gainDb) && cfg.gainDb !== 0) tail.push("volume=" + cfg.gainDb + "dB");
  tail.push("atrim=end_sample=" + total, "asetpts=N/SR/TB");
  graph.push(label + tail.join(",") + "[synced]");
  return graph.join(";");
}

export function audioMuxArgs(video: string, audio: string, out: string, cfg: AudioOutSpec,
  startSec: number, durationSec: number, bitrate: string): string[] {
  const graph = audioFilterGraph(cfg, startSec, durationSec);
  return ["-y", "-hide_banner", "-loglevel", "error", "-i", video,
    ...(cfg.loop ? ["-stream_loop", "-1"] : []), "-i", audio,
    "-filter_complex", graph, "-map", "0:v:0", "-map", "[synced]", "-c:v", "copy",
    "-c:a", "aac", "-b:a", bitrate, "-ar", "48000", "-t", durationSec.toFixed(6),
    "-movflags", "+faststart", out];
}
