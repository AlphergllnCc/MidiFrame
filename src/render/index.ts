import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { AudioOutSpec, ResolvedSpec, SongData } from "../spec/types.js";
import { audioConfig, anchorError } from "../spec/audio-sync.js";
import { audioMuxArgs } from "./audio-plan.js";
import { PROJECT_ROOT } from "../paths.js";
import { KitError, errorMessage } from "../errors.js";
import { artifactOf, failure, success, toFailure, type ArtifactInfo, type ToolResult } from "../result.js";
import { blockActive } from "../spec/defaults.js";
import { getTimeline } from "../engine/timeline.js";
import { prepareRenderInput } from "./assets.js";
import { imageDimensions, probeVideo } from "./probe.js";
import { runProcess } from "./process.js";
import { effectiveRenderProfile } from "../spec/profiles.js";

const ENGINE_ENTRY = path.join(PROJECT_ROOT, "dist", "engine", "index.js");
const COVER_COMP = "MidiBreakdownCover";
const VIDEO_COMP = "MidiBreakdown";

const bundlePromises = new Map<string, Promise<string>>();
const cleanupDirs = new Set<string>();
let cleanupRegistered = false;

type FfmpegArgsInfo = { type: "pre-stitcher" | "stitcher"; args: string[] };

/**
 * Final-delivery x264 guard. Remotion's ABR pass (videoBitrate + maxrate) can
 * undershoot badly on flat 2D graphics, so a 4K "40 Mbps" ABR render may
 * actually come out at ~14 Mbps. For final we replace the ABR bounds with
 * hard-CBR (min = max = buffer = target) plus x264 filler, and a limited-range
 * yuv420p tag, so the delivered stream really hits the target bitrate and the
 * standard H.264 pixel format. Measured: 48M target -> ~43 Mbps, yuv420p.
 *
 * Preview (CRF) never uses this override and stays fast/small.
 */
function finalFfmpegOverride(eff: ReturnType<typeof effectiveRenderProfile>):
  | ((info: FfmpegArgsInfo) => string[])
  | undefined {
  const minRate = eff.videoBitrate;
  if (!eff.final || !minRate) return undefined;
  return ({ type, args }) => {
    if (process.env.KIT_DEBUG_FFMPEG) {
      try {
        const dbgDir = path.join(process.cwd(), "out", "final-check");
        fs.mkdirSync(dbgDir, { recursive: true });
        fs.writeFileSync(path.join(dbgDir, `ffmpeg-args-${type}.json`), JSON.stringify({ type, args }, null, 2));
      } catch {
        /* diagnostics only */
      }
    }
    if (type !== "pre-stitcher" || args.length < 2) return args;
    const output = args[args.length - 1];
    // Drop Remotion's ABR bounds; hard-CBR needs min == max == buffer plus
    // x264's filler option, otherwise easy 2D scenes undershoot the target.
    const before: string[] = [];
    const owned = new Set(["-minrate", "-maxrate", "-bufsize", "-x264-params"]);
    for (let i = 0; i < args.length - 1; i++) {
      if (owned.has(args[i])) {
        i += 1;
        continue;
      }
      before.push(args[i]);
    }
    const extras = [
      "-minrate", minRate,
      "-maxrate", minRate,
      "-bufsize", minRate,
      "-x264-params", process.env.KIT_FINAL_X264 || "filler=1",
      "-color_range", "tv",
    ];
    return [...before, ...extras, output];
  };
}

function registerCleanup(dir: string): void {
  cleanupDirs.add(dir);
  if (!cleanupRegistered) {
    cleanupRegistered = true;
    process.once("exit", () => {
      for (const d of cleanupDirs) {
        try {
          fs.rmSync(d, { recursive: true, force: true });
        } catch {
          /* best effort */
        }
      }
    });
  }
}

