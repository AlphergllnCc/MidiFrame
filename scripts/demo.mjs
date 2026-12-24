#!/usr/bin/env node
/**
 * npm run demo — build, parse the existing bundled CC BY-NC-SA 4.0 demo MIDI, then render:
 *   out/demo/cover.png, out/demo/still.png, out/demo/demo.mp4
 * and inspect the results. Renders run sequentially; summary goes to out/demo/summary.json.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

function run(file, args, label) {
  const r = spawnSync(file, args, { cwd: ROOT, stdio: "inherit", timeout: 15 * 60 * 1000 });
  if (r.error) throw new Error(`${label} failed to start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${label} exited with status ${r.status}`);
}

function die(label, result) {
  console.error(`\n[demo] FAILED at ${label}`);
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
}

function line(label, result) {
  const arts = (result.artifacts ?? []).map((a) => `${a.kind || "file"} ${a.bytes}B`).join(", ");
  console.error(`[demo] ${label}: ${result.ok ? "ok" : `FAILED ${result.code}`}${arts ? ` (${arts})` : ""}`);
}

try {
  console.error("[demo] 1/5 build");
  run(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"], "build");
  console.error("[demo] 2/5 check the bundled demo MIDI");
  if (!fs.existsSync(path.join(ROOT, "examples/demo/demo-music.mid"))) {
    throw new Error("The shipped examples/demo/demo-music.mid fixture is missing; restore it from the source pack.");
  }

  const { dispatchTool } = await import("../dist/tools/index.js");
  const cwd = ROOT;

  console.error("[demo] 3/5 parse_midi");
  const parsed = await dispatchTool(
    "parse_midi",
    { midi: "examples/demo/demo-music.mid", meta: "examples/demo/meta.json", out: "out/demo/song.json" },
    { cwd },
  );
  line("parse_midi", parsed);
  if (!parsed.ok) die("parse_midi", parsed);

  const song = JSON.parse(fs.readFileSync(path.join(ROOT, "out/demo/song.json"), "utf8"));
  const steps = [];
  const record = (label, result) => {
    line(label, result);
    steps.push({ label, result });
    return result;
  };

  console.error("[demo] 4/5 render cover, still, video (sequentially)");
  const cover = record("render_cover", await dispatchTool("render_cover", { specPath: "examples/demo/spec.json", out: "out/demo/cover.png" }, { cwd }));
  if (!cover.ok) die("render_cover", cover);
  const still = record("render_still", await dispatchTool("render_still", { specPath: "examples/demo/spec.json", song, out: "out/demo/still.png" }, { cwd }));
  if (!still.ok) die("render_still", still);
  const video = record("render_video", await dispatchTool("render_video", { specPath: "examples/demo/spec.json", song, out: "out/demo/demo.mp4" }, { cwd }));
  if (!video.ok) die("render_video", video);

  console.error("[demo] 5/5 inspect_frame");
  const inspects = [];
  for (const file of ["out/demo/cover.png", "out/demo/still.png", "out/demo/demo.mp4"]) {
    const label = `inspect_frame ${file}`;
    const res = record(label, await dispatchTool("inspect_frame", { path: file }, { cwd }));
    if (!res.ok) die(label, res);
    inspects.push(res);
  }

  const summary = {
    ok: true,
    code: "OK",
    generatedAt: new Date().toISOString(),
    demo: {
      midi: "examples/demo/demo-music.mid",
      spec: "examples/demo/spec.json",
      alternateSpec: "examples/demo/alternate.spec.json",
      license: "CC BY-NC-SA 4.0 (bundled demo; no third-party song, audio, artwork or lyrics)",
      licenseNote: "Earlier grants for previously released material remain valid.",
    },
    parse: { metrics: parsed.metrics, warnings: parsed.warnings ?? [] },
    steps: steps.map(({ label, result }) => ({
      label,
      ok: result.ok,
      code: result.code,
      artifacts: result.artifacts,
      metrics: result.metrics,
      warnings: result.warnings,
    })),
    artifacts: steps.flatMap((s) => s.result.artifacts ?? []),
  };
  const summaryPath = path.join(ROOT, "out/demo/summary.json");
  fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.error(`\n[demo] done. Summary: out/demo/summary.json`);
  console.error(`[demo] video: out/demo/demo.mp4 (${video.artifacts?.[0]?.bytes ?? "?"} bytes)`);
} catch (err) {
  console.error(`[demo] ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
