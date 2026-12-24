import type { ReactNode } from "react";
import type { FrameBlockProps, NoteData } from "../../spec/types.js";
import { rollStyles } from "../../spec/defaults.js";
import { computeLanes, pageAt, pitchModel, rollPageGeometry } from "../timeline.js";
import { drumLabel, midiToName } from "../../midi/gm.js";
import { str, style, textColorOn, trackColor } from "./shared.js";

interface NoteLabel {
  note: NoteData;
  x: number;
  width: number;
  label: string;
}

/** 3-bar scrolling score with a fixed-x playhead, per-track pitch axes and smart note labels. */
export const MidiRollBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, song, blockProps: p = {}, blockStyle, contentTimeSec, output } = props;
  const copy = (project(props) ?? {}) as Record<string, any>;
  const l = rollStyles(spec);
  const rules = spec.rules;
  const pageInfo = pageAt(spec, song, contentTimeSec);
  const lanes = computeLanes(spec, song, contentTimeSec);
  const visible = lanes.filter((lane) => lane.visible && lane.height > 0.5);
  const emptyText = p.emptyText != null ? str(p.emptyText) : str(copy.emptyRoll);
  const showTrackInfo = p.showTrackInfo !== false;
  const showBarNumbers = p.showBarNumbers !== false;
  const showBeatGrid = p.showBeatGrid !== false;
  const showPitchAxis = p.showPitchAxis !== false;
  const showNotes = p.showNotes !== false;
  const emptyStyle = style(l.empty, p.emptyStyle);

  if (!song || !pageInfo.current || visible.length === 0) {
    if (emptyText) output.texts.push(emptyText);
    return (
      <div data-block="midiRoll" style={style(l.root, blockStyle)}>
        <div style={l.viewport}>
          <div style={emptyStyle}>{emptyText}</div>
        </div>
      </div>
    );
  }

  const page = pageInfo.current;
  const geom = rollPageGeometry(spec, page);
  const pxPerSec = geom.pxPerSec;
  const phX = Math.max(0, Math.min(geom.noteWidth, Number(rules.playheadX) || 0));
  const phWidth = Math.max(1, Number(rules.playheadWidth) || 2);
  const leadSec = phX / pxPerSec;
  const t0 = contentTimeSec - leadSec;
  const t1 = t0 + geom.pageDuration;
  const xOf = (t: number) => geom.noteLeft + (t - t0) * pxPerSec;
  const noteRight = geom.noteLeft + geom.noteWidth;
  const barNumberSize = Number(spec.layout.page.barNumberHeight) || 26;
  const noteHeight = Math.max(4, Math.min(40, Number(spec.layout.page.noteHeight) || 16));
  const strategy = ["none", "all", "top", "sparse"].includes(String(p.labelStrategy ?? rules.labelStrategy)) ? String(p.labelStrategy ?? rules.labelStrategy) : "sparse";
  const minGap = Math.max(0, Number(p.noteNameMinGapPx ?? rules.noteNameMinGapPx) || 0);
  const minDur = Math.max(0, Number(p.noteNameMinDurSec ?? rules.noteNameMinDurSec) || 0);
  const maxLabels = Number.isFinite(Number(p.maxNoteLabels)) ? Math.max(0, Number(p.maxNoteLabels)) : 0;
  const fade = 0.4 + 0.6 * (Number(pageInfo.progress) || 1);

  const bars = song.bars ?? [];
  const windowBars = bars.filter((b) => b.endSec > t0 && b.startSec < t1);
  const gridEls: ReactNode[] = [];
  for (const bar of windowBars) {
    const bx = xOf(bar.startSec);
    if (bx >= geom.noteLeft - 0.5 && bx <= noteRight + 0.5) {
      gridEls.push(<div key={`bar-${bar.index}`} style={{ ...l.barLine, left: bx }} />);
      if (showBarNumbers && bx >= geom.noteLeft + 2 && bx <= noteRight - 26) {
        gridEls.push(
          <span key={`barNum-${bar.index}`} style={{ ...l.barNumber, left: bx + 8 }}>
            {String(bar.index + 1).padStart(2, "0")}
          </span>,
        );
      }
    }
  }
  const lastWindowBar = windowBars[windowBars.length - 1];
  if (lastWindowBar) {
    const ex = xOf(lastWindowBar.endSec);
    if (ex >= geom.noteLeft - 0.5 && ex <= noteRight + 0.5) gridEls.push(<div key="bar-end" style={{ ...l.barLine, left: ex }} />);
  }
  if (showBeatGrid) {
    for (const bar of windowBars) {
      const beats = bar.beatStartsSec ?? [];
      for (let i = 1; i < beats.length; i++) {
        const bx = xOf(beats[i]);
        if (bx > geom.noteLeft + 1 && bx < noteRight - 1) gridEls.push(<div key={`beat-${bar.index}-${i}`} style={{ ...l.beatLine, left: bx }} />);
      }
    }
  }

  const laneEls = visible.map((laneEntry) => {
    const { track, notes, height } = laneEntry;
    const color = trackColor(spec.theme, track);
    const labelColor = textColorOn(color, spec.theme);
    const tickLabel = (_t: typeof track, n: { midi: number }) => (track.isDrum ? drumLabel(n.midi) : midiToName(n.midi));
    const pm = pitchModel(spec, track, notes, geom.noteTop, geom.noteBottomPad, height, tickLabel);
    const visibleNotes = notes.filter((n) => n.time + n.duration >= t0 && n.time <= t1);
    const noteEls: ReactNode[] = [];
    const candidates: NoteLabel[] = [];
    if (showNotes) {
      for (const n of visibleNotes) {
        const x = xOf(n.time);
        const width = Math.max(4, n.duration * pxPerSec);
        if (x + width < geom.noteLeft || x > noteRight) continue;
        const y = pm.yFor(n.midi);
        const top = Math.max(geom.noteTop, Math.min(height - geom.noteBottomPad - noteHeight, y - noteHeight / 2));
        const label = track.isDrum ? drumLabel(n.midi) : midiToName(n.midi);
        noteEls.push(
          <div
            key={`${track.id}-${n.midi}-${n.time}`}
            style={{ ...l.note, left: x - geom.noteLeft, top, width, height: noteHeight, backgroundColor: color }}
          />,
        );
        if (strategy !== "none" && width >= 12 + label.length * 6.2 && x >= geom.noteLeft + 2 && x <= noteRight - 20) {
          candidates.push({ note: n, x, width, label });
        }
      }
    }

    // Label policy: "top" = highest note per onset; "sparse" = highest + duration + minimum gap; "all" = every fitting note.
    let labels: NoteLabel[] = [];
    if (strategy === "all") {
      let lastX = -Infinity;
      const gap = minGap * 0.35;
      for (const c of candidates.sort((a, b) => a.note.time - b.note.time || b.note.midi - a.note.midi)) {
        if (c.x - lastX < gap) continue;
        labels.push(c);
        lastX = c.x;
      }
    } else if (strategy === "top" || strategy === "sparse") {
      const byOnset = new Map<number, NoteLabel>();
      for (const c of candidates) {
        const key = Math.round(c.note.time / 0.035);
        const prev = byOnset.get(key);
        if (track.isDrum) {
          if (!prev) byOnset.set(key, c);
        } else if (!prev || c.note.midi > prev.note.midi) {
          byOnset.set(key, c);
        }
      }
      let lastX = -Infinity;
      for (const c of [...byOnset.values()].sort((a, b) => a.note.time - b.note.time || b.note.midi - a.note.midi)) {
        if (strategy === "sparse" && !track.isDrum && c.note.duration < minDur) continue;
        if (c.x - lastX < minGap) continue;
        labels.push(c);
        lastX = c.x;
      }
    }
    if (maxLabels > 0) labels = labels.slice(0, maxLabels);

    for (const c of labels) {
      noteEls.push(
        <span
          key={`label-${track.id}-${c.note.midi}-${c.note.time}`}
          style={{ ...l.noteLabel, position: "absolute", left: c.x - geom.noteLeft, top: Math.max(geom.noteTop + 2, Math.min(height - geom.noteBottomPad - noteHeight, pm.yFor(c.note.midi) - noteHeight / 2 + (noteHeight - 10) / 2)), color: labelColor }}
        >
          {c.label}
        </span>,
      );
    }
    const axisEls = showPitchAxis
      ? pm.ticks.map((tick) => (
          <span key={`tick-${tick.midi}`} style={{ ...l.axisLabel, position: "absolute", right: 8, top: Math.max(0, tick.y - barNumberSize - 5) }}>
            {tick.label}
          </span>
        ))
      : [];

    const pitchEls = pm.ticks
      .filter((tick) => tick.y >= geom.noteTop && tick.y <= height - geom.noteBottomPad)
      .map((tick) => (
        <div key={`pitch-${tick.midi}`} style={{ ...l.pitchLine, left: geom.noteLeft, width: geom.noteWidth, top: tick.y }} />
      ));

    return (
      <div key={track.id} style={{ ...l.lane, height, flex: "0 0 auto" }}>
        <div style={l.label}>
          <div style={{ ...l.colorBar, backgroundColor: color }} />
          {showTrackInfo ? (
            <>
              <div style={l.trackName}>{str(track.name)}</div>
              {track.instrument ? <div style={l.instrument}>{str(track.instrument)}</div> : null}
              <div style={l.range}>{str(p.trackRange) || `${track.noteCount ?? notes.length} notes`}</div>
            </>
          ) : null}
        </div>
        <div style={l.band}>
          <div style={l.grid}>
            {pitchEls}
            {gridEls}
          </div>
          <div style={{ ...l.axis, display: "block" }}>{axisEls}</div>
          <div style={{ ...l.notes, left: geom.noteLeft, overflow: "hidden" }}>{noteEls}</div>
          <div style={{ ...l.playhead, left: phX - phWidth / 2, width: phWidth }} />
        </div>
      </div>
    );
  });

  // Track names are content, not decoration: surface them for inspect_frame.
  output.texts.push(...visible.map((v) => str(v.track.name)));

  return (
    <div data-block="midiRoll" style={style(l.root, blockStyle)}>
      <div style={l.viewport}>
        <div style={{ ...l.page, opacity: fade }}>
          <div style={l.lanes}>{laneEls}</div>
        </div>
      </div>
    </div>
  );
};

function project(props: FrameBlockProps): Record<string, any> {
  return (props.project.copy ?? {}) as Record<string, any>;
}
