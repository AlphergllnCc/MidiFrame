import test from "node:test";
import assert from "node:assert/strict";
import {
  dispatchTool,
  checkSchemaObject,
  assertSchemaIsValid,
  loadSchema,
  resolveSpec,
  validateSpecObject,
  registerBlock,
  unregisterBlock,
  getBlock,
} from "../api.js";
import { PROJECT_ROOT } from "../paths.js";
import { blockActive } from "../spec/defaults.js";

const cwd = PROJECT_ROOT;
const ENVELOPE_KEYS = ["ok", "code", "artifacts", "metrics", "warnings", "logs"];

test("bundled spec/input/output schemas are valid JSON Schema (Ajv 2020-12 meta-schema)", () => {
  for (const name of ["spec", "input", "output"] as const) {
    assert.doesNotThrow(() => assertSchemaIsValid(name), `${name} schema should be valid`);
    const res = checkSchemaObject(loadSchema(name));
    assert.equal(res.valid, true, `${name}: ${res.error ?? ""}`);
  }
});

test("validate_spec: demo specs are valid; demo spec shape is fully resolved", async () => {
  for (const specPath of ["examples/demo/spec.json", "examples/demo/alternate.spec.json"]) {
    const r: any = await dispatchTool("validate_spec", { specPath }, { cwd });
    assert.equal(r.ok, true);
    assert.equal(r.valid, true, JSON.stringify(r.issues));
    assert.deepEqual((r.issues ?? []).filter((i: any) => i.severity === "error"), []);
    for (const key of ENVELOPE_KEYS) assert.ok(key in r, `envelope key ${key}`);
  }
});

test("validate_spec: reports schema errors without crashing, including unsupported schemaVersion", async () => {
  const r: any = await dispatchTool("validate_spec", { spec: { schemaVersion: "9.9", theme: { colors: {} }, layout: { width: -5 } } }, { cwd });
  assert.equal(r.ok, true);
  assert.equal(r.valid, false);
  assert.ok((r.issues ?? []).some((i: any) => i.path === "/schemaVersion"));
  assert.ok((r.issues ?? []).some((i: any) => i.path === "/layout/width"));
  assert.ok((r.issues ?? []).some((i: any) => i.path.endsWith("/project")));
  assert.ok(r.summary.errors > 0);
});

