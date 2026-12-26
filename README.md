# midi-breakdown-kit

**English** · [简体中文](README.zh-CN.md)

![MidiFrame — spec-driven music visualization](docs/midiframe-hero.png)

**AI-first, fully spec-driven toolkit for music-breakdown videos.** Give an AI agent a MIDI file and a JSON spec — get a custom cover, still frames, and a short music-breakdown video.

> The primary product is an interface for AI: **MCP tools + JSON Schema + a TypeScript API + a machine-only CLI**. There is no template gallery. A local, single-user **Spec Studio** workbench is included so a human — or an AI driving a browser — can edit the same spec with a live Remotion preview and render from it; it is one more editor over the same engine, not a hosted template site. Palette, typography, copy, cover art, layout, motion, render parameters and block order are all data. The renderer ships defaults, not opinions: every built-in visual value is a `theme` / `layout` / `blocks.*.props` / `style` token you can replace.

[Quick start](#30-second-quick-start) · [MCP setup](#mcp-server) · [AI usage loop](docs/AI_USAGE.md) · [Agent skills](skills/README.md) · [Spec reference](docs/SPEC.md) · [Tools reference](docs/TOOLS.md)

## Download v0.3.1

- **[Windows Studio ZIP](https://github.com/AlphergllnCc/MidiFrame/releases/download/v0.3.1/midi-breakdown-kit-v0.3.1-studio-win64.zip)** — recommended for Windows users; prebuilt Studio + source.
- [Source ZIP](https://github.com/AlphergllnCc/MidiFrame/releases/download/v0.3.1/midi-breakdown-kit-v0.3.1.zip) — source checkout, for developers.
- [Latest release](https://github.com/AlphergllnCc/MidiFrame/releases/latest) — find the newest version and assets.

**Windows quick start:** install [Node.js 20 or newer](https://nodejs.org/), unzip the Windows ZIP into a writable folder, then double-click `start.bat` (or `点我启动.bat`). First launch needs network access to install dependencies; first render downloads Chrome Headless Shell. Studio opens in your browser at `http://127.0.0.1:4399/` (or the next free port). Unzipping alone does not start anything. Node, npm, Chrome and FFmpeg are not bundled.

v0.3.1 is **source-available under CC BY-NC-SA 4.0**. Earlier releases retain their original CC BY 4.0 grants. See [License](#licence).

## New in v0.3.0

- **Start from source.** Run `npm ci`, `npm run studio:build`, then `npm run doctor`. Start the built application with `node dist/ui/server.js --open`. Install ffmpeg for audio muxing and ffprobe for video inspection. Check both with `npm run doctor -- --media`.
- **Edit a song.** Use waveform playback, beat snapping, loop points and sync anchors. Save a local project ZIP to carry your edits and assets between computers. See the [editor guide](docs/EDITOR.md).
- **Work with long scores.** Set `summaryOnly:true` on `parse_midi` (`out` is optional). Pass the resulting `songPath` to `get_song_summary`, `get_song_range` and render tools. Apply edits with `patch_spec` and review multiple frames with `render_contact_sheet`. See [tool examples](docs/TOOLS.md).
- **Direct the performance.** Use optional [effects](docs/SPEC.md) for narration focus, ensemble hits, velocity feedback, shots and timed chord labels. Review stills and the preview with the user. The host handles approval for unattended CLI and MCP calls.

## Use it with an agent (30 seconds)
- **New users:** click **让 Agent 改当前作品** in Studio, describe the change, copy the current-project task and download its design JSON. Give these and the original MIDI/recording to your agent. Drop its complete revised Spec back into Studio to review both versions, apply, or cancel. Use the timeline in/out points to export a short 1080p selection without rendering the whole song.
- **Run a proven example:** [copy-ready Agent quickstart](examples/agent-quickstart/README.md) (CLI/MCP with the exact same JSON arguments). Set the tier in the Spec, never at the tool's argument root.

- **Host agent setup (recommended)**: paste the [MCP config](#mcp-server) into `mcpServers` (stdio, `node dist/mcp/server.js`, Node ≥ 20, `npm install` first). In Studio, the top-bar **“给 Agent 用 · AI 接入”** panel offers one-click copies of the MCP config, CLI commands and prompt.
- **Hand the task to an agent**: copy the [agent prompt](docs/AI_USAGE.md#给-agent-用把接入方式交给宿主-agent), or install the [agent skills](skills/README.md) (`midi-breakdown`, `spec-design`, `qa-checklist`, `narration-editor`) into your host's skill folder. Edit the spec only, never components; never invent missing data or narration; return artifacts + metrics + warnings.
- **Hard gate (preview before 4K)**: `describe_capabilities → get_schema(spec) → parse_midi → validate_spec/resolve_spec → render_cover (optional) → render_still (1080p) → inspect_frame → user confirms the still → render_video (spec.output.profile=preview) (1080p, low bitrate) → inspect_frame / extract a frame → user accepts the preview and explicitly says yes → render_video (spec.output.profile=final) (3840×2160, high bitrate) → deliver artifacts + metrics + warnings`. **Never render 4K before the still/preview is approved; never silently lower resolution or bitrate.** See [Delivery profiles](#delivery-profiles-preview-1080-and-final-4k-gated) and [skills/midi-breakdown/SKILL.md](skills/midi-breakdown/SKILL.md).
- **No MCP?** `node dist/cli/index.js describe_capabilities` (one JSON line on stdout) or the TS API (`dist/api.js`). The 3-step self-check is in [AI_USAGE.md](docs/AI_USAGE.md#给-agent-用把接入方式交给宿主-agent).
- **Narration typed in Studio**: the user writes narration cues on the film timeline in the Studio **解说词** tab → exports Spec JSON (`spec.narration.cues`, **global seconds**) → the agent validates/resolves that spec, renders `render_still` inside a cue to confirm the text, then `render_video (spec.output.profile="preview")` → after acceptance `profile="final"`. **Never invent or rewrite the user's narration.** See [skills/narration-editor/SKILL.md](skills/narration-editor/SKILL.md) and [docs/SPEC.md#narration-added-in-v02](docs/SPEC.md#narration-added-in-v02).

Panel screenshot: [docs/ui-spec-studio-agent.png](docs/ui-spec-studio-agent.png) — MCP config, CLI commands, prompt, the hard-gate workflow and the 3-step self-check, all copy-ready.

---

## For AI agents: start here

1. Call `describe_capabilities` → tool names, block names, configurable token groups, version.
2. Call `get_schema name="spec"` → the JSON Schema your spec must satisfy. Call `get_schema name="input", tool="<tool>"` before invoking a tool.
3. `parse_midi` → normalized `SongData` (`tracks`, `notes`, `bars`, `sections`, `lyrics`). Never invent sections: they come from MIDI markers or `meta.json` only.
4. `validate_spec` / `resolve_spec` → fix errors; inspect the deep-merged effective spec.
5. `render_cover` (optional) → `render_still` (1080p) → `inspect_frame` → **user confirms the still** → `render_video` with `output.profile: "preview"` (1080p, low bitrate) → `inspect_frame` → **user accepts the preview and explicitly says yes** → `render_video` with `output.profile: "final"` (3840×2160, ≥ 32 Mbps measured) → `inspect_frame`. Never jump to `final` without approval; never silently downgrade.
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
| **MCP server** | `dist/mcp/server.js`, stdio, official `@modelcontextprotocol/sdk`, 13 tools with input **and** output JSON Schema. No HTTP server, no port. |
| **JSON Schema** | `schemas/spec.schema.json`, `schemas/tool-input.schema.json`, `schemas/tool-output.schema.json`. `get_schema` returns the bundled schema; all are checked with Ajv 2020-12. |
| **TypeScript API** | `midi-breakdown-kit` exports `dispatchTool`, `resolveSpec`, `parseMidi`, render functions, `registerBlock`, and all types (`dist/api.d.ts`). |
| **CLI** | Machine transport only: JSON file / positional args / stdin, **exactly one JSON line on stdout**, logs and diagnostics on stderr, exit `0`/`1`. |
| **Renderer** | Real Remotion 4 (`@remotion/renderer`: `bundle` → `selectComposition` → `renderStill` / `renderMedia`), ffmpeg mux for optional audio, ffprobe for facts. |
| **Blocks** | `cover`, `header`, `midiRoll`, `lyrics`, `footer`, `endCard`, `overlay`, `narration`; plus `registerBlock(name, component)` and unknown-block pass-through. |
| **Demo** | 8 bars of self-generated demo MIDI (see licence), green spec and a deliberately different warm serif alternate spec. No third-party song, audio, artwork or lyrics. |
| **Spec Studio** | Local single-user workbench (`npm run studio`) in the white Swiss look (white chrome, hairline rules, black ink, Helvetica system type; only the preview stage stays dark): drag-in MIDI → live `@remotion/player` preview → schema-driven form for theme, layout/rules and block props → **解说词 / narration editor on the film timeline** → export spec → agent handoff panel → render cover/still, preview 1080p, and confirmation-gated 4K. Screenshots: [docs/ui-spec-studio.png](docs/ui-spec-studio.png), [narration editor](docs/ui-narration-editor.png), [agent panel](docs/ui-spec-studio-agent.png). |
| **Agent skills** | `skills/` — YAML-frontmatter skills for host agents: `midi-breakdown` (workflow, preview→4K gate, delivery), `spec-design` (theme/layout/blocks/rules), `qa-checklist` (still/preview/4K sign-off), `narration-editor` (user-authored narration cues, global time base, no invention). Add `skills/` to your host's skill directory or paste a `SKILL.md`; see [skills/README.md](skills/README.md). |

## 30-second quick start

Requires **Node.js ≥ 20** and npm. `ffmpeg` / `ffprobe` are optional (needed for audio muxing and ffprobe facts; without ffprobe the toolkit falls back to byte/dimension facts).

```bash
npm install
npm run demo               # build + parse bundled demo MIDI + cover + still + video + inspect (sequential)
npm run demo:alternate     # same MIDI, alternate theme/layout → alternate.png, alternate-cover.png + pixel diff
npm run verify             # reproducible acceptance report → out/verify-report.json
npm test                   # node:test suite (schema, spec merge, parser, CLI, MCP, inspect)
npm run studio             # build + launch Spec Studio → http://127.0.0.1:4173/
npm run ui:smoke           # browser smoke (25 checks): download link, columns, seek/play, live edits, agent panel + workflow, narration editor, profile gate, skills, real still + cover render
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

![MidiFrame Spec Studio — white Swiss three-column local workbench](docs/ui-spec-studio-swiss.png)

Spec Studio is a **local, single-user** workbench served by Node on `127.0.0.1` (no cloud, no account, no telemetry). It uses the same spec, the same Remotion composition and the same tool layer as MCP/CLI/API — so what you see is what renders.

- **Left — source:** drop a `.mid` (required), optional audio and optional `meta.json`; pick one of three presets (Deep Green, Warm Paper, Swiss Grid); toggle individual tracks.
- **Centre — live canvas:** real `@remotion/player` preview of the render composition, play/pause, seek slider, frame/time readout and a cover/film switch. Edits (including a new theme colour or `rules.playheadX`) appear without restarting the server.
- **Right — inspector:** schema-driven controls for **theme** (colours, fonts), **layout & rules**, **blocks** (`enabled`, block props) and a dedicated **解说词 (Narration)** tab; plus a JSON tab for the entire spec (motion, output, custom tokens). Export the current spec as JSON, or copy the AI handoff prompt / MCP config from the top bar.
- **Narration editor (解说词):** a fourth inspector tab edits `spec.narration.cues` against the finished-film timeline (cover / content / end card, global seconds + content time + current bar). 「+ 添加解说词」 starts at the current playhead; edit text, drag a cue to move it, drag either edge handle to trim, click to seek, nudge ±1 frame or snap to 0.1 s, delete; overlapping cues are flagged. The active cue highlights during playback and appears in the live preview. 「导出解说词 JSON」 exports cues only, 「导入解说词」 accepts cues JSON or a full spec, and the main 「导出 Spec JSON」 always includes `narration`. Screenshot: [docs/ui-narration-editor.png](docs/ui-narration-editor.png). The block is on by default; with no active cue the film is pixel-identical to a spec without narration. Fields, validation and the AI loop are in [docs/SPEC.md#narration-added-in-v02](docs/SPEC.md#narration-added-in-v02) and [skills/narration-editor/SKILL.md](skills/narration-editor/SKILL.md).
- **Make it yours (white Swiss design system):** every chrome colour, type stack and spacing token lives in [`studio/src/tokens.css`](studio/src/tokens.css) — change `--field` (outer field), `--paper` (panel white), `--deep`/`--ink` (black ink), `--amber` (one restrained accent) there to re-theme the whole workbench; `studio/src/white.css` is the small white-theme layer on top of the structural `swiss.css`. Logo paths, product name, kicker, tagline and shortcuts live in [`studio/src/brand.ts`](studio/src/brand.ts). The white chrome uses the **black** Alpherg logo (`studio/public/assets/alpherg-logo-dark.svg`); the white variant is kept for dark fields. Presets are plain specs read from `examples/demo/*.spec.json`; copy one to add your own. Layout is split into [`NarrationPanel.tsx`](studio/src/NarrationPanel.tsx), the schema form [`schema-form.tsx`](studio/src/schema-form.tsx), the token sheets and the shell [`App.tsx`](studio/src/App.tsx); see [studio/README.md](studio/README.md) for the map and “how to change X”.
- **Agent handoff:** a prominent top-bar **“给 Agent 用 · AI 接入”** button (plus a left-column hint) opens the handoff panel: the real MCP config with a copy button, short CLI/API commands, a paste-ready agent prompt, the preview→4K hard-gate workflow and three self-check commands. Screenshot: [docs/ui-spec-studio-agent.png](docs/ui-spec-studio-agent.png).
- **Actions:** validate spec, render cover PNG, render still PNG, **预览 1080** (default; `profile: "preview"`, CRF 28) and **渲成片 4K** (`profile: "final"`, 48 Mbps hard-CBR) — serialized in the local server. The 4K button asks for confirmation and is meant only after the preview is accepted. `docs/ui-spec-studio.png` is the real screenshot captured by the smoke test; `out/ui-smoke.json` is its machine report.

```bash
npm run studio        # npm install → build server + studio → open http://127.0.0.1:4173/
npm run studio:build  # build only (dist/ui/server.js + dist/studio/)
npm run ui:smoke      # Playwright (25 checks): download link, columns, seek/play, live edits, agent panel + workflow, narration editor + real still with cue text, 4K confirmation gate (mock requests), skills files, real cover render
```

`MIDI_STUDIO_PORT=4173` changes the port (`npm run studio` defaults to 4173; the Windows launcher starts on 4399 and advances if busy); `MIDI_STUDIO_NO_OPEN=1` prevents auto-opening a browser. The UI smoke needs the Chrome Headless Shell that Remotion downloads on the first render (or `CHROME_PATH`). **Scope:** the schema form covers theme, layout/rules and block props; motion, output and arbitrary custom tokens are editable through the JSON tab. Supported audio formats can now be auditioned alongside the preview; use offset/anchors, waveform seeking, snapping and A/B looping to align a recording. Drafts are browser-local and project ZIPs are the portable backup. See [the editor guide](docs/EDITOR.md). The fast smoke clicks **render still** (with a narration cue visible) and **render cover** for real (Remotion → PNG); for video it intercepts `/api/render` to assert the confirmation gate and the exact `profile` sent (`final` only after confirm, otherwise `preview`). The editor smoke exercises the editing and project workflows with the bundled demo. Film rendering is covered by `npm run demo` (674 frames, 22.47 s, preview 1080p); see the historical 4K sample below.

**From the Windows pack (`midi-breakdown-kit-v0.3.1-studio-win64.zip`):** install Node.js ≥ 20, unzip anywhere writable (unzipping runs nothing), then double-click **`点我启动.bat`** in the root folder (or the ASCII alias `start.bat` — same content). On first launch it runs `npm install --omit=dev --no-audit --no-fund` (runtime dependencies only, network needed), starts the prebuilt Studio and opens `http://127.0.0.1:4399/` in your default browser (if that port is busy the server advances to the next free port and prints the URL). If Node/npm is missing, the window explains how to install Node ≥ 20 and pauses; install or server failures also pause with the error visible. `点我先看.txt` is a one-glance note and `START-HERE.txt` gives the detailed steps. The pack includes full source and prebuilt `dist/`, but **no `node_modules`, Node runtime, Chrome or ffmpeg**; for `npm run demo`, `npm run verify`, `npm run ui:smoke` or source builds run a full `npm install` first.

## Delivery profiles: preview 1080 and final 4K (gated)

`output.profile` has two values. The order is a hard gate, not advice: the prompt, Studio buttons and [skills](skills/midi-breakdown/SKILL.md) all encode the same rule — **preview first; 4K only after the still and preview are accepted and the user explicitly agrees.**

| | `preview` (default) | `final` |
| --- | --- | --- |
| Intended use | Fast review loop, stills, low-bitrate review film | Delivery master, only after approval |
| Resolution / fps | 1920×1080 @ 30 fps (layout) | **3840×2160 @ 30 fps** (2× layout, Remotion `scale: 2`) |
| Video | H.264, CRF 28, `yuv420p` | H.264 High, `yuv420p`, **hard-CBR**, target **48 Mbps** (default) |
| Measured | 1080p stills; `npm run demo` 674-frame preview (silent) | **43.2 Mbps** on a 30-frame 1 s sample; 4K still 3840×2160 |
| Audio (optional) | AAC 320k when `output.audio` + `includeAudio` | same |

Final is deliberately strict: `layout` must be 1920×1080 @ 30 fps, `crf` must be `null`; `resolution` / `fps` may be omitted or set to 3840×2160 / 30; `bitrate` sets the target and must be in **40M–60M** (default 48M). Hard-CBR x264 in this build measured about 90% of target, so the 48M default lands at 43.2 Mbps; validation rejects a target below 40M, and `inspect_frame` reports the measured bitrate. **Anything under 32 Mbps measured is a failed delivery, not a "4K" file.**

```json
"output": { "profile": "final", "resolution": null, "fps": null, "crf": null, "bitrate": null, "codec": "h264" }
```

```bash
node dist/cli/index.js validate_spec --spec examples/demo/spec.json
node dist/cli/index.js render_still --spec <final.spec.json> --song examples/demo/song.json --out out/final/still.png
node dist/cli/index.js render_video --spec examples/demo/spec.json --song examples/demo/song.json --out out/review/preview.mp4     # preview (1080, CRF 28)
node dist/cli/index.js render_video --spec <final.spec.json> --song examples/demo/song.json --out out/final/film.mp4              # final (4K, 48M hard-CBR)
node dist/cli/index.js render_video --spec <final.spec.json> --song examples/demo/song.json --out out/final/qa.mp4 --frame-range '[300,329]'   # short QA range
```

**Measured acceptance evidence:**

- final still: `3840×2160`, 2,084,696 bytes; `inspect_frame` reports the real 4K dimensions.
- final video, 30 frames (1.0 s, frames 300–329): `3840×2160`, 30 fps, H.264 High / `yuv420p`, **43.2 Mbps**, 5,402,566 bytes; `inspect_frame` returns the same metrics.
- preview (demo, full clip): `1920×1080`, 30 fps, H.264, 674 frames, 22.47 s, silent; default `npm run demo` does not render 4K.
- Not run: a full-length 4K film; and 4K/1080p with an actual audio mux (the audio path is implemented, not covered by the silent demo).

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

The server advertises 13 tools with `inputSchema` and `outputSchema`, returns each result both as text content and as MCP `structuredContent` (errors: `isError: true` + envelope text), and sends all diagnostics to stderr. `node scripts/mcp-smoke.mjs` exercises `initialize` → `tools/list` → `tools/call` (`describe_capabilities`, `validate_spec`, `get_schema`) and writes `out/mcp-smoke.json`.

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
    "order": ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay", "narration"],
    "cover": { "enabled": true, "props": { "title": "…", "background": { "image": "cover-bg.svg", "color": null }, "logo": { "src": "logo.svg" } }, "style": {} }
  },
  "rules": { "barsPerScreen": 3, "emptyTrackHideSec": 5, "playheadX": 380 },
  "motion": { "transitionSec": 0.25, "particles": { "enabled": true } },
  "output": { "profile": "preview", "resolution": null, "fps": 30, "codec": "h264", "crf": null, "audio": null, "stillAtSec": 9.8 },
  "narration": { "cues": [{ "startSec": 9.8, "endSec": 13.2, "text": "…" }] }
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

The bundled demo is **100% synthetic and original**: the existing `examples/demo/demo-music.mid` fixture has 8 bars / 104 BPM / 4/4 and five GM tracks (lead square, synth bass, electric piano, string pad, GM drum channel 9). It contains no real song, no audio, no album art, no third-party logo and no borrowed lyrics. Copy lives in `examples/demo/spec.json` / `meta.json`.

- `examples/demo/spec.json` — deep green + lime, left-aligned cover with concentric-ring artwork, 3 bars per screen.
- `examples/demo/alternate.spec.json` — warm paper + terracotta, centered serif cover, logo bottom-left, 2 bars per screen, footer disabled, particles disabled, no lyric translation. **Same components, same MIDI, entirely different look.**
- `examples/demo/swiss.spec.json` — third preset used by Spec Studio: paper white, ink black, one signal red, Arial-style display type, 4 bars per screen, no card shadows, `labelStrategy: top`.
- `examples/demo/logo.svg`, `logo-alt.svg`, `cover-bg.svg` are original demo assets and are referenced from the spec, never hard-coded in components.
- `examples/demo/logo-swiss.svg` is the original logo for the Swiss preset.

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
│  ├─ engine/blocks/  built-in blocks incl. NarrationBlock (token-driven narration overlay)
│  ├─ test/        node:test suites
│  └─ api.ts       public TypeScript surface
├─ studio/         React + Vite + @remotion/player Spec Studio source (white Swiss look)
│  ├─ src/tokens.css   all chrome colour/type/spacing tokens (edit here to re-theme)
│  ├─ src/brand.ts     logo paths, product name, kicker, docs links, shortcuts
│  ├─ src/NarrationPanel.tsx  narration timeline editor
│  ├─ src/schema-form.tsx     schema-driven inspector fields
│  ├─ src/App.tsx      layout shell (topbar / source / preview / inspector switch)
│  ├─ src/swiss.css    structural layout + component styles
│  ├─ src/white.css    white-Swiss layer: white chrome, black ink, Helvetica, square controls
│  └─ README.md        structure + how to change colours, logo, copy, fields
├─ schemas/        spec / tool-input / tool-output JSON Schemas (draft 2020-12)
├─ examples/demo/  original demo MIDI + meta + song + three specs + original SVG assets
├─ scripts/        generate-demo, demo, alternate, verify, mcp-smoke, ui-smoke, build-portable
├─ docs/           AI_USAGE.md · SPEC.md · TOOLS.md · ui-spec-studio-swiss.png · ui-spec-studio-agent.png · ui-narration-editor.png · ui-narration-still.png
├─ skills/         host-agent skills: midi-breakdown · spec-design · qa-checklist · narration-editor (+ README)
├─ 点我启动.bat    one-click launcher for the Windows portable pack (installs deps if needed, starts Studio on 4399)
├─ start.bat       ASCII alias (same content as 点我启动.bat)
├─ 点我先看.txt     one-glance note: what to double-click, requirements, URL
├─ START-HERE.txt  detailed orientation for the Windows portable pack
├─ prompts/        Chinese console prompts (UTF-8; the ASCII-only launcher prints them via type)
└─ .github/workflows/ci.yml
```

## Scope and verification

- **No template gallery or hosted service.** The kit's primary "user" is an AI or a build script; Spec Studio is an optional, local, single-user editor over the same spec and engine. The form covers theme, layout/rules and block props; motion, output and custom tokens are edited in the JSON tab. The fast UI smoke clicks **render cover** for real; the video buttons are covered by an intercepted request asserting the 4K confirmation gate and the `profile` sent, not by a film render inside the smoke.
- **v0.3.0 render checks.** A 30-frame (1.0 s) final clip was verified at 3840×2160 / 30 fps, 43.22 Mbps, H.264 High, `yuv420p`. The 1080p preview was rendered and decoded end-to-end (674 frames, 22.47 s) by `npm run demo`. A full-length 4K render was intentionally not run. Studio's 4K button is gated by confirmation; that gate is covered by mocked-request assertions.
- **Audio is optional.** The bundled demo is silent. If `output.audio` (or `spec.audio` / `song.audio`) points to a local audio file and `includeAudio` is true, the video is muxed with AAC. Private local QA verified an offset clip and a piecewise-synchronized clip of 1 s and 3 s at 1080p; both decoded with synchronized durations. No private recordings are distributed. The optional editor smoke audio input is documented in [the editor guide](docs/EDITOR.md).
- **Lyrics are not aligned automatically.** `parse_midi` does not run speech recognition or forced alignment. `lyrics` comes from `meta.json` timestamps (or is absent). Sections come only from MIDI markers or `meta.json`; nothing is fabricated.
- Motion and focus cues are optional. See the [spec reference](docs/SPEC.md).
- The 16:9 demo (1920×1080) is the acceptance target; other aspect ratios are driven by `layout.width/height` + `layout.cover`/`layout.endCard` and are not covered by automated visual tests.
- Remotion uses its own **Remotion License** (source-available; outside this repository's CC BY-NC-SA 4.0 licence) — see [NOTICE.md](NOTICE.md) and review it for your use (free for individuals/small teams; companies may need a licence).

## Licence

From **v0.3.1**, project-owned original material in this release is offered under
**Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0; SPDX: CC-BY-NC-SA-4.0)**.
See [LICENSE](LICENSE), the [deed](https://creativecommons.org/licenses/by-nc-sa/4.0/)
and [legal code](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en).
Noncommercial copying and adaptation are allowed under its terms; retain attribution,
mark changes, and use the required share-alike license when distributing adaptations.
This is source-available, not OSI-approved open source.

**Previously granted rights:** versions v0.3.0 and earlier were released under CC BY 4.0
(<https://creativecommons.org/licenses/by/4.0/>), and those grants remain effective,
including for previously published unchanged material. This is a forward-only change.
Third-party components remain under their own terms; see [NOTICE.md](NOTICE.md).
User-supplied music and assets are not licensed by this project.

Suggested attribution for v0.3.1+:

```text
MidiFrame by Alpherg — https://github.com/AlphergllnCc/MidiFrame — CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)
```
