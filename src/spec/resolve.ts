import { KitError } from "../errors.js";
import { SPEC_VERSION } from "../version.js";
import { DEFAULT_BLOCKS, defaultSpec } from "./defaults.js";
import { clone, deepMerge, isPlainObject } from "./merge.js";
import type { ResolvedBlock, ResolvedSpec, SpecInput } from "./types.js";
import { formatIssues, validateSpecObject } from "./validate.js";
import { FINAL_DEFAULT_BITRATE, PREVIEW_CRF, finalScaleFor } from "./profiles.js";

const BUILTIN_IDS = Object.keys(DEFAULT_BLOCKS).filter((k) => k !== "order");

function mergeBlock(base: ResolvedBlock | undefined, user: any): ResolvedBlock {
  if (!isPlainObject(user)) {
    if (base) return clone(base);
    return { enabled: true, props: {}, style: {} };
  }
  const b: ResolvedBlock = base ? clone(base) : { enabled: true, props: {}, style: {} };
  const out: ResolvedBlock = { ...b, ...clone(user) };
  out.enabled = user.enabled === undefined ? (b.enabled ?? true) : user.enabled !== false;
  out.props = deepMerge(b.props ?? {}, user.props ?? {});
  if (!isPlainObject(out.props)) out.props = {};
  out.style = deepMerge(b.style ?? {}, user.style ?? {});
  if (!isPlainObject(out.style)) out.style = {};
  return out;
}

/**
 * Deep-merge a partial spec over the built-in defaults.
 * Blocks are handled separately so null disables a block and props/style merge.
 */
export function resolveSpec(input: SpecInput = {}): ResolvedSpec {
  if (!isPlainObject(input)) throw new KitError("SPEC_INVALID", "spec must be a JSON object");
  if (input.schemaVersion !== undefined && input.schemaVersion !== SPEC_VERSION) {
    throw new KitError("SPEC_INVALID", `Only schemaVersion "${SPEC_VERSION}" is supported (got ${JSON.stringify(input.schemaVersion)})`);
  }
  const base = defaultSpec() as any;
  const user = clone(input);
  const userBlocks = isPlainObject(user.blocks) ? user.blocks : {};
  delete user.blocks;
  delete user.schemaVersion;
  const merged = deepMerge(base, user) as ResolvedSpec;
  merged.schemaVersion = SPEC_VERSION;

  const blocks: Record<string, any> = {};
  blocks.order = Array.isArray(userBlocks.order) ? [...userBlocks.order] : [...(DEFAULT_BLOCKS.order ?? [])];
  for (const id of BUILTIN_IDS) {
    const ub = userBlocks[id];
    if (ub === null) {
      blocks[id] = null;
    } else if (ub !== undefined) {
      blocks[id] = mergeBlock(base.blocks[id], ub);
    } else {
      blocks[id] = clone(base.blocks[id]);
    }
  }
  for (const [id, ub] of Object.entries(userBlocks)) {
    if (id === "order" || BUILTIN_IDS.includes(id)) continue;
    if (ub === null) blocks[id] = null;
    else blocks[id] = mergeBlock(undefined, ub);
  }
  merged.blocks = blocks as any;

  // Profile + effective output fields. Validate the user's explicit values
  // first, so conflicts (e.g. final + crf, preview + 4K resolution) are errors
  // instead of being overwritten.
  const out: any = merged.output;
  const profile: "preview" | "final" = out.profile === "final" ? "final" : "preview";
  out.profile = profile;
  if (out.fps === undefined || out.fps === null) out.fps = merged.layout.fps;

  const validation = validateSpecObject(merged);
  if (!validation.valid) {
    throw new KitError("SPEC_INVALID", `Resolved spec is invalid: ${formatIssues(validation.issues.filter((i) => i.severity === "error"))}`, {
      issues: validation.issues,
    });
  }

  if (profile === "final") {
    const scale = finalScaleFor(Number(merged.layout.width), Number(merged.layout.height)) ?? 1;
    out.resolution = `${Number(merged.layout.width) * scale}x${Number(merged.layout.height) * scale}`;
    out.crf = null;
    if (out.bitrate === undefined || out.bitrate === null) out.bitrate = FINAL_DEFAULT_BITRATE;
  } else {
    if (out.resolution === undefined || out.resolution === null) out.resolution = `${merged.layout.width}x${merged.layout.height}`;
    if ((out.bitrate === undefined || out.bitrate === null) && (out.crf === undefined || out.crf === null)) out.crf = PREVIEW_CRF;
  }
  return merged;
}
