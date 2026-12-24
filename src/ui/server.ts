#!/usr/bin/env node
/**
 * MidiFrame Spec Studio — local backend.
 *
 * One Node process serves the built React studio (`dist/studio`) and exposes the
 * small local API the browser needs. All business logic stays in the existing
 * tool layer: /api/parse → parse_midi, /api/validate → validate_spec + resolve_spec,
 * /api/render → render_cover / render_still / render_video through dispatchTool().
 * Renders are serialized in this process (one Remotion render at a time).
 *
 *   node dist/ui/server.js [--open] [--no-open] [--port 4173]
 *   MIDI_STUDIO_PORT, MIDI_STUDIO_NO_OPEN=1
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dispatchTool, TOOL_NAMES } from "../tools/index.js";
import { resolveSpec } from "../spec/resolve.js";
import { forStudioProfile } from "./profile.js";
import { renderProfileUiModel } from "../spec/profiles.js";
import { prepareRenderInput } from "../render/assets.js";
import { loadSchema } from "../schemas.js";
import type { ResolvedSpec, SongData } from "../spec/types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STUDIO_DIR = path.join(ROOT, "dist", "studio");
const OUT_DIR = path.join(ROOT, "out");
const STUDIO_OUT = path.join(OUT_DIR, "studio");
const UPLOAD_DIR = path.join(OUT_DIR, "uploads");
const DEMO_DIR = path.join(ROOT, "examples", "demo");
const GUIDE_FILE = path.join(ROOT, "docs", "AI_USAGE.md");
const HOST = "127.0.0.1";
const DEFAULT_PORT = 4173;
const REPO_URL = "https://github.com/AlphergllnCc/MidiFrame";
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version as string;

interface PresetConfig {
  id: string;
  file: string;
  name: string;
  note: string;
  swatch: string[];
}
// Labels only. Swatches are read from each preset's own theme tokens at boot;
// no colour literal is hard-coded in server code (see verify source_hygiene).
const PRESET_CONFIG: PresetConfig[] = [
  { id: "green", file: "spec.json", name: "深绿 · Deep Green", note: "深绿底 / 荧光绿 / 左对齐封面", swatch: [] },
  { id: "paper", file: "alternate.spec.json", name: "暖纸 · Warm Paper", note: "米白纸 / 陶土 / 衬线居中 / 2 小节", swatch: [] },
  { id: "swiss", file: "swiss.spec.json", name: "瑞士网格 · Swiss Grid", note: "纸白 / 墨黑 / 信号红 / 无衬线", swatch: [] },
];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function readText(abs: string): string {
  return fs.readFileSync(abs, "utf8").replace(/^\uFEFF/, "");
}

function buildPrompt(): string {
  return [
    "你是接手 MidiFrame（midi-breakdown-kit）的 AI Agent。这是一个 AI-first、完全由 JSON Spec 驱动的音乐拆解视频工具包：你通过 MCP / CLI / TypeScript API 调用它，不修改组件代码。",
    "",
    "【任务与输入】",
    "根据我提供的素材产出可复用的 spec，以及封面、静帧、预览和成片。开始前先盘点输入：.mid（必需）、meta.json（可选：title / artist / album / audio / lyrics）、音频（可选）、文案（可选）。",
    "缺省数据不要编造：没有 tempo 就用 120 BPM / 4/4 并读 warnings；没有段落、歌词或文案就留空或先问我，绝不虚构。",
    "",
    "【接入】",
    `- 主接口为 MCP stdio（node dist/mcp/server.js），共 ${TOOL_NAMES.length} 个工具。${TOOL_NAMES.join("、")}。`,
    "- 长曲请用 parse_midi 的 summaryOnly 和 out。后续以 songPath 读取，按需调用 get_song_summary、get_song_range 和 patch_spec，可用 render_contact_sheet 一次审查多个时刻。",
    "- 不接 MCP 也能跑：CLI 为 node dist/cli/index.js <tool> ...（stdout 只有一行 JSON）；也可用 TypeScript API（dist/api.js 的 dispatchTool）。",
    "- 先读 README.zh-CN.md（或 README.md）、docs/AI_USAGE.md 与 skills/midi-breakdown/SKILL.md；需要细节再查 docs/SPEC.md、docs/TOOLS.md。",
    "",
    "【工作流（必须按顺序，硬门禁）】",
    "1. describe_capabilities → get_schema（name: spec；必要时查 input / output）→ parse_midi → validate_spec / resolve_spec。",
    "2. 只通过 JSON Spec 定制：theme、layout、blocks.order、blocks.<id>.{enabled, props, style}、project.copy、rules、motion、effects、output、audio。未知 token 允许透传；null 禁用块、false 关闭、数组整体替换、对象深合并。不要改组件，也不要把缺省值写死进代码。",
    "3. render_cover（可选）→ render_still（spec.output.profile=preview，1920×1080）→ inspect_frame 看静帧；把封面/静帧交给用户或宿主确认。用户没确认静帧前，不要渲视频，更不要渲 4K。",
    "4. render_video（spec.output.profile=preview；1920×1080 低码率）→ inspect_frame 抽帧并检查尺寸/帧数/码率 → 交给用户验收预览。一次只跑一个渲染，产物写到 out/。",
    "5. 只有用户明确验收通过并点头，才允许 render_video（spec.output.profile=final，4K 高码率）。4K 前若用户没有明确同意，必须先问：「预览已验收，可以渲 4K 成片吗？」",
    "6. validate_spec 的报错先修到 valid=true；warnings 必须保留并转述，不得隐瞒。",
    "",
    "【预览 / 成片档位与禁止事项】",
    "- preview = 审片：1920×1080、30fps、CRF 28（或低码率）；用于静帧、预览和迭代。final = 成片：必须 3840×2160、30fps、H.264 High / yuv420p、AAC 320k（有音频时）；视频硬 CBR，目标码率默认 48 Mbps（实测约 43 Mbps），可设 40M–60M；**交付文件实测码率必须 ≥32 Mbps**（理想 40–60 Mbps）。",
    "- 禁止：没确认静帧/预览就直接渲 4K；禁止静默降分辨率、降码率或降档；禁止用 1080 放大冒充 4K；校验报错就修 Spec（例如 final 要清掉 crf / 旧 resolution），不要绕过门禁。",
    "- 未达标时如实报告：例如 final 实际码率低于 32 Mbps、4K 未验收、音频未混流等，不要声称已通过。",
    "",
    "【诚实边界】",
    "4K 成片全流程与带音频混流 e2e 未做自动验收（4K 仅做静帧/短片段实测）；4:3 / 竖屏版式、自定义 block / 字体未验证。不要声称未验证的能力。真实歌曲、封面、歌词、logo、水印不要引入 demo。",
    "",
    "【交付】",
    "返回并解释：改动后的 spec；每个产物 artifacts 的绝对路径、字节与尺寸/时长；metrics（profile、width×height、fps、frames、codec、bitRate）；warnings；未达标项。失败时给出错误码与修复建议。",
  ].join("\n");
}

function buildMcpConfig(root: string = ROOT): string {
  return JSON.stringify(
    {
      mcpServers: {
        "midi-breakdown-kit": {
          command: "node",
          args: [path.join(root, "dist", "mcp", "server.js")],
          cwd: root,
        },
      },
    },
    null,
    2,
  );
}

/** Shown in the hand-off panel: placeholders keep machine paths out of screenshots and docs. */
function buildMcpConfigDisplay(): string {
  return JSON.stringify(
    {
      mcpServers: {
        "midi-breakdown-kit": {
          command: "node",
          args: ["<path-to-kit>/dist/mcp/server.js"],
          cwd: "<path-to-kit>",
        },
      },
    },
    null,
    2,
  );
}

