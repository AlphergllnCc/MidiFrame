#!/usr/bin/env node
/**
 * npm run verify — reproducible acceptance checks for the rendered demo and the AI interfaces.
 * Assumes `npm run demo` and `npm run demo:alternate` have produced out/demo/*.
 * Writes out/verify-report.json and exits non-zero if any required check fails.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const checks = [];
const startedAt = Date.now();

function check(id, ok, detail, evidence) {
  checks.push({ id, ok: Boolean(ok), detail, ...(evidence !== undefined ? { evidence } : {}) });
  console.log(`[verify] ${ok ? "PASS" : "FAIL"} ${id} — ${detail}`);
}

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function runCli(args, timeoutMs = 120000) {
  return spawnSync(process.execPath, ["dist/cli/index.js", ...args], { cwd: ROOT, encoding: "utf8", timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
}

function parseOneLine(stdout) {
  const lines = String(stdout ?? "").trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length !== 1) return { error: `expected exactly one stdout line, got ${lines.length}` };
  try {
    return { value: JSON.parse(lines[0]), lines: lines.length };
  } catch (err) {
    return { error: `stdout is not JSON: ${err.message}` };
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "out" || entry.name === ".git") continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

function avgRgb(img) {
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    s[0] += img.data[i];
    s[1] += img.data[i + 1];
    s[2] += img.data[i + 2];
    n++;
  }
  return s.map((v) => Math.round((v / n) * 100) / 100);
}

function diffPngs(pngjs, pathA, pathB) {
  const PNG = pngjs.default?.PNG ?? pngjs.PNG;
  const a = PNG.sync.read(fs.readFileSync(pathA));
  const b = PNG.sync.read(fs.readFileSync(pathB));
  if (a.width !== b.width || a.height !== b.height) return { error: `dimensions differ: ${a.width}x${a.height} vs ${b.width}x${b.height}` };
  let changed = 0;
  let sumAbs = 0;
  let maxDelta = 0;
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
  const total = a.width * a.height;
  return {
    width: a.width,
    height: a.height,
    totalPixels: total,
    differingPixels: changed,
    differingPct: Math.round((changed / total) * 10000) / 100,
    meanAbsDiffPerChannel: Math.round((sumAbs / (total * 3)) * 100) / 100,
    maxChannelDelta: maxDelta,
    aAverageRgb: avgRgb(a),
    bAverageRgb: avgRgb(b),
  };
}

try {
  // 0. Build (fresh, so the verification is against source, not a stale dist).
  const build = spawnSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
  check("build", build.status === 0, `tsc exit ${build.status}`, { stderr: (build.stderr || "").slice(-800) });
  if (build.status !== 0) throw new Error("build failed; cannot continue verification");

  const api = await import("../dist/api.js");
  const { dispatchTool, checkSchemaObject, assertSchemaIsValid, loadSchema } = api;
  const cwd = ROOT;

  // 1. CLI describe_capabilities: stdout is exactly one parseable JSON line, stderr is clean.
  const desc = runCli(["describe_capabilities"]);
  const descParsed = parseOneLine(desc.stdout);
  const cap = descParsed.value;
  const envKeys = ["ok", "code", "artifacts", "metrics", "warnings", "logs"];
  const envOk = cap && envKeys.every((k) => k in cap);
  const expectedTools = ["describe_capabilities", "get_schema", "validate_spec", "resolve_spec", "parse_midi", "render_cover", "render_still", "render_video", "inspect_frame",
    "get_song_summary", "get_song_range", "patch_spec", "render_contact_sheet"];
  const toolNames = (cap?.tools ?? []).map((t) => t.name ?? t);
  const blockNames = (cap?.blocks ?? []).map((b) => b.name ?? b);
  check(
    "cli_describe_capabilities",
  desc.status === 0 && !descParsed.error && cap?.ok === true && envOk && expectedTools.every((t) => toolNames.includes(t)) && toolNames.length === expectedTools.length && blockNames.length === 8 && blockNames.includes("narration") && String(desc.stderr ?? "").trim() === "",
    `exit ${desc.status}; stdout lines=${descParsed.lines}; stderr bytes=${Buffer.byteLength(desc.stderr ?? "")}; tools=${toolNames.length}; blocks=${blockNames.length}`,
    { tools: toolNames, blocks: blockNames, version: cap?.version, specVersion: cap?.specVersion, stdoutBytes: Buffer.byteLength(desc.stdout ?? "") },
  );

  // 2. get_schema through the CLI + self-validation with Ajv 2020 meta-schema.
  const schemaCases = [
    { label: "spec", args: { name: "spec" }, kind: "spec" },
    { label: "input", args: { name: "input" }, kind: "input" },
    { label: "output", args: { name: "output" }, kind: "output" },
    { label: "input:render_still", args: { name: "input", tool: "render_still" }, kind: "input" },
  ];
  const schemaEvidence = [];
  let schemaAllOk = true;
  for (const sc of schemaCases) {
    const r = runCli(["get_schema", "--json", JSON.stringify(sc.args)]);
    const p = parseOneLine(r.stdout);
    const schema = p.value?.schema;
    const meta = schema ? checkSchemaObject(schema) : { valid: false, error: p.error ?? "schema missing" };
    const isObjSchema = Boolean(schema && typeof schema === "object" && (schema.type === "object" || schema.properties || schema.$ref));
    const ok = r.status === 0 && p.value?.ok === true && meta.valid && isObjSchema;
    schemaEvidence.push({ label: sc.label, ok, code: p.value?.code, schemaId: schema?.$id, schemaTitle: schema?.title, schemaType: schema?.type, ajvValid: meta.valid, error: meta.error ?? p.error ?? null });
    if (!ok) schemaAllOk = false;
  }
  let bundledOk = true;
  let bundledError = null;
  try {
    for (const name of ["spec", "input", "output"]) {
      assertSchemaIsValid(name);
      const res = checkSchemaObject(loadSchema(name));
      if (!res.valid) {
        bundledOk = false;
        bundledError = `${name}: ${res.error}`;
      }
    }
  } catch (err) {
    bundledOk = false;
    bundledError = String(err?.message ?? err);
  }
  const specJsonFile = fs.existsSync(path.join(ROOT, "schemas/spec.schema.json"));
  check("get_schema_self_valid", schemaAllOk && bundledOk && specJsonFile, `4 get_schema calls: Ajv meta-schema valid=${schemaAllOk}; bundled spec/input/output valid=${bundledOk}`, { cases: schemaEvidence, bundledError });

  // 3. Artifacts exist, are non-empty, and inspect_frame reports real dimensions/frames.
  const expectedFiles = ["out/demo/cover.png", "out/demo/still.png", "out/demo/demo.mp4", "out/demo/alternate.png", "out/demo/alternate-cover.png"];
  const files = {};
  for (const rel of expectedFiles) {
    const abs = path.join(ROOT, rel);
    files[rel] = fs.existsSync(abs) ? fs.statSync(abs).size : 0;
  }
  const inspects = {};
  for (const rel of ["out/demo/cover.png", "out/demo/still.png", "out/demo/alternate.png"]) {
    const res = await dispatchTool("inspect_frame", { path: rel }, { cwd });
    inspects[rel] = { ok: res.ok, code: res.code, file: res.file ?? null, metrics: res.metrics ?? null };
  }
  const vid = await dispatchTool("inspect_frame", { path: "out/demo/demo.mp4" }, { cwd });
  inspects["out/demo/demo.mp4"] = { ok: vid.ok, code: vid.code, file: vid.file ?? null, metrics: vid.metrics ?? null };
  const coverFile = inspects["out/demo/cover.png"].file;
  const stillFile = inspects["out/demo/still.png"].file;
  const altFile = inspects["out/demo/alternate.png"].file;
  const vf = inspects["out/demo/demo.mp4"].file;
  const imagesOk = [coverFile, stillFile, altFile].every((f) => f && f.width === 1920 && f.height === 1080 && f.bytes > 0);
  const videoOk = Boolean(vf && vf.width === 1920 && vf.height === 1080 && vf.fps === 30 && typeof vf.nbFrames === "number" && vf.nbFrames >= 30 && vf.durationSec >= 1 && vf.bytes > 0);
  check("artifacts_and_inspect_frame", imagesOk && videoOk && Object.values(files).every((b) => b > 0), `images 1920x1080=${imagesOk}; video=${vf ? `${vf.width}x${vf.height} @${vf.fps}fps, ${vf.nbFrames} frames, ${vf.durationSec}s, ${vf.codec}, audio=${vf.hasAudio}` : "missing"}`, { files, cover: coverFile, still: stillFile, alternate: altFile, video: vf });

  // 4. Pixel/layout difference between primary and alternate spec.
  const pngjs = await import("pngjs");
  const stillDiff = diffPngs(pngjs, path.join(ROOT, "out/demo/still.png"), path.join(ROOT, "out/demo/alternate.png"));
  const coverDiff = fs.existsSync(path.join(ROOT, "out/demo/alternate-cover.png")) ? diffPngs(pngjs, path.join(ROOT, "out/demo/cover.png"), path.join(ROOT, "out/demo/alternate-cover.png")) : { error: "alternate-cover.png missing" };
  const stillDiffOk = !stillDiff.error && stillDiff.differingPixels > 0 && stillDiff.meanAbsDiffPerChannel > 1 && stillDiff.aAverageRgb.join(",") !== stillDiff.bAverageRgb.join(",");
  const coverDiffOk = !coverDiff.error && coverDiff.differingPixels > 0;
  check("alternate_theme_layout_diff", stillDiffOk && coverDiffOk, stillDiff.error ? `still diff error: ${stillDiff.error}` : `still: ${stillDiff.differingPixels}/${stillDiff.totalPixels} px differ (${stillDiff.differingPct}%), mean |Δ|=${stillDiff.meanAbsDiffPerChannel}, avg RGB ${stillDiff.aAverageRgb.join("/")} → ${stillDiff.bAverageRgb.join("/")}; cover: ${coverDiff.differingPixels ?? "?"} px differ`, { still: stillDiff, cover: coverDiff });

  // 5. Source hygiene: banned reference names / user paths, and default hex colors only in src/spec/defaults.ts.
  const srcFiles = walk(path.join(ROOT, "src")).filter((f) => /\.(ts|tsx|js|mjs|json)$/i.test(f));
  const bannedRef = /Unfinished|Mineral|harbor|endserenading|mokirin/i;
  const bannedHits = [];
  const hexHits = [];
  const hexRe = /#[0-9a-fA-F]{3,8}\b/g;
  for (const file of srcFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    const text = fs.readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (bannedRef.test(line)) bannedHits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 140)}`);
      bannedRef.lastIndex = 0;
      if (rel !== "src/spec/defaults.ts" && hexRe.test(line)) hexHits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 140)}`);
      hexRe.lastIndex = 0;
    });
  }
  const defaultsHasHex = /#[0-9a-fA-F]{6}\b/.test(fs.readFileSync(path.join(ROOT, "src/spec/defaults.ts"), "utf8"));
  check("source_hygiene", bannedHits.length === 0 && hexHits.length === 0 && defaultsHasHex, `src files scanned=${srcFiles.length}; banned reference hits=${bannedHits.length}; hex-color literals outside defaults=${hexHits.length}`, { bannedHits: bannedHits.slice(0, 10), hexHits: hexHits.slice(0, 10), defaultsHasHex });

  // 5b. No local user name / absolute user path in release files (README, docs, src, examples, scripts, schemas, CI).
  const userNeedle = ["15", "180"].join("");
  const winUserNeedle = ["C:", String.fromCharCode(92), "Users", String.fromCharCode(92)].join("");
  const releaseFiles = [
    "README.md",
    "README.zh-CN.md",
    "LICENSE",
    "NOTICE.md",
    "package.json",
    "tsconfig.json",
    ".gitignore",
    ...["docs", "src", "examples", "schemas", "scripts", "skill", "skills", "studio/src", ".github"].flatMap((d) => (fs.existsSync(path.join(ROOT, d)) ? walk(path.join(ROOT, d)) : [])),
  ].filter((p) => {
    const abs = path.isAbsolute(p) ? p : path.join(ROOT, p);
    return fs.existsSync(abs) && !/\.(png|jpg|jpeg|webp|mid|mp4|woff2?|ttf|otf)$/i.test(p) && !p.endsWith("package-lock.json");
  });
  const leakHits = [];
  for (const rel of releaseFiles) {
    const abs = path.isAbsolute(rel) ? rel : path.join(ROOT, rel);
    let text;
    try {
      text = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    if (text.includes(userNeedle) || text.includes(winUserNeedle) || /\/Users\//.test(text)) leakHits.push(path.relative(ROOT, abs).replace(/\\/g, "/"));
  }
  check("no_local_paths_in_release_files", leakHits.length === 0, `release text files scanned=${releaseFiles.length}; files with user name / absolute user path=${leakHits.length}`, { leakHits });

  // 6. MCP stdio smoke: initialize + tools/list + tools/call; result written to out/mcp-smoke.json.
  const mcpRun = spawnSync(process.execPath, ["scripts/mcp-smoke.mjs"], { cwd: ROOT, encoding: "utf8", timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  let mcp = null;
  try {
    mcp = readJson("out/mcp-smoke.json");
  } catch {
    /* handled below */
  }
  const mcpOk = mcpRun.status === 0 && mcp?.ok === true && mcp?.checks && Object.values(mcp.checks).every(Boolean) && (mcp.steps ?? []).some((s) => s.step === "tools/call describe_capabilities");
  check("mcp_stdio_smoke", Boolean(mcpOk), `exit ${mcpRun.status}; code=${mcp?.code}; checks=${JSON.stringify(mcp?.checks ?? {})}; steps=${(mcp?.steps ?? []).length}`, { mcpSmoke: "out/mcp-smoke.json", checks: mcp?.checks, steps: (mcp?.steps ?? []).map((s) => s.step), elapsedMs: mcp?.elapsedMs });

  // 7. Demo summary is consistent with the files just inspected.
  let demoSummary = null;
  try {
    demoSummary = readJson("out/demo/summary.json");
  } catch {
    demoSummary = null;
  }
  const demoOk = Boolean(demoSummary && demoSummary.ok === true && demoSummary.steps.length >= 6 && demoSummary.artifacts.some((a) => a.kind === "mp4"));
  check("demo_summary", demoOk, demoSummary ? `steps=${demoSummary.steps.length}; artifacts=${demoSummary.artifacts.length}` : "out/demo/summary.json missing");

  const failed = checks.filter((c) => !c.ok);
  const report = {
    ok: failed.length === 0,
    code: failed.length === 0 ? "VERIFY_OK" : "VERIFY_FAILED",
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    passed: checks.length - failed.length,
    total: checks.length,
    failed: failed.map((c) => c.id),
    checks,
    artifacts: {
      "out/demo/cover.png": files["out/demo/cover.png"],
      "out/demo/still.png": files["out/demo/still.png"],
      "out/demo/demo.mp4": files["out/demo/demo.mp4"],
      "out/demo/alternate.png": files["out/demo/alternate.png"],
      "out/demo/alternate-cover.png": files["out/demo/alternate-cover.png"],
    },
    pixelDiff: { still: stillDiff, cover: coverDiff },
    video: vf,
  };
  fs.mkdirSync(path.join(ROOT, "out"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "out/verify-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`\n[verify] ${report.ok ? "OK" : "FAILED"}: ${report.passed}/${report.total} checks passed in ${report.elapsedMs}ms -> out/verify-report.json`);
  process.exit(report.ok ? 0 : 1);
} catch (err) {
  const report = { ok: false, code: "VERIFY_FAILED", generatedAt: new Date().toISOString(), elapsedMs: Date.now() - startedAt, message: err instanceof Error ? err.stack ?? err.message : String(err), checks, artifacts: {} };
  fs.mkdirSync(path.join(ROOT, "out"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "out/verify-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.error(`[verify] FAILED before completion: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
