import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { KitError, errorMessage, type ErrorCode } from "./errors.js";

export { KitError, errorMessage };

export interface ArtifactInfo {
  path: string;
  kind: "png" | "jpeg" | "webp" | "mp4" | "json" | "audio" | "other";
  bytes: number;
  sha256: string;
  width?: number;
  height?: number;
  mimeType?: string;
  [key: string]: unknown;
}

/**
 * Unified result envelope. Required keys are always present; tool-specific payload
 * fields (tools, blocks, schema, valid, issues, spec, song, file, ...) are top-level siblings.
 */
export interface ToolResult {
  ok: boolean;
  code: ErrorCode | string;
  message?: string;
  artifacts: ArtifactInfo[];
  metrics: Record<string, unknown>;
  warnings: string[];
  logs: string[];
  [key: string]: unknown;
}

export interface ResultInput {
  code?: ErrorCode | string;
  message?: string;
  artifacts?: ArtifactInfo[];
  metrics?: Record<string, unknown>;
  warnings?: string[];
  logs?: string[];
  [key: string]: unknown;
}

export function success(input: ResultInput = {}): ToolResult {
  const { code = "OK", message, artifacts = [], metrics = {}, warnings = [], logs = [], ...payload } = input;
  return {
    ok: true,
    code,
    ...(message ? { message } : {}),
    artifacts,
    metrics,
    warnings: warnings.filter((w) => typeof w === "string" && w),
    logs: logs.filter((l) => typeof l === "string" && l),
    ...payload,
  };
}

export function failure(code: ErrorCode | string, message: string, extra: ResultInput = {}): ToolResult {
  const { artifacts = [], metrics = {}, warnings = [], logs = [], ...payload } = extra;
  return {
    ok: false,
    code,
    message,
    artifacts,
    metrics,
    warnings: warnings.filter((w) => typeof w === "string" && w),
    logs: logs.filter((l) => typeof l === "string" && l),
    ...payload,
  };
}

export function toFailure(err: unknown, extra: ResultInput = {}): ToolResult {
  if (err instanceof KitError) {
    return failure(err.code, err.message, { ...(err.details ?? {}), ...extra });
  }
  return failure("INTERNAL_ERROR", errorMessage(err) || "Unexpected error", extra);
}

export function fileSha256(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

export function artifactOf(file: string, kind: ArtifactInfo["kind"], extra: Partial<ArtifactInfo> = {}): ArtifactInfo {
  const abs = path.resolve(file);
  const buf = fs.readFileSync(abs);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  return {
    path: abs,
    kind,
    bytes: buf.length,
    sha256,
    ...(kind === "png" ? { mimeType: "image/png" } : kind === "jpeg" ? { mimeType: "image/jpeg" } : kind === "webp" ? { mimeType: "image/webp" } : kind === "mp4" ? { mimeType: "video/mp4" } : kind === "json" ? { mimeType: "application/json" } : {}),
    ...extra,
  };
}