function buildCliCommands(): string[] {
  return [
    "node dist/cli/index.js describe_capabilities",
    "node dist/cli/index.js validate_spec --spec examples/demo/spec.json",
    "node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json",
    "node dist/cli/index.js render_cover --spec examples/demo/spec.json --out out/demo/cover.png",
    "node dist/cli/index.js parse_midi examples/agent-quickstart/parse.json",
    "node dist/cli/index.js patch_spec examples/agent-quickstart/patch.json",
    "node dist/cli/index.js render_still examples/agent-quickstart/still.json",
    "node dist/cli/index.js inspect_frame examples/agent-quickstart/inspect.json",
    "# 用户确认静帧后，再运行下一行（30 帧 / 1 秒）",
    "node dist/cli/index.js render_video examples/agent-quickstart/video.json",
  ];
}

/** Three real commands a host Agent can run immediately after wiring the MCP server or CLI. */
function buildSelfChecks(): Array<{ id: string; label: string; command: string; expect: string }> {
  return [
    {
      id: "capabilities",
      label: "工具清单",
      command: "node dist/cli/index.js describe_capabilities",
      expect: `ok:true · tools 共 ${TOOL_NAMES.length} 个 · blocks 共 8 个（含 narration）`,
    },
    {
      id: "schema",
      label: "Spec Schema",
      command: "node dist/cli/index.js get_schema --json '{\"name\":\"spec\"}'",
      expect: "ok:true · 返回 spec 的 JSON Schema（title: spec）",
    },
    {
      id: "demo-midi",
      label: "解析 Demo MIDI",
      command: "node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json",
      expect: "ok:true · 5 tracks · 271 notes · 8 bars · 2 sections",
    },
  ];
}

