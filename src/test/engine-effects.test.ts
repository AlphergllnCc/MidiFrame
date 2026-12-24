import { strict as assert } from "node:assert";
import test from "node:test";
import { defaultSpec } from "../spec/defaults.js";
import { resolveSpec } from "../spec/resolve.js";
import { validateSpecObject } from "../spec/validate.js";
import type { FrameBlockProps, NoteData, SongData } from "../spec/types.js";
import { activeNarrationCue } from "../engine/blocks/NarrationBlock.js";
import { MidiRollBlock } from "../engine/blocks/MidiRollBlock.js";
import { computeLanes, getTimeline, pageAt } from "../engine/timeline.js";
import { effectsAt, hitParticles, noteBrightness, rollViewport, unisonAt } from "../engine/effects.js";

// Minimal geometry fixtures. No MIDI, audio, browser, files or renderer involved.
const tracks = ["one", "two"].map((id, index) => ({ id, name: "track " + id, index, channel: index, isDrum: false }));
const mark = (trackId: string, time = 0): NoteData => ({ trackId, time, duration: 0.5, velocity: 0.8, midi: 0 });
const song: SongData = {
  durationSec: 7, tracks, notes: [mark("one"), mark("two")],
  bars: [0, 2, 4, 6].map((startSec, index) => ({ startSec, endSec: Math.min(startSec + 2, 7), index, beats: 4, beatUnit: 4, bpm: 120 })),
};

test("playhead shares one coordinate origin with notes at every zoom, including the page boundary", () => {
  const spec = defaultSpec();
  for (const width of [0, 44, 96]) {
    spec.layout.page.axisWidth = width;
    for (const t of [0, 1.5, 5.999, 6, 6.1, 6.5]) {
      for (const zoom of [1, 2, 8]) {
        const view = rollViewport(spec, pageAt(spec, song, t), t, zoom)!;
        assert.equal(view.xOf(t), width + spec.rules.playheadX);
        assert.equal(view.playhead, view.xOf(t));
        assert.ok(Math.abs(view.xOf(view.t0) - width) < 1e-8);
        assert.ok(Math.abs(view.xOf(view.t1) - width - view.geom.noteWidth) < 1e-8);
      }
    }
  }
});

test("the last short page changes scale continuously without a one-frame flash", () => {
  const spec = defaultSpec();
  const rate = (t: number) => rollViewport(spec, pageAt(spec, song, t), t)!.pxPerSec;
  assert.equal(rate(6), rate(5.9999));
  assert.ok(rate(6) < rate(6 + 1/30));
  assert.ok(rate(6 + 1/30) < rate(6.5));
  assert.equal(rate(6.5), 1000);
});

test("narration is global, first overlapping cue wins, whitespace and inverted intervals fail", () => {
  const cues = [{ startSec: 2, endSec: 4, text: "A" }, { startSec: 3, endSec: 5, text: "B" }];
  const spec = resolveSpec({ narration: { cues } });
  assert.ok(validateSpecObject(spec).issues.some(i => i.severity === "warning" && i.message.includes("overlaps")));
  assert.equal(getTimeline(spec, song).contentStartSec, 3);
  assert.equal(activeNarrationCue(spec, 1.99), undefined);
  assert.equal(activeNarrationCue(spec, 2)?.text, "A");
  assert.equal(activeNarrationCue(spec, 3)?.text, "A");
  assert.equal(activeNarrationCue(spec, 4)?.text, "B");
  assert.equal(activeNarrationCue(spec, 5), undefined);
  for (const patch of [{ endSec: 1 }, { text: "   " }, { startSec: -1 }]) {
    assert.throws(() => resolveSpec({ narration: { cues: [{ ...cues[0], ...patch }] } }));
  }
});

test("explicit focus, narration mentions, disabled narration and timed shot/chord boundaries", () => {
  const spec = resolveSpec({
    effects: {
      focus: { followNarration: true, trackIds: ["one"] },
      shots: [{ startSec: 4, endSec: 6, zoom: 2.5, trackIds: ["two"] }],
      chords: [{ startSec: 3, endSec: 5, label: "custom" }],
    },
    narration: { cues: [
      { startSec: 3, endSec: 4, text: "TRACK TWO" },
      { startSec: 4, endSec: 5, text: "track one", focusTracks: ["two"] },
    ] },
  });
  const at = (t: number) => effectsAt(spec, tracks, t);
  assert.equal(at(2).focused.has("one"), true);
  assert.equal(at(3).focused.has("two"), true);
  assert.equal(at(4).focused.has("two"), true);
  assert.equal(at(4).chord?.label, "custom");
  assert.equal(at(5).chord, undefined);
  assert.equal(at(4).zoom, 2.5);
  assert.equal(at(6).zoom, 1);
  spec.blocks.narration = null;
  assert.equal(at(3).focused.has("one"), true);
  assert.throws(() => resolveSpec({ effects: { shots: [{ startSec: 2, endSec: 1 }] } }));
  assert.throws(() => resolveSpec({ effects: { chords: [{ startSec: 2, endSec: 4, label: " " }] } }));
  assert.throws(() => resolveSpec({ effects: { unison: { minTracks: 1 } } }));
});

