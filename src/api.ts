/**
 * Public TypeScript API for midi-breakdown-kit.
 *
 *   import { dispatchTool, resolveSpec, parseMidi, renderStillTool, registerBlock } from "midi-breakdown-kit";
 *
 * The MCP server, the CLI and this API share one implementation: src/tools/index.ts.
 */
export { TOOL_NAMES, TOOL_DEFINITIONS, dispatchTool, type ToolName, type DispatchOptions } from "./tools/index.js";
export { success, failure, toFailure, artifactOf, fileSha256, type ToolResult, type ArtifactInfo, type ResultInput } from "./result.js";
export { KitError, errorMessage, type ErrorCode } from "./errors.js";
export { VERSION, SPEC_VERSION, PKG_NAME } from "./version.js";
export { PROJECT_ROOT, SCHEMAS_DIR, EXAMPLES_DIR } from "./paths.js";
export { loadSchema, type SchemaName } from "./schemas.js";

export { resolveSpec } from "./spec/resolve.js";
export { audioTimeAt, audioRateAt, audioConfig, anchorError } from "./spec/audio-sync.js";
export { getSongSummary, getSongRange, patchSpec, renderContactSheet, type SongSource, type RangeArgs, type PatchArgs, type ContactSheetArgs } from "./tools/index.js";
export { defaultSpec, DEFAULT_THEME, DEFAULT_LAYOUT, DEFAULT_RULES, DEFAULT_MOTION, DEFAULT_OUTPUT, DEFAULT_PROJECT, DEFAULT_BLOCKS } from "./spec/defaults.js";
export { validateSpecObject, validateAgainstSchema, validateToolArgs, checkSchemaObject, assertSchemaIsValid, formatIssues, type SpecIssue, type SpecValidation } from "./spec/validate.js";
export * from "./spec/types.js";

export { parseMidi, type ParseMidiInput, type ParseMidiOutput } from "./midi/parse.js";
export { midiToName, NOTE_NAMES, GM_DRUM_NAMES, drumLabel, trackRole } from "./midi/gm.js";

export { renderCover, renderStillTool, renderVideo, type RenderToolArgs, type RenderStillArgs, type RenderVideoArgs } from "./render/index.js";
export { probeVideo, imageDimensions, type VideoProbe, type ImageInfo } from "./render/probe.js";

export { registerBlock, unregisterBlock, getBlock, listRegisteredBlocks, type BlockComponent } from "./engine/registry.js";
export { registerBuiltinBlocks } from "./engine/blocks/index.js";
export { REMOTION_COMPOSITIONS, type RootProps } from "./engine/Root.js";
