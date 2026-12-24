import type { CSSProperties } from "react";
import type { MotionSpec, ResolvedSpec, ThemeSpec, TrackData } from "../../spec/types.js";
import { clamp01, ease } from "../motion.js";

export const asArray = <T,>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);

export const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Resolve a theme font token to a CSS font-family value. Object tokens use their family (files are loaded by FontLoader). */
export function font(theme: ThemeSpec, key: string): string {
  const v: any = theme.fonts?.[key];
  if (!v) return "sans-serif";
  if (typeof v === "string") return v;
  return v.family || "sans-serif";
}

export function weight(theme: ThemeSpec, key: string, fallback: number = 400): number {
  const v: any = theme.fontWeights?.[key];
  return typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : fallback;
}

export function trackColor(theme: ThemeSpec, track: TrackData): string {
  const tracks: any = theme.tracks;
  if (tracks && typeof tracks[track.id] === "string") return tracks[track.id];
  if (tracks && tracks[track.id]?.color) return tracks[track.id].color;
  if (track.isDrum) return theme.colors.noteDrum || theme.colors.note;
  if (/bass/i.test(track.id) || /bass/i.test(track.name || "")) return theme.colors.noteBass || theme.colors.note;
  return theme.colors.note;
}

export function textColorOn(color: string, theme: ThemeSpec): string {
  // Palette-driven label color; components never decide colors themselves.
  if (color === theme.colors.noteDrum && theme.colors.noteLabelDrum) return theme.colors.noteLabelDrum;
  if (color === theme.colors.noteBass && theme.colors.noteLabelBass) return theme.colors.noteLabelBass;
  return theme.colors.noteLabel || theme.colors.ink;
}

export interface EnterMotion {
  opacity: number;
  translateY: number;
}

/**
 * Event-triggered enter transition. Only animates for a short window after the
 * block's start and then rests (no continuous idle motion).
 */
export function enterAt(motion: MotionSpec, elapsedSec: number, delaySec: number = 0): EnterMotion {
  const dur = Math.max(0.001, Number(motion.transitionSec) || 0.001);
  const p = ease(clamp01((elapsedSec - delaySec) / dur), motion.easing);
  const off = Number(motion.enterOffsetPx) || 0;
  return { opacity: p, translateY: (1 - p) * off };
}

export function style(base: CSSProperties, override: CSSProperties | undefined | null): CSSProperties {
  return { ...base, ...(override || {}) };
}

export function paraList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => str(x)).filter(Boolean);
  if (typeof v === "string" && v.trim()) return [v];
  return [];
}

/** Background layer props shared by cover and end card. */
export function backgroundSpec(spec: ResolvedSpec, p: any): { image: string | null; color: string; fit: "cover" | "contain" | "fill"; position: string; overlay: string | null } {
  const bg = p.background && typeof p.background === "object" ? p.background : {};
  return {
    image: bg.image ? str(bg.image) : null,
    color: bg.color ? str(bg.color) : spec.theme.colors.coverBg,
    fit: bg.fit === "contain" || bg.fit === "fill" ? bg.fit : "cover",
    position: bg.position ? str(bg.position) : "center",
    overlay: bg.overlay === null ? null : bg.overlay !== undefined ? str(bg.overlay) : str(spec.theme.textures?.cover ?? ""),
  };
}