interface BootPreset {
  id: string;
  name: string;
  note: string;
  swatch: string[];
  spec: ResolvedSpec;
  song: SongData;
}

function buildBoot(): Record<string, any> {
  const songPath = path.join(DEMO_DIR, "song.json");
  const song = JSON.parse(readText(songPath)) as SongData;
  const presets: BootPreset[] = [];
  for (const p of PRESET_CONFIG) {
    const specPath = path.join(DEMO_DIR, p.file);
    if (!fs.existsSync(specPath)) continue;
    try {
      const raw = JSON.parse(readText(specPath));
      const resolved = resolveSpec(raw);
      const pre = prepareRenderInput({ spec: resolved, song, specPath, cwd: ROOT });
      const tc = pre.spec.theme.colors;
      const swatch = [tc.bg, tc.coverBg, tc.accent, tc.ink].filter((v): v is string => typeof v === "string" && v.length > 0);
      presets.push({ id: p.id, name: p.name, note: p.note, swatch, spec: pre.spec, song: pre.song });
    } catch (err) {
      console.error(`[studio] preset ${p.id} skipped: ${errorMessage(err)}`);
    }
  }
  if (!presets.length) throw new Error("No Studio presets could be loaded from examples/demo.");
  const demo = {
    midiName: "demo-music.mid",
    midiBase64: fs.readFileSync(path.join(DEMO_DIR, "demo-music.mid")).toString("base64"),
    metaName: "meta.json",
    meta: JSON.parse(readText(path.join(DEMO_DIR, "meta.json"))),
  };
  return {
    app: "midi-breakdown-kit",
    version: VERSION,
    defaultPreset: presets[0].id,
    presets,
    demo,
    prompt: buildPrompt(),
    mcpConfig: buildMcpConfig(),
    mcpConfigDisplay: buildMcpConfigDisplay(),
    cliCommands: buildCliCommands(),
    selfChecks: buildSelfChecks(),
    guideUrl: "/agent-guide",
    repoUrl: REPO_URL,
    specSchema: loadSchema("spec"),
    renderProfile: renderProfileUiModel(presets[0].spec as any),
  };
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

function sendJson(res: http.ServerResponse, status: number, value: unknown): void {
  const body = `${JSON.stringify(value)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function sendEnvelope(res: http.ServerResponse, result: any, status = 200): void {
  const envelope = {
    ...(result && typeof result === "object" ? result : {}),
    ok: result?.ok !== false,
    code: result?.code ?? "ERROR",
    message: result?.message,
    artifacts: Array.isArray(result?.artifacts) ? result.artifacts : [],
    metrics: result?.metrics ?? {},
    warnings: Array.isArray(result?.warnings) ? result.warnings : [],
    logs: Array.isArray(result?.logs) ? result.logs : [],
  };
  sendJson(res, status, envelope);
}

function failureEnvelope(code: string, message: string, extra: Record<string, any> = {}): any {
  return { ok: false, code, message, artifacts: [], metrics: {}, warnings: [], logs: [], ...extra };
}

function safeFile(baseDir: string, relative: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(relative);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const abs = path.resolve(baseDir, decoded.replace(/^[/\\]+/, ""));
  const rel = path.relative(baseDir, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return abs;
}

function serveFile(req: http.IncomingMessage, res: http.ServerResponse, abs: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    sendJson(res, 404, failureEnvelope("NOT_FOUND", "Not found."));
    return;
  }
  if (!stat.isFile()) {
    sendJson(res, 404, failureEnvelope("NOT_FOUND", "Not a file."));
    return;
  }
  const ext = path.extname(abs).toLowerCase();
  const mime = MIME[ext] ?? "application/octet-stream";
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      let start = m[1] === "" ? Math.max(0, stat.size - Number(m[2] || 0)) : Number(m[1]);
      let end = m[1] === "" || m[2] === "" ? stat.size - 1 : Math.min(Number(m[2]), stat.size - 1);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
        res.end();
        return;
      }
      start = Math.max(0, start);
      res.writeHead(206, {
        "Content-Type": mime,
        "Content-Length": end - start + 1,
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      fs.createReadStream(abs, { start, end }).pipe(res);
      return;
    }
  }
  res.writeHead(200, {
    "Content-Type": mime,
    "Content-Length": stat.size,
    "Accept-Ranges": "bytes",
    "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
  });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(abs).pipe(res);
}

async function readJsonBody(req: http.IncomingMessage, maxBytes = 300 * 1024 * 1024): Promise<any> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let failed = false;
    req.on("data", (chunk: Buffer) => {
      if (failed) return;
      size += chunk.length;
      if (size > maxBytes) {
        failed = true;
        reject(failureEnvelope("PAYLOAD_TOO_LARGE", `Request body exceeds ${maxBytes} bytes.`));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (failed) return;
      try {
        const text = Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "");
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(failureEnvelope("BAD_JSON", `Request body is not valid JSON: ${errorMessage(err)}`));
      }
    });
    req.on("error", (err) => {
      if (!failed) reject(err);
    });
  });
}

function sanitizeFileName(input: unknown, fallback: string): string {
  const base = path.basename(typeof input === "string" ? input : fallback);
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 96) || fallback;
}

function artifactUrl(abs: string): string | null {
  const rel = path.relative(OUT_DIR, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return `/outputs/${rel.split(path.sep).map(encodeURIComponent).join("/")}`;
}

function withUrls(result: any): any {
  if (!result || !Array.isArray(result.artifacts)) return result;
  return {
    ...result,
    artifacts: result.artifacts.map((a: any) => ({ ...a, ...(typeof a?.path === "string" && artifactUrl(a.path) ? { url: artifactUrl(a.path) } : {}) })),
  };
}

async function handleParse(body: any): Promise<any> {
  if (typeof body?.midiBase64 !== "string" || !body.midiBase64.length) {
    return failureEnvelope("VALIDATION_ERROR", "midiBase64 is required (a .mid file).");
  }
  let meta: Record<string, any> | undefined;
  if (body.meta != null) {
    if (typeof body.meta === "object" && !Array.isArray(body.meta)) meta = { ...body.meta };
    else if (typeof body.meta === "string") meta = JSON.parse(body.meta);
    else return failureEnvelope("VALIDATION_ERROR", "meta must be a JSON object or JSON string.");
  }
  let audio: { name: string; path: string; bytes: number } | null = null;
  try {
    if (typeof body.audioBase64 === "string" && body.audioBase64.length) {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      const bytes = Buffer.from(body.audioBase64, "base64");
      const name = sanitizeFileName(body.audioName, "audio.bin");
      const abs = path.join(UPLOAD_DIR, `${Date.now()}-${name}`);
      fs.writeFileSync(abs, bytes);
      audio = { name, path: abs, bytes: bytes.length };
      meta = { ...(meta ?? {}), audio: { path: abs, offsetSec: 0, gainDb: 0 } };
    }
    const args: Record<string, any> = { midiBase64: body.midiBase64 };
    if (meta) args.meta = meta;
    const result = await dispatchTool("parse_midi", args, { cwd: ROOT });
    if (!result.ok) return result;
    return { ...result, audio, logs: [...(result.logs ?? []), ...(audio ? [`audio saved to out/uploads (${audio.bytes} bytes) and attached to SongData.audio`] : [])] };
  } catch (err) {
    return failureEnvelope("AUDIO_UPLOAD_FAILED", errorMessage(err));
  }
}

async function handleValidate(body: any): Promise<any> {
  if (body?.spec === undefined) return failureEnvelope("VALIDATION_ERROR", "spec is required.");
  const checked = await dispatchTool("validate_spec", { spec: body.spec }, { cwd: ROOT });
  const issues = Array.isArray(checked.issues) ? checked.issues : [];
  const metrics = checked.metrics ?? {};
  const errorCount = typeof metrics.errors === "number" ? metrics.errors : issues.filter((i: any) => i?.severity !== "warning").length;
  const warningCount = typeof metrics.warnings === "number" ? metrics.warnings : issues.filter((i: any) => i?.severity === "warning").length;
  if (!checked.valid) {
    return { ok: true, valid: false, issues, errorCount, warningCount, warnings: checked.warnings ?? [], logs: checked.logs ?? [], metrics };
  }
  const resolved = await dispatchTool("resolve_spec", { spec: body.spec }, { cwd: ROOT });
  if (!resolved.ok) return failureEnvelope(resolved.code ?? "RESOLVE_FAILED", resolved.message ?? "resolve_spec failed", { issues });
  return {
    ok: true,
    valid: true,
    issues,
    errorCount,
    warningCount,
    spec: resolved.spec,
    warnings: [...(checked.warnings ?? []), ...(resolved.warnings ?? [])],
    metrics: resolved.metrics ?? {},
    logs: [...(checked.logs ?? []), ...(resolved.logs ?? [])],
  };
}

let renderQueue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = renderQueue.then(task, task);
  renderQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

const KIND_LABELS: Record<string, string> = { cover: "render_cover", still: "render_still", video: "render_video" };

async function handleRender(body: any): Promise<any> {
  const kind = String(body?.kind ?? "");
  const toolName = KIND_LABELS[kind];
  if (!toolName) return failureEnvelope("VALIDATION_ERROR", "kind must be one of cover | still | video.");
  if (!body.spec || typeof body.spec !== "object") return failureEnvelope("VALIDATION_ERROR", "spec is required.");
  return await enqueue(async () => {
    const spec: any = JSON.parse(JSON.stringify(body.spec));
    const song = body.song ?? spec.song ?? null;
    if (kind === "video" && (body.profile === "preview" || body.profile === "final")) {
      spec.output = forStudioProfile(spec.output, body.profile);
    }
    fs.mkdirSync(STUDIO_OUT, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const ext = kind === "video" ? "mp4" : "png";
    const out = path.join(STUDIO_OUT, `${kind}-${stamp}-${Math.random().toString(36).slice(2, 7)}.${ext}`);
    const args: Record<string, any> = { spec };
    if (kind !== "cover") {
      if (!song) return failureEnvelope("SONG_REQUIRED", "请先导入 .mid 文件或点击“载入 Demo 素材”，再渲染正片。");
      args.song = song;
    } else if (song) {
      args.song = song;
    }
    if (kind === "video" && body.audio?.path) {
      const existing = spec.output && typeof spec.output.audio === "object" && spec.output.audio ? spec.output.audio : {};
      spec.output = { ...(spec.output ?? {}), audio: { ...existing, path: body.audio.path }, includeAudio: spec.output?.includeAudio !== false };
      args.spec = spec;
      args.song = { ...(song ?? {}), audio: { ...(song?.audio ?? {}), path: body.audio.path } };
    }
    // An A/B sample is explicit and limited to the preview tier. The tool
    // validates inclusive frame indices against the resolved timeline.
    if(body.frameRange!==undefined){
      if(kind!=="video"||body.profile!=="preview")return failureEnvelope("VALIDATION_ERROR","frameRange is only available for 1080 preview samples.");
      args.frameRange=body.frameRange;
    }
    if (kind === "still" && Number.isFinite(Number(body.atSec)) && Number(body.atSec) >= 0) args.atSec = Number(body.atSec);
    args.out = out;
    const started = Date.now();
    const result = await dispatchTool(toolName, args, { cwd: ROOT });
    const elapsedMs = Date.now() - started;
    const withUrl = withUrls(result);
    return {
      ...withUrl,
      metrics: { ...(withUrl.metrics ?? {}), elapsedMs },
      logs: [...(withUrl.logs ?? []), `[studio] ${toolName} finished in ${(elapsedMs / 1000).toFixed(1)}s`],
    };
  });
}

function renderIndexHtml(): string | null {
  const indexFile = path.join(STUDIO_DIR, "index.html");
  if (!fs.existsSync(indexFile)) return null;
  const html = readText(indexFile);
  const boot = JSON.stringify(buildBoot()).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const inject = `<script>window.__STUDIO_BOOT__=${boot};</script>`;
  if (html.includes("</head>")) return html.replace("</head>", `${inject}</head>`);
  return `${inject}${html}`;
}

const server = http.createServer((req, res) => {
  const method = req.method ?? "GET";
  let pathname: string;
  try {
    pathname = new URL(req.url ?? "/", `http://${HOST}`).pathname;
  } catch {
    sendJson(res, 400, failureEnvelope("BAD_REQUEST", "Malformed URL."));
    return;
  }
  const guard = async () => {
    if (method === "GET" || method === "HEAD") {
      if (pathname === "/" || pathname === "/index.html") {
        let html: string | null = null;
        try {
          html = renderIndexHtml();
        } catch (err) {
          console.error(`[studio] boot failed: ${errorMessage(err)}`);
          sendJson(res, 500, failureEnvelope("BOOT_FAILED", `Could not build Studio boot data: ${errorMessage(err)}`));
          return;
        }
        if (!html) {
          res.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
          res.end(
            '<!doctype html><meta charset="utf-8"><title>Spec Studio · build needed</title><body style="font:14px/1.7 system-ui;background:rgb(11 14 13);color:rgb(233 238 231);padding:40px"><h2>Spec Studio 前端还没构建</h2><p>请在工具包目录运行 <code>npm run studio</code>（会先构建再启动），或运行 <code>npm run studio:build</code> 后刷新本页。</p></body>',
          );
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(html), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(method === "HEAD" ? undefined : html);
        return;
      }
      if (pathname === "/agent-guide") {
        if (!fs.existsSync(GUIDE_FILE)) {
          sendJson(res, 404, failureEnvelope("NOT_FOUND", "docs/AI_USAGE.md not found."));
          return;
        }
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end(method === "HEAD" ? undefined : readText(GUIDE_FILE));
        return;
      }
      if (pathname === "/favicon.ico") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (pathname.startsWith("/assets/")) {
        const abs = safeFile(path.join(STUDIO_DIR, "assets"), pathname.slice("/assets/".length));
        if (!abs) {
          sendJson(res, 400, failureEnvelope("BAD_PATH", "Invalid asset path."));
          return;
        }
        serveFile(req, res, abs);
        return;
      }
      if (pathname.startsWith("/outputs/")) {
        const abs = safeFile(OUT_DIR, pathname.slice("/outputs/".length));
        if (!abs) {
          sendJson(res, 400, failureEnvelope("BAD_PATH", "Invalid output path."));
          return;
        }
        serveFile(req, res, abs);
        return;
      }
      if (pathname === "/api/health") {
        sendJson(res, 200, { ok: true, code: "OK", app: "midi-breakdown-kit-studio", version: VERSION, artifacts: [], metrics: { studioBuilt: fs.existsSync(path.join(STUDIO_DIR, "index.html")) }, warnings: [], logs: [] });
        return;
      }
      sendJson(res, 404, failureEnvelope("NOT_FOUND", `No route for ${method} ${pathname}`));
      return;
    }
    if (method !== "POST") {
      sendJson(res, 405, failureEnvelope("METHOD_NOT_ALLOWED", "Use GET for the studio or POST for /api/parse, /api/validate, /api/render."));
      return;
    }
    if (!["/api/parse", "/api/validate", "/api/render"].includes(pathname)) {
      sendJson(res, 404, failureEnvelope("NOT_FOUND", `No API route for ${pathname}`));
      return;
    }
    let body: any;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const e = err as any;
      sendJson(res, e?.code === "PAYLOAD_TOO_LARGE" ? 413 : 400, e?.ok === false ? e : failureEnvelope("BAD_REQUEST", errorMessage(err)));
      return;
    }
    let result: any;
    if (pathname === "/api/parse") result = await handleParse(body);
    else if (pathname === "/api/validate") result = await handleValidate(body);
    else result = await handleRender(body);
    sendEnvelope(res, result, 200);
  };
  guard().catch((err) => {
    console.error(`[studio] ${method} ${pathname} failed: ${errorMessage(err)}`);
    if (!res.headersSent) sendJson(res, 500, failureEnvelope("STUDIO_ERROR", errorMessage(err)));
    else res.end();
  });
});

