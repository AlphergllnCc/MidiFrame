# AI usage guide

This kit is built for an **AI agent as the primary user**. There is no web UI, no template gallery, no "human preset" to click. An agent talks to it through MCP tools (or the equivalent CLI/TS API), reads JSON, edits a spec, renders, and checks pixels. This guide is the playbook to put in an agent's system prompt or skill.

## The one-paragraph mental model

`MIDI + meta → SongData` and `spec (design + copy + render params) → effective spec`. Rendering composes them. **All visual choices are spec data**; components read tokens only. To change the output, change the spec — never fork components. If a visual value has no token yet, add it to `theme`/`layout`/`blocks.<id>.props` (unknown tokens are preserved and available), or register a code block with `registerBlock`.

## Agent loop (copy this)

1. **Discover** — `describe_capabilities` → tool names, 7 blocks, configurable groups, version. `get_schema {name:"spec"}` → the form to fill. For a single tool, `get_schema {name:"input", tool:"render_still"}`.
2. **Parse the music** — `parse_midi {midi, meta?, out?}`. Read `song`: `tracks` (ids, names, `isDrum`), `sections` (or none), `bars`, `notes`, `lyrics`, `durationSec`, `warnings`. Never fill in missing sections/lyrics in the spec: if the author didn't supply them (markers/meta), leave them absent or ask the human. Keep the returned `SongData` for the render calls.
3. **Design in JSON** — start from `defaults` (visible in `resolve_spec` on any valid spec, or `src/spec/defaults.ts`). Edit `theme`, `layout`, `project.copy`, `blocks.<id>.props`, `rules`, `motion`, `output`. For custom look: override `theme.colors`, `theme.fonts`, `theme.tracks`, `theme.textures`; for different geometry: `layout.columns`, `layout.page`, `layout.cover`, `layout.width/height`, and `rules.barsPerScreen` / `rules.playheadX`.
4. **Validate + resolve** — `validate_spec {specPath}`. Fix every `severity:"error"`. Read warnings (missing song, silent video, unknown block, block not in order). `resolve_spec` to see the effective merged spec and defaults (nulls, arrays, deep merge).
5. **Render cheap → expensive** — `render_cover` (no song needed) → `render_still` at `output.stillAtSec` → `inspect_frame` the PNG (actual width/height/bytes) → optionally `inspect_frame` with `{atSec, out}` to grab a video frame → `render_video` last. Renders are serialized; never run `render_video` in parallel.
6. **Self-critique and iterate** — ask: Is the title legible at thumbnail size? Is the lyric panel in its empty state at this time? Are all expected lanes visible at the chosen `atSec` (remember: `atSec` counts cover time too)? Is any note clipped, text overflowing, or a label colliding? Change only the spec and re-render. To prove "nothing is hard-coded", render the same song with an alternate theme/layout spec and pixel-diff the two stills (see `npm run demo:alternate`).
7. **Report facts** — return artifact paths + bytes + dimensions + `warnings`. Do not claim audio was muxed unless `metrics.hasAudio === true`; do not claim a frame is at content time X without subtracting `motion.coverSeconds`.

## Prompt template (for a host agent)

```text
You are designing a music-breakdown video with midi-breakdown-kit.
Inputs: <midi path> <meta.json path or "none"> <brief: mood, palette, type, copy, aspect, duration>.
Constraints:
- Use the MCP tools only (describe_capabilities, get_schema, parse_midi,
  validate_spec, resolve_spec, render_cover, render_still, render_video, inspect_frame).
- Never invent lyrics, sections or song metadata. If absent, leave them out.
- All copy comes from the brief; do not add slogans or translate names unless asked.
- Keep the whole look in the spec. Do not modify source components.
- Render cover first, show it, then one still, then the video.
Deliver: spec.json, song.json, cover.png, still.png, video, and a JSON report
{artifacts, metrics, warnings} plus a one-line design rationale.
```

## How to customize (recipes)