async function getBundle(logs: string[], customEntry?: string | null): Promise<string> {
  const entryPoint = customEntry ? path.resolve(customEntry) : ENGINE_ENTRY;
  const cached = bundlePromises.get(entryPoint);
  if (cached) return cached;
  if (!fs.existsSync(entryPoint)) {
    throw new KitError("ENGINE_NOT_BUILT", `Remotion entry not found at ${entryPoint}. Run "npm run build" first.`);
  }
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "midi-kit-bundle-"));
  registerCleanup(outDir);
  logs.push(`bundling Remotion entry (${path.basename(entryPoint)})`);
  const p = bundle({
    entryPoint,
    outDir,
    publicDir: null,
    enableCaching: true,
    onProgress: () => undefined,
  }).catch((err) => {
    bundlePromises.delete(entryPoint);
    throw new KitError("BUNDLE_FAILED", `Remotion bundle failed: ${errorMessage(err).slice(0, 1500)}`);
  });
  bundlePromises.set(entryPoint, p);
  const serveUrl = await p;
  logs.push("bundle ready");
  return serveUrl;
}

function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function tmpEnv(baseDir: string): { dir: string; restore: () => void } {
  // Remotion's encoder writes intermediate files under TMP/TEMP. On Windows a
  // system-temp directory can be rejected with "Permission denied", so keep
  // scratch files inside the caller's project at <cwd>/out/tmp (git-ignored).
  const root = path.join(baseDir, "out", "tmp");
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, "midi-kit-tmp-"));
  registerCleanup(dir);
  const oldTmp = process.env.TMP;
  const oldTemp = process.env.TEMP;
  process.env.TMP = dir;
  process.env.TEMP = dir;
  return {
    dir,
    restore: () => {
      restoreEnv("TMP", oldTmp);
      restoreEnv("TEMP", oldTemp);
    },
  };
}

function outPathOf(out: string, cwd: string, allowed: string[]): { abs: string; ext: string } {
  if (typeof out !== "string" || !out.trim()) throw new KitError("VALIDATION_ERROR", "out must be a non-empty file path");
  const abs = path.resolve(cwd, out);
  const ext = path.extname(abs).toLowerCase();
  if (!allowed.includes(ext)) {
    throw new KitError("OUT_EXTENSION_UNSUPPORTED", `Unsupported output extension "${ext || "(none)"}" for ${out}; expected one of ${allowed.join(", ")}`, { out, allowed });
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  return { abs, ext };
}

function imageKind(ext: string): "png" | "jpeg" | "webp" {
  if (ext === ".png") return "png";
  if (ext === ".webp") return "webp";
  return "jpeg";
}

async function imageArtifact(abs: string, kind: "png" | "jpeg" | "webp", extras: Record<string, unknown> = {}): Promise<ArtifactInfo> {
  let width: number | undefined;
  let height: number | undefined;
  try {
    const info = imageDimensions(fs.readFileSync(abs));
    if (info) {
      width = info.width;
      height = info.height;
    }
  } catch {
    /* fall through to ffprobe */
  }
  if (width === undefined || height === undefined) {
    const probed = await probeVideo(abs);
    if (probed.probe) {
      width = probed.probe.width;
      height = probed.probe.height;
    }
  }
  if (!fs.existsSync(abs)) throw new KitError("RENDER_FAILED", `Render did not produce ${abs}`);
  return artifactOf(abs, kind, { ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}), ...extras });
}

async function openKitBrowser(): Promise<Awaited<ReturnType<typeof openBrowser>>> {
  try {
    return await openBrowser("chrome", {});
  } catch (err) {
    throw new KitError(
      "BROWSER_FAILED",
      `Could not launch Remotion's Chrome browser: ${errorMessage(err).slice(0, 700)}. Run "npx remotion browser ensure" once, or set REMOTION_BROWSER_EXECUTABLE to a Chrome path.`,
    );
  }
}

type KitBrowser = { close: (options: any) => unknown };
type KitBrowserInstance = Awaited<ReturnType<typeof openKitBrowser>>;

async function safeClose(browser: KitBrowser | null): Promise<void> {
  if (!browser) return;
  try {
    await browser.close({ silent: true });
  } catch {
    /* best effort */
  }
}