function listenOnFreePort(target: http.Server, startPort: number, attemptsLeft: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      target.removeListener("listening", onListening);
      if (err.code === "EADDRINUSE" && startPort !== 0 && attemptsLeft > 0) {
        console.error(`[studio] port ${startPort} is busy, trying ${startPort + 1} ...`);
        resolve(listenOnFreePort(target, startPort + 1, attemptsLeft - 1));
        return;
      }
      reject(err);
    };
    const onListening = () => {
      target.removeListener("error", onError);
      const addr = target.address();
      resolve(typeof addr === "object" && addr ? addr.port : startPort);
    };
    target.once("error", onError);
    target.once("listening", onListening);
    target.listen(startPort, HOST);
  });
}

function openInBrowser(url: string): void {
  const options = { detached: true, stdio: "ignore" as const, windowsHide: true };
  try {
    let child;
    if (process.platform === "win32") child = spawn(process.env.ComSpec ?? "cmd.exe", ["/c", "start", "", url], options);
    else if (process.platform === "darwin") child = spawn("open", [url], options);
    else child = spawn("xdg-open", [url], options);
    child.on("error", (err) => console.error(`[studio] could not open the browser (${errorMessage(err)}); open ${url} manually.`));
    child.unref();
    console.log(`[studio] browser open requested: ${url}`);
  } catch (err) {
    console.error(`[studio] could not open the browser (${errorMessage(err)}); open ${url} manually.`);
  }
}

