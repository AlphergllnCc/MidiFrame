# Spec Studio (source)

Local, single-user browser workbench for `midi-breakdown-kit` (W3 Swiss-field
look). It is a Vite + React + `@remotion/player` app served by
`dist/ui/server.js`; the browser only talks to `127.0.0.1`.

## Run / build

```bash
npm install
npm run studio         # build server + Studio, open http://127.0.0.1:4173/
npm run studio:build   # tsc (root + studio) + vite build → dist/studio/
npm run ui:smoke       # 24 Playwright checks incl. a real still with a narration cue
```

On Windows, set `TMP` and `TEMP` to `<kit>/out/tmp` before `studio:build` if
esbuild reports an access-denied temp cleanup. `MIDI_STUDIO_PORT` changes the
port; `MIDI_STUDIO_NO_OPEN=1` skips the browser.

## Where things live

| File | Responsibility |
| --- | --- |
| `src/tokens.css` | **All W3 design tokens** — colours (`--field`, `--paper`, `--deep`, `--amber`, `--sand`, `--mist`), legacy aliases, font stacks (`--sans`, `--mono`), four type scales (`--t-micro`, `--t-body`, `--t-title`, `--t-display`) and spacing (`--field-pad`). Imported after the base sheet; components consume variables only. |
| `src/brand.ts` | Brand name, product name, kicker, tagline, Alpherg logo paths (white for the cobalt field, dark for paper), docs/repo URLs and copyable shortcuts. Change product naming here, not in components. |
| `public/assets/alpherg-logo-white.svg`, `alpherg-logo-dark.svg` | The Alpherg 16:9 logo, used unchanged (no recolour, no outline/shadow). |
| `src/swiss.css` | W3 layout and every component style: field, topbar, 3 columns, preview, inspector, narration timeline, agent modal. All colours go through `var(--…)`. |
| `src/styles.css` | Earlier base sheet (kept for form primitives and the old variables referenced by legacy selectors); `tokens.css` maps the old names onto the W3 tokens. |
| `src/App.tsx` | State owner + shell: topbar, source/preset/track column, preview column, inspector switch and the agent modal. It is large; the two most stateful areas are already separate modules (below). |
| `src/NarrationPanel.tsx` | Narration cue editor: global timeline, add at playhead, cue rows, drag/move/resize, snap/nudge, overlap warning, import/export, on-screen toggle. |
| `src/schema-form.tsx` | Generic schema-driven field renderer for theme/layout/rules/blocks. |
| `src/main.tsx` | Mounts the app and imports the sheets in order: `styles.css` → `tokens.css` → `swiss.css`. |
| `index.html`, `vite.config.ts`, `tsconfig.json` | Vite entry (outputs `../dist/studio`), preview proxy, TS config. |

The server that feeds page data, lists presets, validates specs and serialises
render requests lives outside this folder in `../src/ui/server.ts`.

## Change the look

1. **Colours:** edit the first block of `src/tokens.css`:
   `--field` (cobalt background), `--paper` (warm paper), `--deep` (near black),
   `--amber` (the one signal accent). Everything else derives from these plus
   `--sand` / `--mist`; nothing in CSS hard-codes a hex value.
2. **Type:** swap `--sans` (Helvetica Neue → system-ui) and `--mono`; sizes are
   the four `--t-*` tokens. Body copy stays at 14 px, labels at 12 px.
3. **Logo / brand:** put files in `public/assets/` and edit paths + names in
   `src/brand.ts`. Keep the aspect ratio (16:9) when choosing a display size.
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
Import accepts the cues file, `{cues:[…]}`, or a full spec. Drafts live in React
state only; export the spec to persist them.

The same JSON renders through the normal tools: `render_still` / `render_video`
with that spec include the on-screen narration; with no cue covering the frame
the output is unchanged. See `../skills/narration-editor/SKILL.md`.

## Not done / limits

- The shell (`App.tsx`) still owns the topbar, source, preview and inspector
  markup. `NarrationPanel`, `schema-form`, `brand` and `tokens.css` are split
  out, but a full component-by-component decomposition of the shell is still
  open.
- No undo/redo; cues are edited directly in spec state.
- The timeline is one track (first matching cue wins on overlap; overlaps are
  shown as warnings).
- Browser preview uses the preview composition/song; audio is not played.
