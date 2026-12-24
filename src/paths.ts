import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
/** Compiled files live in dist/, so one level up is the package root. */
export const PROJECT_ROOT = resolve(here, "..");
export const SCHEMAS_DIR = resolve(PROJECT_ROOT, "schemas");
export const EXAMPLES_DIR = resolve(PROJECT_ROOT, "examples");
