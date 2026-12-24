import type { BarData, LyricLine, NoteData, ResolvedSpec, SectionData, SongData, TrackData } from "../spec/types.js";
import { blockActive, contentGeometry } from "../spec/defaults.js";
import { clamp, clamp01, ease } from "./motion.js";

export interface Timeline {
  fps: number;
  coverSeconds: number;
  contentSeconds: number;
  endSeconds: number;
  coverFrames: number;
  contentFrames: number;
  endFrames: number;
  totalFrames: number;
  totalSeconds: number;
  contentStartSec: number;
  endStartSec: number;
  coverActive: boolean;
  endActive: boolean;
  contentActive: boolean;
  contentOrder: string[];
}

export const PHASE_BLOCKS = ["cover", "endCard"];
/** Blocks that live outside the content phase. Narration follows GLOBAL time across cover, content and end. */
export const GLOBAL_BLOCKS = ["narration"];

export function contentOrder(spec: ResolvedSpec): string[] {
  return (spec.blocks?.order ?? []).filter((id: string) => !PHASE_BLOCKS.includes(id) && !GLOBAL_BLOCKS.includes(id));
}

export function getTimeline(spec: ResolvedSpec, song?: SongData | null): Timeline {
  const fps = Number(spec.output?.fps ?? spec.layout.fps);
  const order = contentOrder(spec);
  const coverActive = blockActive(spec, "cover");
  const endActive = blockActive(spec, "endCard");
  const contentActive = order.some((id) => blockActive(spec, id));
  const coverSeconds = coverActive ? Math.max(0.1, Number(spec.motion.coverSeconds) || 0) : 0;
  const endSeconds = endActive ? Math.max(0.1, Number(spec.motion.endCardSeconds) || 0) : 0;
  const contentSeconds = contentActive ? Math.max(0.1, Number(song?.durationSec) || 0.1) : 0;
  const coverFrames = coverActive ? Math.max(1, Math.round(coverSeconds * fps)) : 0;
  const contentFrames = contentActive ? Math.max(1, Math.round(contentSeconds * fps)) : 0;
  const endFrames = endActive ? Math.max(1, Math.round(endSeconds * fps)) : 0;
  const totalFrames = Math.max(1, coverFrames + contentFrames + endFrames);
  return {
    fps,
    coverSeconds,
    contentSeconds,
    endSeconds,
    coverFrames,
    contentFrames,
    endFrames,
    totalFrames,
    totalSeconds: totalFrames / fps,
    contentStartSec: coverFrames / fps,
    endStartSec: (coverFrames + contentFrames) / fps,
    coverActive,
    endActive,
    contentActive,
    contentOrder: order,
  };
}

export interface PageRange {
  index: number;
  startBar: number;
  endBar: number;
  startSec: number;
  endSec: number;
}

export function getPageRanges(spec: ResolvedSpec, song?: SongData | null): PageRange[] {
  const bars = song?.bars ?? [];
  if (bars.length === 0) return [];
  const per = Math.max(1, Math.min(8, Math.trunc(Number(spec.rules.barsPerScreen) || 3)));
  const out: PageRange[] = [];
  for (let start = 0; start < bars.length; start += per) {
    const end = Math.min(bars.length - 1, start + per - 1);
    out.push({ index: out.length, startBar: start, endBar: end, startSec: bars[start].startSec, endSec: bars[end].endSec });
  }
  return out;
}

export function getBarAt(song: SongData | null | undefined, timeSec: number): { bar: BarData | null; index: number; total: number } {
  const bars = song?.bars ?? [];
  if (bars.length === 0) return { bar: null, index: -1, total: 0 };
  const t = Math.max(0, timeSec);
  let idx = bars.findIndex((b) => t >= b.startSec - 1e-6 && t < b.endSec - 1e-6);
  if (idx < 0) idx = t >= bars[bars.length - 1].endSec - 1e-6 ? bars.length - 1 : 0;
  return { bar: bars[idx], index: idx, total: bars.length };
}

export function getSectionAt(song: SongData | null | undefined, timeSec: number): SectionData | null {
  const sections = song?.sections ?? [];
  if (sections.length === 0) return null;
  let found: SectionData | null = null;
  for (const s of sections) {
    if (timeSec >= s.startSec - 1e-6 && timeSec < s.endSec - 1e-6) found = s;
  }
  if (found) return found;
  // Hold the last section label a hair past its end so the final bar does not flicker.
  const last = sections[sections.length - 1];
  if (last && timeSec >= last.startSec && timeSec <= last.endSec + 0.05) return last;
  return null;
}

export interface LyricState {
  current: LyricLine | null;
  currentIndex: number;
  next: LyricLine | null;
  nextIndex: number;
  total: number;
  progress: number;
}

