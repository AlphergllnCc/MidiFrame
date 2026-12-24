#!/usr/bin/env node
/**
 * Spec Studio end-to-end smoke test.
 *
 * Build first:   npm run studio:build
 * Then run:      npm run ui:smoke
 *
 * It boots its own `dist/ui/server.js` on a free port, opens the built studio in
 * the Chrome Headless Shell that Remotion already downloaded, and exercises the
 * real UI: three-column layout, timeline seek/play, live theme + layout editing,
 * preset switch, MIDI upload → parse, Spec JSON download, and a real
 * render_cover click → PNG on disk. Writes out/ui-smoke.json and the screenshot
 * out/ui-spec-studio.png. Nothing here mocks the renderer or the backend.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { PNG } from "pngjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "out");
const REPORT = path.join(OUT, "ui-smoke.json");
const SHOT = path.join(OUT, "ui-spec-studio.png");
const SHOT_AGENT = path.join(OUT, "ui-spec-studio-agent.png");
const EXPORTED = path.join(OUT, "ui-exported-spec.json");
const DEMO_MIDI = path.join(ROOT, "examples", "demo", "demo-music.mid");
const startedAt = new Date().toISOString();
const result = {
  ok: false,
  tool: "ui-smoke",
  startedAt,
  finishedAt: null,
  durationMs: null,
  baseUrl: null,
  viewport: { width: 1920, height: 1080 },
  checks: {},
  measurements: {},
  artifacts: {},
  errors: [],
  notes: [],
};
const t0 = Date.now();
function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
function record(name, ok, detail) {
  result.checks[name] = ok === true;
  if (!ok) result.notes.push(`FAILED ${name}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  console.log(`[ui-smoke] ${ok ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 220)}` : ""}`);
}
function diffPng(a, b) {
  const A = PNG.sync.read(a), B = PNG.sync.read(b);
  if (A.width !== B.width || A.height !== B.height) return { sameSize: false, a: [A.width, A.height], b: [B.width, B.height], changed: -1, total: 0, pct: 0 };
  let changed = 0, sum = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]);
    if (d > 6) changed++;
    sum += d;
  }
  const total = A.width * A.height;
  return { sameSize: true, dims: [A.width, A.height], changed, total, pct: +((changed / total) * 100).toFixed(2), meanAbs: +((sum / total / 3).toFixed(2)) };
}
function findChrome() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  const remotionDir = path.join(ROOT, "node_modules", ".remotion", "chrome-headless-shell");
  if (fs.existsSync(remotionDir)) {
    for (const platform of fs.readdirSync(remotionDir)) {
      const platformDir = path.join(remotionDir, platform);
      try {
        for (const sub of fs.readdirSync(platformDir)) {
          const dir = path.join(platformDir, sub);
          if (!fs.statSync(dir).isDirectory()) continue;
          for (const file of fs.readdirSync(dir)) {
            if (file === "chrome-headless-shell.exe" || file === "chrome-headless-shell" || file === "headless_shell") candidates.push(path.join(dir, file));
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
  const home = os.homedir();
  for (const base of [path.join(home, ".cache", "remotion"), path.join(home, "AppData", "Local", "remotion")]) {
    if (!fs.existsSync(base)) continue;
    // Remotion caches are <base>/chrome-headless-shell/<platform>/...; search a few levels.
    const stack = [base];
    let guard = 0;
    while (stack.length && guard++ < 200) {
      const dir = stack.pop();
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(full);
        else if (e.name === "chrome-headless-shell.exe" || e.name === "chrome-headless-shell") candidates.push(full);
      }
    }
  }
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}
async function setNative(page, selector, value) {
  await page.locator(selector).first().evaluate((el, v) => {
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, String(value));
}
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  } catch {
    /* ignore */
  }
}

