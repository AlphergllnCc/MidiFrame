---
name: midi-breakdown-kit
description: Use midi-breakdown-kit (MCP tools or machine CLI) to validate a spec, parse a MIDI file into SongData, and render a fully spec-driven music-breakdown cover, still frame and short video with Remotion. Use when asked to produce or customize a MIDI breakdown video/cover from a MIDI file, or to inspect the kit's capabilities and JSON schemas.
---

# midi-breakdown-kit — agent skill

AI-first MIDI → music-breakdown cover / still / short video. Everything visual comes from a JSON spec; the toolkit exposes 9 MCP tools, a machine-only CLI and a TypeScript API. No UI.

## When to use

- User supplies a MIDI (and optionally `meta.json` with title/artist/album/sections/lyrics/audio) and wants a cover, a still frame, or a short "breakdown" video.
- User wants to restyle an existing spec (palette, type, layout, copy, cover art, rules, motion, render params) without touching code.
- An agent needs the kit's capabilities or JSON Schemas.

Not for: real-song transcription, automatic lyrics alignment, full-length lyric-video editing, or auto-detecting sections. Do not invent lyrics, sections or metadata.

## Setup

1. `npm install` (Node ≥ 20). Build: `npm run build`. First render downloads Remotion's Chrome Headless Shell once.
2. MCP host config: `command: node`, `args: ["<kit>/dist/mcp/server.js"]`, `cwd: "<kit>"`. Or call the CLI: `node dist/cli/index.js <tool> ...` (stdout = exactly one JSON line; logs on stderr). On Windows/PowerShell capture stdout via Node/`cmd`, not `>`.

## Workflow (do these in order)

1. `describe_capabilities {}` → tools, 7 blocks, configurable tokens, version.
2. `get_schema {name:"spec"}`; for any tool `get_schema {name:"input", tool:"<name>"}`.
3. `parse_midi {midi, meta?, out?}` → `song` (`SongData`). Read `warnings`; defaults (120 BPM / 4/4) are stated there. Sections/lyrics exist only from markers/`meta`.
4. Author/edit the spec. Start from `examples/demo/spec.json` for a green editorial look or `alternate.spec.json` for a warm-paper centered-serif look; or from defaults via `resolve_spec`. All copy, theme tokens, layout, rules, motion and output live here. Unknown tokens are preserved; objects deep-merge; arrays replace; `null` disables a block; `false` turns flags off.
5. `validate_spec {specPath}` → fix every error; read warnings (unknown block, block not in order, missing song, silent video, resolution aspect).
6. `resolve_spec {specPath}` if you need the effective spec.
7. `render_cover` (cheap, no song) → `inspect_frame {path}`. Then `render_still {specPath, song, out}` → `inspect_frame`. Optionally `inspect_frame {path:"out/demo/demo.mp4", atSec, out}`. Then `render_video {specPath, song, out}` last.
8. Self-review: check every artifact exists with reported dimensions; ask whether the still shows the intended musical moment. `atSec` is whole-composition time — subtract `motion.coverSeconds`; lanes with no notes in the trailing window are hidden by design. Fix only the spec and re-render.
9. Report absolute artifact paths, bytes, dimensions, ffprobe facts and `warnings`. Do not claim audio unless `metrics.hasAudio === true` (the demo is silent).

## Guardrails

- Never edit source components to restyle; change spec. Code-level blocks require `registerBlock` in the same process (or a custom Remotion `entry`).
- Never fabricate lyrics, section names, artist/album/title. Author-supplied timed lyrics only.
- Do not render in parallel; renders are sequential. Keep scratch/output under `out/` (git-ignored).
- Do not commit `node_modules/`, `dist/`, `out/`, logs, real songs/art/lyrics/fonts you don't have rights to, or absolute user paths. Specs use relative asset paths.
- No `jpegQuality` needed for PNG (handled internally). Audio mux needs ffmpeg and MP4/MOV/M4V; it is implemented but not exercised by the demo.
- Honest scope: 16:9 verified end-to-end; 4:3 should derive from `layout.width/height`; Remotion is source-available with its own license; custom fonts not shipped.

## Deliverables checklist

- [ ] `song.json` (or in-memory `song`) and `spec.json` (or `specPath`)
- [ ] `validate_spec` → `valid:true`; errors 0; warnings explained
- [ ] `cover.png`, `still.png` inspected; `demo.mp4` ffprobe-verified (resolution/fps/frames/duration/hasAudio)
- [ ] Report: artifact paths + bytes + metrics + warnings + design rationale
- [ ] Optional proof of customization: second spec with different theme/layout → pixel diff

Full details: `README.md`, `docs/SPEC.md`, `docs/TOOLS.md`, `docs/AI_USAGE.md` in the kit.
