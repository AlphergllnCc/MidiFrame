/**
 * Tool layer — the single registry used by MCP, the CLI and the TypeScript API.
 * Every tool returns the unified JSON envelope:
 *   { ok, code, message?, artifacts, metrics, warnings, logs, ...payload }
 * No tool throws to its caller: dispatchTool() converts errors into failure envelopes.
 */
import fs from "node:fs";
import path from "node:path";
import { KitError } from "../errors.js";
import { loadSchema } from "../schemas.js";
import { checkSchemaObject, formatIssues, validateSpecObject, validateToolArgs, type SpecIssue } from "../spec/validate.js";
import { resolveSpec } from "../spec/resolve.js";
import { parseMidi } from "../midi/parse.js";
import { renderCover, renderStillTool, renderVideo, type RenderStillArgs, type RenderToolArgs, type RenderVideoArgs } from "../render/index.js";
import { getTimeline } from "../engine/timeline.js";
import { imageDimensions, probeVideo } from "../render/probe.js";
import { runProcess } from "../render/process.js";
import { artifactOf, failure, success, toFailure, type ArtifactInfo, type ToolResult } from "../result.js";
import { PKG_NAME, SPEC_VERSION, VERSION } from "../version.js";
import {
  DEFAULT_LAYOUT,
  DEFAULT_MOTION,
  DEFAULT_OUTPUT,
  DEFAULT_PROJECT,
  DEFAULT_RULES,
} from "../spec/defaults.js";

import { TOOL_NAMES, type ToolName, type SongData } from "../spec/types.js";
import { summarize, rangeOf, patched, type RangeArgs, type SongSource, type PatchArgs } from "./agent.js";
import { makeSheet, type ContactSheetArgs } from "./sheet.js";
export { TOOL_NAMES, type ToolName, type SongSource, type RangeArgs, type PatchArgs, type ContactSheetArgs };

const TOOL_META: Record<ToolName, { title: string; description: string }> = {
  describe_capabilities: {
    title: "Describe capabilities",
    description: "Return the tool list, built-in block types, configurable spec surface, conventions and version of this kit.",
  },
  get_schema: {
    title: "Get JSON Schema",
    description: "Return the JSON Schema for the spec, tool inputs or tool outputs. Use name='input' with a tool to get one tool's argument schema.",
  },
  validate_spec: {
    title: "Validate spec",
    description: "Validate a spec object or a spec file path against schemas/spec.schema.json (Ajv, draft 2020-12). Never throws for invalid specs.",
  },
  resolve_spec: {
    title: "Resolve spec",
    description: "Deep-merge a spec with all defaults (theme, layout, rules, motion, output, project, content copy, blocks/order). Arrays are replaced; unknown tokens pass through.",
  },
  parse_midi: {
    title: "Parse MIDI",
    description: "Parse MIDI with optional meta.json. For large songs pass summaryOnly:true; reuse the returned songPath (out is optional).",
  },
  get_song_summary: {
    title: "Summarize SongData",
    description: "Read songPath or inline song. Return counts, tracks, pitch ranges, meters and sections without transmitting notes.",
  },
  get_song_range: {
    title: "Inspect a song range",
    description: "Read a content-time window or inclusive one-based bars. Includes overlapping notes. Filter by trackIds and page notes with limit and offset.",
  },
  patch_spec: {
    title: "Patch and validate a spec",
    description: "Apply a partial JSON object to a spec. Arrays replace. Validate before returning or saving to a different out file.",
  },
  render_contact_sheet: {
    title: "Render preview contact sheet",
    description: "Render up to 12 preview stills into one annotated PNG. timesSec uses global film seconds including the cover. No video render.",
  },
  render_cover: {
    title: "Render cover",
    description: "Render the cover art to a PNG/JPEG/WebP using Remotion + Chromium with the resolved spec's theme, logo and cover layout.",
  },
  render_still: {
    title: "Render still",
    description: "Render one frame of the MIDI breakdown film (cover when atSec=0, otherwise the block timeline) as PNG/JPEG/WebP at the spec's resolution.",
  },
  render_video: {
    title: "Render video",
    description: "Render the full film or frameRange sample (inclusive start/end). Set the tier via spec.output.profile, not a top-level profile argument. For an initial sample use preview, then inspect; final only after explicit user approval. One render at a time per process.",
  },
  inspect_frame: {
    title: "Inspect frame",
    description: "Inspect an image or video (ffprobe for video) and optionally extract one frame at atSec to out for visual self-checks.",
  },
};

