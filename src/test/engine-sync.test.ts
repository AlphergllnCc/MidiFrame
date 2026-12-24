import { strict as assert } from "node:assert";
import test from "node:test";
import { audioConfig, audioRateAt, audioTimeAt, anchorError } from "../spec/audio-sync.js";
import { audioFilterGraph, audioMuxArgs, planAudio } from "../render/audio-plan.js";
import { resolveSpec } from "../spec/resolve.js";
import { validateSpecObject } from "../spec/validate.js";

const source = { path: "placeholder.wav", offsetSec: 3, gainDb: -2 };
const warp = { ...source, anchors: [
  { videoSec: 0, audioSec: 0 }, { videoSec: 3, audioSec: 6 }, { videoSec: 9, audioSec: 9 },
] };

test("audio selection agrees with validation, including detached and embedded SongData", () => {
  const spec = resolveSpec({});
  const song = { bars: [], tracks: [], notes: [], durationSec: 8, audio: source };
  assert.deepEqual(audioConfig(spec, song), source);
  assert.deepEqual(audioConfig({ ...spec, song }), source);
  assert.equal(validateSpecObject({ ...spec, song }).issues.some(i => i.keyword === "audio"), false);
  assert.deepEqual(audioConfig({ ...spec, audio: "override" }, song), { path: "override" });
  spec.output.audio = warp;
  assert.deepEqual(audioConfig({ ...spec, audio: "ignored" }, song), warp);
  spec.output.includeAudio = false;
  assert.equal(audioConfig(spec, song), null);
});

test("offset, singleton and multi-anchor mapping use global video seconds and unit-speed tails", () => {
  assert.equal(audioTimeAt(0, source), -3);
  assert.equal(audioTimeAt(1, { offsetSec: -2 }), 3);
  assert.equal(audioTimeAt(2, { anchors: [{ videoSec: 1, audioSec: 8 }] }), 9);
  for (const [video, expectedTime, expectedRate] of [[1,-2,1], [3,0,2], [5,4,2], [6,6,0.5], [9,7.5,0.5], [12,9,1], [13,10,1]]) {
    assert.equal(audioTimeAt(video, warp), expectedTime);
    assert.equal(audioRateAt(video, warp), expectedRate);
  }
});

test("invalid anchors fail validation and direct mux planning before rendering", () => {
  for (const pair of [[1,2], [2,1], [-1,3], [0,2], [3,0], [NaN,1]]) {
    const cfg = { ...source, anchors: [{ videoSec: 1, audioSec: 1 }, { videoSec: pair[0], audioSec: pair[1] }] };
    assert.ok(anchorError(cfg.anchors));
    assert.throws(() => resolveSpec({ output: { audio: cfg } }), /anchors/);
    assert.throws(() => planAudio(cfg, 0, 10), /anchors/);
  }
  assert.equal(anchorError([]), null);
  assert.equal(anchorError(undefined), null);
  assert.doesNotThrow(() => resolveSpec({ output: { audio: { ...source, offsetSec: -0.1 } } }));
});

test("inclusive [300,329] sample starts at film second 10 and trims source after offset", () => {
  const start = 300 / 30, length = (329 - 300 + 1) / 30;
  const args = audioMuxArgs("silent.mp4", source.path, "output.mp4", source, start, length, "192k");
  const graph = args[args.indexOf("-filter_complex") + 1];
  assert.match(graph, /start_sample=336000:end_sample=384000/);
  assert.match(graph, /volume=-2dB/);
  assert.doesNotMatch(graph, /adelay|atempo/);
  assert.equal(args[args.indexOf("-t") + 1], "1.000000");
  assert.equal(args[args.indexOf("-c:v") + 1], "copy");
  assert.equal(args[args.indexOf("-c:a") + 1], "aac");
  assert.equal(args[args.indexOf("-b:a") + 1], "192k");
  assert.match(audioFilterGraph({ ...source, offsetSec: 0 }, 10, 1), /start_sample=480000:end_sample=528000/);
  assert.match(audioFilterGraph({ ...source, offsetSec: -2 }, 10, 1), /start_sample=576000:end_sample=624000/);
});

test("a clip across two warp boundaries pins every output stretch to its exact sample count", () => {
  assert.deepEqual(planAudio(warp, 5, 8), { delay: 0, total: 384000, segments: [
    { start: 192000, end: 288000, length: 48000, rate: 2 },
    { start: 288000, end: 432000, length: 288000, rate: 0.5 },
    { start: 432000, end: 480000, length: 48000, rate: 1 },
  ] });
  const graph = audioFilterGraph(warp, 5, 8);
  assert.match(graph, /asegment=samples=96000\|240000/);
  assert.match(graph, /atempo=2\./);
  assert.match(graph, /atempo=0.5/);
  assert.match(graph, /concat=n=3:v=0:a=1/);
  const args = audioMuxArgs("v", "a", "out", { ...warp, loop: true }, 5, 8, "320k");
  assert.deepEqual(args.slice(args.indexOf("-stream_loop"), args.indexOf("-stream_loop") + 4), ["-stream_loop", "-1", "-i", "a"]);
});

test("subranges before source start and intervals crossing zero are sample accurate", () => {
  assert.deepEqual(planAudio(warp, 1, 0.5), { delay: 24000, total: 24000, segments: [] });
  const before = audioFilterGraph(warp, 1, 0.5);
  assert.match(before, /adelay=24000S:all=1,volume=-2dB,atrim=end_sample=24000/);
  const across = planAudio(warp, 2.5, 1.5);
  assert.equal(across.delay, 24000);
  assert.deepEqual(across.segments, [{ start: 0, end: 96000, length: 48000, rate: 2 }]);
  for (let frame = 0; frame < 400; frame += 7) {
    const plan = planAudio(warp, frame / 29.97, 235 / 29.97);
    assert.equal(plan.delay + plan.segments.reduce((n, s) => n + s.length, 0), plan.total);
    if (plan.segments.length) assert.equal(plan.segments[0].start, Math.max(0, Math.round(48000 * audioTimeAt(frame / 29.97, warp))));
  }
});

test("steep speeds chain safe atempo factors and preserve source sample boundaries", () => {
  const cfg = { path: source.path, anchors: [{ videoSec: 0, audioSec: 0 }, { videoSec: 1, audioSec: 4 }, { videoSec: 5, audioSec: 5 }] };
  const graph = audioFilterGraph(cfg, 0, 5);
  assert.match(graph, /atempo=2,atempo=2/);
  assert.match(graph, /atempo=0.5,atempo=0.5/);
  assert.doesNotMatch(graph, /NaN|Infinity/);
});