function requireSpec(spec: unknown): ResolvedSpec {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new KitError("VALIDATION_ERROR", "spec must be an object");
  return spec as ResolvedSpec;
}

function prepare(args: { spec: ResolvedSpec; song?: SongData | null; specPath?: string | null; cwd: string }) {
  return prepareRenderInput(args);
}

// ---------------------------------------------------------------------------
// render_cover
// ---------------------------------------------------------------------------

export interface RenderToolArgs {
  spec: ResolvedSpec;
  specPath?: string | null;
  song?: SongData | null;
  out: string;
  cwd?: string;
  entry?: string | null;
}

export async function renderCover(input: RenderToolArgs): Promise<ToolResult> {
  const cwd = input.cwd ?? process.cwd();
  const logs: string[] = [];
  const warnings: string[] = [];
  try {
    const specIn = requireSpec(input.spec);
    if (!blockActive(specIn, "cover")) throw new KitError("BLOCK_DISABLED", 'Block "cover" is disabled (blocks.cover.enabled=false or null); enable it to render a cover.');
    const { abs, ext } = outPathOf(input.out, cwd, [".png", ".jpg", ".jpeg", ".webp"]);
    const kind = imageKind(ext);
    const prepared = prepare({ spec: specIn, song: null, specPath: input.specPath ?? null, cwd });
    warnings.push(...prepared.warnings);
    const tl = getTimeline(prepared.spec, null);
    const eff = effectiveRenderProfile(prepared.spec);
    const env = tmpEnv(cwd);
    let browser: KitBrowserInstance | null = null;
    try {
      const serveUrl = await getBundle(logs, input.entry ?? null);
      logs.push("selecting MidiBreakdownCover");
      browser = await openKitBrowser();
      const inputProps = { spec: prepared.spec, song: null };
      const composition = await selectComposition({ serveUrl, id: COVER_COMP, inputProps, puppeteerInstance: browser });
      logs.push(`rendering cover frame 0 · profile ${eff.name} → ${eff.width}x${eff.height} (scale ${eff.scale})`);
      await renderStill({
        composition,
        serveUrl,
        output: abs,
        frame: 0,
        inputProps,
        imageFormat: kind,
        scale: eff.scale,
        puppeteerInstance: browser,
        overwrite: true,
        ...(kind === "jpeg" ? { jpegQuality: seedJpegQuality(prepared.spec) } : {}),
      });
      logs.push(`wrote cover (${fs.existsSync(abs) ? fs.statSync(abs).size : 0} bytes)`);
    } finally {
      await safeClose(browser);
      env.restore();
    }
    const artifact = await imageArtifact(abs, kind, { role: "cover" });
    const width = artifact.width ?? prepared.spec.layout.width;
    const height = artifact.height ?? prepared.spec.layout.height;
    return success({
      artifacts: [artifact],
      metrics: {
        composition: COVER_COMP,
        frame: 0,
        profile: eff.name,
        scale: eff.scale,
        width,
        height,
        targetWidth: eff.width,
        targetHeight: eff.height,
        fps: prepared.spec.layout.fps,
        imageFormat: kind,
        bytes: artifact.bytes,
        sha256: artifact.sha256,
      },
      warnings,
      logs,
    });
  } catch (err) {
    return toFailure(err, { warnings, logs });
  }
}

function seedJpegQuality(spec: ResolvedSpec): number {
  const q = Number(spec.output?.jpegQuality);
  return Number.isFinite(q) && q >= 1 && q <= 100 ? Math.round(q) : 90;
}

// ---------------------------------------------------------------------------
// render_still
// ---------------------------------------------------------------------------

export interface RenderStillArgs extends RenderToolArgs {
  atSec?: number | null;
  frame?: number | null;
}