const BLOCKS = [
  { name: "cover", phase: "opening", summary: "Cover art block: title, artist, album, meta, paragraphs, quote, background image or solid color, logo.", configurable: ["props.*", "style.*"] },
  { name: "header", phase: "bars", summary: "Top bar: meta line, bar counter, title — tokens + enabled + style.", configurable: ["props.*", "style.*"] },
  { name: "midiRoll", phase: "bars", summary: "The MIDI roll: per-bar grid, per-track rows with piano-roll notes, pitch axis, note labels, drums lane, playhead, empty-track hiding and row transitions.", configurable: ["rules.*", "theme.tracks.*", "props.*", "style.*"] },
  { name: "lyrics", phase: "bars", summary: "Optional synced lyric lines from meta.lyrics or spec.lyrics; hidden when absent.", configurable: ["props.*", "style.*"] },
  { name: "footer", phase: "bars", summary: "Bottom bar: timeline, legend, page counter, brand line.", configurable: ["props.*", "style.*"] },
  { name: "endCard", phase: "outro", summary: "Closing card: headline, subline, logo, background (image or color).", configurable: ["props.*", "style.*"] },
  { name: "overlay", phase: "always", summary: "Full-frame overlay: vignette/grain/particles/custom text (z-order above other blocks).", configurable: ["props.*", "style.*", "motion.particles.enabled"] },
  { name: "narration", phase: "always", summary: "Lower-third subtitle from spec.narration.cues (global seconds) on cover/content/end phases; draws nothing when no cue covers the time.", configurable: ["narration.cues[]", "props.*", "style.*", "theme.colors.narration*"] },
];

/* ------------------------------------------------------------------ */
/* Generic helpers                                                     */
/* ------------------------------------------------------------------ */

