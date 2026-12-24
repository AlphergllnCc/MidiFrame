import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import pngPkg from "pngjs";
import { dispatchTool } from "../api.js";
import { PROJECT_ROOT } from "../paths.js";

const { PNG } = pngPkg as any;
const cwd = PROJECT_ROOT;
const CLI = path.join(PROJECT_ROOT, "dist", "cli", "index.js");

function runCli(tool: string, args: string[], input?: string) {
  return spawnSync(process.execPath, [CLI, tool, ...args], { cwd, encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024, timeout: 60000 });
}

test("CLI: describe_capabilities prints exactly one JSON line on stdout and lists tools + blocks", () => {
  const r = runCli("describe_capabilities", []);
  assert.equal(r.status, 0, r.stderr);
  const nonEmpty = (r.stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  assert.equal(nonEmpty.length, 1, "stdout must contain exactly one non-empty JSON line");
  const j = JSON.parse(nonEmpty[0]);
  assert.equal(j.ok, true);
  assert.equal(j.code, "OK");
  assert.equal(j.tools.length, 13);
  assert.deepEqual(
    j.tools.map((t: any) => t.name),
    ["describe_capabilities", "get_schema", "validate_spec", "resolve_spec", "parse_midi", "render_cover", "render_still", "render_video", "inspect_frame",
     "get_song_summary", "get_song_range", "patch_spec", "render_contact_sheet"],
  );
  assert.deepEqual(
    j.blocks.map((b: any) => b.name),
    ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay", "narration"],
  );
  assert.ok(j.configurable.theme && j.configurable.rules && j.configurable.blocks);
});

test("CLI: get_schema reads JSON from stdin and returns a schema object with one JSON line", () => {
  const r = runCli("get_schema", ["-"], JSON.stringify({ name: "spec" }));
  assert.equal(r.status, 0, r.stderr);
  const nonEmpty = (r.stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  assert.equal(nonEmpty.length, 1);
  const j = JSON.parse(nonEmpty[0]);
  assert.equal(j.ok, true);
  assert.equal(j.name, "spec");
  assert.equal(j.schema.type, "object");
  assert.ok(j.schema.properties && j.schema.properties.blocks);
});

test("CLI: errors are still one JSON line on stdout with exit 1 (logs never pollute stdout)", () => {
  const r = runCli("get_schema", ["--json", '{"name":"nope"}']);
  assert.equal(r.status, 1);
  const nonEmpty = (r.stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  assert.equal(nonEmpty.length, 1);
  const j = JSON.parse(nonEmpty[0]);
  assert.equal(j.ok, false);
  assert.equal(j.code, "VALIDATION_ERROR");
  assert.equal(typeof j.message, "string");
  for (const key of ["ok", "code", "artifacts", "metrics", "warnings", "logs"]) assert.ok(key in j);
});

test("inspect_frame: real PNG bytes and dimensions are reported; missing files fail cleanly", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mbk-test-"));
  const file = path.join(dir, "pixel.png");
  try {
    const png = new PNG({ width: 64, height: 36 });
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = 12;
      png.data[i + 1] = 200;
      png.data[i + 2] = 90;
      png.data[i + 3] = 255;
    }
    fs.writeFileSync(file, PNG.sync.write(png));

    const r = await dispatchTool("inspect_frame", { path: file }, { cwd });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.metrics?.width, 64);
    assert.equal(r.metrics?.height, 36);
    assert.equal(r.metrics?.bytes, fs.statSync(file).size);
    const info: any = (r as any).file;
    assert.equal(info.kind, "png");
    assert.equal(info.format, "png");
    assert.equal(info.width, 64);
    assert.equal(info.height, 36);
    assert.equal(info.mimeType, "image/png");
    assert.equal(typeof info.sha256, "string");
    assert.ok((r.logs ?? []).length >= 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const missing = await dispatchTool("inspect_frame", { path: "out/definitely-missing-file.png" }, { cwd });
  assert.equal(missing.ok, false);
  assert.equal(typeof missing.code, "string");
  assert.ok(missing.code.length > 0);
  for (const key of ["ok", "code", "artifacts", "metrics", "warnings", "logs"]) assert.ok(key in missing);
});

test("dispatchTool: parse_midi with missing MIDI fails with an error envelope; meta-only is not enough", async () => {
  const r = await dispatchTool("parse_midi", { meta: "examples/demo/meta.json" }, { cwd });
  assert.equal(r.ok, false);
  assert.equal(r.code, "VALIDATION_ERROR");
  const missing = await dispatchTool("parse_midi", { midi: "examples/demo/missing.mid" }, { cwd });
  assert.equal(missing.ok, false);
  assert.equal(typeof missing.code, "string");
});
