import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { dispatchTool, getSongSummary, getSongRange, patchSpec, renderContactSheet,
  PROJECT_ROOT, TOOL_NAMES, validateToolArgs, type SongData } from "../api.js";

const cwd = PROJECT_ROOT;
const songPath = "examples/demo/song.json";
const specPath = "examples/demo/spec.json";
const demo = JSON.parse(fs.readFileSync(path.resolve(cwd, songPath), "utf8")) as SongData;
const sandbox = () => {
  const parent = path.join(cwd, "out", "tmp");
  fs.mkdirSync(parent, { recursive: true });
  return fs.mkdtempSync(path.join(parent, "agent-test-"));
};

test("parse_midi: summaryOnly saves full SongData while keeping the CLI payload small", async () => {
  const dir = sandbox();
  try {
    const out = path.join(dir, "song.json");
    const p = spawnSync(process.execPath, ["dist/cli/index.js", "parse_midi", "--midi", "examples/demo/demo-music.mid",
      "--meta", "examples/demo/meta.json", "--summary-only", "true", "--out", out], { encoding: "utf8", cwd, timeout: 30000 });
    assert.equal(p.status, 0, p.stderr + p.stdout);
    const result = JSON.parse(p.stdout);
    assert.equal(result.songPath, out);
    assert.equal(result.song, undefined);
    assert.equal(result.midi, undefined);
    assert.equal(result.summary.counts.notes, demo.notes.length);
    const read = await getSongSummary({ songPath: out });
    assert.deepEqual(read.summary, result.summary);
    assert.ok(p.stdout.length < fs.statSync(out).size);
    const generated = await dispatchTool("parse_midi", { midi: path.join(cwd, "examples/demo/demo-music.mid"), summaryOnly: true }, { cwd: dir });
    assert.equal(generated.ok, true, JSON.stringify(generated));
    assert.equal(generated.song, undefined);
    assert.ok(path.isAbsolute(String(generated.songPath)));
    assert.ok(String(generated.songPath).startsWith(path.join(dir, "out", "tmp") + path.sep));
    assert.ok(fs.existsSync(String(generated.songPath)));
    const full = await dispatchTool("parse_midi", { midi: "examples/demo/demo-music.mid" }, { cwd });
    assert.ok(full.song && full.midi, "legacy payload retained");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("song range uses half-open seconds, sustained notes, one-based inclusive bars and paging", async () => {
  const n = demo.notes[0];
  const inside = n.time + n.duration / 2;
  const a = await getSongRange({ song: demo, startSec: inside, endSec: n.time + n.duration, trackIds: [n.trackId] });
  assert.equal(a.ok, true);
  assert.deepEqual((a.range as any).notes[0], n);
  const b = await getSongRange({ songPath, startBar: 1, endBar: 2, limit: 1 }, { cwd });
  const c = await getSongRange({ songPath, startBar: 1, endBar: 2, limit: 1, offset: 1 }, { cwd });
  assert.equal((b.range as any).bars.length, 2);
  assert.equal((b.range as any).nextOffset, 1);
  assert.deepEqual((c.range as any).notes, [demo.notes[1]]);
  for (const bad of [{ startSec: 3, endSec: 2 }, { startBar: 1, endBar: 10000 }, { startBar: 0, endBar: 1 },
    { startBar: 1, endBar: 2, startSec: 1 }, { startSec: 1, endSec: 2, trackIds: ["missing"] },
    { startBar: 1, endBar: 2, limit: 501 }]) {
    assert.equal((await dispatchTool("get_song_range", { songPath, ...bad }, { cwd })).code, "VALIDATION_ERROR");
  }
});

test("patch_spec is non-mutating, validates before writing and guards nested keys", async () => {
  const dir = sandbox();
  try {
    const out = path.join(dir, "edited.json");
    const spec = JSON.parse(fs.readFileSync(path.resolve(cwd, specPath), "utf8"));
    spec.project.title = "Original";
    spec.project.meta = ["A", "B"];
    assert.equal((await patchSpec({ spec: {}, patch: { project: { title: "Missing required fields" } } })).code, "SPEC_INVALID");
    const bad = await patchSpec({ spec, patch: { layout: { fps: -1 } }, out });
    assert.equal(bad.code, "SPEC_INVALID");
    assert.equal(fs.existsSync(out), false);
    for (const key of ["__proto__", "constructor", "prototype"]) {
      const unsafe = { project: { copy: { items: [{ [key]: { unexpected: 1 } }] } } };
      for (const args of [{ spec, patch: unsafe }, { spec: unsafe, patch: {} }]) {
        assert.equal((await patchSpec({ ...args, out })).code, "VALIDATION_ERROR");
      }
      assert.equal(fs.existsSync(out), false);
    }
    const result = await patchSpec({ spec, patch: { project: { meta: ["C"] }, blocks: { lyrics: null } }, out });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(JSON.parse(fs.readFileSync(out, "utf8")), {
      ...spec, project: { ...spec.project, meta: ["C"] }, blocks: { ...spec.blocks, lyrics: null },
    });
    assert.deepEqual(spec.project.meta, ["A", "B"]);
    assert.equal((await patchSpec({ specPath: out, out, patch: {} })).ok, false);
    assert.equal((await patchSpec({ spec, out, patch: {} })).ok, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("all tool schemas introspect and renderers resolve song paths before starting any render", async () => {
  for (const tool of TOOL_NAMES) {
    const result = await dispatchTool("get_schema", { name: "input", tool });
    assert.equal(result.ok, true, JSON.stringify(result));
  }
  for (const name of ["render_still", "render_video", "render_contact_sheet", "render_cover"]) {
    const input = { specPath, songPath: "missing.json", out: "out/missing.png" };
    assert.deepEqual(validateToolArgs(name, input), []);
    assert.equal((await dispatchTool(name, input, { cwd })).code, "FILE_NOT_FOUND");
    assert.equal((await dispatchTool(name, { ...input, song: demo }, { cwd })).code, "VALIDATION_ERROR");
  }
  for (const timesSec of [[], [-1], [999999], Array(13).fill(0)]) {
    const result = await renderContactSheet({ specPath, songPath, timesSec, out: "out/missing.png" }, { cwd });
    assert.equal(result.code, "VALIDATION_ERROR");
  }
});

test("agent quickstart argument files match strict tool schemas; wrong profile field is actionable",async()=>{
  const files={parse:"parse_midi",patch:"patch_spec",still:"render_still",inspect:"inspect_frame",video:"render_video"};
  for(const [name,tool] of Object.entries(files)){
    const args=JSON.parse(fs.readFileSync(path.resolve(cwd,"examples/agent-quickstart",name+".json"),"utf8"));
    assert.deepEqual(validateToolArgs(tool,args),[]);
  }
  const wrong=await dispatchTool("render_video",{specPath,out:"out/never-created.mp4",profile:"preview"},{cwd});
  assert.equal(wrong.ok,false);assert.match(wrong.message??"",/spec\.output\.profile/);
  assert.equal((wrong.issues as any[])[0].path,"/profile");
  assert.equal((wrong.nextStep as any).patch.output.profile,"preview");
  const cap=await dispatchTool("describe_capabilities",{},{cwd});
  assert.equal((cap.quickstart as any).sample.argsFile,"examples/agent-quickstart/video.json");
});