| Goal | Edit (all in spec) |
| --- | --- |
| New palette | `theme.colors.*` — 40+ tokens cover UI, cover, end card, roll, notes, playhead, particles. Add custom tokens; use them from custom blocks. |
| Different type | `theme.fonts.display/body/sans/mono` as CSS stacks, **or** `{src:"fonts/YourFont.woff2", family:"…"}` (local file relative to the spec; inlined before bundling). No fonts are bundled; system CJK stacks work offline. |
| Change density | `rules.barsPerScreen` (1–8), `rules.playheadX`, `layout.page.*`, `rules.labelStrategy` (`sparse`/`top`/`all`/`none`), `noteNameMinGapPx`, `noteNameMinDurSec`. |
| Hide/show a block | `blocks.<id>.enabled:false`, or `blocks.<id>: null`. Remove from `blocks.order` to skip entirely. |
| Reorder panels | `blocks.order` (e.g. lyrics before midiRoll); blocks are laid out by role, not by array index, so order matters for overlays/custom blocks. |
| Restyle a block | `blocks.<id>.style` — CSS-like inline style merged last on the block root (camelCase; e.g. `{"backgroundColor":"#101010","borderRadius":0}`). |
| Move columns | `layout.columns.{left,right,gap}`; `layout.safeArea`, `layout.margin`. |
| 4:3 canvas | `layout.width:1440, height:1080` — cover/roll/columns derive from these. `output.resolution` must keep the same aspect. |
| Cover art | `blocks.cover.props.background.{image,color,fit,position,overlay,overlayOpacity,opacity}`, `logo:{src,position,width,opacity}`, `accentBar`. Relative paths resolve against the spec's directory. |
| Centered / serif cover | `layout.cover.align:"center"`, `theme.fonts.display` serif stack, `layout.cover.textWidth/contentTop` — see `examples/demo/alternate.spec.json`. |
| Different copy | `project.copy.*`, then per-block `props.{title,artist,kicker,meta,paragraphs,quote,footer,…}`. `null`/empty hides optional copy. |
| Timing | `rules.emptyTrackHideSec`, `motion.coverSeconds`, `motion.endCardSeconds`, `motion.transitionSec`, `motion.particles.*`. `output.stillAtSec` = whole-composition seconds. |
| Video format | `output.{resolution,fps,codec,crf,bitrate}`. Audio: `spec.audio` or `song.audio` or `output.audio` = path or `{path,offsetSec,gainDb,bitrate,loop}`; `includeAudio:false` forces silent. |
| Add a new visual block | `registerBlock("myBlock", ({blockProps, blockStyle, theme, layout, timeSec}) => <div …/>)`; add `"myBlock"` to `blocks.order` + `blocks.myBlock.props/style`; render via API in the same process (or supply your own Remotion `entry`). |

## Pitfalls and gotchas (learn from the demo build)

- **`atSec` is global timeline time, not content time.** Demo: cover is 2.0 s, so `stillAtSec: 9.8` is content time 7.8 s (bar 4, section B, all five lanes live). At 8.2 s, content is only 6.2 s and the pad has not entered yet → a lane is legitimately absent. Choose still time by reading `motion.coverSeconds` and the song's section/note times.
- **Empty tracks disappear by design** (`rules.hideEmptyTracks` + `emptyTrackHideSec`). A missing lane in a still usually means "no notes in the trailing window", not a rendering bug.
- **MIDI markers become section labels, not boundaries you invent.** `meta.sections` uses **zero-based inclusive** `startBar`/`endBar` and wins over markers. If there are no markers/meta, `sections` is empty — don't fabricate "Verse/Chorus".
- **No timed lyrics → the lyrics panel is intentionally empty/instrumental.** `parse_midi` never aligns text to notes. For the demo, lyrics are authored in `meta.json` with explicit `startSec`/`endSec`; in real songs they must be supplied with timings.
- **Tempo/meter defaults are warnings, not silent guesses.** If MIDI has none, 120 BPM / 4/4 is assumed and `warnings` says so. Pass that on.
- **Tempo handling**: parse uses tempo events; re-check `bars` against the source DAW before trusting a long arrangement.
- **Don't pass `jpegQuality` for PNG** (Remotion rejects it; the kit handles this internally). Use `.png` for crisp text; `.jpg` is smaller for previews.
- **Windows temp permissions**: ffmpeg inside Remotion can fail with `Permission denied` under the system temp dir. The kit now uses `<cwd>/out/tmp`; keep that behavior if you wrap the renderer yourself. Clean `out/tmp` if a run is interrupted.
- **No parallel renders.** Remotion bundling/selectComposition share resources; the kit serializes in one process, but two processes against the same out dir can still race. The agent loop is sequential by design.
- **First render needs network once** for Remotion's Chrome Headless Shell download (cached under `node_modules/.remotion`). After that, offline renders work. If the download is blocked, use Remotion's documented browser options or a local Chrome; report it as a blocker instead of faking output.
- **PowerShell redirection**: `node … > out.txt` writes UTF-16, which breaks JSON parsers. Capture CLI stdout with `spawnSync`/`cmd /c` or parse in Node.
- **Relative paths & release hygiene**: specs should use relative assets (`"logo.svg"`). Returned artifacts are absolute; never paste them (or any user path) into committed docs/specs. `npm run verify` scans release text for local paths.
- **Audio**: the demo is intentionally silent (no bundled audio). Muxing is implemented; test it with your own licensed audio and check `metrics.hasAudio`/`audioCodec`. Only MP4/MOV/M4V support mux.
- **Extensions**: `registerBlock` is process-local; it is not loaded from a spec. Use it from the TS API or a custom entry; the shipped MCP server only knows the 7 built-ins.
- **Unknown block ids** are ignored (warning from validate). A typo in `blocks.order` silently drops that block — read warnings.
- **Default palette values live only in `src/spec/defaults.ts`.** Components read tokens. If you add a built-in visual constant, add a token and a default there; tests/verify enforce no hex literals outside defaults.

