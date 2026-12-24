/**
 * Render profiles: the two supported delivery modes.
 *
 * - preview: quick review render at the logical canvas size (1920x1080), CRF 28.
 * - final:   4K UHD delivery raster (3840x2160), 30 fps, H.264 High / yuv420p,
 *            high bitrate (default 48 Mbps target, hard-CBR) and AAC 320k when
 *            audio is muxed. Measured: 48M target -> ~43 Mbps at 4K.
 *
 * The final raster is produced by Remotion's `scale` option on the 1920x1080
 * composition (scale=2) — never by upscaling a rendered 1080p file.
 * This module is browser-safe (types only): Studio imports it through the
 * server boot payload and the renderer uses the same functions.
 */
import type { ResolvedSpec } from "./types.js";

export type RenderProfileName = "preview" | "final";

export const FINAL_WIDTH = 3840;
export const FINAL_HEIGHT = 2160;
export const FINAL_FPS = 30;
export const PREVIEW_CRF = 28;
export const FINAL_DEFAULT_BITRATE = "48M";
export const FINAL_MIN_VIDEO_BPS = 32_000_000;
export const FINAL_IDEAL_MIN_BPS = 40_000_000;
export const FINAL_IDEAL_MAX_BPS = 60_000_000;
export const FINAL_AUDIO_BITRATE = "320k";
export const PREVIEW_AUDIO_BITRATE = "192k";

export interface RenderProfilePreset {
  name: RenderProfileName;
  label: string;
  short: string;
  scale: number;
  width: number;
  height: number;
  fps: number;
  crf: number | null;
  videoBitrate: string | null;
  x264Preset: string;
  audioBitrate: string;
  summary: string;
}

export const RENDER_PROFILES: Record<RenderProfileName, RenderProfilePreset> = {
  preview: {
    name: "preview",
    label: "预览 1080",
    short: "PREVIEW 1080",
    scale: 1,
    width: 1920,
    height: 1080,
    fps: 30,
    crf: PREVIEW_CRF,
    videoBitrate: null,
    x264Preset: "veryfast",
    audioBitrate: PREVIEW_AUDIO_BITRATE,
    summary: "快速审片 · 低码率 · 1920×1080 / 30fps / H.264 CRF 28",
  },
  final: {
    name: "final",
    label: "渲成片 4K",
    short: "FINAL 4K",
    scale: 2,
    width: FINAL_WIDTH,
    height: FINAL_HEIGHT,
    fps: FINAL_FPS,
    crf: null,
    videoBitrate: FINAL_DEFAULT_BITRATE,
    x264Preset: "medium",
    audioBitrate: FINAL_AUDIO_BITRATE,
    summary: "高码率成片 · 3840×2160 / 30fps / H.264 High / yuv420p · 目标 48 Mbps",
  },
};

export function isRenderProfile(value: unknown): value is RenderProfileName {
  return value === "preview" || value === "final";
}

/**
 * Returns the integer scale that maps a logical layout to a true 3840x2160
 * raster, or null when the canvas is not a supported 16:9 size.
 */
export function finalScaleFor(width: number, height: number): number | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const scale = FINAL_WIDTH / width;
  if (!Number.isInteger(scale) || scale < 1) return null;
  if (width * scale !== FINAL_WIDTH || height * scale !== FINAL_HEIGHT) return null;
  return scale;
}

/** Parse a bitrate like "40M", "40000k", "40000000" into bits per second. */
export function parseBitrateBps(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const m = String(value).trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*([kKmM])?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = (m[2] ?? "").toLowerCase();
  return Math.round(n * (unit === "k" ? 1_000 : unit === "m" ? 1_000_000 : 1));
}

export function formatBitrate(value: unknown): string {
  const bps = parseBitrateBps(value);
  if (bps == null) return String(value ?? "—");
  if (bps >= 1_000_000) {
    const mbps = bps / 1_000_000;
    return `${Number.isInteger(mbps) ? mbps : mbps.toFixed(1)} Mbps`;
  }
  return `${Math.round(bps / 1000)} kbps`;
}

