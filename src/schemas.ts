import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCHEMAS_DIR } from "./paths.js";
import { KitError } from "./errors.js";

export type SchemaName = "spec" | "input" | "output";

export const SCHEMA_FILES: Record<SchemaName, string> = {
  spec: "spec.schema.json",
  input: "tool-input.schema.json",
  output: "tool-output.schema.json",
};

const cache = new Map<SchemaName, any>();

export function loadSchema(name: SchemaName): any {
  if (!(name in SCHEMA_FILES)) throw new KitError("SCHEMA_NOT_FOUND", `Unknown schema: ${String(name)}`);
  if (!cache.has(name)) {
    const file = join(SCHEMAS_DIR, SCHEMA_FILES[name]);
    try {
      cache.set(name, JSON.parse(readFileSync(file, "utf8")));
    } catch (err) {
      throw new KitError("SCHEMA_NOT_FOUND", `Cannot read schema ${name} (${file}): ${(err as Error).message}`);
    }
  }
  return cache.get(name);
}

export function freshSchema(name: SchemaName): any {
  return JSON.parse(JSON.stringify(loadSchema(name)));
}