export async function renderStillTool(input: RenderStillArgs): Promise<ToolResult> {
  const cwd = input.cwd ?? process.cwd();
  const logs: string[] = [];
  const warnings: string[] = [];
  try {
    const specIn = requireSpec(input.spec);
    const song = input.song ?? specIn.song;
    if (!song) throw new KitError("SONG_REQUIRED", "render_still needs a parsed SongData in `song` (use parse_midi first).");
    const { abs, ext } = outPathOf(input.out, cwd, [".png", ".jpg", ".jpeg", ".webp"]);
    const kind = imageKind(ext);
    const prepared = prepare({ spec: specIn, song, specPath: input.specPath ?? null, cwd });
    warnings.push(...prepared.warnings);
    const tl = getTimeline(prepared.spec, prepared.song);
    const eff = effectiveRenderProfile(prepared.spec);
    let frame: number;
    let atSec: number;
    if (input.frame != null) {
      const f = Number(input.frame);
      if (!Number.isFinite(f)) throw new KitError("VALIDATION_ERROR", "frame must be a finite number");
      frame = Math.max(0, Math.min(tl.totalFrames - 1, Math.trunc(f)));
      atSec = frame / tl.fps;
    } else {
      const configured = input.atSec ?? prepared.spec.output?.stillAtSec ?? null;
      if (configured != null) {
        const s = Number(configured);
        if (!Number.isFinite(s)) throw new KitError("VALIDATION_ERROR", "atSec must be a finite number");
        atSec = Math.max(0, Math.min(Math.max(0, (tl.totalFrames - 1) / tl.fps), s));
      } else {
        const contentStart = tl.contentStartSec;
        atSec = contentStart + Math.max(0, Math.min(1.5, tl.contentSeconds * 0.4));
      }
      frame = Math.max(0, Math.min(tl.totalFrames - 1, Math.round(atSec * tl.fps)));
      atSec = frame / tl.fps;
    }
    const env = tmpEnv(cwd);
    let browser: KitBrowserInstance | null = null;
    try {
      const serveUrl = await getBundle(logs, input.entry ?? null);
      logs.push(`selecting ${VIDEO_COMP}`);
      browser = await openKitBrowser();
      const inputProps = { spec: prepared.spec, song: prepared.song };
      const composition = await selectComposition({ serveUrl, id: VIDEO_COMP, inputProps, puppeteerInstance: browser });
      logs.push(`rendering still frame ${frame} (${atSec.toFixed(3)}s) · profile ${eff.name} → ${eff.width}x${eff.height} (scale ${eff.scale})`);
      await renderStill({
        composition,
        serveUrl,
        output: abs,
        frame,
        inputProps,
        imageFormat: kind,
        scale: eff.scale,
        puppeteerInstance: browser,
        overwrite: true,
        ...(kind === "jpeg" ? { jpegQuality: seedJpegQuality(prepared.spec) } : {}),
      });
      logs.push(`wrote still (${fs.existsSync(abs) ? fs.statSync(abs).size : 0} bytes)`);
    } finally {
      await safeClose(browser);
      env.restore();
    }
    const artifact = await imageArtifact(abs, kind, { role: "still", frame, atSec });
    const width = artifact.width ?? prepared.spec.layout.width;
    const height = artifact.height ?? prepared.spec.layout.height;
    return success({
      artifacts: [artifact],
      metrics: {
        composition: VIDEO_COMP,
        frame,
        atSec,
        profile: eff.name,
        scale: eff.scale,
        width,
        height,
        targetWidth: eff.width,
        targetHeight: eff.height,
        fps: tl.fps,
        totalFrames: tl.totalFrames,
        durationSec: tl.totalSeconds,
        imageFormat: kind,
        bytes: artifact.bytes,
        sha256: artifact.sha256,
      },
      warnings,
      logs,
    });
  } catch (err) {
    return toFailure(err, { warnings, logs });
  }
}

// ---------------------------------------------------------------------------
// render_video (+ ffmpeg audio mux)
// ---------------------------------------------------------------------------