let server = null;
let browser = null;
try {
  fs.mkdirSync(OUT, { recursive: true });
  if (!fs.existsSync(path.join(ROOT, "dist", "studio", "index.html"))) throw new Error("dist/studio/index.html is missing. Run `npm run studio:build` first.");
  if (!fs.existsSync(path.join(ROOT, "dist", "ui", "server.js"))) throw new Error("dist/ui/server.js is missing. Run `npm run studio:build` first.");
  const chrome = findChrome();
  if (!chrome) throw new Error("No Chrome Headless Shell found. Run a render once (it downloads one) or set CHROME_PATH.");
  result.measurements.chrome = chrome.replace(ROOT, "<kit>");

  // ---- boot an isolated Studio server on a free port --------------------------------
  server = spawn(process.execPath, [path.join(ROOT, "dist", "ui", "server.js"), "--port", "0"], {
    cwd: ROOT,
    env: { ...process.env, MIDI_STUDIO_NO_OPEN: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "", stderr = "";
  server.stdout.on("data", (d) => (stdout += String(d)));
  server.stderr.on("data", (d) => (stderr += String(d)));
  let baseUrl = null;
  for (let i = 0; i < 80 && !baseUrl; i++) {
    const m = /Spec Studio: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(stdout);
    if (m) baseUrl = m[1];
    else await new Promise((r) => setTimeout(r, 200));
  }
  if (!baseUrl) throw new Error(`Studio server did not start. stderr: ${stderr.slice(-500)}`);
  result.baseUrl = baseUrl;
  const health = await fetch(`${baseUrl}api/health`).then((r) => r.json());
  record("server.health", health.ok === true && health.metrics?.studioBuilt === true, `studioBuilt=${health.metrics?.studioBuilt}`);

  browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") pageErrors.push(`console.error: ${m.text().slice(0, 300)}`);
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("#playerFrame", { timeout: 30000 });
  await page.waitForTimeout(1800);

  // ---- 1. three-column workbench + first paint ---------------------------------------
  const layout = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), right: Math.round(r.right) };
    };
    return {
      title: document.title,
      topbar: rect(".topbar"),
      left: rect(".panel.left"),
      center: rect(".center"),
      inspector: rect(".panel.right"),
      player: rect("#playerFrame"),
      presets: document.querySelectorAll("[data-preset]").length,
      tracks: document.querySelectorAll(".track-row").length,
      validation: document.querySelector("#validationChip")?.textContent?.trim(),
      bodyScroll: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight },
      viewport: { w: window.innerWidth, h: window.innerHeight },
    };
  });
  result.measurements.layout = layout;
  record(
    "layout.threeColumns",
    !!layout.left && !!layout.center && !!layout.inspector && layout.left.width >= 240 && layout.center.width >= 700 && layout.inspector.width >= 360 && layout.left.right <= layout.center.x + 1 && layout.center.right <= layout.inspector.x + 1,
    `left=${layout.left?.width}px center=${layout.center?.width}px inspector=${layout.inspector?.width}px`,
  );
  record("layout.noHorizontalOverflow", layout.bodyScroll.w <= layout.viewport.w + 1 && layout.bodyScroll.h <= layout.viewport.h + 1, `scroll=${layout.bodyScroll.w}x${layout.bodyScroll.h}`);
  record("layout.title", /Spec Studio/.test(layout.title), layout.title);
  record("layout.presetsAndTracks", layout.presets === 3 && layout.tracks === 5, `presets=${layout.presets} tracks=${layout.tracks}`);
  record("validation.initialValid", /Spec 有效/.test(layout.validation ?? ""), layout.validation);
  await page.screenshot({ path: path.join(OUT, "ui-smoke-initial.png") });

  // ---- 1b. AI hand-off entry: top-bar button + left-column hint open the same panel -----
  const hintVisible = await page.locator("#agentHint").isVisible();
  const topEntryVisible = await page.locator("#helpOpen").isVisible();
  await page.locator("#helpOpen").click();
  await page.waitForSelector("#helpModal", { timeout: 5000 });
  await page.waitForTimeout(350);
  const agentPanel = await page.evaluate(() => {
    const text = (sel) => document.querySelector(sel)?.textContent?.trim() ?? "";
    const btnEnabled = (sel) => {
      const el = document.querySelector(sel);
      return !!el && !el.disabled;
    };
    const cards = [...document.querySelectorAll("#helpModal .agent-card")].map((el) => el.id || "prompt");
    return {
      title: text("#helpModal h2"),
      cards: cards.length,
      mcpDisplay: text("#helpMcp"),
      cli: text("#helpCli"),
      prompt: document.querySelector("#helpPrompt")?.value ?? "",
      selfChecks: [...document.querySelectorAll("#agentSelfCheck li")].map((el) => ({ id: el.getAttribute("data-selfcheck"), text: el.textContent?.replace(/\s+/g, " ").trim() ?? "" })),
      buttons: { copyMcp: btnEnabled("#copyMcp"), copyPrompt: btnEnabled("#copyPrompt"), copyCli: btnEnabled("#copyCli"), close: btnEnabled("#helpClose") },
      hintText: text("#agentHint"),
      topEntryText: text("#helpOpen"),
    };
  });
  await page.screenshot({ path: SHOT_AGENT });
  const agentShotBuf = fs.readFileSync(SHOT_AGENT);
  const agentShotPng = PNG.sync.read(agentShotBuf);
  result.artifacts.agentShot = { path: SHOT_AGENT, bytes: agentShotBuf.length, width: agentShotPng.width, height: agentShotPng.height };
  const agentPanelOk =
    agentPanel.cards === 3 &&
    agentPanel.selfChecks.length === 3 &&
    /mcpServers/.test(agentPanel.mcpDisplay) &&
    agentPanel.mcpDisplay.includes("<path-to-kit>/dist/mcp/server.js") &&
    agentPanel.mcpDisplay.includes('"cwd"') &&
    agentPanel.cli.includes("node dist/cli/index.js describe_capabilities") &&
    agentPanel.cli.includes("parse_midi") &&
    agentPanel.cli.includes("npm run demo") &&
    ["describe_capabilities", "get_schema", "parse_midi", "validate_spec", "resolve_spec", "render_cover", "render_still", "render_video", "warnings"].every((k) => agentPanel.prompt.includes(k)) &&
    /render_video/.test(agentPanel.prompt) &&
    agentPanel.selfChecks.some((s) => s.text.includes("describe_capabilities")) &&
    agentPanel.selfChecks.some((s) => s.text.includes("get_schema --json")) &&
    agentPanel.selfChecks.some((s) => s.text.includes("parse_midi --midi examples/demo/demo-music.mid")) &&
    Object.values(agentPanel.buttons).every(Boolean);
  result.measurements.agentAccess = { hintVisible, topEntryVisible, shot: result.artifacts.agentShot, cards: agentPanel.cards, selfChecks: agentPanel.selfChecks.map((s) => s.id), buttons: agentPanel.buttons };
  record("agentAccess.modal", hintVisible && topEntryVisible && agentPanelOk, `cards=${agentPanel.cards} selfChecks=${agentPanel.selfChecks.length} hint=${hintVisible} top=${topEntryVisible}`);

  // Copy buttons must really write to the clipboard (MCP config + prompt), not just look nice.
  await page.locator("#copyMcp").click();
  await page.waitForTimeout(180);
  const mcpNote = await page.locator("#agentMcpCard .modal-label span").innerText();
  const mcpClip = await page.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch { return ""; } });
  await page.locator("#copyPrompt").click();
  await page.waitForTimeout(180);
  const promptClip = await page.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch { return ""; } });
  await page.waitForTimeout(180);
  await page.locator("#copyCli").click();
  await page.waitForTimeout(180);
  const cliClip = await page.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch { return ""; } });
  const promptClipNorm = promptClip.replace(/\r\n/g, "\n").trim();
  const copyOk =
    /已复制/.test(mcpNote) &&
    mcpClip.includes('"mcpServers"') &&
    mcpClip.includes("dist") &&
    mcpClip.includes('"cwd"') &&
    promptClipNorm === agentPanel.prompt.trim() &&
    cliClip.includes("node dist/cli/index.js describe_capabilities");
  result.measurements.agentCopy = { mcpNote: mcpNote.trim(), mcpClipHasConfig: mcpClip.includes('"mcpServers"'), promptClipMatches: promptClipNorm === agentPanel.prompt.trim(), cliClipHasCommand: cliClip.includes("node dist/cli/index.js describe_capabilities") };
  record("agentAccess.copy", copyOk, `MCP copied=${mcpClip.includes('"mcpServers"')} prompt copied=${promptClipNorm === agentPanel.prompt.trim()} CLI copied=${cliClip.includes("describe_capabilities")}`);
  await page.locator("#helpClose").click();
  await page.waitForSelector("#helpModal", { state: "detached", timeout: 5000 });
  // left-column hint must open the same panel
  await page.locator("#agentHint").click();
  await page.waitForSelector("#helpModal", { timeout: 5000 });
  await page.locator("#helpClose").click();
  await page.waitForSelector("#helpModal", { state: "detached", timeout: 5000 });
  await page.waitForTimeout(300);

  // ---- 2. timeline seek (the real Player must show SongData, not just chrome) --------
  const playerLoc = page.locator("#playerFrame");
  const shotZero = await playerLoc.screenshot();
  await setNative(page, "#seekSlider", 294);
  await page.waitForTimeout(950);
  const seek = await page.evaluate(() => ({
    frame: document.querySelector("#frameReadout")?.textContent?.trim(),
    bar: document.querySelector("#barBadge")?.textContent?.trim(),
    time: document.querySelector("#timeReadout")?.textContent?.replace(/\s+/g, " ").trim(),
  }));
  const shotContent = await playerLoc.screenshot();
  const seekDiff = diffPng(shotZero, shotContent);
  result.measurements.seek = { ...seek, diff: seekDiff };
  record("timeline.seek", /0294/.test(seek.frame ?? "") && /4 \/ 8/.test(seek.bar ?? "") && seekDiff.changed > 0, `frame=${seek.frame} bar=${seek.bar} changedPixels=${seekDiff.pct}%`);
  await page.screenshot({ path: path.join(OUT, "ui-smoke-content.png") });

  // ---- 3. live theme edit: accent colour -> Player pixel change ---------------------
  const accentSel = 'input[data-color="true"][data-path="theme.colors.accent"]';
  const accentBefore = await page.locator(accentSel).inputValue();
  await setNative(page, accentSel, "#ff4d8d");
  await page.waitForTimeout(950);
  const accentAfter = await page.locator(accentSel).inputValue();
  const shotAccent = await playerLoc.screenshot();
  const accentDiff = diffPng(shotContent, shotAccent);
  result.measurements.accent = { before: accentBefore, after: accentAfter, diff: accentDiff };
  record("liveEdit.themeAccent", accentAfter.toLowerCase() === "#ff4d8d" && accentDiff.changed > 0, `accent ${accentBefore}→${accentAfter}; ${accentDiff.changed}px changed`);

  // ---- 4. live layout edit: rules.playheadX -> Player pixel change ------------------
  await page.locator('[data-tab="layout"]').click();
  await page.waitForTimeout(450);
  const playheadSel = 'input[data-path="rules.playheadX"]';
  const playheadBefore = await page.locator(playheadSel).inputValue();
  await setNative(page, playheadSel, 250);
  await page.waitForTimeout(950);
  const playheadAfter = await page.locator(playheadSel).inputValue();
  const shotPlayhead = await playerLoc.screenshot();
  const playheadDiff = diffPng(shotAccent, shotPlayhead);
  result.measurements.playhead = { before: playheadBefore, after: playheadAfter, diff: playheadDiff };
  record("liveEdit.layoutPlayhead", playheadAfter === "250" && playheadDiff.changed > 0, `playheadX ${playheadBefore}→${playheadAfter}; ${playheadDiff.changed}px changed`);

  // ---- 5. playback: Player actually advances frames ---------------------------------
  await page.locator("#playToggle").click();
  await page.waitForTimeout(1300);
  const playingReadout = await page.locator("#frameReadout").innerText();
  await page.locator("#playToggle").click();
  await page.waitForTimeout(250);
  const pausedReadout = await page.locator("#frameReadout").innerText();
  const fPlaying = parseInt(playingReadout, 10);
  const fPaused = parseInt(pausedReadout, 10);
  result.measurements.playback = { playing: playingReadout, paused: pausedReadout };
  record("timeline.play", Number.isFinite(fPlaying) && fPlaying > 294 + 15 && Math.abs(fPaused - fPlaying) <= 12, `frame ${playingReadout} → paused ${pausedReadout}`);

  // ---- 6. preset switch (theme + layout from a different spec) ----------------------
  await page.locator('[data-preset="swiss"]').click();
  await page.waitForTimeout(1300);
  await page.locator('[data-tab="theme"]').click();
  await page.waitForTimeout(450);
  const swiss = await page.evaluate(() => ({
    accent: document.querySelector('input[data-color="true"][data-path="theme.colors.accent"]')?.value,
    bg: document.querySelector('input[data-color="true"][data-path="theme.colors.bg"]')?.value,
    active: document.querySelector(".preset-card.active")?.getAttribute("data-preset"),
    frame: document.querySelector("#frameReadout")?.textContent?.trim(),
    bars: document.querySelector("#barBadge")?.textContent?.trim(),
  }));
  result.measurements.swissPreset = swiss;
  record("preset.swiss", swiss.accent === "#e5352b" && swiss.bg === "#f2efe6" && swiss.active === "swiss" && /0000/.test(swiss.frame ?? ""), `accent=${swiss.accent} bg=${swiss.bg} frame=${swiss.frame}`);

  // ---- 7. clean reload → final screenshot → upload demo MIDI ------------------------
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#playerFrame", { timeout: 30000 });
  await page.waitForTimeout(1800);
  await setNative(page, "#seekSlider", 294);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: SHOT });
  const shotBuf = fs.readFileSync(SHOT);
  const shotPng = PNG.sync.read(shotBuf);
  result.artifacts.screenshot = { path: SHOT, bytes: shotBuf.length, width: shotPng.width, height: shotPng.height, sha256: sha256(shotBuf) };
  record("screenshot", shotPng.width === 1920 && shotPng.height === 1080 && shotBuf.length > 100_000, `${shotBuf.length} bytes ${shotPng.width}x${shotPng.height}`);

  const trackIdsBefore = await page.locator(".track-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-track-id")));
  await page.locator("#midiInput").setInputFiles(DEMO_MIDI);
  let uploadStatus = "";
  try {
    await page.waitForFunction(() => !!document.querySelector(".inline-status.ok, .inline-status.error"), { timeout: 20000 });
    uploadStatus = await page.locator(".inline-status").first().innerText();
  } catch {
    uploadStatus = "no inline status appeared";
  }
  await page.waitForTimeout(350);
  const upload = await page.evaluate(() => ({
    status: document.querySelector(".inline-status")?.textContent?.trim(),
    error: document.querySelector(".inline-status.error")?.textContent?.trim() ?? null,
    chips: [...document.querySelectorAll(".file-chips .chip")].map((c) => c.textContent?.replace(/\s+/g, " ").trim()),
    trackCount: document.querySelectorAll(".track-row").length,
    trackIds: [...document.querySelectorAll(".track-row")].map((e) => e.getAttribute("data-track-id")),
    trackNames: [...document.querySelectorAll(".track-row")].map((e) => e.getAttribute("data-track-name")),
    midiName: document.querySelector('[data-testid="midi-input"]')?.files?.[0]?.name ?? null,
  }));
  result.measurements.upload = { ...upload, status: upload.status ?? uploadStatus, trackIdsBefore };
  record("upload.demoMidi", /已解析 5 条轨道/.test(upload.status ?? uploadStatus) && upload.trackCount === 5 && (upload.midiName === "demo-music.mid" || (upload.chips ?? []).some((c) => /demo-music\.mid/.test(c))), `status=${upload.status ?? uploadStatus}; tracks=${upload.trackCount}`);

  // ---- 8. export Spec JSON download -------------------------------------------------
  let exported = null;
  try {
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.locator("#exportSpec").click()]);
    await download.saveAs(EXPORTED);
    const text = fs.readFileSync(EXPORTED, "utf8");
    exported = JSON.parse(text);
    result.artifacts.exportedSpec = { path: EXPORTED, bytes: Buffer.byteLength(text), suggestedName: download.suggestedFilename(), keys: Object.keys(exported).slice(0, 12) };
    const exportOk = exported.schemaVersion === "0.1" && typeof exported.project?.title === "string" && Array.isArray(exported.blocks?.order) && exported.theme?.colors && exported.layout?.width === 1920 && exported.rules?.playheadX === 380 && exported.blocks?.order?.length === 7;
    record("export.specJson", exportOk, `${download.suggestedFilename()} ${Buffer.byteLength(text)} bytes`);
  } catch (e) {
    record("export.specJson", false, e.message);
  }

  // ---- 9. render cover from the Studio UI (real Remotion → PNG) --------------------
  const beforeCoverFiles = new Set(fs.existsSync(path.join(OUT, "studio")) ? fs.readdirSync(path.join(OUT, "studio")).filter((f) => f.startsWith("cover-") && f.endsWith(".png")) : []);
  await page.locator("#renderCover").click();
  let renderState = "none";
  try {
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="render-status"]');
      return !!el && ["done", "error"].includes(el.getAttribute("data-state") ?? "");
    }, { timeout: 180000 });
    renderState = await page.locator('[data-testid="render-status"]').getAttribute("data-state");
  } catch {
    renderState = "timeout";
  }
  await page.waitForTimeout(500);
  const renderText = (await page.locator('[data-testid="render-status"]').innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 500);
  const afterCoverFiles = fs.readdirSync(path.join(OUT, "studio")).filter((f) => f.startsWith("cover-") && f.endsWith(".png"));
  const newCover = afterCoverFiles.find((f) => !beforeCoverFiles.has(f));
  let cover = null;
  if (newCover) {
    const abs = path.join(OUT, "studio", newCover);
    const buf = fs.readFileSync(abs);
    const png = PNG.sync.read(buf);
    cover = { path: abs, bytes: buf.length, width: png.width, height: png.height, sha256: sha256(buf) };
    result.artifacts.renderedCover = cover;
  }
  const links = await page.locator("[data-artifact-link]").evaluateAll((els) => els.map((e) => ({ kind: e.getAttribute("data-artifact-link"), href: e.getAttribute("href"), text: e.textContent?.trim() })));
  result.measurements.renderCover = { state: renderState, text: renderText, links, newCover: cover };
  record("render.coverFromUi", renderState === "done" && !!cover && cover.width === 1920 && cover.height === 1080 && cover.bytes > 100_000, renderState === "done" && cover ? `${cover.bytes} bytes ${cover.width}x${cover.height} · ${renderText.slice(0, 120)}` : renderText || renderState);

  // ---- 10. MP4 button is wired (not clicked by default: slow; see README). ----------
  const videoBtn = page.locator("#renderVideo");
  const videoBtnInfo = { present: (await videoBtn.count()) === 1, enabled: await videoBtn.isEnabled(), text: (await videoBtn.innerText()).trim() };
  result.measurements.videoButton = videoBtnInfo;
  record("render.videoButtonWired", videoBtnInfo.present && videoBtnInfo.enabled, `button "${videoBtnInfo.text}" enabled; MP4 e2e is not part of this fast smoke (see README)`);

  // ---- errors / finalize ------------------------------------------------------------
  result.measurements.pageErrors = pageErrors;
  record("console.clean", pageErrors.length === 0, pageErrors.length ? pageErrors.slice(0, 3).join(" | ") : "no pageerror / console.error");
  result.ok = Object.values(result.checks).every((v) => v === true);
} catch (e) {
  result.errors.push(e instanceof Error ? `${e.message}` : String(e));
  result.notes.push("ui-smoke aborted with an exception; see errors");
  console.error("[ui-smoke] ERROR", e);
} finally {
  try {
    if (browser) await browser.close();
  } catch {
    /* ignore */
  }
  killTree(server);
  result.finishedAt = new Date().toISOString();
  result.durationMs = Date.now() - t0;
  fs.writeFileSync(REPORT, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.log(`[ui-smoke] wrote ${path.relative(ROOT, REPORT)} · ok=${result.ok} · ${(result.durationMs / 1000).toFixed(1)}s`);
  if (!result.ok) process.exitCode = 1;
}
