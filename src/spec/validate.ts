import Ajv2020Import from "ajv/dist/2020.js";
import { loadSchema } from "../schemas.js";
import { errorMessage, KitError } from "../errors.js";
import { SPEC_VERSION } from "../version.js";
import { audioConfig, anchorError } from "./audio-sync.js";
import {
  FINAL_FPS,
  FINAL_IDEAL_MAX_BPS,
  FINAL_IDEAL_MIN_BPS,
  finalScaleFor,
  parseBitrateBps,
} from "./profiles.js";

export interface SpecIssue {
  path: string;
  message: string;
  keyword?: string;
  severity: "error" | "warning";
}

export interface SpecValidation {
  valid: boolean;
  issues: SpecIssue[];
  summary: Record<string, any>;
}

// ajv's 2020 entry is CommonJS; under NodeNext its default export is nested.
const Ajv2020: any = (Ajv2020Import as any)?.default ?? Ajv2020Import;
let ajv: any = null;
let specValidator: any = null;

function getAjv(): any {
  if (!ajv) ajv = new Ajv2020({ allErrors: true, strict: false, validateSchema: true });
  return ajv;
}

export function assertSchemaIsValid(name: "spec" | "input" | "output"): void {
  const instance = getAjv();
  const schema = loadSchema(name);
  const ok = instance.validateSchema(schema);
  if (!ok) {
    throw new KitError("SCHEMA_NOT_FOUND", `Bundled ${name} schema is not a valid JSON Schema: ${instance.errorsText(instance.errors)}`);
  }
}

export function validateAgainstSchema(schemaName: "spec" | "input" | "output", data: unknown): SpecIssue[] {
  if (schemaName === "spec") {
    if (!specValidator) {
      const instance = getAjv();
      if (!instance.validateSchema(loadSchema("spec"))) {
        throw new KitError("SPEC_INVALID", `Bundled spec schema is invalid: ${instance.errorsText(instance.errors)}`);
      }
      specValidator = instance.compile(loadSchema("spec"));
    }
    const ok = specValidator(data);
    if (ok) return [];
    return (specValidator.errors ?? []).map((e: any) => {
      const missing = (e.params as any)?.missingProperty;
      const path = `${e.instancePath || "/"}${missing ? `/${missing}` : ""}`;
      return { path: path || "/", message: `${e.message ?? "schema error"}${missing ? ` (${missing})` : ""}`, keyword: e.keyword, severity: "error" as const };
    });
  }
  const instance = getAjv();
  const key = `kit-${schemaName}`;
  let v = instance.getSchema(key);
  if (!v) {
    if (!instance.validateSchema(loadSchema(schemaName))) {
      throw new KitError("SCHEMA_NOT_FOUND", `Bundled ${schemaName} schema is invalid: ${instance.errorsText(instance.errors)}`);
    }
    instance.addSchema(loadSchema(schemaName), key);
    v = instance.getSchema(key)!;
  }
  const ok = v(data);
  if (ok) return [];
  return (v.errors ?? []).map((e: any) => ({
    path: e.instancePath || "/",
    message: e.message ?? "schema error",
    keyword: e.keyword,
    severity: "error" as const,
  }));
}

/** Validate an arbitrary JSON Schema object with Ajv's meta-schema. */
export function checkSchemaObject(schema: unknown): { valid: boolean; error?: string } {
  const instance = getAjv();
  const ok = instance.validateSchema(schema as any);
  return ok ? { valid: true } : { valid: false, error: instance.errorsText(instance.errors) };
}

/** Validate a tool's argument object against its `$defs` entry in tool-input.schema.json. */
export function validateToolArgs(tool: string, args: unknown): SpecIssue[] {
  const input = loadSchema("input");
  const def = input?.$defs?.[tool];
  if (!def) return [{ path: "/", message: `No input schema registered for tool "${tool}"`, keyword: "schema", severity: "error" }];
  const instance = getAjv();
  const key = `kit-tool-${tool}`;
  let v = instance.getSchema(key) as any;
  if (!v) {
    instance.addSchema(def, key);
    v = instance.getSchema(key);
  }
  if (v(args)) return [];
  return ((v.errors ?? []) as any[]).map((e) => {
    const missing = e.params?.missingProperty;
    const path = `${e.instancePath || "/"}${missing ? `/${missing}` : ""}`;
    return { path: path || "/", message: `${e.message ?? "schema error"}${missing ? ` (${missing})` : ""}`, keyword: e.keyword, severity: "error" as const };
  });
}

const BUILTIN_BLOCKS = ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay", "narration"];

