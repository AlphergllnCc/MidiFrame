# AI usage guide

Start here: [copy-ready CLI/MCP quickstart](../examples/agent-quickstart/README.md). It uses identical JSON argument files on each interface (no shell escaping). Tool input profile is not top-level; place it at spec.output.profile. For an existing Studio project, use the exported full design JSON and preserve unrequested fields. Studio can compare and apply a returned full Spec.

This kit is built for an **AI agent as the primary user**. The main surfaces are MCP tools and the equivalent CLI / TS API; there is no template gallery and no hosted UI to click through. A local **Spec Studio** workbench (`npm run studio`) exists as an optional human preview / spec editor over the same engine — its **“给 Agent 用 · AI 接入”** panel holds copy-ready hand-off material. An agent reads JSON, edits a spec, renders, and checks pixels. This guide is the playbook to put in an agent's system prompt or skill.

## The one-paragraph mental model

`MIDI + meta → SongData` and `spec (design + copy + render params) → effective spec`. Rendering composes them. **All visual choices are spec data**; components read tokens only. To change the output, change the spec — never fork components. If a visual value has no token yet, add it to `theme`/`layout`/`blocks.<id>.props` (unknown tokens are preserved and available), or register a code block with `registerBlock`.

## Agent loop (copy this)

1. **Discover** — `describe_capabilities` → tool names, 8 blocks (including `narration`), configurable groups, version. `get_schema {name:"spec"}` → the form to fill. For a single tool, `get_schema {name:"input", tool:"render_still"}`.
2. **Parse the music** — `parse_midi {midi, meta?, summaryOnly:true, out?}`. Read `summary`: `tracks` (ids, names, `isDrum`), section spans (or none), `counts` (bars/notes/lyrics), `durationSec`, and envelope `warnings`. Never fill in missing sections/lyrics in the spec: if the author didn't supply them (markers/meta), leave them absent or ask the human. Reuse the returned `songPath` for render calls; inspect only needed content with `get_song_summary` and paginated `get_song_range` (one-based bars or half-open content seconds). Do not paste full SongData into context.
3. **Design in JSON** — start from `defaults` (visible in `resolve_spec` on any valid spec, or `src/spec/defaults.ts`). Edit `theme`, `layout`, `project.copy`, `blocks.<id>.props`, `rules`, `motion`, `output`. For custom look: override `theme.colors`, `theme.fonts`, `theme.tracks`, `theme.textures`; for different geometry: `layout.columns`, `layout.page`, `layout.cover`, `layout.width/height`, and `rules.barsPerScreen` / `rules.playheadX`.
4. **Validate + resolve** — `validate_spec {specPath}`. Fix every `severity:"error"`. Read warnings (missing song, silent video, unknown block, block not in order). `resolve_spec` to see the effective merged spec and defaults (nulls, arrays, deep merge).
5. **Render cheap → expensive, with a delivery gate** — `render_cover` (no song needed) → `render_still` at `output.stillAtSec` (preview 1920×1080) → `inspect_frame` the PNG (actual width/height/bytes/texts) → `render_video (spec.output.profile=preview)` (1080, CRF 28, low bitrate) → inspect a frame → **only after the user/host accepts the still and preview** switch `output.profile="final"` and run `render_video` (3840×2160, hard-CBR 48M default). Never jump to 4K on your own; never silently downgrade. For a 4K QA sample use `frameRange:[300,329]` (30 frames), not the full film. Renders are serialized; never run `render_video` in parallel.
6. **Self-critique and iterate** — ask: Is the title legible at thumbnail size? Is the lyric panel in its empty state at this time? Are all expected lanes visible at the chosen `atSec` (remember: `atSec` counts cover time too)? Is any note clipped, text overflowing, or a label colliding? Change only the spec and re-render. To prove "nothing is hard-coded", render the same song with an alternate theme/layout spec and pixel-diff the two stills (see `npm run demo:alternate`).
7. **Narration is user-authored** — when the user writes narration in Studio and exports a Spec JSON with `narration.cues` (global seconds), keep it as-is: validate/resolve, render a still inside a cue and check the text via `inspect_frame`, then preview → acceptance → final. Do not invent, rewrite or drop user copy. See [skills/narration-editor/SKILL.md](../skills/narration-editor/SKILL.md).
8. **Load the skills** — if your host supports skills, install the whole `skills/` folder (`midi-breakdown`, `spec-design`, `qa-checklist`, `narration-editor`) or paste their `SKILL.md` into the system prompt. See [skills/README.md](../skills/README.md).
9. **Report facts** — return artifact paths + bytes + dimensions + `warnings`. Do not claim audio was muxed unless `metrics.hasAudio === true`; do not claim a frame is at content time X without subtracting `motion.coverSeconds`.

## Prompt template (for a host agent)

```text
You are designing a music-breakdown video with midi-breakdown-kit.
Inputs: <midi path> <meta.json path or "none"> <brief: mood, palette, type, copy, aspect, duration>.
Constraints:
- Use the MCP tools only (describe_capabilities, get_schema, parse_midi,
  validate_spec, resolve_spec, get_song_summary, get_song_range, patch_spec, render_contact_sheet, render_cover, render_still, render_video, inspect_frame).
- Never invent lyrics, sections or song metadata. If absent, leave them out.
- All copy comes from the brief; do not add slogans or translate names unless asked.
- Keep the whole look in the spec. Do not modify source components.
- Render cover first, show it, then one 1080 still (with narration if supplied), then a 1080 preview video. Only after explicit approval render final 4K (hard-CBR 48M). Never render 4K first, never silently lower quality.
- Narration comes from the user (Studio export / spec.narration.cues). Render it as given; never invent narration or lyrics.
Deliver: spec.json, song.json, cover.png, still.png, preview video, (after approval) 4K final, and a JSON report
{artifacts, metrics, warnings} plus a one-line design rationale.
```

