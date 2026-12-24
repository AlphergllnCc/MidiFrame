#!/usr/bin/env node
/**
 * Machine-only CLI for midi-breakdown-kit.
 *
 * stdout: exactly one line of JSON (the unified result envelope) — never logs.
 * stderr: diagnostics, progress and errors.
 * exit:   0 when result.ok === true, 1 otherwise (the JSON envelope is still printed).
 *
 * Usage:
 *   midi-breakdown <tool> [args.json|-] [--flag value ...]
 *   midi-breakdown describe_capabilities
 *   midi-breakdown validate_spec --spec examples/demo/spec.json
 *   midi-breakdown render_still --spec examples/demo/spec.json --song examples/demo/song.json --at-sec 1.2 --out out/x.png
 *   echo '{"name":"spec"}' | midi-breakdown get_schema -
 *   midi-breakdown get_schema --json '{"name":"spec"}'
 */
import fs from "node:fs";
import path from "node:path";
import { dispatchTool } from "../tools/index.js";
import { KitError } from "../errors.js";
import { failure, toFailure } from "../result.js";

function writeErr(text: string): void {
  process.stderr.write(text.endsWith("\n") ? text : `${text}\n`);
}

function coerce(raw: string): unknown {
  const t = raw.trim();
  if (t === "") return "";
  if (/^(true|false|null)$/.test(t) || /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t) || t.startsWith("{") || t.startsWith("[") || t.startsWith('"')) {
    try {
      return JSON.parse(t);
    } catch {
      return raw;
    }
  }
  return raw;
}

