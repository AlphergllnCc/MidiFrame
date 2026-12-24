import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PROJECT_ROOT } from "../paths.js";

test("MCP stdio server: initialize, tools/list and tools/call succeed over the official SDK transport", () => {
  const script = path.join(PROJECT_ROOT, "scripts", "mcp-smoke.mjs");
  const r = spawnSync(process.execPath, [script], { cwd: PROJECT_ROOT, encoding: "utf8", timeout: 90000, maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, `${r.stdout ?? ""}\n${r.stderr ?? ""}`);
  const smokePath = path.join(PROJECT_ROOT, "out", "mcp-smoke.json");
  assert.ok(fs.existsSync(smokePath), "out/mcp-smoke.json should be written");
  const smoke = JSON.parse(fs.readFileSync(smokePath, "utf8"));
  assert.equal(smoke.ok, true, JSON.stringify(smoke));
  assert.equal(smoke.code, "MCP_SMOKE_OK");
  assert.equal(smoke.server, "dist/mcp/server.js");
  assert.deepEqual(smoke.protocolErrors, []);
  assert.equal(smoke.stdoutNonProtocolLines, 0);
  for (const key of ["initialize", "toolsList", "describeCapabilities", "validateSpec", "getSchema", "songSummary", "songRange", "patchSpec"]) {
    assert.equal(smoke.checks[key], true, `check ${key}`);
  }
  assert.equal(smoke.stderrHasReady, true);

  const byStep = Object.fromEntries(smoke.steps.map((s: any) => [s.step, s]));
  const list = byStep["tools/list"].response;
  assert.equal(list.count, 13);
  assert.equal(list.allHaveInputSchema, true);
  assert.equal(list.allHaveOutputSchema, true);
  const call = byStep["tools/call describe_capabilities"].response;
  assert.equal(call.isError, false);
  assert.equal(call.structuredContent, true);
  assert.equal(call.contentTextMatchesEnvelope, true);
  assert.equal(call.envelope.ok, true);
  assert.equal(call.envelope.tools.length, 13);
  assert.equal(call.envelope.blocks.length, 8);
  const val = byStep["tools/call validate_spec"].response;
  assert.equal(val.isError, false);
  assert.equal(val.envelope.valid, true);
});
