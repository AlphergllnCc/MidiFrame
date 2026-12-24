# midi-breakdown-kit

**English** · [简体中文](README.zh-CN.md)

**AI-first, fully spec-driven toolkit for music-breakdown videos.** Give an AI agent a MIDI file and a JSON spec — get a custom cover, still frames, and a short music-breakdown video.

> The primary product is an interface for AI: **MCP tools + JSON Schema + a TypeScript API + a machine-only CLI**. There is no template gallery. A local, single-user **Spec Studio** workbench is included so a human — or an AI driving a browser — can edit the same spec with a live Remotion preview and render from it; it is one more editor over the same engine, not a hosted template site. Palette, typography, copy, cover art, layout, motion, render parameters and block order are all data. The renderer ships defaults, not opinions: every built-in visual value is a `theme` / `layout` / `blocks.*.props` / `style` token you can replace.

[Quick start](#30-second-quick-start) · [MCP setup](#mcp-server) · [AI usage loop](docs/AI_USAGE.md) · [Spec reference](docs/SPEC.md) · [Tools reference](docs/TOOLS.md)

> **Windows portable pack (`midi-breakdown-kit-v0.1.0-studio-win64.zip`)**: unzipping does **not** run anything. After unzipping, double-click **`点我启动.bat`** in the root folder (ASCII alias: `start.bat`, same logic). First run needs Node.js ≥ 20 and network access (it installs dependencies; the first render downloads Chrome Headless Shell). It opens `http://127.0.0.1:4399/` in your default browser. `点我先看.txt` is a one-glance note; if Node/npm is missing or startup fails, the console window stays open with the reason.

## Use it with an agent (30 seconds)

- **Host agent setup (recommended)**: paste the [MCP config](#mcp-server) into `mcpServers` (stdio, `node dist/mcp/server.js`). In Studio, the top-bar **“给 Agent 用 · AI 接入”** panel offers one-click copies of the MCP config, CLI commands and prompt.
- **Hand the task to an agent**: copy the [agent prompt](docs/AI_USAGE.md#给-agent-用把接入方式交给宿主-agent) → `describe_capabilities` / `get_schema(spec)` → `parse_midi` → `validate_spec` / `resolve_spec` → `render_cover` → `render_still` → `render_video`. Edit the spec only, never components; never invent missing data; return artifacts + metrics + warnings. Full loop: [AI usage guide](docs/AI_USAGE.md).
- **No MCP?** `node dist/cli/index.js describe_capabilities` (one JSON line on stdout) or the TS API (`dist/api.js`). The 3-step self-check is in [AI_USAGE.md](docs/AI_USAGE.md#给-agent-用把接入方式交给宿主-agent).

Panel screenshot: [docs/ui-spec-studio-agent.png](docs/ui-spec-studio-agent.png) — MCP config, CLI commands, prompt and the 3-step self-check, all copy-ready.

---

## For AI agents: start here

1. Call `describe_capabilities` → tool names, block names, configurable token groups, version.
2. Call `get_schema name="spec"` → the JSON Schema your spec must satisfy. Call `get_schema name="input", tool="<tool>"` before invoking a tool.
3. `parse_midi` → normalized `SongData` (`tracks`, `notes`, `bars`, `sections`, `lyrics`). Never invent sections: they come from MIDI markers or `meta.json` only.
4. `validate_spec` / `resolve_spec` → fix errors; inspect the deep-merged effective spec.
5. `render_cover` → `render_still` → `inspect_frame` → `render_video` → `inspect_frame`.
6. To change the look, edit only the spec: `theme`, `layout` dimensions, `blocks.order`, `blocks.<id>.{enabled,props,style}`, `project.copy`, `rules`, `motion`, `output`. Re-render. **No component code changes are needed.**

Every tool call returns the same envelope, success or failure:

```json
{
  "ok": true,
  "code": "OK",
  "message": "optional human-readable note",
  "artifacts": [{ "path": "…/out/demo/cover.png", "kind": "png", "bytes": 1704714 }],
  "metrics": { "width": 1920, "height": 1080 },
  "warnings": [],
  "logs": []
}
```

Check `ok` first; read payload fields only when `ok === true`. Tool arguments and results are both described by JSON Schema (draft 2020-12). Full guidance with prompts, loops and examples: **[docs/AI_USAGE.md](docs/AI_USAGE.md)**.

## What is in the box

| Surface | What it is |
| --- | --- |
| **MCP server** | `dist/mcp/server.js`, stdio, official `@modelcontextprotocol/sdk`, 9 tools with input **and** output JSON Schema. No HTTP server, no port. |
| **JSON Schema** | `schemas/spec.schema.json`, `schemas/tool-input.schema.json`, `schemas/tool-output.schema.json`. `get_schema` returns the bundled schema; all are checked with Ajv 2020-12. |
| **TypeScript API** | `midi-breakdown-kit` exports `dispatchTool`, `resolveSpec`, `parseMidi`, render functions, `registerBlock`, and all types (`dist/api.d.ts`). |
| **CLI** | Machine transport only: JSON file / positional args / stdin, **exactly one JSON line on stdout**, logs and diagnostics on stderr, exit `0`/`1`. |
| **Renderer** | Real Remotion 4 (`@remotion/renderer`: `bundle` → `selectComposition` → `renderStill` / `renderMedia`), ffmpeg mux for optional audio, ffprobe for facts. |
| **Blocks** | `cover`, `header`, `midiRoll`, `lyrics`, `footer`, `endCard`, `overlay`; plus `registerBlock(name, component)` and unknown-block pass-through. |
| **Demo** | 8 bars of self-generated demo MIDI (CC BY 4.0), green spec and a deliberately different warm serif alternate spec. No third-party song, audio, artwork or lyrics. |
| **Spec Studio** | Local single-user workbench (`npm run studio`): drag-in MIDI → live `@remotion/player` preview → schema-driven form for theme, layout/rules and block props → export spec → render cover/still/MP4. Screenshot: [docs/ui-spec-studio.png](docs/ui-spec-studio.png). |

## 30-second quick start

Requires **Node.js ≥ 20** and npm. `ffmpeg` / `ffprobe` are optional (needed for audio muxing and ffprobe facts; without ffprobe the toolkit falls back to byte/dimension facts).

```bash
npm install
npm run demo               # build + synth MIDI + parse + cover + still + video + inspect (sequential)
npm run demo:alternate     # same MIDI, alternate theme/layout → alternate.png, alternate-cover.png + pixel diff
npm run verify             # reproducible acceptance report → out/verify-report.json
npm test                   # 19 node:test tests (schema, spec merge, parser, CLI, MCP, inspect)
npm run studio             # build + launch Spec Studio → http://127.0.0.1:4173/
npm run ui:smoke           # browser smoke of the Studio: live edits, seek/play, upload, export, real cover render
```

`npm run demo` writes:

| Artifact | What |
| --- | --- |
| `out/demo/cover.png` | 1920×1080 cover from `examples/demo/spec.json` |
| `out/demo/still.png` | 1920×1080 frame at `output.stillAtSec` (5 tracks, lyrics, playhead) |
| `out/demo/demo.mp4` | 1920×1080, 30 fps, H.264, 22.47 s / 674 frames, silent |
| `out/demo/summary.json` | parse + render + inspect results and metrics |

First render downloads Remotion's Chrome Headless Shell (cached under `node_modules/.remotion`), so it needs network once. Rendering is serialized by design: **never run two renders in parallel** against the same output directory.

> Windows note: the renderer keeps Remotion/ffmpeg scratch files in `<cwd>/out/tmp/` and cleans them up. On Windows, system temp directories may reject ffmpeg output (`Permission denied`); `out/tmp` avoids that. Nothing under `out/` is committed.

## Spec Studio (local workbench)

![MidiFrame Spec Studio — three-column local workbench](docs/ui-spec-studio.png)

Spec Studio is a **local, single-user** workbench served by Node on `127.0.0.1` (no cloud, no account, no telemetry). It uses the same spec, the same Remotion composition and the same tool layer as MCP/CLI/API — so what you see is what renders.

- **Left — source:** drop a `.mid` (required), optional audio and optional `meta.json`; pick one of three presets (Deep Green, Warm Paper, Swiss Grid); toggle individual tracks.
- **Centre — live canvas:** real `@remotion/player` preview of the render composition, play/pause, seek slider, frame/time readout and a cover/film switch. Edits (including a new theme colour or `rules.playheadX`) appear without restarting the server.
- **Right — inspector:** schema-driven controls for **theme** (colours, fonts), **layout & rules**, and **blocks** (`enabled`, block props); plus a JSON tab for the entire spec (motion, output, custom tokens). Export the current spec as JSON, or copy the AI handoff prompt / MCP config from the top bar.
- **Actions:** validate spec, render cover PNG, render still PNG, render MP4 — serialized in the local server. `out/ui-spec-studio.png` is the real screenshot captured by the smoke test; `out/ui-smoke.json` is its machine report.

```bash
npm run studio        # npm install → build server + studio → open http://127.0.0.1:4173/
npm run studio:build  # build only (dist/ui/server.js + dist/studio/)
npm run ui:smoke      # Playwright: three columns, seek/play, accent + playheadX live diffs, preset switch, MIDI upload, spec export, real cover render
```

`MIDI_STUDIO_PORT=4317` changes the port; `MIDI_STUDIO_NO_OPEN=1` prevents auto-opening a browser. The UI smoke needs the Chrome Headless Shell that Remotion downloads on the first render (or `CHROME_PATH`). **Honest scope:** the schema form covers theme, layout/rules and block props in this MVP; motion, output and arbitrary custom tokens are editable through the JSON tab. Uploading a MIDI replaces the preview song for that session; audio mux remains a render-time option, not something the Studio preview plays. The fast smoke clicks **render cover** for real (Remotion → PNG) and checks the MP4 button is wired; the MP4 path itself is exercised by `npm run demo` (674 frames, 22.47 s; see below), not by the 20-second UI smoke.

**From the Windows pack (`midi-breakdown-kit-v0.1.0-studio-win64.zip`):** install Node.js ≥ 20, unzip anywhere writable (unzipping runs nothing), then double-click **`点我启动.bat`** in the root folder (or the ASCII alias `start.bat` — same content). On first launch it runs `npm install --omit=dev --no-audit --no-fund` (runtime dependencies only, network needed), starts the prebuilt Studio and opens `http://127.0.0.1:4399/` in your default browser (if that port is busy the server advances to the next free port and prints the URL). If Node/npm is missing, the window explains how to install Node ≥ 20 and pauses; install or server failures also pause with the error visible. `点我先看.txt` is a one-glance note and `START-HERE.txt` gives the detailed steps. The pack includes full source and prebuilt `dist/`, but **no `node_modules`, Node runtime, Chrome or ffmpeg**; for `npm run demo`, `npm run verify`, `npm run ui:smoke` or source builds run a full `npm install` first.

## MCP server

Build first (`npm run build`), then point any stdio MCP host at the server. Use an **absolute path on your machine** for `args`; the kit itself stores none.

```json
{
  "mcpServers": {
    "midi-breakdown-kit": {
      "command": "node",
      "args": ["<path-to-kit>/dist/mcp/server.js"],
      "cwd": "<path-to-kit>"
    }
  }
}
```

Or use the local script directly:

```bash
npm run mcp        # node dist/mcp/server.js — stdio JSON-RPC 2.0, keep stdout for the protocol
```

The server advertises 9 tools with `inputSchema` and `outputSchema`, returns each result both as text content and as MCP `structuredContent` (errors: `isError: true` + envelope text), and sends all diagnostics to stderr. `node scripts/mcp-smoke.mjs` exercises `initialize` → `tools/list` → `tools/call` (`describe_capabilities`, `validate_spec`, `get_schema`) and writes `out/mcp-smoke.json`.

## CLI (machine transport)

```bash
node dist/cli/index.js describe_capabilities
node dist/cli/index.js get_schema --json '{"name":"spec"}'
node dist/cli/index.js validate_spec --spec examples/demo/spec.json
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json --out examples/demo/song.json
node dist/cli/index.js render_still --spec examples/demo/spec.json --song examples/demo/song.json --out out/demo/still.png
echo '{"name":"input","tool":"render_video"}' | node dist/cli/index.js get_schema -
```

- stdout = one line of JSON, always (including errors). No ANSI, no banners, no progress.
- stderr = progress / diagnostics.
- Input forms: `--json '{…}'`, a JSON file positional, `--input file.json`, or `-` for stdin.
- Convenience flags: `--spec` (path, mapped to `specPath`, or inline JSON); `--song` (path, loaded into `song`); `--at-sec`, `--frame`, `--out`; any other flag maps kebab-case → camelCase tool argument.
- Exit code `0` when `ok:true`, `1` otherwise. The JSON envelope is still the only stdout line.
- On Windows PowerShell, don't redirect stdout with `>` (PowerShell re-encodes it as UTF-16); capture with Node `spawnSync` or re-encode as UTF-8. This is a PowerShell behaviour, not a CLI format.

## TypeScript API

```ts
import { dispatchTool, resolveSpec, parseMidi, registerBlock } from "midi-breakdown-kit";

const parsed = await dispatchTool("parse_midi", { midi: "examples/demo/demo-music.mid", meta: "examples/demo/meta.json" });
const rendered = await dispatchTool("render_still", {
  specPath: "examples/demo/spec.json",
  song: parsed.song,
  out: "out/demo/still.png",
});
if (!rendered.ok) throw new Error(`${rendered.code}: ${rendered.message}`);
```

Extension point (code-level):

```ts
import { registerBlock } from "midi-breakdown-kit";

registerBlock("myBadge", ({ blockProps, blockStyle, theme }) => (
  <div style={{ color: theme.colors.accent, ...blockStyle }}>{blockProps.text}</div>
));
```

Then add `"myBadge"` to `blocks.order` and a `blocks.myBadge: { enabled, props, style }` entry to the spec. A custom block cannot render unless registered in that process; unknown block ids in a spec are ignored with a validation warning. Built-in blocks read every visual value from `theme` / `layout` / `blockProps` / `blockStyle`; defaults live only in `src/spec/defaults.ts`. See [docs/SPEC.md](docs/SPEC.md#extending).

## Spec at a glance

```json
{
  "schemaVersion": "0.1",
  "project": { "id": "demo-eight-bars", "title": "八小节拆解", "artist": "Demo Synth Quartet", "copy": { "brand": "MIDI BREAKDOWN / DEMO 01" } },
  "theme": { "colors": { "accent": "#C7F464" }, "fonts": { "display": "…" }, "tracks": { "lead-synth": "#E3F27A" } },
  "layout": { "width": 1920, "height": 1080, "fps": 30, "columns": { "left": 520, "right": 1240 } },
  "blocks": {
    "order": ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay"],
    "cover": { "enabled": true, "props": { "title": "…", "background": { "image": "cover-bg.svg", "color": null }, "logo": { "src": "logo.svg" } }, "style": {} }
  },
  "rules": { "barsPerScreen": 3, "emptyTrackHideSec": 5, "playheadX": 380 },
  "motion": { "transitionSec": 0.25, "particles": { "enabled": true } },
  "output": { "resolution": null, "fps": 30, "codec": "h264", "crf": 20, "audio": null, "stillAtSec": 9.8 }
}
```

That is a sketch — the source of truth is `schemas/spec.schema.json`, and `resolve_spec` shows you the fully merged spec. Conventions:

- `null` = **disable** that block (`blocks.cover: null`); `false` = **turn off** a flag (`enabled:false`, `includeAudio:false`).
- **Objects deep-merge** over defaults; **arrays replace** as a whole (`blocks.order`, `paragraphs`, `meta`, `rules.labelStrategy.priority`).
- **Unknown tokens are allowed and passed through** (theme, block ids, extra top-level keys) so you can carry your own design system data; unknown blocks render only if registered.
- `layout.width` / `layout.height` are the single source of truth for canvas size, block coordinates and aspect ratio (16:9, 4:3, vertical — all from the spec).
- `blocks.order` controls stacking order; a block not listed is skipped (`enabled` still respected) and `validate_spec` warns.

See **[docs/SPEC.md](docs/SPEC.md)** for all theme tokens, layout fields, block props, rules, motion, output, assets and extension.

## The demo

The demo is **100% synthetic and original, released under CC BY 4.0**: `scripts/generate-demo.mjs` writes an 8-bar / 104 BPM / 4/4 MIDI with five GM tracks (lead square, synth bass, electric piano, string pad, GM drum channel 9) using `@tonejs/midi`. It contains no real song, no audio, no album art, no third-party logo and no borrowed lyrics. Copy lives in `examples/demo/spec.json` / `meta.json`.

- `examples/demo/spec.json` — deep green + lime, left-aligned cover with concentric-ring artwork, 3 bars per screen.
- `examples/demo/alternate.spec.json` — warm paper + terracotta, centered serif cover, logo bottom-left, 2 bars per screen, footer disabled, particles disabled, no lyric translation. **Same components, same MIDI, entirely different look.**
- `examples/demo/swiss.spec.json` — third preset used by Spec Studio: paper white, ink black, one signal red, Arial-style display type, 4 bars per screen, no card shadows, `labelStrategy: top`.
- `examples/demo/logo.svg`, `logo-alt.svg`, `cover-bg.svg` are original demo assets (CC BY 4.0) and are referenced from the spec, never hard-coded in components.
- `examples/demo/logo-swiss.svg` is the original logo for the Swiss preset (CC BY 4.0).

`npm run verify` renders nothing new: it checks the already-built demo, runs the CLI and MCP smoke, validates schemas with Ajv, compares PNGs pixel-by-pixel, scans `src/` for banned terms and hard-coded hex colours (only `src/spec/defaults.ts` may hold default colour literals), and scans release text files for local usernames/absolute paths. It writes `out/verify-report.json`.

## Project layout

```
midi-breakdown-kit/
├─ src/
│  ├─ spec/        types, defaults (all component defaults), deep-merge resolve, AJV validation, defaults for blocks
│  ├─ midi/        @tonejs/midi → SongData, GM drum/role mapping, note names
│  ├─ render/      Remotion bundle + renderStill/renderMedia, ffmpeg mux, ffprobe, inspect
│  ├─ engine/      Root composition, timing, block registry, built-in blocks (cover, header, midiRoll, lyrics, …)
│  ├─ tools/       the single implementation behind MCP, CLI, TS API and Spec Studio
│  ├─ mcp/         official SDK stdio server
│  ├─ cli/         machine-only transport
│  ├─ ui/          local Spec Studio HTTP server (127.0.0.1 only)
│  ├─ test/        node:test suites
│  └─ api.ts       public TypeScript surface
├─ studio/         React + Vite + @remotion/player Spec Studio source (schema-driven form)
├─ schemas/        spec / tool-input / tool-output JSON Schemas (draft 2020-12)
├─ examples/demo/  CC BY 4.0 demo MIDI + meta + song + three specs + original SVG assets
├─ scripts/        generate-demo, demo, alternate, verify, mcp-smoke, ui-smoke, build-portable
├─ docs/           AI_USAGE.md · SPEC.md · TOOLS.md · ui-spec-studio.png
├─ 点我启动.bat    one-click launcher for the Windows portable pack (installs deps if needed, starts Studio on 4399)
├─ start.bat       ASCII alias (same content as 点我启动.bat)
├─ 点我先看.txt     one-glance note: what to double-click, requirements, URL
├─ START-HERE.txt  detailed orientation for the Windows portable pack
├─ prompts/        Chinese console prompts (UTF-8; the ASCII-only launcher prints them via type)
└─ .github/workflows/ci.yml
```

## Honest scope (v0.1)

- **No template gallery or hosted service.** The kit's primary "user" is an AI or a build script; Spec Studio is an optional, local, single-user editor over the same spec and engine. The form covers theme, layout/rules and block props in this MVP; motion, output and custom tokens are edited in the JSON tab. MP4 is wired to the real render pipeline but is not clicked by the fast UI smoke.
- **Audio is optional.** The demo is silent. If `output.audio` (or `spec.audio` / `song.audio`) points to a local audio file and `includeAudio` is true, the video is muxed with AAC; audio mux was not exercised by the silent demo and needs an actual audio file to verify.
- **Lyrics are not aligned automatically.** `parse_midi` does not run speech recognition or forced alignment. `lyrics` comes from `meta.json` timestamps (or is absent). Sections come only from MIDI markers or `meta.json`; nothing is fabricated.
- **No new animation style.** Motion is intentionally small (cover → content cross-style handoff, scrolling MIDI roll with a fixed playhead, gentle page/highlight transitions, optional ambient particles). Blocks are DOM/CSS; no WebGL/3D.
- The 16:9 demo (1920×1080) is the acceptance target; other aspect ratios are driven by `layout.width/height` + `layout.cover`/`layout.endCard` and are not covered by automated visual tests.
- Remotion uses its own **Remotion License** (source-available; outside this repository's CC BY 4.0 licence) — see [NOTICE.md](NOTICE.md) and review it for your use (free for individuals/small teams; companies may need a licence). All original code and demo assets are under **CC BY 4.0**.

## Licence

Original code, documentation, demo MIDI, demo copy, SVG artwork, design specs and generated demo renders: **CC BY 4.0** — Creative Commons Attribution 4.0 International (see [LICENSE](LICENSE); <https://creativecommons.org/licenses/by/4.0/>). Third-party components remain under their own licences (Remotion uses the Remotion License, which is outside CC BY 4.0): see [NOTICE.md](NOTICE.md).

**Attribution:** when you share or adapt this work, keep the credit **"Alpherg / MidiFrame"**, link to this repository (<https://github.com/AlphergllnCc/MidiFrame>) and the licence (<https://creativecommons.org/licenses/by/4.0/>), and indicate if changes were made. Suggested format:

```text
midi-breakdown-kit / MidiFrame by Alpherg — https://github.com/AlphergllnCc/MidiFrame — licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
```

Everything under `examples/demo/` (MIDI, copy, SVG artwork, specs) is licensed under the same **CC BY 4.0** as the rest of the repository.
