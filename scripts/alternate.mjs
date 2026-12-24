#!/usr/bin/env node
/**
 * npm run demo:alternate — render the same demo MIDI with examples/demo/alternate.spec.json
 * (warm paper palette, serif display, centered cover, 2 bars per page, no footer, no particles).
 * Writes out/demo/alternate.png and out/demo/alternate-cover.png, then compares pixels with the
 * primary still when it exists (proof that nothing is hard-coded).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

function runNode(args, label) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", timeout: 15 * 60 * 1000, maxBuffer: 80 * 1024 * 1024 });
  if (r.error) throw new Error(`${label}: ${r.error.message}`);
  return r;
}

function die(label, result) {
  console.error(`\n[alternate] FAILED at ${label}`);
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
}

function logStep(label, result) {
  const arts = (result.artifacts ?? []).map((a) => `${a.kind || "file"} ${a.bytes}B`).join(", ");
  console.error(`[alternate] ${label}: ${result.ok ? "ok" : `FAILED ${result.code}`}${arts ? ` (${arts})` : ""}`);
}

try {
  if (!fs.existsSync(path.join(ROOT, "dist/tools/index.js")) || !fs.existsSync(path.join(ROOT, "dist/cli/index.js"))) {
    console.error("[alternate] dist/ missing — running build first");
    const b = runNode(["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"], "build");
    if (b.status !== 0) {
      console.error(b.stdout);
      console.error(b.stderr);
      process.exit(1);
    }
  }
  if (!fs.existsSync(path.join(ROOT, "examples/demo/song.json")) || !fs.existsSync(path.join(ROOT, "examples/demo/demo-music.mid"))) {
    console.error("[alternate] demo assets missing — generating them");
    const g = runNode(["scripts/generate-demo.mjs"], "generate-demo");
    if (g.status !== 0) {
      console.error(g.stdout + g.stderr);
      process.exit(1);
    }
    const p = runNode(
      ["dist/cli/index.js", "parse_midi", "--midi", "examples/demo/demo-music.mid", "--meta", "examples/demo/meta.json", "--out", "examples/demo/song.json"],
      "parse_midi",
    );
    if (p.status !== 0) {
      console.error(p.stdout + p.stderr);
      process.exit(1);
    }
  }

  const { dispatchTool } = await import("../dist/tools/index.js");
  const cwd = ROOT;
  const song = JSON.parse(fs.readFileSync(path.join(ROOT, "examples/demo/song.json"), "utf8"));
  const steps = [];
  const record = async (label, tool, args) => {
    const res = await dispatchTool(tool, args, { cwd });
    logStep(label, res);
    steps.push({ label, tool, args: { ...args, song: "[SongData omitted]" }, result: { ok: res.ok, code: res.code, message: res.message, artifacts: res.artifacts, metrics: res.metrics, warnings: res.warnings } });
    if (!res.ok) die(label, res);
    return res;
  };

  await record("render_still alternate", "render_still", { specPath: "examples/demo/alternate.spec.json", song, out: "out/demo/alternate.png" });
  await record("render_cover alternate", "render_cover", { specPath: "examples/demo/alternate.spec.json", out: "out/demo/alternate-cover.png" });
  await record("inspect_frame alternate.png", "inspect_frame", { path: "out/demo/alternate.png" });
  await record("inspect_frame alternate-cover.png", "inspect_frame", { path: "out/demo/alternate-cover.png" });

  let pixelDiff = null;
  const primary = path.join(ROOT, "out/demo/still.png");
  const alt = path.join(ROOT, "out/demo/alternate.png");
  if (fs.existsSync(primary) && fs.existsSync(alt)) {
    const pngjs = await import("pngjs");
    const PNG = pngjs.default?.PNG ?? pngjs.PNG;
    const a = PNG.sync.read(fs.readFileSync(primary));
    const b = PNG.sync.read(fs.readFileSync(alt));
    if (a.width !== b.width || a.height !== b.height) throw new Error(`still/alternate dimensions differ: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
    let changed = 0;
    let sumAbs = 0;
    let maxDelta = 0;
    const avg = (img) => {
      const s = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < img.data.length; i += 4) {
        s[0] += img.data[i];
        s[1] += img.data[i + 1];
        s[2] += img.data[i + 2];
        n++;
      }
      return s.map((v) => Math.round((v / n) * 100) / 100);
    };
    for (let i = 0; i < a.data.length; i += 4) {
      let d = 0;
      for (let c = 0; c < 3; c++) {
        const delta = Math.abs(a.data[i + c] - b.data[i + c]);
        sumAbs += delta;
        if (delta > maxDelta) maxDelta = delta;
        if (delta > d) d = delta;
      }
      if (d > 0) changed++;
    }
    pixelDiff = {
      width: a.width,
      height: a.height,
      totalPixels: a.width * a.height,
      differingPixels: changed,
      differingPct: Math.round((changed / (a.width * a.height)) * 10000) / 100,
      meanAbsDiffPerChannel: Math.round((sumAbs / (a.width * a.height * 3)) * 100) / 100,
      maxChannelDelta: maxDelta,
      primaryAverageRgb: avg(a),
      alternateAverageRgb: avg(b),
    };
  }

  const summary = { ok: true, code: "OK", generatedAt: new Date().toISOString(), alternateSpec: "examples/demo/alternate.spec.json", steps, pixelDiff };
  const summaryPath = path.join(ROOT, "out/demo/alternate-summary.json");
  fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.error("\n[alternate] done. Summary: out/demo/alternate-summary.json");
  if (pixelDiff) console.error(`[alternate] pixel diff vs primary still: ${pixelDiff.differingPixels}/${pixelDiff.totalPixels} px differ (${pixelDiff.differingPct}%), avg RGB ${pixelDiff.primaryAverageRgb.join("/")} -> ${pixelDiff.alternateAverageRgb.join("/")}`);
} catch (err) {
  console.error(`[alternate] ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