test("empty lanes collapse, re-open smoothly before a new onset and reflow in close-up", () => {
  const spec = resolveSpec({ rules: { emptyTrackLeadSec: 1, emptyTrackHideSec: 1 } });
  const score = { ...song, notes: [mark("one"), mark("two", 4), mark("one", 4)] };
  const lanes = (t: number) => computeLanes(spec, score, t);
  assert.equal(lanes(0)[1].visible, false);
  assert.equal(lanes(1.75)[0].visible, false);
  assert.ok(Math.abs(lanes(3.1)[1].weight - 0.5) < 1e-6);
  assert.equal(lanes(4)[1].weight, 1);
  const close = computeLanes(spec, score, 4, ["two"]);
  assert.equal(close.length, 1);
  assert.equal(close[0].track.id, "two");
  assert.equal(close[0].height, 2 * lanes(4)[1].height + spec.layout.rowHeight.laneGap);
  assert.equal(computeLanes(spec, score, 4, ["missing"]).length, 2);
});

test("disabling empty-track hiding preserves a silent lane", () => {
  const spec = resolveSpec({ rules: { hideEmptyTracks: false } });
  const empty = { ...song, notes: [] };
  const lanes = computeLanes(spec, empty, 0);
  assert.equal(lanes.length, tracks.length);
  assert.ok(lanes.every(lane => lane.visible && lane.weight === 1));
});

test("unison counts distinct tracks, respects tolerance and future notes, and supports same-pitch filtering", () => {
  const rule = { enabled: true, windowSec: 0.04 };
  const notes = [mark("one"), mark("one", 0.01), { ...mark("two", 0.04), midi: 2 }];
  assert.equal(unisonAt(notes, 0.039, rule).size, 0);
  assert.equal(unisonAt(notes, 0.04, rule).size, 2);
  assert.equal(unisonAt(notes, 0.04, { ...rule, matchPitch: true }).size, 0);
  assert.equal(unisonAt(notes, 0.04, { ...rule, minTracks: 3 }).size, 0);
  assert.equal(unisonAt(notes, 0.04, { ...rule, windowSec: 0.01 }).size, 0);
  assert.equal(unisonAt(notes, 0.27, rule).size, 0);
  assert.equal(unisonAt(notes, 0.04, undefined).size, 0);
});

test("velocity feedback is repeatable on arbitrary seeks and absent outside the event", () => {
  const n = mark("one", 1);
  const faint = { ...n, velocity: 0.2 };
  assert.ok(noteBrightness(n) > noteBrightness(faint));
  assert.deepEqual(hitParticles(n, 1.1, 17), hitParticles(n, 1.1, 17));
  assert.ok(hitParticles(n, 1.1, 17).length > hitParticles(faint, 1.1, 17).length);
  assert.deepEqual(hitParticles(n, 0.999, 17), []);
  assert.deepEqual(hitParticles(n, 1.33, 17), []);
});

test("roll element tree exposes focus, unison, chord and playhead positions without rendering a frame", () => {
  const spec = resolveSpec({ effects: { focus: { trackIds: ["one"] }, unison: { enabled: true },
    chords: [{ startSec: 3, endSec: 5, label: "custom" }], velocity: { brightness: true, particles: true } } });
  const props: FrameBlockProps = {
    spec, song, blockId: "midiRoll", theme: spec.theme, layout: spec.layout,
    renderOutput: spec.output, rules: spec.rules, motion: spec.motion, project: spec.project,
    blockProps: {}, blockStyle: {}, timeSec: 3, contentTimeSec: 0, phase: "content",
    frame: 90, timeline: getTimeline(spec, song), output: { texts: [], positions: [] },
  };
  const propsList: any[] = [];
  const visit = (element: any) => {
    if (Array.isArray(element)) return element.forEach(visit);
    if (element?.props) { propsList.push(element.props); visit(element.props.children); }
  };
  visit(MidiRollBlock(props));
  assert.equal(propsList.filter(p => p["data-unison"]).length, 2);
  assert.equal(propsList.filter(p => p["data-focused"]).length, 1);
  assert.equal(propsList.find(p => p["data-playhead"]).style.left, 423);
  assert.ok(props.output.texts.includes("custom"));
  assert.ok(propsList.some(p => p.style?.filter?.startsWith("brightness(")));
});
