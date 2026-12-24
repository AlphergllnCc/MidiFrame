import { Easing } from "remotion";

export const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
export const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Parse a CSS-ish easing token: linear, ease-in, ease-out, ease-in-out, or cubic-bezier(x1,y1,x2,y2). */
export function ease(t: number, easing: string): number {
  const x = clamp01(t);
  const token = (easing ?? "linear").trim().toLowerCase();
  if (token === "linear") return x;
  if (token === "ease-in") return x * x;
  if (token === "ease-out") return 1 - (1 - x) * (1 - x);
  if (token === "ease-in-out") return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const m = token.match(/^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/);
  if (m) {
    try {
      return clamp01(Easing.bezier(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]))(x));
    } catch {
      return x;
    }
  }
  return x;
}

/** Deterministic pseudo-random generator (LCG) for particles. */
export function seededRandom(seed: number): () => number {
  let s = (Math.trunc(seed) || 1) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