export interface EffectiveRenderProfile {
  name: RenderProfileName;
  label: string;
  scale: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  crf: number | null;
  videoBitrate: string | null;
  encodingMaxRate: string | null;
  encodingBufferSize: string | null;
  x264Preset: string;
  audioBitrate: string;
  targetVideoBps: number | null;
  final: boolean;
}

/** Resolve the effective encoder settings for a resolved spec. */
export function effectiveRenderProfile(spec: Pick<ResolvedSpec, "layout" | "output"> | any): EffectiveRenderProfile {
  const out: any = (spec && spec.output) || {};
  const layout: any = (spec && spec.layout) || {};
  const final = out.profile === "final";
  const preset = RENDER_PROFILES[final ? "final" : "preview"];
  const layoutW = Number(layout.width) || 1920;
  const layoutH = Number(layout.height) || 1080;
  const fps = Number(layout.fps) || 30;
  const scale = final ? (finalScaleFor(layoutW, layoutH) ?? preset.scale) : 1;
  const width = layoutW * scale;
  const height = layoutH * scale;
  const codec = String(out.codec ?? "h264");
  let videoBitrate: string | null = null;
  let crf: number | null = null;
  if (final) {
    videoBitrate = out.bitrate ? String(out.bitrate) : preset.videoBitrate;
    crf = null;
  } else if (out.bitrate) {
    videoBitrate = String(out.bitrate);
    crf = null;
  } else {
    crf = Number.isFinite(Number(out.crf)) && out.crf !== null && out.crf !== undefined ? Number(out.crf) : preset.crf;
  }
  return {
    name: preset.name,
    label: preset.label,
    scale,
    width,
    height,
    fps,
    codec,
    crf,
    videoBitrate,
    // Final uses hard-CBR (min = max = target + x264 filler) in the ffmpeg
    // override; x264 ABR alone undershot to ~14 Mbps on flat 2D scenes.
    encodingMaxRate: final ? videoBitrate : null,
    encodingBufferSize: final ? videoBitrate : null,
    x264Preset: preset.x264Preset,
    audioBitrate: preset.audioBitrate,
    targetVideoBps: videoBitrate ? parseBitrateBps(videoBitrate) : null,
    final,
  };
}

/** Small, browser-safe description used by Studio's profile indicator. */
export function renderProfileUiModel(spec: any) {
  const eff = effectiveRenderProfile(spec);
  const out: any = (spec && spec.output) || {};
  const layout: any = (spec && spec.layout) || {};
  const previewOut = { w: Number(layout.width) || 1920, h: Number(layout.height) || 1080, fps: Number(layout.fps) || 30 };
  const finalScale = finalScaleFor(previewOut.w, previewOut.h);
  const finalOk = finalScale != null && previewOut.fps === FINAL_FPS;
  const finalBitrate = formatBitrate(out.bitrate || FINAL_DEFAULT_BITRATE);
  return {
    current: eff.name,
    currentLabel: eff.label,
    target: eff.final
      ? `${eff.width}×${eff.height} @ ${eff.fps}fps · ${formatBitrate(eff.videoBitrate)} · H.264 High / yuv420p · AAC ${eff.audioBitrate}（有音频时）`
      : `${eff.width}×${eff.height} @ ${eff.fps}fps · CRF ${eff.crf ?? PREVIEW_CRF} · H.264 · 快速审片`,
    preview: { label: "预览 1080", width: previewOut.w, height: previewOut.h, fps: previewOut.fps, crf: PREVIEW_CRF, summary: `${previewOut.w}×${previewOut.h} @ ${previewOut.fps}fps · CRF ${PREVIEW_CRF} · 快速审片` },
    final: {
      label: "渲成片 4K",
      width: finalOk ? FINAL_WIDTH : null,
      height: finalOk ? FINAL_HEIGHT : null,
      fps: FINAL_FPS,
      bitrate: finalBitrate,
      summary: finalOk
        ? `3840×2160 @ 30fps · 视频 ${finalBitrate} · H.264 High / yuv420p · AAC ${FINAL_AUDIO_BITRATE}（有音频时）`
        : `当前 layout ${previewOut.w}×${previewOut.h} @ ${previewOut.fps}fps 不支持 final 4K；请使用 1920×1080 @ 30fps（或 1280×720 / 960×540）`,
      supported: finalOk,
    },
  };
}
