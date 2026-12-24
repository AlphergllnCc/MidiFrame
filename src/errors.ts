export type ErrorCode =
  | "OK"
  | "BAD_REQUEST"
  | "UNKNOWN_TOOL"
  | "VALIDATION_ERROR"
  | "SPEC_INVALID"
  | "SCHEMA_NOT_FOUND"
  | "SCHEMA_INVALID"
  | "FILE_NOT_FOUND"
  | "MIDI_NOT_FOUND"
  | "MIDI_PARSE_ERROR"
  | "META_NOT_FOUND"
  | "META_INVALID"
  | "SONG_REQUIRED"
  | "SONG_INVALID"
  | "ASSET_NOT_FOUND"
  | "ASSET_NOT_READABLE"
  | "ASSET_PATH_INVALID"
  | "ASSET_TOO_LARGE"
  | "ASSET_TYPE_UNSUPPORTED"
  | "ASSET_READ_FAILED"
  | "AUDIO_NOT_FOUND"
  | "BLOCK_DISABLED"
  | "UNKNOWN_BLOCK"
  | "RENDER_FAILED"
  | "RENDER_TIMEOUT"
  | "OUT_EXTENSION_UNSUPPORTED"
  | "ENGINE_NOT_BUILT"
  | "COMPOSITION_FAILED"
  | "BROWSER_FAILED"
  | "BUNDLE_FAILED"
  | "FFMPEG_NOT_FOUND"
  | "FFMPEG_FAILED"
  | "FFPROBE_FAILED"
  | "AUDIO_CONTAINER_UNSUPPORTED"
  | "INSPECT_FAILED"
  | "INTERNAL_ERROR";

export class KitError extends Error {
  code: ErrorCode;
  details?: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "KitError";
    this.code = code;
    this.details = details;
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
