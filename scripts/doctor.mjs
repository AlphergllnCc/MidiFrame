#!/usr/bin/env node
/** Offline checks. No install, browser download, project export or network call. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const require = createRequire(import.meta.url);
const checks = [];
const check = (id, ok, detail, required = true) => checks.push({ id, ok, required, detail });
const built = ["dist/ui/server.js", "dist/studio/index.html", "dist/mcp/server.js", "dist/cli/index.js"]
  .every(file => fs.existsSync(path.join(root, file)));
const missing = Object.keys(pkg.dependencies).filter(name => {
  try { require.resolve(name === "@modelcontextprotocol/sdk" ? name + "/server" : name); return false; } catch { return true; }
});
if (process.argv.includes("--deps-only")) process.exit(missing.length ? 1 : 0);
check("node", Number(process.versions.node.split(".")[0]) >= 20, process.version + " (20+)");
check("dependencies", !missing.length, missing.length ? "Install dependencies with npm ci. Missing " + missing.join(", ") : "Runtime packages resolved");
check("studio", built, built ? "Server, player, CLI and MCP builds found" : "Run npm ci and npm run studio:build in the source directory");
try {
  fs.accessSync(fs.existsSync(path.join(root, "out")) ? path.join(root, "out") : root, fs.constants.W_OK);
  check("output", true, "Writable");
} catch { check("output", false, "Extract the package in a writable directory"); }
for (const id of ["ffmpeg", "ffprobe"]) {
  const probe = spawnSync(process.env[id.toUpperCase() + "_PATH"] || id, ["-version"],
    { windowsHide: true, encoding: "utf8", timeout: 5000 });
  check(id, probe.status === 0, probe.status === 0 ? probe.stdout.split(/\r?\n/)[0]
    : "Install " + id + " or set " + id.toUpperCase() + "_PATH for " + (id === "ffmpeg" ? "audio export" : "video inspection"),
    process.argv.includes("--media"));
}
function cachedBrowser(dir, depth = 4) {
  if (depth < 0 || !fs.existsSync(dir)) return false;
  return fs.readdirSync(dir, {withFileTypes: true}).some(entry =>
    entry.isDirectory() ? cachedBrowser(path.join(dir, entry.name), depth - 1)
      : /^(chrome-headless-shell|headless_shell)(\.exe)?$/.test(entry.name));
}
const cached = cachedBrowser(path.join(root, "node_modules", ".remotion"));
check("chrome-cache", cached, cached ? "Local browser cache found" : "The first render may need a network connection for Chrome Headless Shell", false);
const ok = checks.every(c => !c.required || c.ok);
if (process.argv.includes("--json")) console.log(JSON.stringify({ok, version: pkg.version, checks}));
else for (const item of checks) console.log("[" + (item.ok ? "OK" : item.required ? "FAIL" : "INFO") + "] " + item.id + "  " + item.detail);
if (!ok) process.exitCode = 1;
