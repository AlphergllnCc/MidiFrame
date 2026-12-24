#!/usr/bin/env node
/**
 * MCP stdio smoke test: spawns dist/mcp/server.js and exercises
 *   initialize -> notifications/initialized -> tools/list -> tools/call (describe_capabilities, validate_spec)
 * Writes the transcript summary to out/mcp-smoke.json (never stdout-only).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER = path.join(ROOT, "dist", "mcp", "server.js");
const OUT = path.join(ROOT, "out", "mcp-smoke.json");
const started = Date.now();
const record = {
  ok: false,
  code: "MCP_SMOKE_NOT_RUN",
  transport: "stdio",
  protocol: "JSON-RPC 2.0 over newline-delimited JSON (official @modelcontextprotocol/sdk)",
  server: "dist/mcp/server.js",
  startedAt: new Date(started).toISOString(),
  elapsedMs: 0,
  steps: [],
  checks: {},
  stderrTail: "",
};

function finish(code, extra = {}) {
  record.code = code;
  record.elapsedMs = Date.now() - started;
  Object.assign(record, extra);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  console.error(`[mcp-smoke] ${record.ok ? "OK" : "FAILED"} (${record.code}) -> out/mcp-smoke.json (${record.elapsedMs}ms)`);
  process.exit(record.ok ? 0 : 1);
}

if (!fs.existsSync(SERVER)) {
  finish("SERVER_NOT_BUILT", { message: "dist/mcp/server.js not found. Run npm run build first." });
}

const child = spawn(process.execPath, [SERVER], { cwd: ROOT, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
let stdoutBuffer = "";
let stderrText = "";
const pending = new Map();
let nextId = 1;
let protocolErrors = [];

child.stderr.setEncoding("utf8");
child.stderr.on("data", (d) => {
  stderrText += d;
  if (stderrText.length > 20000) stderrText = stderrText.slice(-20000);
});
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  stdoutBuffer += chunk;
  let at;
  while ((at = stdoutBuffer.indexOf("\n")) >= 0) {
    const line = stdoutBuffer.slice(0, at).trim();
    stdoutBuffer = stdoutBuffer.slice(at + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      protocolErrors.push(`non-JSON line on stdout: ${line.slice(0, 200)}`);
      continue;
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      p.resolve(msg);
    }
  }
});
child.on("error", (err) => finish("SPAWN_FAILED", { message: String(err) }));
child.on("exit", () => {
  for (const [, p] of pending) p.reject(new Error("server exited before replying"));
  pending.clear();
});

function request(method, params, timeoutMs = 30000) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`timeout after ${timeoutMs}ms waiting for ${method}`));
    }, timeoutMs);
    pending.set(id, {
      resolve: (msg) => {
        clearTimeout(timer);
        resolve(msg);
      },
    });
    try {
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      reject(err);
    }
  });
}

function notify(method, params) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
}

function envelopeOf(callResult) {
  if (callResult && callResult.structuredContent && typeof callResult.structuredContent === "object") return callResult.structuredContent;
  const text = callResult?.content?.find((c) => c.type === "text")?.text;
  if (typeof text === "string") {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  return null;
}

try {
  // 1. initialize
  const initRes = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "midi-breakdown-kit-smoke", version: "0.2.0" },
  });
  const init = initRes.result ?? null;
  record.steps.push({
    step: "initialize",
    requestMethod: "initialize",
    response: init
      ? {
          protocolVersion: init.protocolVersion,
          serverInfo: init.serverInfo,
          capabilities: init.capabilities,
          instructions: typeof init.instructions === "string" ? `${init.instructions.slice(0, 280)}${init.instructions.length > 280 ? "…" : ""}` : undefined,
        }
      : initRes.error ?? null,
  });
  record.checks.initialize = Boolean(init && init.serverInfo && init.serverInfo.name === "midi-breakdown-kit");
  if (!init) throw new Error(`initialize failed: ${JSON.stringify(initRes.error ?? initRes)}`);

  notify("notifications/initialized", {});

  // 2. tools/list
  const listRes = await request("tools/list", {});
  const tools = listRes.result?.tools ?? [];
  record.steps.push({
    step: "tools/list",
    response: {
      count: tools.length,
      names: tools.map((t) => t.name),
      allHaveInputSchema: tools.every((t) => t.inputSchema && t.inputSchema.type === "object"),
      allHaveOutputSchema: tools.every((t) => t.outputSchema && t.outputSchema.type === "object"),
    },
  });
  record.checks.toolsList = tools.length === 13 && tools.every((t) => t.inputSchema && t.outputSchema);
  if (!tools.length) throw new Error(`tools/list failed: ${JSON.stringify(listRes.error ?? listRes)}`);

  // 3. tools/call describe_capabilities
  const capRes = await request("tools/call", { name: "describe_capabilities", arguments: {} });
  const cap = envelopeOf(capRes.result);
  record.steps.push({
    step: "tools/call describe_capabilities",
    response: {
      isError: capRes.result?.isError,
      structuredContent: Boolean(capRes.result?.structuredContent),
      contentTextMatchesEnvelope: (() => {
        const text = capRes.result?.content?.find((c) => c.type === "text")?.text;
        try {
          return JSON.parse(text).ok === cap?.ok;
        } catch {
          return false;
        }
      })(),
      envelope: cap
        ? {
            ok: cap.ok,
            code: cap.code,
            version: cap.version,
            specVersion: cap.specVersion,
            tools: (cap.tools ?? []).map((t) => t.name ?? t),
            blocks: (cap.blocks ?? []).map((b) => b.name ?? b),
            configurable: cap.configurable,
          }
        : null,
    },
  });
  record.checks.describeCapabilities =
    Boolean(cap && cap.ok === true) && (cap.tools ?? []).length === 13 && (cap.blocks ?? []).length >= 7 && capRes.result?.isError === false;

  // 4. tools/call validate_spec through MCP
  const valRes = await request("tools/call", { name: "validate_spec", arguments: { specPath: "examples/demo/spec.json" } });
  const val = envelopeOf(valRes.result);
  record.steps.push({
    step: "tools/call validate_spec",
    arguments: { specPath: "examples/demo/spec.json" },
    response: { isError: valRes.result?.isError, envelope: val ? { ok: val.ok, code: val.code, valid: val.valid, issues: val.issues, summary: val.summary } : null },
  });
  record.checks.validateSpec = Boolean(val && val.ok === true && val.valid === true);

  // 5. tools/call get_schema
  const schemaRes = await request("tools/call", { name: "get_schema", arguments: { name: "spec" } });
  const sch = envelopeOf(schemaRes.result);
  record.steps.push({
    step: "tools/call get_schema",
    arguments: { name: "spec" },
    response: {
      isError: schemaRes.result?.isError,
      envelope: sch
        ? { ok: sch.ok, code: sch.code, name: sch.name, tool: sch.tool, schemaKeys: sch.schema ? Object.keys(sch.schema) : [], schemaId: sch.schema?.$id, schemaTitle: sch.schema?.title }
        : null,
    },
  });
  record.checks.getSchema = Boolean(sch && sch.ok === true && sch.schema && sch.schema.type === "object" && sch.schema.properties);

  const songPath = "examples/demo/song.json";
  for (const [key, name, args, check] of [
    ["parseSummary", "parse_midi", { midi: "examples/demo/demo-music.mid", summaryOnly: true }, r => r.summary?.counts?.tracks > 0 && !r.song && !r.midi && fs.existsSync(r.songPath)],
    ["songSummary", "get_song_summary", { songPath }, r => r.summary?.counts?.tracks > 0 && !r.song],
    ["songRange", "get_song_range", { songPath, startBar: 1, endBar: 1, limit: 1 }, r => r.range?.notes?.length === 1],
    ["patchSpec", "patch_spec", { specPath: "examples/demo/spec.json", patch: { project: { title: "Review" } } }, r => r.spec?.project?.title === "Review"],
  ]) {
    const call = await request("tools/call", { name, arguments: args });
    const env = envelopeOf(call.result);
    record.checks[key] = Boolean(env?.ok && check(env) && call.result.structuredContent);
    record.steps.push({ step: "tools/call " + name, response: { ok: env?.ok, metrics: env?.metrics } });
  }
  record.stderrHasReady = /ready \(v\d+\.\d+\.\d+, 13 tools\) on stdio/.test(stderrText);
  record.protocolErrors = protocolErrors;
  record.stdoutNonProtocolLines = protocolErrors.length;
  const allOk = Object.values(record.checks).every(Boolean) && protocolErrors.length === 0;
  record.ok = allOk;
  record.stderrTail = stderrText.slice(-1200);
  finish(allOk ? "MCP_SMOKE_OK" : "MCP_SMOKE_FAILED");
} catch (err) {
  record.ok = false;
  record.message = err instanceof Error ? err.message : String(err);
  record.stderrTail = stderrText.slice(-2000);
  finish("MCP_SMOKE_FAILED");
} finally {
  try {
    child.stdin.end();
  } catch {
    /* already closed */
  }
  setTimeout(() => {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }, 300).unref();
}