function plainObject(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readJsonFile(abs: string, label: string): unknown {
  if (!fs.existsSync(abs)) throw new KitError("FILE_NOT_FOUND", `${label} file not found: ${abs}`);
  let text: string;
  try {
    text = fs.readFileSync(abs, "utf8");
  } catch (err) {
    throw new KitError("FILE_NOT_FOUND", `Cannot read ${label} file ${abs}: ${(err as Error).message}`);
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (err) {
    throw new KitError("VALIDATION_ERROR", `${label} is not valid JSON (${abs}): ${(err as Error).message}`);
  }
}

function specFromArgs(args: Record<string, any>, cwd: string): { raw: unknown; specPath: string | null } {
  if (args.spec !== undefined) {
    const specPath = typeof args.specPath === "string" ? path.resolve(cwd, args.specPath) : null;
    return { raw: args.spec, specPath };
  }
  if (typeof args.specPath === "string") {
    const abs = path.resolve(cwd, args.specPath);
    return { raw: readJsonFile(abs, "Spec"), specPath: abs };
  }
  throw new KitError("VALIDATION_ERROR", "Either 'spec' or 'specPath' is required");
}

function preview(value: unknown, max = 300): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function issueWarningText(issue: SpecIssue): string {
  return `${issue.path}: ${issue.message}`;
}

/** Full MCP-compatible tool definitions (name/title/description/inputSchema/outputSchema/annotations). */
export function getToolDefinitions(): Array<Record<string, any>> {
  const inputSchema = loadSchema("input");
  const outputSchema = loadSchema("output");
  return TOOL_NAMES.map((name) => ({
    name,
    title: TOOL_META[name].title,
    description: TOOL_META[name].description,
    inputSchema: (inputSchema as any)?.$defs?.[name] ?? null,
    outputSchema,
    annotations: {
      readOnlyHint: ["describe_capabilities", "get_schema", "validate_spec", "resolve_spec", "get_song_summary", "get_song_range"].includes(name),
      destructiveHint: ["parse_midi", "inspect_frame", "render_cover", "render_still", "render_video", "render_contact_sheet"].includes(name),
      openWorldHint: false,
    },
  }));
}

/* ------------------------------------------------------------------ */
/* Individual tool implementations                                     */
/* ------------------------------------------------------------------ */

function describeCapabilities(_args: Record<string, any>, _cwd: string): ToolResult {
  const tools = getToolDefinitions();
  const configurable = {
    theme: {
      path: "/theme",
      arbitraryTokens: true,
      builtinGroups: ["colors", "fonts", "fontWeights", "spacing", "alpha", "textures", "radii", "shadows", "tracks", "cover", "endCard", "lyrics", "footer", "header", "overlay", "drumLane"],
      note: "Any extra tokens are allowed and passed through. Built-in components read only theme tokens; default hex values live only in src/spec/defaults.ts and schemas/.",
    },
    layout: { path: "/layout", keys: Object.keys(DEFAULT_LAYOUT), note: "width/height are the source of truth for resolution, block coordinates, cover canvas and 16:9 vs 4:3." },
    project: { path: "/project", keys: Object.keys(DEFAULT_PROJECT) },
    rules: { path: "/rules", keys: Object.keys(DEFAULT_RULES) },
    motion: { path: "/motion", keys: Object.keys(DEFAULT_MOTION) },
    output: { path: "/output", keys: Object.keys(DEFAULT_OUTPUT) },
    effects: { path: "/effects", schema: "get_schema(name='spec')", optional: true },
    blocks: {
      order: "/blocks/order",
      perBlock: ["enabled", "props", "style"],
      nullDisables: true,
      style: "CSS-like object applied inline on the block root; overrides component values (dangerouslySetInnerHTML-free, React style objects).",
      extend: "registerBlock(name, component) for code-level blocks; put a matching entry in blocks.order and blocks.<name> in the spec.",
    },
    conventions: {
      null: "disables the block (same as enabled:false)",
      false: "turns the flag off (e.g. enabled:false, includeAudio:false)",
      arrays: "replaced as a whole (order, paragraphs, meta, lyric lines, rules.labelStrategy.priority ...)",
      objects: "deep merged over defaults (theme, layout, rules, motion, output, blocks.<id>.props/style)",
      unknownTokens: "allowed and passed through on theme and other open maps; unknown block ids are ignored unless registered",
    },
  };
  return success({
    tools,
    quickstart:{
      root:"Run from the kit root. Each CLI argument JSON is also the exact MCP tool arguments.",
      first:"describe_capabilities then get_schema {name:'input',tool:'patch_spec'} if needed",
      design:{tool:"patch_spec",argsFile:"examples/agent-quickstart/patch.json"},
      still:{tool:"render_still",argsFile:"examples/agent-quickstart/still.json"},
      sample:{tool:"render_video",argsFile:"examples/agent-quickstart/video.json",after:"User accepts still; profile lives in spec.output.profile; range is inclusive."},
      guide:"examples/agent-quickstart/README.md"
    },
    blocks: BLOCKS,
    configurable,
    version: VERSION,
    name: PKG_NAME,
    specVersion: SPEC_VERSION,
    runtime: { node: process.version, remotion: "4.0.537", mcpSdk: "@modelcontextprotocol/sdk@1.32.3", midi: "@tonejs/midi@2.0.28" },
    metrics: { tools: tools.length, blocks: BLOCKS.length, schemaVersion: SPEC_VERSION },
  });
}

function getSchema(args: Record<string, any>, _cwd: string): ToolResult {
  const name: "spec" | "input" | "output" | "all" = args.name ?? "spec";
  const tool: string | null = typeof args.tool === "string" ? args.tool : null;
  const checked: Array<{ label: string; valid: boolean; error?: string }> = [];
  let schema: unknown;
  let resolvedName = name;

  if (name === "all") {
    const spec = loadSchema("spec");
    const input = loadSchema("input");
    const output = loadSchema("output");
    for (const [label, value] of [["spec", spec], ["input", input], ["output", output]] as const) {
      const c = checkSchemaObject(value);
      checked.push({ label, ...c });
    }
    schema = { spec, input, output };
  } else if (name === "input" && tool) {
    const input = loadSchema("input");
    const def = (input as any)?.$defs?.[tool];
    if (!def) throw new KitError("SCHEMA_NOT_FOUND", `No input schema for tool "${tool}". Known tools: ${TOOL_NAMES.join(", ")}`);
    const c = checkSchemaObject(def);
    checked.push({ label: `input:${tool}`, ...c });
    schema = { $schema: "https://json-schema.org/draft/2020-12/schema", $id: `input:${tool}`, ...def };
    resolvedName = `input:${tool}` as any;
  } else if (name === "input" && !tool) {
    const input = loadSchema("input");
    const c = checkSchemaObject(input);
    checked.push({ label: "input", ...c });
    schema = input;
  } else {
    const value = loadSchema(name);
    const c = checkSchemaObject(value);
    checked.push({ label: name, ...c });
    schema = value;
  }

  const failed = checked.filter((c) => !c.valid);
  if (failed.length) {
    throw new KitError("SCHEMA_INVALID", `Schema self-check failed for ${failed.map((f) => f.label).join(", ")}: ${failed.map((f) => f.error ?? "invalid").join("; ")}`);
  }
  return success({
    name: resolvedName,
    tool: name === "input" ? tool : null,
    schema,
    metrics: { schemaValid: true, checked: checked.length, ...(name === "all" ? { schemas: 3 } : {}) },
    logs: [`Schema self-check passed with Ajv (draft 2020-12): ${checked.map((c) => c.label).join(", ")}`],
  });
}

function validateSpecTool(args: Record<string, any>, cwd: string): ToolResult {
  const { raw, specPath } = specFromArgs(args, cwd);
  const result = validateSpecObject(raw);
  const errorCount = result.issues.filter((i) => i.severity !== "warning").length;
  const warningIssues = result.issues.filter((i) => i.severity === "warning");
  return success({
    valid: result.valid,
    issues: result.issues,
    summary: result.summary,
    ...(specPath ? { specPath } : {}),
    warnings: warningIssues.map(issueWarningText),
    metrics: { errors: errorCount, warnings: warningIssues.length, issueCount: result.issues.length },
  });
}

function resolveSpecTool(args: Record<string, any>, cwd: string): ToolResult {
  const { raw, specPath } = specFromArgs(args, cwd);
  const resolved = resolveSpec(raw as any);
  const recheck = validateSpecObject(resolved);
  const warningIssues = recheck.issues.filter((i) => i.severity === "warning");
  const enabled = resolved.blocks?.order?.filter((id) => {
    const b = (resolved.blocks as any)?.[id];
    return b !== null && b !== undefined && b?.enabled !== false;
  }) ?? [];
  return success({
    spec: resolved,
    ...(specPath ? { specPath } : {}),
    warnings: warningIssues.map(issueWarningText),
    metrics: {
      themeTokens: Object.keys(resolved.theme ?? {}).length,
      enabledBlocks: enabled.length,
      order: resolved.blocks?.order?.length ?? 0,
      width: resolved.layout?.width,
      height: resolved.layout?.height,
      fps: resolved.layout?.fps,
    },
  });
}

function parseMidiTool(args: Record<string, any>, cwd: string): ToolResult {
  const input: Record<string, any> = { cwd };
  for (const key of ["midi", "midiBase64", "meta", "out"] as const) {
    if (args[key] !== undefined) input[key] = args[key];
  }
  const out = parseMidi(input as any);
  if (args.summaryOnly && !out.artifacts.length) {
    const scratch = path.resolve(cwd, "out", "tmp");
    fs.mkdirSync(scratch, { recursive: true });
    const dir = fs.mkdtempSync(path.join(scratch, "parse-"));
    const songPath = path.join(dir, "song.json");
    fs.writeFileSync(songPath, JSON.stringify(out.song, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
    out.artifacts.push(artifactOf(songPath, "json"));
  }
  const notes = out.song.notes?.length ?? 0;
  return success({
    ...(args.summaryOnly ? { summary: summarize(out.song) } : { song: out.song, midi: out.midi }),
    ...(out.artifacts[0]?.path ? { songPath: out.artifacts[0].path,
      nextStep:{tool:"render_still",argumentsPartial:{songPath:out.artifacts[0].path},requires:["specPath (validated design)","out (new PNG path)"],note:"Use this normalized SongData with a validated/edited Spec; preview still before video."}
    } : {}),
    artifacts: out.artifacts as unknown as ArtifactInfo[],
    warnings: out.warnings,
    logs: out.logs,
    metrics: {
      tracks: out.song.tracks.length,
      notes,
      bars: out.song.bars.length,
      sections: out.song.sections?.length ?? 0,
      durationSec: out.song.durationSec,
      tempoEvents: out.midi?.tempoEvents?.length ?? out.midi?.tempos?.length ?? 0,
    },
  });
}

function readSong(args: Record<string, any>, cwd: string, fallback?: SongData | null): SongData {
  if (args.song !== undefined && args.songPath !== undefined) throw new KitError("VALIDATION_ERROR", "Use song or songPath, never both.");
  const song = args.songPath !== undefined ? readJsonFile(path.resolve(cwd, args.songPath), "SongData") : args.song ?? fallback;
  if (song == null) throw new KitError("SONG_REQUIRED", "Pass songPath, song, or include song in the spec.");
  if (!plainObject(song) || !Array.isArray(song.tracks) || !Array.isArray(song.bars) || !Array.isArray(song.notes) || !Number.isFinite(song.durationSec) || song.durationSec < 0) {
    throw new KitError("SONG_INVALID", "SongData must contain tracks[], bars[], notes[] and a non-negative durationSec.");
  }
  return song as SongData;
}

function preRender(args: Record<string, any>, cwd: string, needSong: boolean): { spec: any; song: any; specPath: string | null; warnings: string[] } {
  const { raw, specPath } = specFromArgs(args, cwd);
  const resolved = resolveSpec(raw as any);
  const song = needSong || args.song !== undefined || args.songPath !== undefined ? readSong(args, cwd, resolved.song) : resolved.song ?? null;
  const warnings: string[] = [];
  const out = resolved.output;
  if (out?.profile === "final" && out.resolution !== "3840x2160") {
    warnings.push(`output.profile=final should resolve to 3840x2160; got output.resolution=${out.resolution}. Layout=${resolved.layout?.width}x${resolved.layout?.height}.`);
  }
  const cues = Array.isArray((resolved as any).narration?.cues) ? (resolved as any).narration.cues : [];
  if (cues.length && (out?.profile === "final" || out?.profile === "preview")) {
    const tl = getTimeline(resolved as any, song);
    cues.forEach((cue: any, i: number) => {
      const s = Number(cue?.startSec);
      const e = Number(cue?.endSec);
      const id = cue?.id ?? `#${i + 1}`;
      if (Number.isFinite(s) && s >= tl.totalSeconds) {
        warnings.push(`narration cue ${id} starts at ${s}s, at/after the composition end (${Math.round(tl.totalSeconds * 1000) / 1000}s); it will never be shown.`);
      } else if (Number.isFinite(e) && e > tl.totalSeconds + 1e-6) {
        warnings.push(`narration cue ${id} ends at ${e}s, after the composition end (${Math.round(tl.totalSeconds * 1000) / 1000}s); it is truncated visually.`);
      }
    });
  }
  return { spec: resolved, song, specPath, warnings };
}

function prependWarnings(result: ToolResult, warnings: string[]): ToolResult {
  if (!warnings.length) return result;
  return { ...result, warnings: [...warnings, ...(result.warnings ?? [])] };
}

async function renderCoverTool(args: Record<string, any>, cwd: string): Promise<ToolResult> {
  const pre = preRender(args, cwd, false);
  const res = await renderCover({ spec: pre.spec, song: pre.song, specPath: pre.specPath, out: args.out, cwd, ...(args.entry !== undefined ? { entry: args.entry } : {}) } as RenderToolArgs);
  return prependWarnings(res, pre.warnings);
}

async function renderStillToolEntry(args: Record<string, any>, cwd: string): Promise<ToolResult> {
  const pre = preRender(args, cwd, true);
  const res = await renderStillTool({ spec: pre.spec, song: pre.song, specPath: pre.specPath, out: args.out, cwd, atSec: args.atSec, frame: args.frame, ...(args.entry !== undefined ? { entry: args.entry } : {}) } as RenderStillArgs);
  const result=prependWarnings(res,pre.warnings);
  if(result.ok&&result.artifacts[0]?.path)result.nextStep={tool:"inspect_frame",arguments:{path:result.artifacts[0].path},note:"Inspect and show the PNG; wait for approval before rendering video."};
  return result;
}

async function renderVideoTool(args: Record<string, any>, cwd: string): Promise<ToolResult> {
  const pre = preRender(args, cwd, true);
  const res = await renderVideo({ spec: pre.spec, song: pre.song, specPath: pre.specPath, out: args.out, cwd, frameRange: args.frameRange ?? null, ...(args.entry !== undefined ? { entry: args.entry } : {}) } as RenderVideoArgs);
  return prependWarnings(res, pre.warnings);
}

async function inspectFrameTool(args: Record<string, any>, cwd: string): Promise<ToolResult> {
  const abs = path.resolve(cwd, String(args.path));
  if (!fs.existsSync(abs)) throw new KitError("FILE_NOT_FOUND", `File not found: ${abs}`);
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw new KitError("INSPECT_FAILED", `Not a regular file: ${abs}`);
  const ext = path.extname(abs).toLowerCase();
  const imageExt = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];
  const videoExt = [".mp4", ".m4v", ".mov", ".webm", ".mkv"];
  const warnings: string[] = [];

  if (imageExt.includes(ext)) {
    const dims = imageDimensions(fs.readFileSync(abs));
    if (!dims) throw new KitError("INSPECT_FAILED", `Could not determine image dimensions for ${abs} (format ${ext}).`);
    const kind: ArtifactInfo["kind"] = ext === ".png" ? "png" : [".jpg", ".jpeg"].includes(ext) ? "jpeg" : ext === ".webp" ? "webp" : "other";
    const file = { ...artifactOf(abs, kind), format: ext.slice(1), width: dims.width, height: dims.height };
    return success({ file, artifacts: [], warnings, metrics: { width: dims.width, height: dims.height, bytes: stat.size, sha256: file.sha256 } });
  }

  if (!videoExt.includes(ext)) {
    throw new KitError("INSPECT_FAILED", `Unsupported file type "${ext || "(none)"}". Supported: images (${imageExt.join(", ")}) and videos (${videoExt.join(", ")}).`);
  }

  const { probe, warning } = await probeVideo(abs);
  if (warning) warnings.push(warning);
  if (!probe) throw new KitError("INSPECT_FAILED", `ffprobe could not read ${abs}${warning ? ` (${warning})` : ""}`);
  const kind: ArtifactInfo["kind"] = ext === ".mp4" || ext === ".m4v" || ext === ".mov" ? "mp4" : "other";
  const file = {
    ...artifactOf(abs, kind),
    format: probe.formatName,
    width: probe.width,
    height: probe.height,
    fps: probe.fps,
    nbFrames: probe.nbFrames,
    durationSec: probe.durationSec,
    codec: probe.codec,
    codecProfile: probe.codecProfile,
    pixelFormat: probe.pixelFormat,
    bitRate: probe.bitRate,
    videoBitrateMbps: probe.bitRate != null ? Math.round((probe.bitRate / 1_000_000) * 10) / 10 : null,
    hasAudio: probe.hasAudio,
    audioCodec: probe.audioCodec,
  };

  const artifacts: ArtifactInfo[] = [];
  let extracted: Record<string, any> | null = null;
  if (typeof args.out === "string" && args.out.length > 0) {
    const outAbs = path.resolve(cwd, args.out);
    const atSec = typeof args.atSec === "number" && Number.isFinite(args.atSec) ? args.atSec : 0;
    if (args.atSec === undefined) warnings.push("atSec was not provided; extracting frame at 0 seconds.");
    if (atSec < 0) throw new KitError("VALIDATION_ERROR", "atSec must be >= 0");
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
    const run = await runProcess(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-ss", String(atSec), "-i", abs, "-frames:v", "1", "-update", "1", outAbs], { cwd, timeoutMs: 90000 });
    if (run.spawnError) {
      const code = run.spawnError === "ENOENT" ? "FFMPEG_NOT_FOUND" : "FFMPEG_FAILED";
      throw new KitError(code, `Failed to start ffmpeg (${ffmpeg}): ${run.spawnError}`);
    }
    if (run.code !== 0 || !fs.existsSync(outAbs)) {
      throw new KitError("FFMPEG_FAILED", `ffmpeg frame extraction failed (exit ${run.code}): ${preview(run.stderr || "no stderr")}`);
    }
    const oe = path.extname(outAbs).toLowerCase();
    const outKind: ArtifactInfo["kind"] = oe === ".png" ? "png" : [".jpg", ".jpeg"].includes(oe) ? "jpeg" : oe === ".webp" ? "webp" : "other";
    const frame = artifactOf(outAbs, outKind, { kind: outKind });
    const dims = imageDimensions(fs.readFileSync(outAbs));
    artifacts.push({ ...frame, ...(dims ? { width: dims.width, height: dims.height } : {}) });
    extracted = { path: outAbs, atSec, ...(dims ? { width: dims.width, height: dims.height } : {}) };
  }

  return success({
    file,
    artifacts,
    ...(extracted ? { extracted } : {}),
    warnings,
    metrics: {
      width: probe.width,
      height: probe.height,
      fps: probe.fps,
      nbFrames: probe.nbFrames,
      durationSec: probe.durationSec,
      bytes: stat.size,
      codec: probe.codec,
      codecProfile: probe.codecProfile,
      pixelFormat: probe.pixelFormat,
      bitRate: probe.bitRate,
      ...(extracted ? { extractedAtSec: extracted.atSec } : {}),
    },
    logs: [`ffprobe: ${probe.width}x${probe.height} @ ${probe.fps}fps, ${probe.nbFrames ?? "?"} frames, ${probe.durationSec}s, ${probe.codec}${probe.codecProfile ? ` ${probe.codecProfile}` : ""}${probe.pixelFormat ? ` / ${probe.pixelFormat}` : ""}${probe.bitRate != null ? ` @ ${(probe.bitRate / 1_000_000).toFixed(1)} Mbps` : ""}${probe.hasAudio ? ` + ${probe.audioCodec ?? "audio"}` : " (no audio)"}`],
  });
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

export interface DispatchOptions {
  cwd?: string;
}

/**
 * Validate arguments against the tool-input JSON Schema, run the tool and always
 * return a unified envelope (never throws).
 */
export async function dispatchTool(name: string, rawArgs: unknown, options: DispatchOptions = {}): Promise<ToolResult> {
  const cwd = options.cwd ?? process.cwd();
  try {
    if (!(TOOL_NAMES as readonly string[]).includes(name)) {
      return failure("UNKNOWN_TOOL", `Unknown tool "${name}". Available: ${TOOL_NAMES.join(", ")}`, { metrics: { tool: name } });
    }
    if (rawArgs !== undefined && rawArgs !== null && !plainObject(rawArgs)) {
      return failure("VALIDATION_ERROR", `Arguments for "${name}" must be a JSON object.`, { metrics: { tool: name } });
    }
    const args: Record<string, any> = (rawArgs as Record<string, any>) ?? {};
    if (["render_video","render_still","render_contact_sheet","render_cover"].includes(name) && Object.hasOwn(args,"profile")) {
      const requested=args.profile;
      return failure("VALIDATION_ERROR","profile is not a top-level tool argument. Set spec.output.profile to preview or final (for specPath, patch the source Spec first with patch_spec). Remove the top-level profile.",{
        issues:[{path:"/profile",severity:"error",message:"Move profile to /spec/output/profile."}],
        metrics:{tool:name,validationErrors:1},
        nextStep:{tool:"patch_spec",patch:{output:{profile:requested==="final"?"final":"preview"}},note:"Use a new output file; final still requires accepted preview and explicit user approval."}
      });
    }
    const issues = validateToolArgs(name, args);
    if (issues.length) {
      return failure("VALIDATION_ERROR", `Invalid arguments for "${name}":\n${formatIssues(issues)}`, {
        issues,
        metrics: { tool: name, validationErrors: issues.length },
      });
    }

    switch (name as ToolName) {
      case "describe_capabilities":
        return describeCapabilities(args, cwd);
      case "get_schema":
        return getSchema(args, cwd);
      case "validate_spec":
        return validateSpecTool(args, cwd);
      case "resolve_spec":
        return resolveSpecTool(args, cwd);
      case "parse_midi":
        return parseMidiTool(args, cwd);
      case "get_song_summary": {
        const summary = summarize(readSong(args, cwd));
        return success({ summary, metrics: summary.counts });
      }
      case "get_song_range":
        return rangeOf(readSong(args, cwd), args as RangeArgs);
      case "patch_spec": {
        const { raw, specPath } = specFromArgs(args, cwd);
        return patched(raw, specPath, args as PatchArgs, cwd);
      }
      case "render_contact_sheet":
        return await makeSheet(preRender(args, cwd, true), args as ContactSheetArgs, cwd);
      case "render_cover":
        return await renderCoverTool(args, cwd);
      case "render_still":
        return await renderStillToolEntry(args, cwd);
      case "render_video":
        return await renderVideoTool(args, cwd);
      case "inspect_frame":
        return await inspectFrameTool(args, cwd);
      default:
        return failure("UNKNOWN_TOOL", `Unknown tool "${name}".`, { metrics: { tool: name } });
    }
  } catch (err) {
    const extra: Record<string, any> = { metrics: { tool: name } };
    if (err instanceof KitError && err.details !== undefined) {
      if (plainObject(err.details)) Object.assign(extra, err.details);
      else extra.detail = err.details;
    }
    return toFailure(err, extra);
  }
}

/** Synchronous capability description used by CLI fast path and docs. */
export const TOOL_DEFINITIONS = TOOL_NAMES.map((name) => ({
  name,
  title: TOOL_META[name].title,
  description: TOOL_META[name].description,
}));

/** Typed helpers keep the same validation, file handling and failure envelopes as the CLI/MCP. */
export const getSongSummary = (args: SongSource, options?: DispatchOptions) => dispatchTool("get_song_summary", args, options);
export const getSongRange = (args: RangeArgs, options?: DispatchOptions) => dispatchTool("get_song_range", args, options);
export const patchSpec = (args: PatchArgs, options?: DispatchOptions) => dispatchTool("patch_spec", args, options);
export const renderContactSheet = (args: ContactSheetArgs, options?: DispatchOptions) => dispatchTool("render_contact_sheet", args, options);
