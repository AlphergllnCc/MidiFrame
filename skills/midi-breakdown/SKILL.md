---
name: midi-breakdown
description: Produce a MIDI breakdown cover, still, 1080 preview and optional 4K final with midi-breakdown-kit (MidiFrame). Use when a task asks for a MIDI music-breakdown video or its spec-driven deliverables. Enforces the still → preview → user acceptance → 4K gate.
---

# MIDI Breakdown workflow (preview first, 4K only after acceptance)

## Before you start

Collect the real inputs: a `.mid` file (required) and, optionally, `meta.json` (title / artist / album / audio / lyrics), an audio file and provided copy. **Do not invent data**: no tempo → 120 BPM / 4/4 with a warning; no sections, lyrics, artist or copy → leave empty or ask. Read `warnings`; never hide them.

If a human typed **解说词 / narration** in Spec Studio, the exported Spec JSON is the single source of truth (`spec.narration.cues`, **global seconds**, including cover/end-card offsets). Validate it, render it as-is, and never invent, paraphrase or silently drop cues. See `skills/narration-editor/SKILL.md`.

Ways to call the kit (all return the same JSON envelope `{ok, code, message?, artifacts, metrics, warnings, logs}`):

- **MCP (recommended):** stdio server `node dist/mcp/server.js`, 13 tools.
- **CLI:** `node dist/cli/index.js <tool> ...` — stdout is exactly one JSON line.
- **TypeScript API:** `dist/api.js` → `dispatchTool(tool, args, { cwd })`.

Only change the **JSON Spec**. Do not edit components for design changes.

## Tools

`describe_capabilities`, `get_schema`, `validate_spec`, `resolve_spec`, `parse_midi`, `get_song_summary`, `get_song_range`, `patch_spec`, `render_contact_sheet`, `render_cover`, `render_still`, `render_video`, `inspect_frame`.

## Workflow — follow this order

1. **Discover:** `describe_capabilities` → `get_schema` with `{name:"spec"}` (and `input`/`output` for a specific tool when unsure).
2. **Parse:** `parse_midi` with `{midi, meta?, summaryOnly:true, out?}` → compact summary and reusable songPath to normalized SongData on disk. Use get_song_range for detailed paginated notes, with one-based bars or half-open content seconds; avoid loading the entire song into agent context. `sections` come only from MIDI markers or `meta.json`; never fabricate them. Keep warnings.
3. **Draft & validate:** write a spec against the schema → `validate_spec` until `valid:true`; use `resolve_spec` to inspect the effective defaults. Use patch_spec with a new output path to apply incremental changes; preserve relative asset paths by saving next to the source spec. Only JSON: `theme`, `layout`, `blocks.order`, `blocks.<id>.{enabled,props,style}`, `project.copy`, `rules`, `motion`, `output`.
4. **Cover & still (1080):** `render_cover` (optional) → `render_still` (default `profile:"preview"`, 1920×1080) → `inspect_frame` on the PNG. Use render_contact_sheet with several global video times for inexpensive multi-frame review. Show the cover/still and your plan. **Do not render video yet**; wait for the user/host to confirm the still.
   When `narration.cues` is non-empty, pick a still frame inside a cue (`startSec ≤ frame/fps < endSec`, global time) and confirm in the PNG that the cue text is visible, readable and inside the frame. `blocks.narration.enabled:false` hides it without deleting cues.
5. **Preview video (1080 low bitrate):** `render_video` with the spec's `output.profile:"preview"` → `inspect_frame` on the MP4 (and extract a frame with `atSec` + `out`). Present dimensions, frames, codec, bitrate and warnings for acceptance. Render one thing at a time.
6. **Gate before 4K:** only when the user has explicitly accepted the preview and said yes to 4K. If they did not, ask: “预览已验收，可以渲 4K 成片吗？”
7. **Final (4K high bitrate):** create a copy of the spec with `output.profile:"final"` and clear any preview encoding overrides: `crf:null`, `bitrate:null` (default target `"48M"`; measured ~43 Mbps) or an explicit `"40M"`–`"60M"`, `resolution:null`, `fps:null`, `codec:"h264"`. Keep `layout` at 1920×1080 @ 30fps — Remotion renders the final at real 3840×2160 with `scale:2`. Run `render_video`; verify with `inspect_frame` and metrics: 3840×2160, 30 fps, H.264 High / yuv420p, **measured** video bitrate **≥32 Mbps (ideal 40–60 Mbps)**, AAC 320k when audio is muxed. Report the measured numbers, not hopes.
8. **Deliver** the spec, every artifact (absolute path, bytes, dimensions/duration), metrics (profile, width×height, fps, frames, codec, bitRate), warnings and unmet items. On failure return the error `code` and a concrete fix.

## Profiles (never confuse them)

| | preview | final |
| --- | --- | --- |
| Purpose | stills, draft, review, iteration | delivery / 成片 |
| Resolution | layout canvas, 1920×1080, scale 1 | **3840×2160**, scale 2 |
| FPS / codec | 30 fps / h264 | 30 fps / h264 High, yuv420p |
| Video quality | CRF 28 (or explicit low bitrate) | **hard-CBR; 48 Mbps target (measured ~43 Mbps), target band 40–60, measured must be ≥32 Mbps** |
| Audio when muxed | AAC 192k | AAC 320k |

## Forbidden

- Rendering 4K without the user's explicit go-ahead after the still/preview was accepted.
- Silently lowering resolution, bitrate or profile; pretending a 1080 upscale is 4K.
- Fabricating tempo, sections, lyrics, copy, assets **or narration cues**; rewriting a user's cue wording is also forbidden.
- Editing components instead of the spec.
- Claiming 4K full-film or audio-mux e2e was verified when it was not.

## Commands (kit root)

```bash
node dist/cli/index.js describe_capabilities
node dist/cli/index.js get_schema --json '{"name":"spec"}'
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json --summary-only true --out out/song.json
node dist/cli/index.js render_still --spec examples/demo/spec.json --song examples/demo/song.json --out out/demo/still.png
node dist/cli/index.js render_video --spec examples/demo/spec.json --song examples/demo/song.json --out out/demo/preview.mp4
node dist/cli/index.js inspect_frame --path out/demo/preview.mp4
```

For a final render: make `final.spec.json` with the `output` rules above, then `render_video --spec out/final.spec.json --song examples/demo/song.json --out out/demo/final-4k.mp4`. `render_video` also accepts `frameRange: [start, end]` for short checks.

See also: `skills/narration-editor/SKILL.md`, `skills/spec-design/SKILL.md`, `skills/qa-checklist/SKILL.md`, `docs/SPEC.md`, `docs/TOOLS.md`.
