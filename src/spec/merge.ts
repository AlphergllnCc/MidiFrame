export function isPlainObject(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => clone(x)) as T;
  if (isPlainObject(v)) {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) out[k] = clone(val);
    return out as T;
  }
  return v;
}

/**
 * Merge rules (also documented in docs/SPEC.md):
 *  - plain objects merge recursively
 *  - arrays replace the base array as a whole
 *  - null replaces (and usually means "disable"); false replaces and switches off
 *  - undefined is ignored
 *  - primitives replace
 */
export function deepMerge(base: any, override: any): any {
  if (override === undefined) return clone(base);
  if (override === null) return null;
  if (Array.isArray(override)) return clone(override);
  if (isPlainObject(override)) {
    const out: Record<string, any> = isPlainObject(base) ? clone(base) : {};
    for (const [k, v] of Object.entries(override)) {
      if (v === undefined) continue;
      out[k] = deepMerge(isPlainObject(base) ? base[k] : undefined, v);
    }
    return out;
  }
  return override;
}