function parseArgs(argv: string[]): { open: boolean; port: number | null } {
  let open = false;
  let port: number | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--open") open = true;
    else if (arg === "--no-open") open = false;
    else if (arg === "--port") {
      const n = Number(argv[++i]);
      if (Number.isInteger(n) && n >= 0 && n < 65536) port = n;
    } else if (arg === "--help" || arg === "-h") {
      console.log("MidiFrame Spec Studio. Usage: node dist/ui/server.js [--open] [--no-open] [--port 4173]");
      process.exit(0);
    }
  }
  return { open, port };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const envPort = Number(process.env.MIDI_STUDIO_PORT ?? "");
  const startPort = args.port ?? (Number.isInteger(envPort) && envPort >= 0 && process.env.MIDI_STUDIO_PORT !== "" ? envPort : DEFAULT_PORT);
  const port = await listenOnFreePort(server, startPort, 20);
  const url = `http://${HOST}:${port}/`;
  const built = fs.existsSync(path.join(STUDIO_DIR, "index.html"));
  console.log(`[studio] Spec Studio: ${url}`);
  console.log(`[studio] kit root: ${ROOT}`);
  console.log(`[studio] frontend build: ${built ? "dist/studio (ready)" : "MISSING — run npm run studio:build"}`);
  console.log("[studio] API: POST /api/parse, /api/validate, /api/render (serial render queue)");
  console.log("[studio] press Ctrl+C to stop.");
  const wantsOpen = args.open || process.argv.includes("--open");
  if (wantsOpen && process.env.MIDI_STUDIO_NO_OPEN !== "1") openInBrowser(url);
  else console.log("[studio] browser auto-open disabled (use npm run studio to open it, or visit the URL above).");
  const shutdown = () => {
    console.log("\n[studio] stopping.");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(`[studio] could not start: ${errorMessage(err)}`);
  process.exit(1);
});
