import type { RenderProfileName } from "../spec/profiles.js";

/** Preserve the reviewed output settings when rendering the same profile. */
export function forStudioProfile(output: Record<string, unknown> | null | undefined, target: RenderProfileName): Record<string, unknown> & { profile: RenderProfileName } {
  const current = output ?? {};
  if ((current.profile ?? "preview") === target) return { ...current, profile: target };
  // Re-resolve the encoding fields on a switch. Audio, timing and other edits stay put.
  return { ...current, profile: target, codec: "h264", crf: null, bitrate: null, resolution: null, fps: null };
}
