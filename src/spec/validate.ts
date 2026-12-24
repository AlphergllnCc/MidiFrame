import Ajv2020Import from "ajv/dist/2020.js";
import { loadSchema } from "../schemas.js";
import { errorMessage, KitError } from "../errors.js";
import { SPEC_VERSION } from "../version.js";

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

const BUILTIN_BLOCKS = ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay"];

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
  if (out && typeof out === "object" && out.includeAudio !== false) {
    const hasAudio = out.audio || spec.audio || spec.song?.audio;
    if (!hasAudio) {
      issues.push({ path: "/output", message: "no audio configured (output.audio, spec.audio or song.audio); video will be silent", keyword: "audio", severity: "warning" });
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