export function validateSpecObject(raw: unknown): SpecValidation {
  const issues: SpecIssue[] = [];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {
      valid: false,
      issues: [{ path: "/", message: "spec must be a JSON object", keyword: "type", severity: "error" }],
      summary: { errors: 1, warnings: 0 },
    };
  }
  const spec = raw as Record<string, any>;
  if (spec.schemaVersion !== undefined && spec.schemaVersion !== SPEC_VERSION) {
    issues.push({ path: "/schemaVersion", message: `Only schemaVersion "${SPEC_VERSION}" is supported`, keyword: "const", severity: "error" });
  }
  issues.push(...validateAgainstSchema("spec", spec));

  // Semantic checks that JSON Schema cannot express.
  if (spec.layout && typeof spec.layout === "object") {
    const l = spec.layout;
    const safe = l.safeArea ?? {};
    const cols = l.columns ?? {};
    const page = l.page ?? {};
    if ([l.width, l.height, safe.left, safe.right, cols.left, cols.gap, page.width].every((n) => typeof n === "number")) {
      const available = l.width - (safe.left ?? 0) - (safe.right ?? 0);
      const used = cols.left + cols.gap + page.width;
      if (used > available + 1) {
        issues.push({
          path: "/layout",
          message: `columns.left (${cols.left}) + columns.gap (${cols.gap}) + page.width (${page.width}) = ${used} exceeds available width ${available}`,
          keyword: "layout",
          severity: "error",
        });
      }
    }
    if ([page.width, page.labelWidth, page.paddingX, page.axisWidth].every((n) => typeof n === "number")) {
      if (page.labelWidth + page.paddingX * 2 + page.axisWidth >= page.width) {
        issues.push({
          path: "/layout/page",
          message: "page.labelWidth + 2*paddingX + axisWidth must be smaller than page.width",
          keyword: "layout",
          severity: "error",
        });
      }
    }
  }

  const blocks = spec.blocks;
  if (blocks && typeof blocks === "object" && !Array.isArray(blocks) && Array.isArray(blocks.order)) {
    const order: string[] = blocks.order;
    const declared = new Set([...BUILTIN_BLOCKS, ...Object.keys(blocks).filter((k) => k !== "order")]);
    if (order.length === 0) {
      issues.push({ path: "/blocks/order", message: "order is empty: only the stage background will render", keyword: "order", severity: "warning" });
    }
    for (const id of order) {
      if (!declared.has(id)) {
        issues.push({
          path: `/blocks/order`,
          message: `block "${id}" is not a built-in or declared block; register it via a custom entry module or it will fail at render time`,
          keyword: "order",
          severity: "warning",
        });
      }
    }
    for (const id of Object.keys(blocks)) {
      if (id === "order") continue;
      if (!order.includes(id)) {
        issues.push({ path: `/blocks/${id}`, message: `block "${id}" is defined but not in blocks.order, so it is not rendered`, keyword: "order", severity: "warning" });
      }
    }
    if (!("song" in spec) || spec.song == null) {
      const needsSong = order.some((id) => ["header", "midiRoll", "lyrics"].includes(id));
      if (needsSong) {
        issues.push({
          path: "/song",
          message: "spec.song is absent; render_still/render_video need SongData passed separately or embedded as spec.song (render_cover can render without it)",
          keyword: "song",
          severity: "warning",
        });
      }
    }
  }

  const out = spec.output;
  if (out && typeof out === "object") {
    const l = spec.layout && typeof spec.layout === "object" ? spec.layout : {};
    const lw = Number(l.width);
    const lh = Number(l.height);
    const lfps = Number(l.fps);
    const hasDims = Number.isFinite(lw) && Number.isFinite(lh) && lw > 0 && lh > 0;
    const profile = out.profile === "final" ? "final" : "preview";
    const fmtRes = (r: any): { width: number; height: number } | null => {
      if (typeof r === "string") {
        const m = r.match(/^([0-9]+)x([0-9]+)$/);
        return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
      }
      if (r && typeof r === "object" && Number.isFinite(Number(r.width)) && Number.isFinite(Number(r.height))) {
        return { width: Number(r.width), height: Number(r.height) };
      }
      return null;
    };

    if (profile === "final") {
      if (Number.isFinite(lfps) && lfps !== FINAL_FPS) {
        issues.push({
          path: "/layout/fps",
          message: `final profile renders 30 fps; layout.fps is ${l.fps}. Use a 30 fps layout or output.profile "preview".`,
          keyword: "profile",
          severity: "error",
        });
      }
      const scale = hasDims ? finalScaleFor(lw, lh) : null;
      if (scale == null) {
        issues.push({
          path: "/output/profile",
          message: `final profile renders a true ${3840}×${2160} raster; layout ${lw}×${lh} is not a supported 16:9 canvas. Use 1920×1080 @ 30 fps (scale 2), or 1280×720 / 960×540.`,
          keyword: "profile",
          severity: "error",
        });
      } else {
        const expW = lw * scale;
        const expH = lh * scale;
        if (out.resolution !== undefined && out.resolution !== null) {
          const r = fmtRes(out.resolution);
          if (!r || r.width !== expW || r.height !== expH) {
            issues.push({
              path: "/output/resolution",
              message: `final profile outputs ${expW}×${expH}; output.resolution is ${JSON.stringify(out.resolution)}. Set resolution to null or "${expW}x${expH}" — the kit will not silently downgrade a 4K request.`,
              keyword: "profile",
              severity: "error",
            });
          }
        }
        if (out.fps !== undefined && out.fps !== null && Number(out.fps) !== FINAL_FPS) {
          issues.push({
            path: "/output/fps",
            message: `final profile requires 30 fps; output.fps is ${out.fps}. Set fps to null or 30.`,
            keyword: "profile",
            severity: "error",
          });
        }
      }
      if (out.codec !== undefined && out.codec !== null && out.codec !== "h264") {
        issues.push({
          path: "/output/codec",
          message: `final profile requires codec "h264" (H.264 High / yuv420p); got ${JSON.stringify(out.codec)}. Use output.profile "preview" for other codecs.`,
          keyword: "profile",
          severity: "error",
        });
      }
      if (out.crf !== undefined && out.crf !== null) {
        issues.push({
          path: "/output/crf",
          message: `final profile encodes by video bitrate (default 48M); output.crf must be null or omitted (got ${out.crf}). Use output.profile "preview" for CRF review encodes.`,
          keyword: "profile",
          severity: "error",
        });
      }
      if (out.bitrate !== undefined && out.bitrate !== null) {
        const bps = parseBitrateBps(out.bitrate);
        if (bps == null) {
          issues.push({ path: "/output/bitrate", message: `output.bitrate "${out.bitrate}" is not a usable bitrate; use e.g. "48M".`, keyword: "profile", severity: "error" });
        } else if (bps < FINAL_IDEAL_MIN_BPS) {
          issues.push({
            path: "/output/bitrate",
            message: `final profile target bitrate must be at least 40 Mbps; ${out.bitrate} is ${(bps / 1_000_000).toFixed(1)} Mbps. final uses hard-CBR and typically measures ~10% below target (40M -> ~36 Mbps, 48M -> ~43 Mbps), so the delivered stream must stay at or above 32 Mbps. Use "40M"–"60M" (default 48M), or profile "preview".`,
            keyword: "profile",
            severity: "error",
          });
        } else if (bps > FINAL_IDEAL_MAX_BPS) {
          issues.push({
            path: "/output/bitrate",
            message: `${out.bitrate} is allowed for final but above the recommended 40–60 Mbps target band; the delivered stream must still be at least 32 Mbps.`,
            keyword: "profile",
            severity: "warning",
          });
        }
      }
    } else {
      // preview: the logical layout canvas is rendered at scale 1. A mismatched
      // explicit resolution is an error rather than a silent downgrade.
      if (out.resolution !== undefined && out.resolution !== null && hasDims) {
        const r = fmtRes(out.resolution);
        if (r && (r.width !== lw || r.height !== lh)) {
          issues.push({
            path: "/output/resolution",
            message: `preview renders the logical layout canvas ${lw}×${lh} at scale 1; output.resolution=${JSON.stringify(out.resolution)} would be a silent downscale or a fake upscale. For a true 3840×2160 delivery set output.profile "final" (layout 1920×1080), or set resolution to null.`,
            keyword: "profile",
            severity: "error",
          });
        }
      }
      if (out.fps !== undefined && out.fps !== null && Number.isFinite(lfps) && Number(out.fps) !== lfps) {
        issues.push({
          path: "/output/fps",
          message: `preview uses layout.fps=${lfps}; output.fps=${out.fps} is informational. Change layout.fps to change the frame rate.`,
          keyword: "profile",
          severity: "warning",
        });
      }
      if (out.bitrate !== undefined && out.bitrate !== null && parseBitrateBps(out.bitrate) == null) {
        issues.push({ path: "/output/bitrate", message: `output.bitrate "${out.bitrate}" is not a usable bitrate; use e.g. "8M" or leave null for CRF.`, keyword: "profile", severity: "error" });
      }
    }
  }
  for (const [path, source] of [["/output/audio", out?.audio], ["/audio", spec.audio], ["/song/audio", spec.song?.audio]] as const) {
    if (source == null) continue;
    const name = typeof source === "string" ? source : source?.path;
    if (typeof name === "string" && !name.trim()) issues.push({ path, message: "Audio path must not be blank.", keyword: "audio", severity: "error" });
    const message = anchorError(source?.anchors);
    if (message) issues.push({ path: path + "/anchors", message, keyword: "audio", severity: "error" });
  }
  if (out?.includeAudio !== false) {
    if (!audioConfig(spec)) {
      issues.push({ path: "/output", message: "no audio configured (output.audio, spec.audio or song.audio); video will be silent", keyword: "audio", severity: "warning" });
    }
  }

  // Schedules are stored in editorial order. Overlaps use the first matching interval.
  for (const group of ["shots", "chords"] as const) {
    const items = spec.effects?.[group];
    if (!Array.isArray(items)) continue;
    const spans: Array<{ start: number; end: number; i: number }> = [];
    items.forEach((item, i) => {
      if (!Number.isFinite(item?.startSec) || !Number.isFinite(item?.endSec)) return;
      const at = `/effects/${group}/${i}`;
      if (item.endSec <= item.startSec) {
        issues.push({ path: at + "/endSec", message: "endSec must be greater than startSec", keyword: "effects", severity: "error" });
      } else spans.push({ start: item.startSec, end: item.endSec, i });
    });
    let until = -Infinity;
    for (const s of spans.sort((a, b) => a.start - b.start)) {
      if (s.start < until) issues.push({ path: `/effects/${group}/${s.i}`, message: "Overlapping intervals. The first matching entry in the array wins.", keyword: "effects", severity: "warning" });
      until = Math.max(until, s.end);
    }
  }

  // Narration cues: GLOBAL seconds, [startSec, endSec). Empty text / inverted ranges are errors;
  // overlapping cues are allowed (first match wins in the overlay) but surfaced as warnings.
  const narration = (spec as any).narration;
  if (narration && typeof narration === "object" && Array.isArray(narration.cues)) {
    const spans: Array<{ i: number; id: string; start: number; end: number }> = [];
    narration.cues.forEach((cue: any, i: number) => {
      if (!cue || typeof cue !== "object") return;
      const at = `/narration/cues/${i}`;
      if (typeof cue.text === "string" && cue.text.trim().length === 0) {
        issues.push({ path: `${at}/text`, message: "narration cue text must not be empty or whitespace-only", keyword: "narration", severity: "error" });
      }
      const start = Number(cue.startSec);
      const end = Number(cue.endSec);
      if (!Number.isFinite(start) || !Number.isFinite(end)) return; // JSON Schema reports the type error.
      if (start < 0) {
        issues.push({ path: `${at}/startSec`, message: "narration cue startSec must be >= 0 (GLOBAL seconds from the first frame)", keyword: "narration", severity: "error" });
      }
      if (end <= start) {
        issues.push({ path: `${at}/endSec`, message: `narration cue endSec (${end}) must be greater than startSec (${start})`, keyword: "narration", severity: "error" });
      }
      spans.push({ i, id: String(cue.id ?? `#${i + 1}`), start, end });
    });
    const ordered = spans.filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start).sort((a, b) => a.start - b.start || a.end - b.end);
    for (let k = 1; k < ordered.length; k++) {
      const prev = ordered[k - 1];
      const cur = ordered[k];
      const overlap = Math.min(prev.end, cur.end) - Math.max(prev.start, cur.start);
      if (overlap > 1e-6) {
        issues.push({
          path: `/narration/cues/${cur.i}`,
          message: `narration cue ${cur.id} overlaps cue ${prev.id} by ${Math.round(overlap * 1000) / 1000}s; allowed, but the overlay shows the first matching cue only`,
          keyword: "narration",
          severity: "warning",
        });
      }
    }
  }

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  return {
    valid: errors === 0,
    issues,
    summary: {
      errors,
      warnings,
      schemaVersion: spec.schemaVersion ?? null,
      blocks: Array.isArray(blocks?.order) ? blocks.order : [],
      layout: spec.layout ? { width: spec.layout.width ?? null, height: spec.layout.height ?? null, fps: spec.layout.fps ?? null } : null,
      hasSong: Boolean(spec.song),
      profile: out?.profile === "final" ? "final" : "preview",
      narrationCues: Array.isArray(narration?.cues) ? narration.cues.length : 0,
    },
  };
}

export function formatIssues(issues: SpecIssue[]): string {
  return issues.map((i) => `${i.path}: ${i.message}`).join("; ");
}

export function throwIfInvalid(validation: SpecValidation): void {
  if (!validation.valid) {
    throw new KitError("SPEC_INVALID", `Spec validation failed: ${formatIssues(validation.issues.filter((i) => i.severity === "error"))}`, {
      issues: validation.issues,
    });
  }
}

export { errorMessage };