function resolveAudio(spec: ResolvedSpec, song: SongData, baseDir: string, cwd: string): { abs: string; cfg: AudioOutSpec } | null {
  const cfg = audioConfig(spec, song);
  if (!cfg) return null;
  if (!cfg.path?.trim()) throw new KitError("AUDIO_NOT_FOUND", "Audio source has no path.");
  const badAnchor = anchorError(cfg.anchors);
  if (badAnchor || !Number.isFinite(cfg.offsetSec ?? 0)) throw new KitError("SPEC_INVALID", badAnchor ?? "Invalid audio offset.");
  let abs: string;
  if (/^file:\/\//i.test(cfg.path)) {
    try {
      abs = fileURLToPath(cfg.path);
    } catch {
      throw new KitError("AUDIO_NOT_FOUND", `Invalid audio file URL: ${cfg.path}`);
    }
  } else {
    abs = path.isAbsolute(cfg.path) ? cfg.path : path.resolve(baseDir, cfg.path);
    if (!fs.existsSync(abs)) {
      const alt = path.resolve(cwd, cfg.path);
      if (alt !== abs && fs.existsSync(alt)) abs = alt;
    }
  }
  if (!fs.existsSync(abs)) throw new KitError("AUDIO_NOT_FOUND", `Audio file not found: "${cfg.path}" (resolved to ${abs})`, { path: cfg.path });
  return { abs, cfg };
}

interface MuxResult {
  code: number | null;
  stderr: string;
  timedOut?: boolean;
}

async function muxAudio(args: {
  videoPath: string;
  audioPath: string;
  outPath: string;
  durationSec: number;
  startSec: number;
  cfg: AudioOutSpec;
  bitrate: string;
  timeoutMs: number;
}): Promise<MuxResult> {
  const bin = process.env.FFMPEG_PATH || "ffmpeg";
  const ff = audioMuxArgs(args.videoPath, args.audioPath, args.outPath, args.cfg, args.startSec, args.durationSec, args.bitrate);
  // Bypass the Windows command-line limit on projects with many anchors.
  const graphIndex = ff.indexOf("-filter_complex");
  if (ff[graphIndex + 1].length > 16000) {
    const graphFile = path.join(process.env.TMP || os.tmpdir(), "sync.ffscript");
    fs.writeFileSync(graphFile, ff[graphIndex + 1], { encoding: "utf8", flag: "wx" });
    ff.splice(graphIndex, 2, "-filter_complex_script", graphFile);
  }
  const r = await runProcess(bin, ff, { timeoutMs: args.timeoutMs, maxBytes: 2 * 1024 * 1024 });
  if (r.spawnError === "ENOENT") throw new KitError("FFMPEG_NOT_FOUND", "ffmpeg was not found on PATH (or FFMPEG_PATH). It is required to mux output.audio into the MP4.");
  return { code: r.code, stderr: r.stderr, timedOut: r.timedOut };
}

const CODEC_MAP: Record<string, string> = { h264: "h264", h265: "h265", vp8: "vp8", vp9: "vp9", av1: "av1" };

export interface RenderVideoArgs extends RenderToolArgs {
  timeoutMs?: number;
  /** Optional inclusive frame range for short QA samples, e.g. [300, 329]. Omit for the full film. */
  frameRange?: [number, number] | null;
}