test("resolve_spec: deep merge over defaults, arrays replace, unknown tokens pass through, null disables a block", async () => {
  const raw = {
    schemaVersion: "0.1",
    theme: { colors: { accent: "rgb(18, 52, 86)", customToken: "x" }, newGroup: { a: 1 } },
    blocks: {
      order: ["cover", "header"],
      cover: null,
      header: { enabled: true, props: { title: "Custom" }, style: { color: "red" } },
      extraBlock: { enabled: true },
    },
    rules: { barsPerScreen: 2 },
    unknownTop: { keep: true },
  };
  const r = await dispatchTool("resolve_spec", { spec: raw }, { cwd });
  assert.equal(r.ok, true);
  const spec = r.spec as any;
  // deep merge: overrides win, untouched defaults survive
  assert.equal(spec.theme.colors.accent, "rgb(18, 52, 86)");
  assert.match(spec.theme.colors.bg, /^#[0-9a-fA-F]{6}$/);
  assert.equal(spec.rules.barsPerScreen, 2);
  assert.equal(typeof spec.rules.emptyTrackHideSec, "number");
  assert.ok(spec.layout.width === 1920 && spec.layout.columns.left === 520);
  assert.equal(spec.layout.fps, 30);
  // unknown tokens are preserved
  assert.equal(spec.theme.colors.customToken, "x");
  assert.deepEqual(spec.theme.newGroup, { a: 1 });
  assert.deepEqual(spec.unknownTop, { keep: true });
  // arrays replace as a whole
  assert.deepEqual(spec.blocks.order, ["cover", "header"]);
  // null disables; blockActive reflects it
  assert.equal(spec.blocks.cover, null);
  assert.equal(blockActive(spec, "cover"), false);
  assert.equal(spec.blocks.header.props.title, "Custom");
  assert.deepEqual(spec.blocks.header.style, { color: "red" });
  // unknown block objects get the default shape and do not break resolution
  assert.deepEqual(spec.blocks.extraBlock, { enabled: true, props: {}, style: {} });
  // blocks not in `order` are not rendered and produce warnings
  assert.equal(blockActive(spec, "midiRoll"), false);
  assert.ok((r.warnings ?? []).some((w: string) => w.includes("not in blocks.order")));
});

test("resolve_spec: disabled flags and null block entries survive; enabled:false wins", async () => {
  const r = await dispatchTool("resolve_spec", { spec: { schemaVersion: "0.1", blocks: { footer: { enabled: false }, endCard: null } } }, { cwd });
  assert.equal(r.ok, true);
  const spec = r.spec as any;
  assert.equal(spec.blocks.footer.enabled, false);
  assert.equal(spec.blocks.endCard, null);
  assert.equal(blockActive(spec, "footer"), false);
  assert.equal(blockActive(spec, "endCard"), false);
  assert.equal(blockActive(spec, "midiRoll"), true);
});

test("validate_spec rejects invalid block prop types via the spec schema (e.g. theme.colors must be strings)", async () => {
  const raw = {
    schemaVersion: "0.1",
    project: { id: "x", title: "x" },
    theme: { colors: { accent: 42 } },
    layout: { width: 1920, height: 1080 },
    blocks: { order: ["cover"] },
  };
  const v = validateSpecObject(raw as any) as any;
  assert.equal(v.valid, false);
  assert.ok(v.issues.some((i: any) => i.path.includes("theme") || i.path.includes("colors")));
});

test("get_schema: spec/input/output [+ tool-specific input] all pass Ajv meta-schema validation", async () => {
  for (const args of [{ name: "spec" }, { name: "input" }, { name: "output" }, { name: "input", tool: "render_still" }]) {
    const r: any = await dispatchTool("get_schema", args, { cwd });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(r.schema && typeof r.schema === "object");
    const valid = checkSchemaObject(r.schema);
    assert.equal(valid.valid, true, `${JSON.stringify(args)}: ${valid.error}`);
    assert.ok(r.schema.type === "object" || r.schema.properties, `${JSON.stringify(args)} should be an object schema`);
  }
  const withTool = await dispatchTool("get_schema", { name: "input", tool: "render_still" }, { cwd });
  assert.equal(withTool.tool, "render_still");
});

test("unknown tools and invalid arguments fail with the unified envelope and stable codes", async () => {
  const unknown = await dispatchTool("does_not_exist", {}, { cwd });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, "UNKNOWN_TOOL");
  for (const key of ENVELOPE_KEYS) assert.ok(key in unknown, `envelope key ${key}`);

  const badSchemaName = await dispatchTool("get_schema", { name: "bogus" }, { cwd });
  assert.equal(badSchemaName.ok, false);
  assert.equal(badSchemaName.code, "VALIDATION_ERROR");
  assert.ok(Array.isArray(badSchemaName.issues) && badSchemaName.issues.length > 0);

  const badRender = await dispatchTool("render_still", { specPath: "examples/demo/spec.json", out: "out/should-not-exist.png" }, { cwd });
  assert.equal(badRender.ok, false);
  assert.ok(["VALIDATION_ERROR", "SONG_REQUIRED"].includes(badRender.code));
});

test("registerBlock: code-level block extension point is exported and enforces valid names", () => {
  const component = (() => null) as any;
  registerBlock("UnitProbe", component);
  assert.equal(getBlock("UnitProbe"), component);
  assert.throws(() => registerBlock("not a name", component));
  assert.equal(unregisterBlock("UnitProbe"), true);
  assert.equal(getBlock("UnitProbe"), undefined);
});
