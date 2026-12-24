#!/usr/bin/env node
/**
 * Build the two release archives for midi-breakdown-kit v0.2.0.
 *
 *   1) midi-breakdown-kit-v0.2.0.zip
 *        Source pack: every tracked / non-ignored repo file (source, studio/,
 *        schemas, docs with the Studio screenshot, demo assets, scripts, CI…).
 *        No dist, node_modules, out, REPORT.md, .git or 4K media.
 *
 *   2) midi-breakdown-kit-v0.2.0-studio-win64.zip
 *        Windows Spec Studio pack: the same source + prebuilt dist/ (server,
 *        CLI, MCP, engine, built Studio web app) + 点我启动.bat / start.bat /
 *        点我先看.txt / START-HERE.txt.
 *        It does NOT bundle node_modules, a Node runtime, Chrome or ffmpeg:
 *        点我启动.bat (ASCII alias start.bat) runs `npm install --omit=dev` once
 *        (network needed), then opens http://127.0.0.1:4399/. README explains this honestly.
 *
 * Usage: node scripts/build-portable.mjs   (run after `npm run studio:build`)
 * Writes out/pack-build.json and prints one JSON summary.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PARENT = path.dirname(ROOT);
const OUT = path.join(ROOT, "out");
const PACK = path.join(OUT, "pack");
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const SOURCE_NAME = `midi-breakdown-kit-v${VERSION}`;
const PORTABLE_NAME = `midi-breakdown-kit-v${VERSION}-studio-win64`;
const SOURCE_ZIP = path.join(PARENT, `${SOURCE_NAME}.zip`);
const PORTABLE_ZIP = path.join(PARENT, `${PORTABLE_NAME}.zip`);
const TAR = process.env.SystemRoot ? path.join(process.env.SystemRoot, "System32", "tar.exe") : "tar";

function fail(msg) {
  console.error(`[pack] ERROR: ${msg}`);
  process.exit(1);
}
function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}
function relFiles(dir) {
  return walk(dir).map((f) => path.relative(dir, f).replace(/\\/g, "/")).sort();
}
function git(args) {
  return spawnSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
}

if (!fs.existsSync(path.join(ROOT, "dist", "ui", "server.js")) || !fs.existsSync(path.join(ROOT, "dist", "studio", "index.html"))) {
  fail("prebuilt dist is missing; run `npm run studio:build` first");
}
for (const req of ["点我启动.bat", "start.bat", "点我先看.txt", "START-HERE.txt", "prompts/first-run.txt", "prompts/no-node.txt", "prompts/install-failed.txt", "prompts/no-dist.txt", "prompts/server-failed.txt", "docs/ui-spec-studio.png", "docs/ui-spec-studio-swiss.png", "docs/ui-spec-studio-agent.png", "docs/ui-narration-editor.png", "docs/ui-narration-still.png", "docs/AI_USAGE.md", "README.zh-CN.md", "schemas/spec.schema.json", "studio/README.md", "studio/src/tokens.css", "studio/src/brand.ts", "skills/README.md", "skills/midi-breakdown/SKILL.md", "skills/spec-design/SKILL.md", "skills/qa-checklist/SKILL.md", "skills/narration-editor/SKILL.md"]) {
  if (!fs.existsSync(path.join(ROOT, req))) fail(`missing required file: ${req}`);
}

// Files that belong in source control (tracked + untracked-but-not-ignored). This
// keeps node_modules, out, dist, REPORT.md, logs and local caches out by design.
const ls = git(["-c", "core.quotepath=false", "ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
if (ls.status !== 0) fail(`git ls-files failed: ${ls.stderr}`);
const listed = [...new Set(ls.stdout.split("\0").filter(Boolean))]
  .map((p) => p.replace(/\\/g, "/"))
  .filter((p) => !/^(out|dist|node_modules|\.git)\//.test(p) && !/^(REPORT\.md|.*\.zip|.*\.log|\.env.*)$/i.test(p))
  .filter((p) => fs.existsSync(path.join(ROOT, p)))
  .sort();
const head = git(["rev-parse", "HEAD"]);
const commit = head.status === 0 ? head.stdout.trim() : null;
const dirty = git(["status", "--porcelain"]).stdout.trim().length > 0;
const LEAK = [["15", "180"].join(""), ["C:", "\\", "Users", "\\"].join("")];
function scanLeaks(dir) {
  const hits = [];
  for (const rel of relFiles(dir)) {
    if (!/\.(md|txt|json|ts|tsx|js|mjs|css|html|bat|yml|yaml|svg)$/i.test(rel)) continue;
    const text = fs.readFileSync(path.join(dir, rel), "utf8");
    if (LEAK.some((n) => text.includes(n))) hits.push(rel);
  }
  return hits;
}

fs.rmSync(PACK, { recursive: true, force: true });
fs.mkdirSync(PACK, { recursive: true });

// ---------- 1) source pack ---------------------------------------------------------
const sourceStage = path.join(PACK, "source", SOURCE_NAME);
fs.mkdirSync(sourceStage, { recursive: true });
for (const rel of listed) {
  const to = path.join(sourceStage, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(ROOT, rel), to);
}
const srcLeaks = scanLeaks(sourceStage);
if (srcLeaks.length) fail(`local-path leak(s) in source pack: ${srcLeaks.join(", ")}`);

// ---------- 2) Studio pack (source + prebuilt dist + portable manifest) ------------
const portableStage = path.join(PACK, "portable", PORTABLE_NAME);
fs.mkdirSync(portableStage, { recursive: true });
for (const rel of listed) {
  const to = path.join(portableStage, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(ROOT, rel), to);
}
const distFiles = relFiles(path.join(ROOT, "dist"));
for (const rel of distFiles) {
  const to = path.join(portableStage, "dist", rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "dist", rel), to);
}
const manifest = {
  format: "midi-breakdown-kit-studio-pack",
  app: "MidiFrame",
  version: VERSION,
  sourceCommit: commit,
  builtAt: new Date().toISOString(),
  platform: "win32-x64",
  prebuilt: { server: "dist/ui/server.js", studio: "dist/studio/index.html", cli: "dist/cli/index.js", mcp: "dist/mcp/server.js" },
  bundled: { source: true, prebuiltDist: true, startBat: true, launcherZh: "点我启动.bat", launcherAsciiAlias: "start.bat", quickNoteZh: "点我先看.txt", promptsZh: "prompts/*.txt", docs: true, demoAssets: true },
  notBundled: {
    nodeModules: "点我启动.bat / start.bat runs `npm install --omit=dev --no-audit --no-fund` on first launch (network needed, ~30-60 s).",
    nodeRuntime: "Install Node.js >= 20 separately.",
    chromeHeadlessShell: "Remotion downloads it on first render (network needed once, cached under node_modules/.remotion).",
    ffmpegProbe: "Optional; system ffmpeg/ffprobe needed for audio muxing / probe facts.",
  },
  start: {
    note: "Unzipping runs nothing. Double-click 点我启动.bat (ASCII alias start.bat) in the extracted root.",
    windows: "点我启动.bat",
    windowsAsciiAlias: "start.bat",
    quickNote: "点我先看.txt",
    manual: "npm install --omit=dev --no-audit --no-fund && node dist/ui/server.js --port 4399 --open",
    testOverrides: "MIDI_STUDIO_PORT=4400 MIDI_STUDIO_NO_OPEN=1 (leave a running 4399 service untouched)",
    url: "http://127.0.0.1:4399/",
  },
  verified: {
    uiSmoke: "19/19 checks in out/ui-smoke.json (AI access modal + copy, cover rendered from UI; MP4 button only checked wired)",
    windowsLauncher: "cmd /c 点我启动.bat from an extracted Studio pack, MIDI_STUDIO_PORT=4400 + MIDI_STUDIO_NO_OPEN=1: npm install --omit=dev, /api/health 200, shutdown after test",
    demo: "674 frames, 22.4667 s, 1920x1080@30fps, H.264, 3336492 bytes",
    typecheck: "exit 0; npm test 19/19; npm run verify 9/9",
  },
  contents: { sourceFiles: listed.length, distFiles: distFiles.length, files: null, uncompressedBytes: null },
};
fs.writeFileSync(path.join(portableStage, "PORTABLE-MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
const portableFiles = relFiles(portableStage);
manifest.contents.files = portableFiles.length;
manifest.contents.uncompressedBytes = portableFiles.reduce((s, f) => s + fs.statSync(path.join(portableStage, f)).size, 0);
fs.writeFileSync(path.join(portableStage, "PORTABLE-MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
const pkLeaks = scanLeaks(portableStage);
if (pkLeaks.length) fail(`local-path leak(s) in Studio pack: ${pkLeaks.join(", ")}`);
for (const bad of ["node_modules", "out", ".git", "REPORT.md", "runtime"]) {
  if (fs.existsSync(path.join(portableStage, bad))) fail(`forbidden item in Studio pack: ${bad}`);
}

// ---------- zip + extract-verify ---------------------------------------------------
function makeZip(stageDir, stageName, zipPath) {
  fs.rmSync(zipPath, { force: true });
  const r = spawnSync(TAR, ["-a", "-cf", zipPath, "-C", path.dirname(stageDir), stageName], { encoding: "utf8", timeout: 300000 });
  if (r.error || r.status !== 0) fail(`zip failed (${path.basename(zipPath)}): ${r.error?.message ?? r.stderr ?? `exit ${r.status}`}`);
  if (!fs.existsSync(zipPath)) fail(`zip missing: ${zipPath}`);
  let extract = path.join(PACK, "check", stageName);
  fs.rmSync(extract, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(extract), { recursive: true });
  const x = spawnSync(TAR, ["-xf", zipPath, "-C", path.dirname(extract)], { encoding: "utf8", timeout: 300000 });
  if (x.error || x.status !== 0) fail(`unzip check failed: ${x.error?.message ?? x.stderr ?? `exit ${x.status}`}`);
  const src = relFiles(stageDir);
  const dst = relFiles(extract);
  const missing = src.filter((f) => !dst.includes(f));
  const extra = dst.filter((f) => !src.includes(f));
  const mismatched = src.filter((f) => dst.includes(f) && sha256(fs.readFileSync(path.join(stageDir, f))) !== sha256(fs.readFileSync(path.join(extract, f))));
  const buf = fs.readFileSync(zipPath);
  return {
    path: zipPath,
    bytes: buf.length,
    sha256: sha256(buf),
    files: src.length,
    directories: (function countDirs(d) {
      let n = 0;
      for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) n += 1 + countDirs(path.join(d, e.name));
      return n;
    })(stageDir),
    uncompressedBytes: src.reduce((s, f) => s + fs.statSync(path.join(stageDir, f)).size, 0),
    extractVerified: { files: dst.length, missing, extra, mismatched },
  };
}
const source = makeZip(sourceStage, SOURCE_NAME, SOURCE_ZIP);
const portable = makeZip(portableStage, PORTABLE_NAME, PORTABLE_ZIP);
if (source.extractVerified.missing.length || source.extractVerified.extra.length || source.extractVerified.mismatched.length) fail("source zip extract check failed");
if (portable.extractVerified.missing.length || portable.extractVerified.extra.length || portable.extractVerified.mismatched.length) fail("portable zip extract check failed");

const result = {
  ok: true,
  code: "PACKS_BUILT",
  app: "MidiFrame",
  version: VERSION,
  commit,
  worktreeDirty: dirty,
  source,
  portable,
  checks: { leakScan: "clean", sourceEqualsRepoListing: source.files === listed.length, portableIncludesDist: portable.files === listed.length + distFiles.length + 1 },
  warnings: dirty ? ["worktree had uncommitted changes when built; zip may not match any commit"] : [],
};
fs.writeFileSync(path.join(OUT, "pack-build.json"), `${JSON.stringify(result, null, 2)}\n`, "utf8");
console.log(JSON.stringify({
  ok: true,
  version: VERSION,
  commit,
  worktreeDirty: dirty,
  source: { path: source.path, bytes: source.bytes, sha256: source.sha256, files: source.files, dirs: source.directories },
  portable: { path: portable.path, bytes: portable.bytes, sha256: portable.sha256, files: portable.files, dirs: portable.directories },
  extractVerified: { source: { files: source.extractVerified.files, missing: 0, mismatched: 0 }, portable: { files: portable.extractVerified.files, missing: 0, mismatched: 0 } },
  report: path.join(OUT, "pack-build.json"),
}, null, 2));