## Example: from one MIDI to two looks

```bash
npm run demo              # green editorial look  → out/demo/{cover,still,demo.mp4}
npm run demo:alternate    # warm-paper serif look  → out/demo/{alternate,alternate-cover}.png
npm run verify            # pixel diff + schema + MCP + hygiene report
```

The alternate spec changes: `theme.colors` (deep green → warm paper/terracotta/amber), `theme.fonts.display` (bold sans → serif), `theme.textures`, cover alignment (left → center) and logo position (bottom-right → bottom-left), accent bar side (right → left), `layout.columns` (left 520, right 1240 → left 430, right 1366), `rules.barsPerScreen` (3 → 2), `labelStrategy` (`sparse` → `top`), `playheadX` (380 → 300), footer disabled, translation/line-progress hidden, particles off, shorter cover/end durations. The components are untouched. `verify` reports the pixel/colour deltas.

## Honest scope (what this v0.1 is not)

- No real song, audio, lyrics, album art or font is bundled. The demo is a self-generated CC BY 4.0 MIDI (8 bars) + original copy and vector art.
- It is a **short-form clip** toolkit, not a full-length lyric-video engine: the roll pages through `rules.barsPerScreen`-sized windows and lanes hide when silent; there is no per-lyric karaoke animation, no verse/chorus auto-detection, no beat-sync audio quantization.
- Audio mux is implemented but not exercised by the demo; ffmpeg/ffprobe must be installed for it and for deep video facts.
- `16:9` is the only aspect verified end-to-end; 4:3 derives from `layout.width/height` (cover/roll geometry is ratio-driven) but is not in the automated acceptance suite.
- The demo uses system/serif font stacks; custom font files via `theme.fonts.*.src` are implemented through inlining but not covered by CI (no font files are shipped).
- Rendering needs Node ≥ 20, network once for the Remotion browser, and a display-less Chrome Headless Shell; CI runs the full render on Ubuntu with ffmpeg preinstalled.
- MCP is stdio only (no HTTP/SSE server, no auth layer). For remote use wrap it in your own transport.

## For contributors: where things live

| Path | What |
| --- | --- |
| `src/spec/defaults.ts` | Every default visual/copy value (the only place hex colors are allowed). |
| `src/spec/resolve.ts`, `validate.ts`, `types.ts` | Deep merge, JSON-Schema + semantic validation, types. |
| `src/midi/parse.ts`, `gm.ts` | `@tonejs/midi` wrapper, bars/tempo/markers, GM drum names, track roles/colors. |
| `src/engine/Root.tsx`, `blocks/*` | Remotion compositions and 7 block components. |
| `src/render/index.ts`, `prepare.ts`, `assets.ts`, `probe.ts` | Bundle/select/render, asset inlining, ffprobe/ffmpeg. |
| `src/tools/index.ts` | The 9 tool implementations + JSON-Schema-checked dispatch. |
| `src/mcp/server.ts`, `src/cli/index.ts`, `src/api.ts` | Official MCP SDK server, machine CLI, public TS API. |
| `scripts/` | demo, demo:alternate, mcp-smoke, verify, demo asset generator. |
| `src/test/` | 19 node:test tests (schema, merge, MIDI, tools, CLI, MCP, inspect). |
