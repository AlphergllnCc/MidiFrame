# Tools reference

Start with the [working CLI/MCP argument files](../examples/agent-quickstart/README.md). When a result includes nextStep, it identifies the next tool plus known arguments; argumentsPartial and requires identify missing values rather than an executable call. The render tier is always spec.output.profile, never a root tool parameter.

Thirteen tools, one implementation. MCP, CLI, TypeScript API and the demo scripts all call `dispatchTool(name, args, { cwd })` in [`src/tools/index.ts`](../src/tools/index.ts).

- Tool **arguments** are validated against `schemas/tool-input.schema.json#/$defs/<tool>`.
- Tool **results** are validated against `schemas/tool-output.schema.json` (the JSON Schema form of the envelope below).
- `get_schema` exposes `spec`, `input`, `output` (or one tool's input), self-checked with Ajv 2020-12 on every call.

## The envelope

Every result — success or failure, MCP or CLI or API — is one JSON object:

```json
{
  "ok": true,
  "code": "OK",
  "message": "optional explanation, usually on failure",
  "artifacts": [{ "path": "…/out/demo/still.png", "kind": "png", "bytes": 720233, "sha256": "…", "width": 1920, "height": 1080 }],
  "metrics": { "width": 1920, "height": 1080 },
  "warnings": [{ "path": "/song", "message": "…", "severity": "warning" }],
  "logs": ["render progress 100%"]
}
```

| Key | Type | Notes |
| --- | --- | --- |
| `ok` | boolean | **Check this first.** `true` on success, `false` on any failure (never throws to the caller). |
| `code` | string | `"OK"` on success; error code otherwise (table below). Tool-specific payloads may also set `code` detail like `VALIDATION_ERROR`. |
| `message` | string? | Human/agent-readable error detail, or a note. |
| `artifacts` | array | Files written by the call: `{path (absolute), kind, bytes, sha256?, mimeType?, width?, height?}`. `[]` when nothing was written. |
| `metrics` | object | Tool-specific numbers (durations, frame counts, validation counts, hashes, probe facts). |
| `warnings` | array | Non-fatal issues: `{path?, message, keyword?, severity:"warning"}` or strings. Always read these. |
| `logs` | string[] | Short step log; full renderer/ffmpeg details stay on stderr. |

On failure, `artifacts`/`metrics` may still be present (e.g. render logs), `message` explains the cause, and `code` is one of:

`BAD_REQUEST`, `UNKNOWN_TOOL`, `VALIDATION_ERROR`, `SPEC_INVALID`, `SCHEMA_NOT_FOUND`, `SCHEMA_INVALID`, `FILE_NOT_FOUND`, `MIDI_NOT_FOUND`, `MIDI_PARSE_ERROR`, `META_NOT_FOUND`, `META_INVALID`, `SONG_REQUIRED`, `SONG_INVALID`, `ASSET_NOT_FOUND`, `ASSET_NOT_READABLE`, `ASSET_PATH_INVALID`, `ASSET_TOO_LARGE`, `ASSET_TYPE_UNSUPPORTED`, `ASSET_READ_FAILED`, `AUDIO_NOT_FOUND`, `BLOCK_DISABLED`, `UNKNOWN_BLOCK`, `RENDER_FAILED`, `RENDER_TIMEOUT`, `OUT_EXTENSION_UNSUPPORTED`, `ENGINE_NOT_BUILT`, `COMPOSITION_FAILED`, `BROWSER_FAILED`, `BUNDLE_FAILED`, `FFMPEG_NOT_FOUND`, `FFMPEG_FAILED`, `FFPROBE_FAILED`, `AUDIO_CONTAINER_UNSUPPORTED`, `INSPECT_FAILED`, `INTERNAL_ERROR`.

### Calling conventions

- **MCP** — tool name `render_still`, arguments are exactly the tool's input object (see below). The result is returned as `structuredContent` (the envelope) and as `content[0].text` (the same JSON string); `isError` mirrors `ok === false`. For error results `structuredContent` is omitted by the MCP server (the text still carries the full envelope).
- **CLI** — `node dist/cli/index.js <tool> [--json '<object>' | --spec <path> ... | --stdin]`. stdout is **exactly one line of JSON** (the envelope), stderr is diagnostics, exit code is `0` iff `ok === true`. See [CLI](#cli) below.
- **TypeScript** — `await dispatchTool("render_still", { specPath, song, out }, { cwd })` returns the same envelope; never throws for tool-level errors.
- **Paths** — pass project-relative paths (`examples/demo/spec.json`, `out/demo/still.png`). `cwd` (MCP server cwd / CLI process cwd / API option) resolves them. Absolute paths are accepted and reflected in `artifacts`, but don't hard-code them in specs/docs.
- **Renders** — a single process serializes renders; do not run `render_*` concurrently against the same output directory (a separate CLI process is not serialized with an MCP server).

## Quick index

| Tool | Required args | Writes files | Typical use |
| --- | --- | --- | --- |
| [`describe_capabilities`](#describe_capabilities) | — | no | discover tools/blocks/tokens/version |
| [`get_schema`](#get_schema) | — | no | fetch spec / input / output JSON Schema |
| [`validate_spec`](#validate_spec) | `spec` or `specPath` | no | JSON-Schema errors + semantic warnings |
| [`resolve_spec`](#resolve_spec) | `spec` or `specPath` | no | deep-merged effective spec |
| [`parse_midi`](#parse_midi) | `midi` or `midiBase64` | optional `out` (scratch automatically when summaryOnly) | MIDI + meta → normalized `SongData` |
| [`get_song_summary`](#get_song_summary) | `songPath` or `song` | no | compact track/section overview |
| [`get_song_range`](#get_song_range) | song source + time or bar range | no | bounded note detail |
| [`patch_spec`](#patch_spec) | spec source + `patch` | optional new JSON | safe incremental edits |
| [`render_contact_sheet`](#render_contact_sheet) | spec + song + `out` | PNG | compare sampled frames |
| [`render_cover`](#render_cover) | `out` | PNG/JPEG | cover only (no song needed) |
| [`render_still`](#render_still) | `out` | PNG/JPEG | video frame at `atSec` / `frame` |
| [`render_video`](#render_video) | `out` | MP4/WebM/MKV | full timeline; silent by default, optional AAC mux |
| [`inspect_frame`](#inspect_frame) | `path` | optional extracted frame | facts for PNG/JPEG or video + optional frame grab |

## describe_capabilities

Input: `{}` (no required properties).

Returns `name`, `version`, `specVersion`, `tools` (name, description, inputSchema, outputSchema, annotations), `blocks` (name, description, builtin), `configurable` (theme groups, layout keys, project keys, rules keys, motion keys, output keys, blocks conventions, null/false/array/object rules), `runtime` (node/remotion/ffmpeg facts), `metrics` (`toolCount`, `blockCount`), `warnings`.

```bash
node dist/cli/index.js describe_capabilities
```

## get_schema

| Arg | Type | Default | Notes |
| --- | --- | --- | --- |
| `name` | `"spec" \| "input" \| "output" \| "all"` | `"spec"` | Which bundled schema to return. |
| `tool` | tool name | — | With `name:"input"`, return just that tool's input definition as a standalone schema (`input:<tool>`). |

Returns `name`, `tool`, `schema` (the schema object; for `all`, `{spec,input,output}`), `metrics:{schemaValid:true, checked}`, `logs`. On each call the schema is checked as a JSON Schema with Ajv 2020-12; an invalid bundled schema would fail with `SCHEMA_INVALID` instead of returning bad data. `tool` is `null` unless a per-tool input was requested. Unknown `name` → `SCHEMA_NOT_FOUND`; unknown `tool` → `SCHEMA_NOT_FOUND`.

```bash
node dist/cli/index.js get_schema --json '{"name":"spec"}'
node dist/cli/index.js get_schema --json '{"name":"input","tool":"render_still"}'
```

## validate_spec

| Arg | Type | Notes |
| --- | --- | --- |
| `spec` | object | The spec to validate (inline). |
| `specPath` | string | Path to a spec JSON file (or `-` for stdin via CLI). |

Exactly one of `spec` / `specPath` is required. Returns `valid`, `issues` (`{path, message, keyword?, severity}`; errors and warnings), `summary` (`errors`, `warnings`, `schemaVersion`, `blocks`, `layout:{width,height,fps}`, `hasSong`), plus `metrics:{valid, errors, warnings}`.

- **Errors** (`valid:false`, `ok:true` — the tool ran successfully, the spec is invalid): JSON-Schema violations (missing `project`/`theme`/`layout`/`blocks`, wrong types, unknown root properties if disallowed, bad `schemaVersion`, `layout.width < 320`, etc.). `ok` stays `true` so callers can read `issues`; check `valid`.
- **Warnings** (`valid:true` can still have warnings): `blocks.<id>` disabled or missing from `order`, block present but unknown (not built-in / not registered), `song` absent (cover renders fine; still/video need it), no audio configured (silent video), `output.resolution` aspect mismatch.
- Semantic checks include block order entries without a matching block entry (warning), `blocks.<id>` null/false (disabled), label strategy enum, etc.

```bash
node dist/cli/index.js validate_spec --spec examples/demo/spec.json
```

Example issue: `{ "path": "/layout/width", "message": "must be >= 320", "keyword": "minimum", "severity": "error" }`.

## resolve_spec

Same arguments as `validate_spec` (`spec` or `specPath`). First validates; if invalid returns a failure envelope (`SPEC_INVALID`, `issues`, `metrics`). On success returns `spec` (effective, with defaults deep-merged), `defaults` (the built-in defaults used), `warnings`, `metrics:{blocks, activeBlocks, themeTokens}`.

Merge semantics (see [SPEC.md](SPEC.md#merge-and-disabling-rules)): objects deep-merge; arrays replace; `null` on a block disables it; `false` turns flags off; unknown theme tokens are preserved. `blocks.order` defaults to `[cover, header, midiRoll, lyrics, footer, endCard, overlay]`.

```bash
node dist/cli/index.js resolve_spec --spec examples/demo/spec.json
```

## parse_midi

| Arg | Type | Notes |
| --- | --- | --- |
| `midi` | string | Path to a `.mid`/`.midi` file. |
| `midiBase64` | string | Base64 MIDI bytes (alternative to `midi`; exactly one of the two). |
| `meta` | string \| object | Optional `meta.json` path or inline `{title, artist, album, audio, sections, lyrics}`. |
| `out` | string | Optional path to write normalized `SongData` JSON. |
| `summaryOnly` | boolean | Default false. True returns compact summary and songPath; with no out it saves to a unique out/tmp/parse-* folder. |

Uses `@tonejs/midi` for parsing (no hand-written MIDI parser). Handles tempo events and `set_tempo` (BPM, tick → seconds), `time_signature` (per-bar meter), track names, MIDI markers, GM drum channel 9 (`isDrum`), note start/duration/velocity, and raw instruments. Returns `song` (`SongData`), `midi` summary (`{path?, bytes, sha256, ppq, rawTrackCount, keptTrackCount, noteCount, barCount, sectionCount, lyricCount, markerCount, tempos, timeSignatures, markers}`), artifacts (`out` when written), `metrics:{tracks, notes, bars, sections, durationSec, tempoEvents}`, `warnings`, `logs`.

Rules:
- No tempo → 120 BPM default with a warning; no time signature → 4/4 with a warning; a first tempo/meter after tick 0 → assumed defaults before it, with warning. Nothing is invented silently.
- **Sections are never fabricated.** Only MIDI markers (mapped to bars) or `meta.sections` (`startBar`/`endBar` zero-based inclusive) become sections; `meta.sections` wins. No markers/meta → `sections: []`.
- **Lyrics are never invented/aligned.** Only `meta.lyrics` entries `{startSec, endSec, text, translation?}`. No meta lyrics → `lyrics: []`.
- `meta.title/artist/album/audio` fill song metadata. `song.audio` is an optional path or `{path, offsetSec?, gainDb?, bitrate?, loop?}`.
- Track ids are kebab-case slugs of the track name (unique suffix on collision), used by `theme.tracks`.
- Errors: missing file → `MIDI_NOT_FOUND` / `FILE_NOT_FOUND`; undecodable bytes → `MIDI_PARSE_ERROR`; bad meta → `META_INVALID`; missing meta → `META_NOT_FOUND`.

```bash
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json --out examples/demo/song.json
```

Demo facts: 5 tracks, 271 notes, 8 bars, 104 BPM, 4/4, 18.4615 s of content; 2 sections `A · OPEN` (bars 0–3) and `B · LIFT` (bars 4–7); 4 timed lyric lines. `sections`/`lyrics` come from `examples/demo/meta.json`.

Use `summaryOnly:true` for agent calls. Unlike the legacy default, it omits both the full `song` and raw `midi` payload; warnings, metrics, artifacts and `songPath` are still returned. The saved JSON is the full normalized song; reuse its path rather than feeding the complete data back into context.

```bash
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --summary-only true --out out/song.json
node dist/cli/index.js get_song_summary --song-path out/song.json
node dist/cli/index.js get_song_range --song-path out/song.json --json '{"startBar":1,"endBar":2,"limit":100}'
```

## get_song_summary

Exactly one of `songPath` (recommended) or inline `song`. Returns counts, duration, track IDs/instruments/note counts/pitch bounds/time bounds, meter counts, title/artist and up to 64 section spans (with truncation flag). No full note arrays.

## get_song_range

Exactly one song source, then either `startSec,endSec` (content seconds, half-open) or `startBar,endBar` (1-based, both inclusive). Sustained notes overlapping the range are included. Optional `trackIds`, `limit` (default 100, max 500), `offset` (default 0). `range.nextOffset` is null when exhausted. Bars, sections and lyrics each have a 128-item cap; narrow the range if warned.

## patch_spec

Pass `spec` or `specPath`, a partial object `patch`, and optionally a new `out` JSON path. Returns validated raw spec, issues and warnings. Deep-merges objects, replaces arrays, keeps null/false values, and rejects unsafe object keys. An existing output is never overwritten. When patching a file with relative assets, save alongside the source spec or update asset paths explicitly.

```bash
node dist/cli/index.js patch_spec --json '{"specPath":"examples/demo/spec.json","patch":{"project":{"title":"New title"}},"out":"examples/demo/variant.json"}'
```

## render_contact_sheet

Pass `specPath` or `spec`, `songPath` (or inline song or embedded spec.song), `out` (.png), optionally `timesSec` (global video seconds; max 12), `columns`, `tileWidth`, `entry`. Uses a bounded preview render, labels each actual frame/time and writes a single PNG for review. The chosen config must be preview-sized; no 4K contact sheet. Requested times must be within the video timeline; times are rounded to the nearest available frame.

```bash
node dist/cli/index.js render_contact_sheet --json '{"specPath":"examples/demo/spec.json","songPath":"examples/demo/song.json","timesSec":[0,4,12,20],"out":"out/contact.png"}'
```

## render_cover

| Arg | Type | Notes |
| --- | --- | --- |
| `out` | string (required) | Output path; extension `.png` / `.jpg` / `.jpeg` selects format (`OUT_EXTENSION_UNSUPPORTED` otherwise). |
| `spec` | object | Inline spec. |
| `specPath` | string | Spec path (one of `spec`/`specPath` required). |
| `song` / `songPath` | object / string | Optional `SongData`: when given, cover `meta` can auto-derive `[bars, BPM, meter, tracks]`; `render_cover` does **not** require a song. |
| `entry` | string | Optional Remotion entry override (for custom blocks — default is the bundled `dist/engine/index.js`). |

Renders composition `MidiBreakdownCover` at frame 0 via Remotion (`bundle` → `selectComposition` → `renderStill`) with the spec's `layout.width×height` (and theme/fonts/logo/asset inlining). Returns artifact (`kind:"png"|"jpeg"`, absolute path, bytes, sha256, width, height) and `metrics:{composition:"MidiBreakdownCover", frame:0, width, height, fps, imageFormat, bytes, sha256}`. Warnings from `resolve_spec` are passed through. Missing logo/background → `ASSET_NOT_FOUND` (no silent fallback to a hard-coded image). Cover does **not** mux audio.

## render_still

| Arg | Type | Notes |
| --- | --- | --- |
| `out` | string (required) | `.png` / `.jpg` / `.jpeg`. |
| `spec` / `specPath` | — | Required, one of. |
| `song` / `songPath` | object / string | `SongData`; required unless `spec.song` is embedded (`SONG_REQUIRED` otherwise). |
| `atSec` | number ≥ 0 | Whole-composition time in seconds (cover included). Defaults to `spec.output.stillAtSec` (0 if unset). Clamped to the last frame with a warning when out of range. |
| `frame` | integer ≥ 0 | Explicit frame index; wins over `atSec` when both are given. |
| `entry` | string | Optional custom Remotion entry. |

Renders composition `MidiBreakdown` at the chosen frame. `output.profile` is honored: `preview` stills are 1920×1080, `final` stills are 3840×2160 (2× scale). With `narration.cues` in the spec, any cue covering the frame is drawn in the still; `inspect_frame` lists it under `file.texts`. Returns the same artifact/metrics shape as `render_cover` plus `frame`, `atSec`, `fps`, `totalFrames`, `durationSec` in metrics. Out-of-range `atSec`/`frame` are clamped with a warning. Note: `atSec` counts from the start of the **video timeline** (cover first): demo `stillAtSec: 9.8` → frame 294 → content time 7.8 s → bar 4 (section B, five lanes active).

## render_video

| Arg | Type | Notes |
| --- | --- | --- |
| `out` | string (required) | `.mp4` / `.webm` / `.mkv` (`.mov`/`.m4v` also support audio mux; audio with other containers → `AUDIO_CONTAINER_UNSUPPORTED`). |
| `spec` / `specPath` | — | Required, one of. |
| `song` | object | Required unless `spec.song` embedded. |
| `frameRange` | `[start, end]` | Optional 0-based **inclusive** frame range for short QA/4K samples, e.g. `[300,329]` renders 30 frames. Metrics count only the rendered frames. |
| `entry` | string | Optional custom Remotion entry. |

Renders composition `MidiBreakdown` with Remotion `renderMedia`. **`output.profile`** controls the delivery tier: `preview` (default) → 1920×1080, CRF 28, H.264 `yuv420p`, low bitrate; `final` → 3840×2160 (2× scale), 30 fps, H.264 High / `yuv420p`, hard-CBR target `output.bitrate` (default 48M, accepted 40M–60M, `minrate=maxrate=bufsize`, x264 `filler=1`; measured ≈90% of target), with `crf:null`. `validate_spec` rejects invalid final combinations and will never silently downgrade. Always renders **silent first**; when audio is resolved (argument `song.audio` → `spec.audio` → `song.audio` → `output.audio`) and `output.includeAudio !== false`, ffmpeg muxes AAC 48 kHz with video copied (`-c:v copy -c:a aac -ar 48000 -movflags +faststart`, optional `-ss offsetSec`, `-af volume=<gainDb>dB`, `-stream_loop -1` for `loop`). Audio missing → `AUDIO_NOT_FOUND`; ffmpeg missing → `FFMPEG_NOT_FOUND`; failure → `FFMPEG_FAILED`. The intermediate silent file is removed after a successful mux.

Returns artifact (`kind` from extension: mp4/webm/mkv…, path, bytes, sha256, mimeType, width, height) and metrics: `composition`, `width`, `height`, `fps`, `frames`, `nbFrames`, `durationSec`, `codec`, `codecProfile`, `pixelFormat`, `profile`, `scale`, `targetVideoBitrate`, `bitRate`, `videoBitrateMbps`, `hasAudio`, `audioCodec`, `audioMuxed`, `bytes`, `sha256`, `ffprobe` (true when ffprobe facts were obtained). `logs` include progress percentages (0/25/50/75/100). Temp/scratch files live under `<cwd>/out/tmp` and are cleaned up; render timeout is 15 minutes (`RENDER_TIMEOUT`).

Demo: `out/demo/demo.mp4` — 1920×1080, 30 fps, 674 frames, 22.4667 s, H.264, 3,333,731 bytes, `hasAudio:false` (the demo has no audio asset). Audio muxing is implemented but not exercised by the shipped demo (ffmpeg/ffprobe were present; no audio file is bundled).

## inspect_frame

| Arg | Type | Notes |
| --- | --- | --- |
| `path` | string (required) | Existing PNG/JPEG or a video file. |
| `atSec` | number ≥ 0 | For video: time for an optional extracted frame (default 0 when `out` is given). |
| `out` | string | For video: write one frame as PNG/JPEG. For images: copy? (images ignore `out`; use `file`). |

- **Image input** → returns `file` (`{path, kind:"png"|"jpeg", bytes, sha256, mimeType, format, width, height}`), `metrics:{width, height, bytes, sha256}`, empty `artifacts`. Reads real pixels via `image-size`; no fabricated numbers.
- **Video input** → returns `file` (`{path, kind:"mp4"|…, bytes, sha256, mimeType, format, width, height, fps, durationSec, nbFrames, codec, bitRate, hasAudio, audioCodec}`) and `metrics` (subset). Facts come from `ffprobe` when available (with stream duration / nb_frames / avg_frame_rate); if absent, `warnings` say so and metrics carry byte/size only. Unknown extension → `INSPECT_FAILED`; missing file → `FILE_NOT_FOUND`.
- With `out` on a video: ffmpeg extracts one frame at `atSec` (`-ss … -frames:v 1`), returns it as an additional artifact (`kind:"frame"` or `"png"`/`"jpeg"`, path, bytes, width, height) and adds `extracted:{path, atSec, frame}` / `logs`; a warning is emitted when `atSec` was not provided (defaults to 0).

```bash
node dist/cli/index.js inspect_frame --json '{"path":"out/demo/demo.mp4"}'
node dist/cli/index.js inspect_frame --json '{"path":"out/demo/demo.mp4","atSec":9.8,"out":"out/demo/frame-from-video.png"}'
```

## CLI

```
node dist/cli/index.js <tool> [options]
```

- `<tool>`: one of the nine names above. Unknown/missing → `UNKNOWN_TOOL` envelope, exit 1.
- Inputs: `--json '<object>'` (the arguments object), or convenience flags mapped to the same fields: `--spec <path>`, `--song <path>` (JSON SongData file), `--midi <path>`, `--meta <path>`, `--out <path>`, `--atSec <n>`, `--frame <n>`, `--name <schema>`, `--tool <tool>`, `--path <file>`, `--entry <file>`; or `--stdin` to read the arguments object from stdin. `--json` wins over convenience flags.
- Output: **one JSON line on stdout** (the envelope). All logs/diagnostics go to **stderr**. Exit `0` iff `ok === true`. On Windows PowerShell, do not use `>` to capture stdout for parsing — PowerShell re-encodes redirection as UTF-16; capture with Node `spawnSync` or `cmd /c` instead (or pipe to `node`).
- The CLI is a transport, not an interactive UI: it never prompts or prints banners on stdout.

```bash
node dist/cli/index.js describe_capabilities
node dist/cli/index.js validate_spec --spec examples/demo/spec.json
node dist/cli/index.js resolve_spec --spec examples/demo/spec.json
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json --out examples/demo/song.json
node dist/cli/index.js render_cover --spec examples/demo/spec.json --out out/demo/cover.png
node dist/cli/index.js render_still --spec examples/demo/spec.json --song examples/demo/song.json --out out/demo/still.png
node dist/cli/index.js render_video --spec examples/demo/spec.json --song examples/demo/song.json --out out/demo/demo.mp4
node dist/cli/index.js inspect_frame --json '{"path":"out/demo/demo.mp4"}'
```

## TypeScript API

```ts
import {
  dispatchTool, parseMidi, resolveSpec, validateSpecObject,
  renderCover, renderStillTool, renderVideo, registerBlock,
  type RenderToolArgs, type SongData, type Spec,
} from "midi-breakdown-kit";

const res = await dispatchTool("render_still", {
  specPath: "examples/demo/spec.json",
  song: JSON.parse(readFileSync("examples/demo/song.json", "utf8")),
  out: "out/demo/still.png",
}, { cwd: process.cwd() });
if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
```

- `dispatchTool` is the same path as MCP/CLI. Render helpers (`renderCover`, `renderStillTool`, `renderVideo`) and parser (`parseMidi`) are exported for direct typed use; see `src/render/index.ts` and `src/midi/parse.ts`.
- `registerBlock(name, component, {replace?})` registers a code-level block in the current process; see [SPEC.md](SPEC.md#extending). Render via `dispatchTool`/API in the same process (the CLI/MCP `entry` option can point to your own built Remotion entry).
- `validateSpecObject(spec)` / `resolveSpec(input)` are synchronous helpers; `parseMidi(input)` is async.

## MCP wiring

```json
{
  "mcpServers": {
    "midi-breakdown-kit": {
      "command": "node",
      "args": ["<absolute-path-to-kit>/dist/mcp/server.js"],
      "cwd": "<absolute-path-to-kit>"
    }
  }
}
```

`initialize` returns `serverInfo.name = "midi-breakdown-kit"`, `version = "0.3.1"`, tools capability, and instructions. `tools/list` returns all thirteen tools with `inputSchema` and `outputSchema` (both `type:"object"`). `tools/call` returns the envelope in `structuredContent` and text; protocol details over stdio (never logs on stdout). See `scripts/mcp-smoke.mjs` for a raw JSON-RPC transcript: `initialize → notifications/initialized → tools/list → tools/call`.

## Result validation

- `schemas/tool-input.schema.json` — `$defs` for each tool, shared argument defs (`song`, `audioRef`, etc.); the MCP server advertises each tool's input schema.
- `schemas/tool-output.schema.json` — the envelope: required `ok, code, artifacts, metrics, warnings, logs`; optional payload keys allowed (`issues`, `summary`, `spec`, `schema`, `song`, `file`, `tools`, `blocks`, `valid`, `name`, `tool`, …); `additionalProperties` allowed for tool-specific fields.
- `validateToolArgs` validates a call's arguments before dispatch; invalid args → `VALIDATION_ERROR` with `issues`. `dispatchTool` never throws for invalid input.
- `npm run verify` checks that `get_schema` output for `spec`, `input`, `output` and `input:render_still` is Ajv-meta-valid and that the bundled schemas are valid.

## Narration in the tool flow (v0.2)

Narration is plain data in the spec: `spec.narration.cues = [{id?, startSec, endSec, text, speaker?}]`, **global seconds** (0 = first film frame). `validate_spec` / `resolve_spec` validate cues (non-empty text, `0 ≤ startSec < endSec`; overlaps and end-beyond-film are warnings; `NARRATION_*` issue codes). The built-in `narration` block (`blocks.order` includes `"narration"`, default on with no cues) draws the active cue on the cover/content/end phases; no active cue → nothing drawn. Pass the same exported Spec JSON to `render_still` (frame inside a cue) and `render_video` to include narration; `inspect_frame` returns `file.texts`. Studio 「解说词」 edits/exports these cues; agent must not invent or rewrite user narration. See `docs/SPEC.md#narration`.
