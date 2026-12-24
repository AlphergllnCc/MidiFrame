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
const SHOT_NARRATION = path.join(OUT, "ui-narration-editor.png");
const NARRATION_EXPORT = path.join(OUT, "ui-narration-export.json");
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
      brandTitle: getComputedStyle(document.querySelector(".brand-title")).fontSize,
      brandLogo: (() => { const el = document.querySelector(".brand-logo"); if (!el) return null; return { src: el.getAttribute("src"), natural: [el.naturalWidth, el.naturalHeight], rendered: [Math.round(el.getBoundingClientRect().width), Math.round(el.getBoundingClientRect().height)] }; })(),
      field: getComputedStyle(document.documentElement).getPropertyValue("--field").trim(),
      paper: getComputedStyle(document.documentElement).getPropertyValue("--paper").trim(),
      deep: getComputedStyle(document.documentElement).getPropertyValue("--deep").trim(),
      amber: getComputedStyle(document.documentElement).getPropertyValue("--amber").trim(),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      agentBg: getComputedStyle(document.querySelector("#helpOpen")).backgroundColor,
      panelRadius: getComputedStyle(document.querySelector(".panel.left")).borderRadius,
      topbarBg: getComputedStyle(document.querySelector(".topbar")).backgroundColor,
      bodyFont: getComputedStyle(document.body).fontFamily,
      brandFont: getComputedStyle(document.querySelector(".brand-title")).fontFamily,
      brandSpacing: getComputedStyle(document.querySelector(".brand-title")).letterSpacing,
      eyebrowFont: getComputedStyle(document.querySelector(".eyebrow")).fontFamily,
      eyebroSpacing: getComputedStyle(document.querySelector(".eyebrow")).letterSpacing,
      stageBg: getComputedStyle(document.querySelector(".stage")).backgroundColor,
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
  const releaseLink = page.locator('a[href="https://github.com/AlphergllnCc/MidiFrame/releases/latest"]').first();
  record("release.downloadLink", await releaseLink.isVisible(), "Visible link to the official latest release");
  const w3Ok =
    layout.field === "#fbfbf9" && layout.paper === "#ffffff" && layout.deep === "#111111" && layout.amber === "#e39a5c" &&
    layout.bodyBg === "rgb(251, 251, 249)" && layout.topbarBg === "rgb(255, 255, 255)" && layout.stageBg === "rgb(12, 11, 10)" &&
    layout.agentBg === "rgb(17, 17, 17)" && layout.panelRadius === "0px" &&
    /Helvetica Neue/.test(layout.bodyFont) && /Helvetica Neue/.test(layout.brandFont) && /Helvetica Neue/.test(layout.eyebrowFont) &&
    parseFloat(layout.brandSpacing) < 0 && parseFloat(layout.brandSpacing) > -2.5 && parseFloat(layout.eyebroSpacing) <= 0.8 &&
    parseFloat(layout.brandTitle) >= 40 && !!layout.brandLogo && /alpherg-logo-dark\.svg/.test(layout.brandLogo.src ?? "") && layout.brandLogo.natural[0] > 0 &&
    layout.brandLogo.rendered[1] === 54 && Math.abs(layout.brandLogo.rendered[0] / layout.brandLogo.rendered[1] - 16 / 9) < 0.03;
  result.measurements.swissChrome = { tokens: { field: layout.field, paper: layout.paper, deep: layout.deep, amber: layout.amber }, bodyBg: layout.bodyBg, topbarBg: layout.topbarBg, stageBg: layout.stageBg, fonts: { body: layout.bodyFont, brand: layout.brandFont, eyebrow: layout.eyebrowFont }, brandSpacing: layout.brandSpacing, brandTitle: layout.brandTitle, brandLogo: layout.brandLogo };
  record("layout.swissChromeAndLogo", w3Ok, `field=${layout.field} body=${layout.bodyBg} brand=${layout.brandTitle} logo=${layout.brandLogo?.rendered?.join("x")} (${layout.brandLogo?.src})`);
  await page.screenshot({ path: path.join(OUT, "ui-smoke-initial.png") });

  // ---- 1b. AI hand-off entry: top-bar button + left-column hint open the same panel -----
  const hintVisible = await page.locator("#agentHint").isVisible();
  const topEntryVisible = await page.locator("#helpOpen").isVisible();
  await page.locator("#helpOpen").click();
  await page.waitForSelector("#helpModal", { timeout: 5000 });
  await page.locator("#agentAdvanced > summary").click();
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
      workflow: text("#agentWorkflow"),
      workflowSteps: [...document.querySelectorAll("#agentWorkflow .agent-flow-steps span")].map((el) => el.textContent?.trim() ?? ""),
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
    agentPanel.cli.includes("examples/agent-quickstart/video.json") &&
    ["describe_capabilities", "get_schema", "parse_midi", "validate_spec", "resolve_spec", "render_cover", "render_still", "render_video", "warnings"].every((k) => agentPanel.prompt.includes(k)) &&
    /render_video/.test(agentPanel.prompt) &&
    agentPanel.selfChecks.some((s) => s.text.includes("describe_capabilities")) &&
    agentPanel.selfChecks.some((s) => s.text.includes("get_schema --json")) &&
    agentPanel.selfChecks.some((s) => s.text.includes("parse_midi --midi examples/demo/demo-music.mid")) &&
    Object.values(agentPanel.buttons).every(Boolean);
  result.measurements.agentAccess = { hintVisible, topEntryVisible, shot: result.artifacts.agentShot, cards: agentPanel.cards, selfChecks: agentPanel.selfChecks.map((s) => s.id), buttons: agentPanel.buttons };
  record("agentAccess.modal", hintVisible && topEntryVisible && agentPanelOk, `cards=${agentPanel.cards} selfChecks=${agentPanel.selfChecks.length} hint=${hintVisible} top=${topEntryVisible}`);
  const workflowOk =
    ["describe_capabilities", "get_schema", "parse_midi", "validate_spec", "render_still", "preview", "final", "4K", "禁止", "确认"].every((k) => agentPanel.workflow.includes(k)) &&
    agentPanel.workflowSteps.length >= 6 &&
    /profile=final|profile:"final"/.test(agentPanel.prompt) &&
    agentPanel.prompt.includes("禁止") &&
    agentPanel.prompt.includes("没确认静帧") &&
    agentPanel.prompt.includes("4K");
  result.measurements.agentWorkflow = { steps: agentPanel.workflowSteps, promptMentionsGate: /profile=final|profile:"final"/.test(agentPanel.prompt) };
  record("agentAccess.workflow", workflowOk, `${agentPanel.workflowSteps.length} steps; prompt gate=${/profile=final/.test(agentPanel.prompt)}; 禁止/确认 text present`);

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
  await page.locator("#agentAdvanced > summary").click();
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
  await setNative(page, "#seekSlider", 294);
  await page.waitForTimeout(500);
  await page.screenshot({path: path.join(OUT, "ui-spec-studio-swiss.png")});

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

  // ---- 7b. narration editor: add cue at playhead → edit text → spec state → live preview → drag/seek → render_still ----
  const narrationText = "此刻铺底进来，像光换了一层。";
  await page.locator('[data-tab="narration"]').click();
  await page.waitForTimeout(400);
  await page.locator("#narrationAdd").click();
  await page.waitForTimeout(450);
  const startAfterAdd = Number(await page.locator('input[data-cue-start="0"]').inputValue());
  const endAfterAdd = Number(await page.locator('input[data-cue-end="0"]').inputValue());
  await page.locator('textarea[data-cue-text="0"]').fill(narrationText);
  await page.waitForTimeout(550);
  const narrAtAdd = await page.evaluate(() => ({
    rows: document.querySelectorAll(".cue-row").length,
    bars: document.querySelectorAll(".cue-bar").length,
    playerText: (document.querySelector("#playerFrame")?.textContent ?? "").includes("此刻铺底进来，像光换了一层。"),
    activeRows: document.querySelectorAll(".cue-row.active").length,
    activeBars: document.querySelectorAll(".cue-bar.active").length,
    now: document.querySelector("#narrationNow")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
  }));

  // drag the END handle on the timeline → endSec must grow
  const endHandle = page.locator('[data-testid="cue-bar-0"] [data-cue-handle="end"]');
  const hb = await endHandle.boundingBox();
  let endAfterDrag = endAfterAdd;
  if (hb) {
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 58, hb.y + hb.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(450);
    endAfterDrag = Number(await page.locator('input[data-cue-end="0"]').inputValue());
  }
  // seek to 10.0s (frame 300): inside the cue → row + bar + Player overlay highlight
  await setNative(page, "#seekSlider", 300);
  await page.waitForTimeout(950);
  const narrAfterSeek = await page.evaluate(() => ({
    frame: document.querySelector("#frameReadout")?.textContent?.trim(),
    activeRows: document.querySelectorAll(".cue-row.active").length,
    activeBars: document.querySelectorAll(".cue-bar.active").length,
    playerText: (document.querySelector("#playerFrame")?.textContent ?? "").includes("此刻铺底进来，像光换了一层。"),
    overlayText: (document.querySelector("#playerFrame [data-block='narration']")?.textContent ?? "").trim(),
    cuesInSpec: null,
  }));
  await page.screenshot({ path: SHOT_NARRATION });
  const narrShotBuf = fs.readFileSync(SHOT_NARRATION);
  const narrShotPng = PNG.sync.read(narrShotBuf);
  result.artifacts.narrationShot = { path: SHOT_NARRATION, bytes: narrShotBuf.length, width: narrShotPng.width, height: narrShotPng.height, sha256: sha256(narrShotBuf) };

  // export the narrator's cues JSON
  let narrationExport = null;
  try {
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.locator("#narrationExport").click()]);
    await download.saveAs(NARRATION_EXPORT);
    narrationExport = JSON.parse(fs.readFileSync(NARRATION_EXPORT, "utf8"));
    result.artifacts.narrationExport = { path: NARRATION_EXPORT, suggestedName: download.suggestedFilename(), bytes: fs.statSync(NARRATION_EXPORT).size };
  } catch (e) {
    result.errors.push(`narration export: ${e.message}`);
  }

  // real render_still from the UI with the narration overlay on screen
  const beforeStillFiles = new Set(fs.existsSync(path.join(OUT, "studio")) ? fs.readdirSync(path.join(OUT, "studio")).filter((f) => f.startsWith("still-") && f.endsWith(".png")) : []);
  await page.locator("#renderStill").click();
  let stillState = "none";
  try {
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="render-status"]');
      return !!el && ["done", "error"].includes(el.getAttribute("data-state") ?? "");
    }, { timeout: 180000 });
    stillState = await page.locator('[data-testid="render-status"]').getAttribute("data-state");
  } catch {
    stillState = "timeout";
  }
  await page.waitForTimeout(500);
  const afterStillFiles = fs.existsSync(path.join(OUT, "studio")) ? fs.readdirSync(path.join(OUT, "studio")).filter((f) => f.startsWith("still-") && f.endsWith(".png")) : [];
  const newStill = afterStillFiles.find((f) => !beforeStillFiles.has(f));
  let narrationStill = null;
  if (newStill) {
    const abs = path.join(OUT, "studio", newStill);
    const buf = fs.readFileSync(abs);
    const png = PNG.sync.read(buf);
    narrationStill = { path: abs, bytes: buf.length, width: png.width, height: png.height, sha256: sha256(buf) };
    result.artifacts.narrationStill = narrationStill;
  }
  const narrationOk =
    startAfterAdd === 9.8 && endAfterAdd > startAfterAdd &&
    narrAtAdd.rows === 1 && narrAtAdd.bars === 1 && narrAtAdd.playerText && narrAtAdd.activeRows === 1 && narrAtAdd.activeBars === 1 &&
    endAfterDrag > endAfterAdd + 0.5 &&
    /0300/.test(narrAfterSeek.frame ?? "") && narrAfterSeek.activeRows === 1 && narrAfterSeek.activeBars === 1 && narrAfterSeek.playerText && narrAfterSeek.overlayText.includes(narrationText) &&
    narrationExport?.narration?.cues?.length === 1 && narrationExport.narration.cues[0].text === narrationText && narrationExport.narration.cues[0].startSec === startAfterAdd && Math.abs(narrationExport.narration.cues[0].endSec - endAfterDrag) < 0.011 &&
    stillState === "done" && !!narrationStill && narrationStill.width === 1920 && narrationStill.height === 1080 && narrationStill.bytes > 100_000;
  result.measurements.narration = { startAfterAdd, endAfterAdd, endAfterDrag, narrAtAdd, narrAfterSeek, exportedCues: narrationExport?.narration?.cues?.length ?? null, stillState, narrationStill, shot: result.artifacts.narrationShot };
  record("narration.editorAndStill", narrationOk, `cue ${startAfterAdd}–${endAfterDrag}s; preview text=${narrAfterSeek.playerText} active=${narrAfterSeek.activeRows}/${narrAfterSeek.activeBars}; export cues=${narrationExport?.narration?.cues?.length}; still=${stillState} ${narrationStill?.width}x${narrationStill?.height} ${narrationStill?.bytes}B`);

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
    const exportOk = exported.schemaVersion === "0.1" && typeof exported.project?.title === "string" && Array.isArray(exported.blocks?.order) && exported.theme?.colors && exported.layout?.width === 1920 && exported.rules?.playheadX === 380 && exported.blocks?.order?.length === 8 && exported.blocks?.order?.includes("narration") && exported.narration?.cues?.length === 1 && exported.narration.cues[0].text === narrationText;
    record("export.specJson", exportOk, `${download.suggestedFilename()} ${Buffer.byteLength(text)} bytes`);
  } catch (e) {
    record("export.specJson", false, e.message);
  }

  // ---- 9. render cover from the Studio UI (real Remotion → PNG) --------------------
  const beforeCoverFiles = new Set(fs.existsSync(path.join(OUT, "studio")) ? fs.readdirSync(path.join(OUT, "studio")).filter((f) => f.startsWith("cover-") && f.endsWith(".png")) : []);
  await page.locator("#renderCover").click();
  await page.waitForTimeout(450);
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

  // ---- 10. delivery profiles: preview is the default action; 4K needs confirm + sends final ----
  const previewInfo = { present: (await page.locator("#renderPreview").count()) === 1, enabled: await page.locator("#renderPreview").isEnabled(), text: (await page.locator("#renderPreview").innerText()).trim() };
  const videoBtnInfo = { present: (await page.locator("#renderVideo").count()) === 1, enabled: await page.locator("#renderVideo").isEnabled(), text: (await page.locator("#renderVideo").innerText()).trim() };
  const profileText = (await page.locator("#profileTarget").innerText()).replace(/\s+/g, " ");
  result.measurements.profileControls = { preview: previewInfo, final: videoBtnInfo, target: profileText };
  record(
    "profile.controls",
    previewInfo.present && previewInfo.enabled && /预览 1080/.test(previewInfo.text) && videoBtnInfo.present && videoBtnInfo.enabled && /成片 4K/.test(videoBtnInfo.text) &&
      /1920×1080/.test(profileText) && /3840×2160/.test(profileText) && /48 Mbps/.test(profileText) && /CRF 28/.test(profileText),
    `buttons="${previewInfo.text}" | "${videoBtnInfo.text}"; target="${profileText}"`,
  );
  const renderBodies = [];
  await page.route("**/api/render", async (route) => {
    if (route.request().method() === "POST") {
      try { renderBodies.push(route.request().postDataJSON()); } catch { /* ignore */ }
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, code: "OK", artifacts: [], metrics: { profile: "mock" }, warnings: [], logs: ["ui-smoke mock render"], message: "" }) });
  });
  let confirmMessage = "";
  page.once("dialog", async (d) => { confirmMessage = d.message(); await d.dismiss(); });
  await page.locator("#renderVideo").click();
  await page.waitForTimeout(450);
  const cancelledNoRequest = renderBodies.length === 0;
  page.once("dialog", async (d) => { await d.accept(); });
  await page.locator("#renderVideo").click();
  await page.waitForFunction(() => document.querySelector("#renderVideo")?.textContent?.includes("渲染中") === false, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(650);
  const finalBody = renderBodies[0] ?? null;
  await page.locator("#renderPreview").click();
  await page.waitForTimeout(650);
  const previewBody = renderBodies[1] ?? null;
  await page.unroute("**/api/render");
  const gateOk =
    /确认渲染 4K/.test(confirmMessage) && /验收/.test(confirmMessage) && cancelledNoRequest &&
    finalBody?.kind === "video" && finalBody?.profile === "final" && previewBody?.kind === "video" && previewBody?.profile === "preview";
  result.measurements.profileGate = { confirmMessage, cancelledNoRequest, requestProfiles: renderBodies.map((b) => ({ kind: b?.kind, profile: b?.profile })) };
  record("profile.gateAndRequest", gateOk, `confirm wrote=${/确认渲染 4K/.test(confirmMessage)}; cancel→no request=${cancelledNoRequest}; requests=${renderBodies.map((b) => `${b?.kind}:${b?.profile}`).join(",")}`);

  // ---- 11. skills shipped with the kit (loadable by a host agent) --------------------
  const skillFiles = ["skills/README.md", "skills/midi-breakdown/SKILL.md", "skills/spec-design/SKILL.md", "skills/qa-checklist/SKILL.md", "skills/narration-editor/SKILL.md"];
  const skillInfo = skillFiles.map((f) => { const p = path.join(ROOT, f); const t = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""; return { file: f, exists: t.length > 0, body: t }; });
  const fm = (t) => /^---\r?\n[\s\S]*?name:\s*\S+[\s\S]*?description:\s*\S+[\s\S]*?\r?\n---/.test(t);
  const skillsOk = skillInfo.every((s) => s.exists) && skillInfo.slice(1).every((s) => fm(s.body) && s.body.length > 500) && /4K|4k/.test(skillInfo[1].body) && /preview/.test(skillInfo[1].body) && /narration/.test(skillInfo[1].body) && /global seconds/i.test(skillInfo[4].body) && /never invent/i.test(skillInfo[4].body);
  result.measurements.skills = skillInfo.map((s) => ({ file: s.file, bytes: Buffer.byteLength(s.body), frontmatter: fm(s.body) }));
  record("skills.present", skillsOk, `${skillInfo.length} files; frontmatter=${skillInfo.slice(1).filter((s) => fm(s.body)).length}/4; workflow skill mentions narration + preview + 4K gate; narration-editor covers global seconds + no-invention`);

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
