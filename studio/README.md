# Spec Studio (source)

Local, single-user browser workbench for `midi-breakdown-kit` (white Swiss
look: white chrome, hairline rules, black ink, Helvetica system type, square
controls; only the preview stage is dark). It is a Vite + React + `@remotion/player` app served by
`dist/ui/server.js`; the browser only talks to `127.0.0.1`.

## Download / use without Git

[Latest Windows Studio package](https://github.com/AlphergllnCc/MidiFrame/releases/latest) → Assets → download the file ending in `studio-win64.zip` (not GitHub's automatically generated Source code archive), extract all files to a writable folder, install Node.js 20 or newer with npm, and double-click `start.bat` / `点我启动.bat`. Keep the terminal open; follow its printed local URL.

Starting with v0.3.1, MidiFrame-owned content in this release uses [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Earlier releases retain their previously granted licences; third-party dependencies retain their own licences.

## Run / build

```bash
npm install
npm run studio         # build server + Studio, open http://127.0.0.1:4399/
npm run studio:build   # tsc (root + studio) + vite build → dist/studio/
npm run ui:smoke       # 24 Playwright checks incl. a real still with a narration cue
```

On Windows, set `TMP` and `TEMP` to `<kit>/out/tmp` before `studio:build` if
esbuild reports an access-denied temp cleanup. `MIDI_STUDIO_PORT` changes the
port; `MIDI_STUDIO_NO_OPEN=1` skips the browser.

## Where things live

| File | Responsibility |
| --- | --- |
| `src/tokens.css` | **All chrome design tokens** — colours (`--ink`, `--field` `#fbfbf9`, `--paper` `#ffffff`, `--deep` `#111111`, `--amber` `#e39a5c`, `--cobalt`, `--sand`, `--mist`), semantic aliases, font stacks (`--sans`: Helvetica Neue → Helvetica → Arial → Liberation Sans → PingFang SC / Noto Sans SC / Microsoft YaHei; `--mono`: `ui-monospace, "SF Mono", Consolas`), four type scales (`--t-micro`, `--t-body`, `--t-title`, `--t-display` = 12/14/22/56 px) and spacing (`--field-pad`). Edit this file to re-theme; components consume variables only. |
| `src/brand.ts` | Brand name, product name, kicker, tagline, Alpherg logo paths (the white chrome uses the **black** `logoDark` = `alpherg-logo-dark.svg`; `logoWhite` is kept for dark fields), docs/repo URLs and copyable shortcuts. Change product naming or swap the logo here, not in components. |
| `public/assets/alpherg-logo-white.svg`, `alpherg-logo-dark.svg` | The Alpherg 16:9 logo, used unchanged (no recolour, no outline/shadow). |
| `src/swiss.css` | Structural layout and component style sheet: topbar, 3 columns, preview, inspector, narration timeline, agent modal. The white theme is layered on top by `white.css`. |
| `src/white.css` | White-Swiss layer: white/off-white surfaces, black ink, hairlines, Helvetica type overrides, square controls, light inputs and white agent modal; the stage stays `#0c0b0a`. Re-theme via `tokens.css` first. |
| `src/styles.css` | Earlier base sheet (kept for form primitives and old variable names); `tokens.css` maps the legacy names onto the white tokens. |
| `src/App.tsx` | State owner + shell: topbar, source/preset/track column, preview column, inspector switch and the agent modal. It is large; the two most stateful areas are already separate modules (below). |
| `src/NarrationPanel.tsx` | Narration cue editor: global timeline, add at playhead, cue rows, drag/move/resize, snap/nudge, overlap warning, import/export, on-screen toggle. |
| `src/schema-form.tsx` | Generic schema-driven field renderer for theme/layout/rules/blocks. |
| `src/main.tsx` | Mounts the app and imports the sheets in order: `styles.css` → `tokens.css` → `swiss.css` → `white.css`. |
| `index.html`, `vite.config.ts`, `tsconfig.json` | Vite entry (outputs `../dist/studio`), preview proxy, TS config. |

The server that feeds page data, lists presets, validates specs and serialises
render requests lives outside this folder in `../src/ui/server.ts`.

## Change the look

1. **Colours:** edit `src/tokens.css`: `--field` is the near-white field
   (`#fbfbf9`), `--paper` the white surface (`#ffffff`), `--deep`/`--ink` the
   black ink (`#111111`), `--amber` the single restrained signal accent. The
   stage colour lives only in `src/white.css` (`.stage { background:#0c0b0a }`).
   For a dark field, darken `--field`/`--paper` and swap the semantic aliases in
   `tokens.css`; `white.css` is the small layer that assumes a light chrome.
2. **Type:** `--sans` is the Swiss neo-grotesque system stack
   (`"Helvetica Neue", Helvetica, Arial, "Liberation Sans", "PingFang SC",
   "Noto Sans SC", "Microsoft YaHei", sans-serif`); `--mono` is only for
   numbers, code and parameters. Titles use 56 px/700 at −0.02 em; labels 11–12 px
   at 0.04–0.06 em; body 14 px. No Jost, no condensed display faces.
3. **Logo / brand:** put files in `public/assets/` and edit paths + names in
   `src/brand.ts`. On the white chrome keep the black Alpherg logo
   (`alpherg-logo-dark.svg`), placed top-left, unstretched and unfiltered; only
   switch to `alpherg-logo-white.svg` if you make the header dark. Keep 16:9.
4. **Presets:** presets are resolved from `examples/demo/spec.json`,
   `alternate.spec.json` and `swiss.spec.json`; copy one, add it to
   `PRESET_CONFIG` in `src/ui/server.ts`, and rebuild. They are real specs — no
   separate preset format.
5. Rebuild with `npm run studio:build` and hard-refresh
   (`Ctrl+Shift+R`); Vite hashes assets, so a stale cache is unlikely.

## Add a field to the form

1. Add the key to the relevant block/section schema in `../schemas/spec.schema.json`
   and a default in `../src/spec/defaults.ts`; make the engine read it.
2. The schema-driven inspector renders new `theme`, `layout` and block `props`
   keys automatically. For custom layouts, add a branch to `schema-form.tsx`.
3. Special controls (track colours, presets, audio upload, narration timeline)
   are handled in `App.tsx` / `NarrationPanel.tsx`.

## Narration integration

The panel edits `spec.narration.cues` on the **global finished-film timeline**
(0 = first frame, cover offset included). Both export buttons are in the panel:
`导出解说词 JSON` (cues only, `format: "midi-breakdown-narration"`, time base
`global-sec`) and the topbar `导出 Spec JSON`, which always contains `narration`.
Import accepts the cues file, `{cues:[…]}`, or a full spec. The browser stores
local drafts and version snapshots; export a project ZIP for portable backup.
See [the editor guide](../docs/EDITOR.md) for audio, waveform, anchors, project
assets and recovery.

The same JSON renders through the normal tools: `render_still` / `render_video`
with that spec include the on-screen narration; with no cue covering the frame
the output is unchanged. See `../skills/narration-editor/SKILL.md`.

## Not done / limits

- The shell (`App.tsx`) still owns the topbar, source, preview and inspector
  markup. `NarrationPanel`, `schema-form`, `brand` and `tokens.css` are split
  out, but a full component-by-component decomposition of the shell is still
  open.
- The timeline is one track (first matching cue wins on overlap; overlaps are
  shown as warnings).
- Preview audio depends on browser codec and playback-rate support; FFmpeg
  applies the final render mapping. Browser draft storage is not a substitute
  for exporting a project ZIP.