export async function renderVideo(input: RenderVideoArgs): Promise<ToolResult> {
  const cwd = input.cwd ?? process.cwd();
  const logs: string[] = [];
  const warnings: string[] = [];
    let browser: KitBrowserInstance | null = null;
  let env: { restore: () => void } | null = null;
  let silentTmp: string | null = null;
  let outAbs = "";
  try {
    const specIn = requireSpec(input.spec);
    const song = input.song ?? specIn.song;
    if (!song) throw new KitError("SONG_REQUIRED", "render_video needs a parsed SongData in `song` (use parse_midi first).");
    if (!specIn.output) throw new KitError("SPEC_INVALID", "Resolved spec is missing output; call resolve_spec first.");
    const target = outPathOf(input.out, cwd, [".mp4", ".m4v", ".mov", ".webm", ".mkv"]);
    outAbs = target.abs;
    const prepared = prepare({ spec: specIn, song, specPath: input.specPath ?? null, cwd });
    warnings.push(...prepared.warnings);
    const spec = prepared.spec;
    const tl = getTimeline(spec, prepared.song);
    if (tl.totalFrames < 1) throw new KitError("RENDER_FAILED", "Timeline has no frames; check layout/minDurationSec");
    const audio = resolveAudio(spec, prepared.song, prepared.baseDir, cwd);
    if (!audio && spec.output.includeAudio !== false) warnings.push("No audio source configured. The video will be silent.");
    const ext = target.ext;
    if (audio && ![".mp4", ".m4v", ".mov"].includes(ext)) {
      throw new KitError("AUDIO_CONTAINER_UNSUPPORTED", `Audio mux is only supported for .mp4/.m4v/.mov (AAC); got "${ext}". Use an .mp4 output or disable output.audio.`);
    }
    const eff = effectiveRenderProfile(spec);
    const codec = CODEC_MAP[String(eff.codec)] ?? "h264";
    const fps = tl.fps;
    let frameRange: [number, number] | null = null;
    if (input.frameRange !== undefined && input.frameRange !== null) {
      if (!Array.isArray(input.frameRange) || input.frameRange.length !== 2) {
        throw new KitError("VALIDATION_ERROR", "frameRange must be [startFrame, endFrame] (inclusive), e.g. [300, 329].");
      }
      const start = Math.trunc(Number(input.frameRange[0]));
      const end = Math.trunc(Number(input.frameRange[1]));
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || end >= tl.totalFrames) {
        throw new KitError("VALIDATION_ERROR", `frameRange [${input.frameRange[0]}, ${input.frameRange[1]}] is outside the timeline (0..${tl.totalFrames - 1}) or reversed.`);
      }
      frameRange = [start, end];
    }
    const renderFrames = frameRange ? frameRange[1] - frameRange[0] + 1 : tl.totalFrames;
    const durationSec = renderFrames / fps;
    const crf = eff.crf;
    const videoBitrate = eff.videoBitrate;
    const timeoutMs = Math.max(30_000, Number(input.timeoutMs) || 10 * 60 * 1000);
    env = tmpEnv(cwd);
    let renderPath = outAbs;
    if (audio) {
      silentTmp = path.join(path.dirname(outAbs), `.${path.basename(outAbs)}.silent-${process.pid}-${Date.now()}.mp4`);
      renderPath = silentTmp;
    }
      const serveUrl = await getBundle(logs, input.entry ?? null);
    logs.push(`selecting ${VIDEO_COMP}`);
    browser = await openKitBrowser();
    const inputProps = { spec, song: prepared.song };
    const composition = await selectComposition({ serveUrl, id: VIDEO_COMP, inputProps, puppeteerInstance: browser });
    logs.push(
      `rendering ${renderFrames} frames${frameRange ? ` [${frameRange[0]}..${frameRange[1]}]` : ""} (${durationSec.toFixed(3)}s @ ${fps}fps, profile ${eff.name} → ${eff.width}x${eff.height}, scale ${eff.scale}, ${codec}, ${videoBitrate ? `video ${videoBitrate}${eff.encodingMaxRate ? ` max ${eff.encodingMaxRate}` : ""}` : `crf ${crf}`})`,
    );
    const milestones = new Set<number>();
    await renderMedia({
      composition,
      serveUrl,
      codec: codec as any,
      outputLocation: renderPath,
      inputProps,
      crf,
      videoBitrate,
      encodingMaxRate: eff.encodingMaxRate as any,
      encodingBufferSize: eff.encodingBufferSize as any,
      x264Preset: eff.x264Preset as any,
      imageFormat: "jpeg",
      jpegQuality: seedJpegQuality(spec),
      pixelFormat: "yuv420p",
      ffmpegOverride: finalFfmpegOverride(eff),
      muted: true,
      enforceAudioTrack: false,
      overwrite: true,
      scale: eff.scale,
      ...(frameRange ? { frameRange } : {}),
      puppeteerInstance: browser,
      onProgress: (p: { progress?: number }) => {
        const pct = Math.floor((Number(p?.progress) || 0) * 100);
        for (const m of [25, 50, 75, 100]) {
          if (pct >= m && !milestones.has(m)) {
            milestones.add(m);
            logs.push(`render progress ${m}%`);
          }
        }
      },
    });
    await safeClose(browser);
    browser = null;
    logs.push(`video stream rendered (${fs.existsSync(renderPath) ? fs.statSync(renderPath).size : 0} bytes)`);

    if (audio && silentTmp) {
      const startSec = (frameRange?.[0] ?? 0) / fps;
      const bitrate = typeof audio.cfg.bitrate === "string" && audio.cfg.bitrate ? audio.cfg.bitrate : eff.audioBitrate;
      logs.push(`muxing audio (${path.basename(audio.abs)}, global start ${startSec}s, offset ${audio.cfg.offsetSec ?? 0}s, anchors ${audio.cfg.anchors?.length ?? 0}, gain ${audio.cfg.gainDb ?? 0}dB, bitrate ${bitrate}, loop=${Boolean(audio.cfg.loop)})`);
      const mux = await muxAudio({
        videoPath: silentTmp,
        audioPath: audio.abs,
        outPath: outAbs,
        durationSec,
        startSec,
        cfg: audio.cfg,
        bitrate,
        timeoutMs: Math.max(30_000, timeoutMs / 2),
      });
      if (mux.code !== 0 || !fs.existsSync(outAbs) || fs.statSync(outAbs).size === 0) {
        throw new KitError("FFMPEG_FAILED", `ffmpeg audio mux failed (exit ${mux.code ?? "null"}${mux.timedOut ? ", timed out" : ""}): ${mux.stderr.trim().slice(0, 1600)}`);
      }
      try {
        fs.rmSync(silentTmp, { force: true });
      } catch {
        /* best effort */
      }
      silentTmp = null;
      logs.push("audio muxed to MP4 (AAC)");
    }

    // Probe the final artifact (or fall back to configured values if ffprobe is unavailable).
    const probed = await probeVideo(outAbs);
    if (probed.warning) warnings.push(probed.warning);
    let artifact: ArtifactInfo;
    if (probed.probe) {
      const pr = probed.probe;
      artifact = artifactOf(outAbs, "mp4", { width: pr.width, height: pr.height });
    } else {
      artifact = artifactOf(outAbs, "mp4", { width: eff.width, height: eff.height });
    }
    if (artifact.bytes === 0) throw new KitError("RENDER_FAILED", "Rendered video file is empty.");
    const pr = probed.probe;
    return success({
      artifacts: [artifact],
      metrics: {
        composition: VIDEO_COMP,
        profile: eff.name,
        scale: eff.scale,
        targetWidth: eff.width,
        targetHeight: eff.height,
        targetVideoBitrate: eff.videoBitrate,
        targetVideoBitrateMbps: eff.targetVideoBps != null ? Math.round((eff.targetVideoBps / 1_000_000) * 10) / 10 : null,
        crf: eff.crf,
        x264Preset: eff.x264Preset,
        frameRange,
        timelineFrames: tl.totalFrames,
        width: pr?.width ?? eff.width,
        height: pr?.height ?? eff.height,
        fps: pr?.fps ?? fps,
        frames: pr?.nbFrames ?? renderFrames,
        nbFrames: pr?.nbFrames ?? renderFrames,
        durationSec: pr?.durationSec ?? durationSec,
        codec: pr?.codec ?? codec,
        codecProfile: pr?.codecProfile ?? null,
        pixelFormat: pr?.pixelFormat ?? null,
        bitRate: pr?.bitRate ?? null,
        hasAudio: audio ? (pr ? pr.hasAudio : true) : false,
        audioCodec: audio ? (pr?.audioCodec ?? "aac") : null,
        audioMuxed: Boolean(audio),
        bytes: artifact.bytes,
        sha256: artifact.sha256,
        ffprobe: Boolean(pr),
      },
      warnings,
      logs,
    });
  } catch (err) {
    return toFailure(err, { warnings, logs });
  } finally {
    await safeClose(browser);
    env?.restore();
    if (silentTmp) {
      try {
        fs.rmSync(silentTmp, { force: true });
      } catch {
        /* best effort */
      }
    }
  }
}

export { failure };