<a id="agent-handoff"></a>
## 给 Agent 用：把接入方式交给宿主 Agent

三条路共用同一个工具层，**优先 MCP**；不接 MCP 也能用 CLI 或 TypeScript API。

| 方式 | 真实入口 | 最短说明 |
| --- | --- | --- |
| **MCP（推荐）** | `node dist/mcp/server.js`（等价 `npm run mcp`） | stdio JSON-RPC 2.0，无 HTTP、无端口；把 Studio 面板里复制的 `mcpServers` 配置粘进宿主 Agent。需要 **Node.js ≥ 20**、`npm install`；源码包先 `npm run build`（可运行包已带 `dist/`）。 |
| **CLI** | `node dist/cli/index.js <tool> ...` | **stdout 只有一行 JSON**，日志走 stderr；`ok:true` 才 exit 0。见下方命令与 [TOOLS.md](TOOLS.md)。 |
| **TypeScript API** | `dist/api.js` → `dispatchTool(name, args)` | 与 MCP / CLI 完全同一实现；类型在 `dist/api.d.ts`。 |

### 复制给宿主 Agent 的 Prompt（中文）

下面这段与 Studio「给 Agent 用 · AI 接入」面板里的一键复制内容一致（面板会用当前提示词生成）；把它和你的素材一起交给宿主 Agent 即可。

```text
你是接手 MidiFrame（midi-breakdown-kit）的 AI Agent。这是一个 AI-first、完全由 JSON Spec 驱动的音乐拆解视频工具包：你通过 MCP / CLI / TypeScript API 调用它，不修改组件代码。

【任务与输入】
根据我提供的素材产出可复用的 spec，以及封面、静帧、短视频。开始前先盘点输入：.mid（必需）、meta.json（可选：title / artist / album / audio / lyrics）、音频（可选）、文案（可选）。
缺省数据不要编造：没有 tempo 就用 120 BPM / 4/4 并读 warnings；没有段落、歌词或文案就留空或先问我，绝不虚构。

【接入】
- 主接口：MCP stdio（node dist/mcp/server.js），13 个工具：describe_capabilities、get_schema、validate_spec、resolve_spec、parse_midi、get_song_summary、get_song_range、patch_spec、render_contact_sheet、render_cover、render_still、render_video、inspect_frame。
- 不接 MCP 也能跑：CLI 为 node dist/cli/index.js <tool> ...（stdout 只有一行 JSON）；也可用 TypeScript API（dist/api.js 的 dispatchTool）。
- 先读 README.zh-CN.md（或 README.md）与 docs/AI_USAGE.md；需要细节再查 docs/SPEC.md、docs/TOOLS.md。

【工作流】
1. describe_capabilities → get_schema（name: spec；必要时查 input / output）→ parse_midi → validate_spec / resolve_spec。
2. 只通过 JSON Spec 定制：theme、layout、blocks.order、blocks.<id>.{enabled, props, style}、project.copy、rules、motion、output、audio。未知 token 允许透传；null 禁用块、false 关闭、数组整体替换、对象深合并。不要改组件，也不要把缺省值写死进代码。
3. 渲染顺序：render_cover → render_still → render_video → inspect_frame。一次只跑一个渲染；产物写到 out/。
4. validate_spec 的报错先修到 valid=true；warnings 必须保留并转述，不得隐瞒。

【诚实边界】
音频混流、4:3 / 竖屏版式、自定义 block / 字体、MP4 + 音频 e2e 未做自动验收；不要声称未验证的能力。真实歌曲、封面、歌词、logo、水印不要引入 demo。

【交付】
返回并解释：改动后的 spec；每个产物 artifacts 的绝对路径、字节与尺寸/时长；metrics（fps、frames、codec）；warnings；未达标项。失败时给出错误码与修复建议。
```

### 接入成功后，先跑这 3 步自检

在 kit 根目录执行（MCP 连上后调用同名工具即可）：

```bash
node dist/cli/index.js describe_capabilities
node dist/cli/index.js get_schema --json '{"name":"spec"}'
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json --summary-only true --out out/song.json
```

期望依次得到：`ok:true`、tools 共 13 个、blocks 共 8 个；`ok:true` 且返回 spec 的 JSON Schema；`ok:true`、5 tracks、271 notes、8 bars、2 sections。三步都通过，再让 Agent 进入正式工作流。

## Agent iteration (v0.3)
Keep the song on disk via songPath. Use get_song_range for a short range and page large results. Read the current spec, submit only the requested changes with patch_spec and a new JSON path (same directory when using relative assets). Render a contact sheet at representative global times, inspect the image, then make the next patch. No source edits or repeated full song payload required.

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

## Honest scope (what this v0.2 is not)

- No real song, audio, lyrics, album art or font is bundled. The demo is a self-generated MIDI (8 bars) + original copy and vector art; see the release [licence](../LICENSE) and earlier-grant notice.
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
| `src/tools/index.ts` | The 13 tool implementations + JSON-Schema-checked dispatch. |
| `src/mcp/server.ts`, `src/cli/index.ts`, `src/api.ts` | Official MCP SDK server, machine CLI, public TS API. |
| `scripts/` | demo, demo:alternate, mcp-smoke, verify, demo asset generator. |
| `src/test/` | node:test tests (schema, merge, MIDI, tools, CLI, MCP, inspect). |