export function getLyricState(spec: ResolvedSpec, song: SongData | null | undefined, timeSec: number): LyricState {
  const lyrics = song?.lyrics ?? [];
  if (lyrics.length === 0) return { current: null, currentIndex: -1, next: null, nextIndex: -1, total: 0, progress: 0 };
  const lead = Math.max(0, Number(spec.rules.lyricsLeadSec) || 0);
  let active = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (timeSec >= lyrics[i].startSec - lead - 1e-6) active = i;
    else break;
  }
  if (active >= 0) {
    const line = lyrics[active];
    const end = line.endSec ?? (lyrics[active + 1]?.startSec ?? line.startSec + 4);
    if (line.endSec != null && timeSec > end + 0.25 && !(lyrics[active + 1] && timeSec >= lyrics[active + 1].startSec - lead)) {
      active = -1;
    }
  }
  let nextIndex = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (lyrics[i].startSec - lead > timeSec + 1e-6) {
      nextIndex = i;
      break;
    }
  }
  if (active < 0) return { current: null, currentIndex: -1, next: nextIndex >= 0 ? lyrics[nextIndex] : null, nextIndex, total: lyrics.length, progress: 0 };
  const line = lyrics[active];
  const start = line.startSec - lead;
  const end = line.endSec ?? (lyrics[active + 1]?.startSec ?? line.startSec + 4);
  const progress = clamp01((timeSec - start) / Math.max(0.001, end - start));
  const nextIdx = active + 1 < lyrics.length ? active + 1 : -1;
  return { current: line, currentIndex: active, next: nextIdx >= 0 ? lyrics[nextIdx] : null, nextIndex: nextIdx, total: lyrics.length, progress };
}

export interface TrackSpan {
  start: number;
  end: number;
}

/** Merge a track's notes into visible spans; gaps longer than emptyTrackHideSec split a span. */
export function trackSpans(spec: ResolvedSpec, notes: NoteData[]): TrackSpan[] {
  if (notes.length === 0) return [];
  const hideSec = Math.max(0, Number(spec.rules.emptyTrackHideSec) || 0);
  const sorted = [...notes].sort((a, b) => a.time - b.time);
  const spans: TrackSpan[] = [];
  for (const n of sorted) {
    const s = n.time;
    const e = n.time + Math.max(0, n.duration);
    const last = spans[spans.length - 1];
    if (last && s - last.end <= hideSec + 1e-9) {
      last.end = Math.max(last.end, e);
    } else {
      spans.push({ start: s, end: e });
    }
  }
  return spans;
}

export interface LaneEntry {
  track: TrackData;
  notes: NoteData[];
  weight: number;
  height: number;
  visible: boolean;
}

/**
 * Row-height transition: a track fades/shrinks out after it has been empty for
 * rules.emptyTrackHideSec, and grows back just before its next note arrives.
 * Neighbours absorb the freed height over layout.rowHeight.transitionSec.
 */