function camel(key: string): string {
  return key.replace(/-([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
}

class CliUsageError extends Error {}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  return Buffer.concat(chunks).toString("utf8");
}

async function buildArgs(tool: string, rest: string[]): Promise<Record<string, unknown>> {
  let base: Record<string, unknown> = {};
  let baseLoaded = false;
  let positionalTaken = false;
  const flags: Record<string, unknown> = {};

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === "--") continue;
    if (token === "-") {
      if (baseLoaded) throw new CliUsageError("Multiple JSON inputs given (stdin plus another JSON source).");
      const text = await readStdin();
      let parsed: unknown = {};
      if (text.trim()) {
        try {
          parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
        } catch (err) {
          throw new CliUsageError(`stdin is not valid JSON: ${(err as Error).message}`);
        }
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new CliUsageError("stdin JSON must be an object of tool arguments.");
      base = parsed as Record<string, unknown>;
      baseLoaded = true;
      continue;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      const rawKey = eq >= 0 ? token.slice(2, eq) : token.slice(2);
      let value: unknown;
      if (eq >= 0) value = coerce(token.slice(eq + 1));
      else {
        const next = rest[i + 1];
        if (next === undefined) throw new CliUsageError(`Flag --${rawKey} needs a value.`);
        value = next.startsWith("--") && !/^--\d/.test(next) ? true : coerce(next);
        if (value !== true) i += 1;
      }
      const key = camel(rawKey);
      if (key === "json") {
        if (typeof value !== "object" || value === null || Array.isArray(value)) throw new CliUsageError("--json must be a JSON object.");
        base = value as Record<string, unknown>;
        baseLoaded = true;
      } else if (key === "input" || key === "args" || key === "inputFile") {
        if (baseLoaded) throw new CliUsageError("Multiple JSON inputs given.");
        const file = String(value);
        const abs = path.resolve(process.cwd(), file === "-" ? "" : file);
        let text: string;
        if (file === "-") text = await readStdin();
        else {
          if (!fs.existsSync(abs)) throw new CliUsageError(`Input file not found: ${abs}`);
          text = fs.readFileSync(abs, "utf8");
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
        } catch (err) {
          throw new CliUsageError(`Input file is not valid JSON (${file}): ${(err as Error).message}`);
        }
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new CliUsageError("Input JSON must be an object of tool arguments.");
        base = parsed as Record<string, unknown>;
        baseLoaded = true;
      } else {
        const existing = flags[key];
        if (existing === undefined) flags[key] = value;
        else if (Array.isArray(existing)) (existing as unknown[]).push(value);
        else flags[key] = [existing, value];
      }
      continue;
    }
    // Positional: a JSON argument file for the tool.
    if (positionalTaken) throw new CliUsageError(`Unexpected positional argument: ${token}`);
    positionalTaken = true;
    if (baseLoaded) throw new CliUsageError("Multiple JSON inputs given.");
    const abs = path.resolve(process.cwd(), token);
    if (!fs.existsSync(abs)) throw new CliUsageError(`Argument file not found: ${abs} (or unknown tool name).`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(abs, "utf8").replace(/^\uFEFF/, ""));
    } catch (err) {
      throw new CliUsageError(`Argument file is not valid JSON (${token}): ${(err as Error).message}`);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new CliUsageError("Argument JSON must be an object of tool arguments.");
    base = parsed as Record<string, unknown>;
    baseLoaded = true;
  }

  if (!baseLoaded) {
    const text = await readStdin();
    if (text.trim()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
      } catch (err) {
        throw new CliUsageError(`stdin is not valid JSON: ${(err as Error).message}`);
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new CliUsageError("stdin JSON must be an object of tool arguments.");
      base = parsed as Record<string, unknown>;
    }
  }

  // Convenience mappings (still pure machine transport; the schemas remain the source of truth).
  const specLike = ["validate_spec", "resolve_spec", "render_cover", "render_still", "render_video"];
  if (flags.spec !== undefined && specLike.includes(tool)) {
    if (typeof flags.spec === "object" && flags.spec !== null) {
      flags.spec = flags.spec;
    } else if (typeof flags.spec === "string" && flags.spec.trim().startsWith("{")) {
      try {
        flags.spec = JSON.parse(flags.spec);
      } catch (err) {
        throw new CliUsageError(`--spec inline JSON is invalid: ${(err as Error).message}`);
      }
    } else {
      flags.specPath = String(flags.spec);
      delete flags.spec;
    }
  }
  if (typeof flags.song === "string" && ["render_still", "render_video", "render_cover"].includes(tool)) {
    const abs = path.resolve(process.cwd(), flags.song);
    if (!fs.existsSync(abs)) throw new CliUsageError(`Song file not found: ${abs}`);
    try {
      flags.song = JSON.parse(fs.readFileSync(abs, "utf8").replace(/^\uFEFF/, ""));
    } catch (err) {
      throw new CliUsageError(`Song file is not valid JSON: ${(err as Error).message}`);
    }
  }
  return { ...base, ...flags };
}

function emit(result: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const tool = argv.shift();
  if (!tool) {
    emit(failure("BAD_REQUEST", "Usage: midi-breakdown <tool> [args.json|-] [--flag value ...]", { metrics: { cli: true } }));
    process.exitCode = 1;
    return;
  }

  // Keep stdout clean: any library console output is routed to stderr while a tool runs.
  const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  const redirect = (...parts: unknown[]) => writeErr(parts.map((p) => (typeof p === "string" ? p : p instanceof Error ? p.stack ?? p.message : safeJson(p))).join(" "));
  console.log = redirect as any;
  console.info = redirect as any;
  console.debug = redirect as any;
  console.warn = redirect as any;
  console.error = redirect as any;
  let result: Record<string, unknown>;
  try {
    let args: Record<string, unknown>;
    try {
      args = await buildArgs(tool, argv);
    } catch (err) {
      result = toFailure(err instanceof CliUsageError ? new KitError("BAD_REQUEST", err.message) : err, { metrics: { tool, cli: true } });
      emit(result);
      process.exitCode = 1;
      return;
    }
    result = (await dispatchTool(tool, args, { cwd: process.cwd() })) as unknown as Record<string, unknown>;
  } catch (err) {
    result = toFailure(err, { metrics: { tool, cli: true } }) as unknown as Record<string, unknown>;
  } finally {
    console.log = orig.log;
    console.info = orig.info;
    console.warn = orig.warn;
    console.error = orig.error;
    console.debug = orig.debug;
  }
  // Ensure stdout contains only the one JSON line.
  const output = JSON.parse(JSON.stringify(result));
  process.stdout.write(`${JSON.stringify(output)}\n`);
  process.exitCode = output.ok === true ? 0 : 1;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

main().catch((err) => {
  writeErr(`Fatal CLI error: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  emit(toFailure(err, { metrics: { cli: true } }) as unknown as Record<string, unknown>);
  process.exitCode = 1;
});

export { coerce, camel };
