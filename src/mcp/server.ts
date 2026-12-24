#!/usr/bin/env node
/**
 * MCP server (stdio, JSON-RPC 2.0) built on the official @modelcontextprotocol/sdk.
 *
 *   node dist/mcp/server.js
 *
 * stdout is reserved for the MCP protocol. All diagnostics go to stderr.
 * Tools are declared with JSON Schema inputs and outputs; every tool result is the
 * unified kit envelope and is also returned as MCP `structuredContent`.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { dispatchTool, getToolDefinitions, TOOL_NAMES } from "../tools/index.js";
import { PKG_NAME, SPEC_VERSION, VERSION } from "../version.js";

const startedAt = Date.now();

function log(message: string): void {
  process.stderr.write(`[${PKG_NAME} mcp] ${message}\n`);
}

// Never let library console output pollute the JSON-RPC channel.
const stderrConsole = (...parts: unknown[]) => {
  process.stderr.write(`${parts.map((p) => (typeof p === "string" ? p : p instanceof Error ? p.stack ?? p.message : JSON.stringify(p))).join(" ")}\n`);
};
console.log = stderrConsole as any;
console.info = stderrConsole as any;
console.warn = stderrConsole as any;
console.error = stderrConsole as any;
console.debug = stderrConsole as any;

const server = new Server(
  { name: PKG_NAME, version: VERSION },
  {
    capabilities: { tools: { listChanged: false } },
    instructions: [
      `midi-breakdown-kit ${VERSION} (spec schema ${SPEC_VERSION}) — AI-first MIDI breakdown video toolkit.`,
      "Start with describe_capabilities, then get_schema(name='spec') / get_schema(name='input', tool=...).",
      "Typical loop: parse_midi → validate_spec / resolve_spec → render_cover + render_still → inspect_frame → render_video.",
      "Every tool returns the unified envelope { ok, code, message?, artifacts, metrics, warnings, logs, ... }. Check ok before using payload fields.",
      "All visual choices come from the spec: theme tokens, layout, project copy, blocks.<id>.{enabled,props,style}, rules, motion, output. No hard-coded palette or copy in built-in blocks.",
      "Pass relative paths (specPath, midi, out, entry, path) for portability; cwd is the server process's working directory.",
      "Renders are serialized in-process; do not start parallel render_video calls against the same out directory.",
    ].join("\n"),
  },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: getToolDefinitions() }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const name = request.params.name;
  const args = request.params.arguments ?? {};
  if (!(TOOL_NAMES as readonly string[]).includes(name)) {
    const result = await dispatchTool(name, args, { cwd: process.cwd() });
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      isError: true,
    };
  }
  const result = await dispatchTool(name, args, { cwd: process.cwd() });
  const isError = result.ok === false;
  const response: Record<string, unknown> = {
    content: [{ type: "text", text: JSON.stringify(result) }],
    isError,
  };
  // structuredContent must conform to the declared object outputSchema; errors are reported via isError + text envelope.
  if (!isError) response.structuredContent = result;
  return response;
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  server.onerror = (error) => log(`server error: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  server.onclose = () => log(`closed after ${Date.now() - startedAt}ms`);
  await server.connect(transport);
  log(`ready (v${VERSION}, ${TOOL_NAMES.length} tools) on stdio`);
}

main().catch((err) => {
  log(`fatal: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(1);
});