export function computeLanes(spec: ResolvedSpec, song: SongData | null | undefined, timeSec: number,
  onlyTracks?: string[], reservedHeight = 0): LaneEntry[] {
  const allTracks = song?.tracks ?? [];
  const chosen = onlyTracks?.length ? allTracks.filter(t => onlyTracks.includes(t.id)) : [];
  const tracks = chosen.length ? chosen : allTracks;
  const notes = song?.notes ?? [];
  const g = contentGeometry(spec);
  const p = spec.layout.page;
  const gap = spec.layout.rowHeight.laneGap;
  const hideSec = Math.max(0, Number(spec.rules.emptyTrackHideSec) || 0);
  const trans = Math.max(0, Number(spec.layout.rowHeight.transitionSec) || 0);
  const lead = Math.max(0, spec.rules.emptyTrackLeadSec ?? trans);
  const ramp = Math.min(lead, trans);
  const hideEmpty = spec.rules.hideEmptyTracks !== false;
  const byTrack = new Map<string, NoteData[]>();
  for (const t of tracks) byTrack.set(t.id, []);
  for (const n of notes) {
    if (!byTrack.has(n.trackId)) byTrack.set(n.trackId, []);
    byTrack.get(n.trackId)!.push(n);
  }
  const weights: number[] = [];
  for (const t of tracks) {
    const tn = byTrack.get(t.id) ?? [];
    if (!hideEmpty) {
      weights.push(1);
      continue;
    }
    if (tn.length === 0) {
      weights.push(0);
      continue;
    }
    let w = 0;
    for (const span of trackSpans(spec, tn)) {
      const inStart = span.start - lead;
      const outStart = span.end + hideSec;
      const outEnd = outStart + trans;
      if (timeSec < inStart - 1e-6 || timeSec > outEnd + 1e-6) continue;
      const up = ramp <= 0 ? 1 : clamp01((timeSec - inStart) / ramp);
      const down = trans <= 0 ? (timeSec <= outEnd + 1e-6 ? 1 : 0) : clamp01((outEnd - timeSec) / trans);
      w = Math.max(w, Math.min(up, down));
    }
    weights.push(clamp01(w));
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  const activeCount = weights.filter((w) => w > 0.001).length;
  const gapsTotal = Math.max(0, activeCount - 1) * gap;
  const available = Math.max(0, g.contentHeight - reservedHeight - p.paddingY * 2 - gapsTotal - 2);
  return tracks.map((track, i) => {
    const w = weights[i];
    return {
      track,
      notes: byTrack.get(track.id) ?? [],
      weight: w,
      height: sum > 0 ? (available * w) / sum : 0,
      visible: w > 0.001,
    };
  });
}

export interface RollPageGeometry {
  page: PageRange;
  pageWidth: number;
  pageHeight: number;
  pageDuration: number;
  bandWidth: number;
  axisWidth: number;
  noteLeft: number;
  noteWidth: number;
  noteTop: number;
  noteBottomPad: number;
  pxPerSec: number;
}

export function rollPageGeometry(spec: ResolvedSpec, page: PageRange): RollPageGeometry {
  const g = contentGeometry(spec);
  const p = spec.layout.page;
  const pageWidth = p.width;
  const pageHeight = g.contentHeight;
  const bandWidth = pageWidth - p.paddingX * 2 - p.labelWidth;
  const axisWidth = p.axisWidth;
  const noteWidth = Math.max(10, bandWidth - axisWidth);
  const pageDuration = Math.max(0.001, page.endSec - page.startSec);
  return {
    page,
    pageWidth,
    pageHeight,
    pageDuration,
    bandWidth,
    axisWidth,
    noteLeft: axisWidth,
    noteWidth,
    noteTop: p.barNumberHeight,
    noteBottomPad: typeof p.notePadBottom === "number" ? p.notePadBottom : 14,
    pxPerSec: noteWidth / pageDuration,
  };
}

export interface PageTransition {
  current: PageRange | null;
  previous: PageRange | null;
  progress: number;
  index: number;
}

export function pageAt(spec: ResolvedSpec, song: SongData | null | undefined, contentTimeSec: number): PageTransition {
  const pages = getPageRanges(spec, song);
  if (pages.length === 0) return { current: null, previous: null, progress: 1, index: -1 };
  let idx = 0;
  for (let i = 0; i < pages.length; i++) {
    if (contentTimeSec >= pages[i].startSec - 1e-6) idx = i;
    else break;
  }
  const current = pages[idx];
  const trans = Math.max(0, Number(spec.motion.pageTransitionSec) || 0);
  let progress = 1;
  if (idx > 0 && trans > 0) progress = ease(clamp01((contentTimeSec - current.startSec) / trans), spec.motion.easing);
  return { current, previous: idx > 0 ? pages[idx - 1] : null, progress, index: idx };
}

export interface PitchTick {
  midi: number;
  label: string;
  y: number;
}

export interface PitchModel {
  lo: number;
  hi: number;
  ticks: PitchTick[];
  yFor: (midi: number) => number;
}

/** Build the pitch axis for one track from all of its notes (fixed per song, drums included). */
export function pitchModel(spec: ResolvedSpec, track: TrackData, notes: NoteData[], noteTop: number, noteBottomPad: number, laneHeight: number, labelFor: (track: TrackData, note: NoteData) => string): PitchModel {
  const loBound = noteTop;
  const hiBound = Math.max(noteTop + 1, laneHeight - noteBottomPad);
  const midis = notes.map((n) => n.midi);
  const minMidi = midis.length ? Math.min(...midis) : 60;
  const maxMidi = midis.length ? Math.max(...midis) : 72;
  const pad = track.isDrum ? 1 : 2;
  const lo = minMidi - pad;
  const hi = Math.max(lo + 1, maxMidi + pad);
  const yFor = (m: number): number => {
    const t = clamp01((hi - m) / (hi - lo));
    return loBound + t * (hiBound - loBound);
  };
  let values: number[];
  if (track.isDrum) {
    const distinct = [...new Set(midis.length ? midis : [minMidi])].sort((a, b) => b - a);
    if (distinct.length <= 3) values = distinct;
    else values = [distinct[0], distinct[Math.floor(distinct.length / 2)], distinct[distinct.length - 1]];
  } else {
    const roundedHi = Math.ceil(hi - 0.0001);
    const roundedLo = Math.floor(lo + 0.0001);
    const mid = Math.round((roundedHi + roundedLo) / 2);
    values = [roundedHi, mid, roundedLo];
  }
  const sample = notes[0];
  const labelOf = (m: number): string => {
    if (track.isDrum) {
      // Use GM drum names via a synthetic note so labels match the roll.
      return labelFor(track, sample ? { ...sample, midi: m } : ({ trackId: track.id, midi: m, time: 0, duration: 0, velocity: 0 } as NoteData));
    }
    return labelFor(track, sample ? { ...sample, midi: m } : ({ trackId: track.id, midi: m, time: 0, duration: 0, velocity: 0 } as NoteData));
  };
  const ticks = values.map((m) => ({ midi: m, label: labelOf(m), y: yFor(m) }));
  return { lo, hi, ticks, yFor };
}

export function autoMeta(spec: ResolvedSpec, song?: SongData | null): string[] {
  if (song?.bars?.length) {
    const b = song.bars[0];
    return [`${Math.round(b.bpm)} BPM`, `${b.beats}/${b.beatUnit}`, `${song.bars.length} BARS`];
  }
  return [];
}

export function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function warn(text: string): void {
  void text;
}
