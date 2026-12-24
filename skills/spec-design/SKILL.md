---
name: spec-design
description: Reshape a midi-breakdown-kit video by editing JSON Spec only — theme tokens, fonts, layout, block order/props/style, rules and motion. Use when restyling a MIDI breakdown, adapting a page to 2/3/4 bars, changing playheadX, hiding empty tracks or customizing the cover, without touching components.
---

# Spec design — everything visual is data

Read `docs/SPEC.md` for the full reference and `examples/demo/{spec,alternate.spec}.json` for two working styles. Then edit only the JSON Spec and re-run `validate_spec` / `resolve_spec`.

## Conventions

- `null` disables a block or an optional value; `false` turns a feature off; arrays replace; plain objects deep-merge; unknown tokens pass through (components only read the tokens they know).
- Visual values (colours, fonts, copy, image/logo paths, coordinates) live in `theme` / `layout` / `blocks.*.props` / `style`, never in components. Prefer tokens to per-element overrides.
- Local assets are relative to the spec file (inlined at render time); fonts are file paths or CSS stacks under `theme.fonts`.

## Where to change what

- **Colours / type scale / spacing / texture / per-track colours:** `theme.colors.*`, `theme.fonts.{display,body,sans,mono}`, `theme.fontWeights`, `theme.spacing`, `theme.alpha`, `theme.textures.*`, `theme.tracks.<trackId>` (track colours used by the MIDI roll and legends). See the theme keys in the schema; every key in the Inspector is a token.
- **Canvas & page geometry:** `layout.{width,height,fps,margin,safeArea,columns,rowHeight,gaps}`. `layout.width/height` are the logical canvas; `preview` renders at that canvas (1920×1080), `final` needs 1920×1080 @ 30 fps and renders at 2× = 3840×2160.
- **Block order / on-off:** `blocks.order` (array of ids) and per-block `blocks.<id>.{enabled,props,style}`. Built-ins: `cover`, `header`, `midiRoll`, `lyrics`, `footer`, `endCard`, `overlay`. `style` is a CSS-like object applied inline last; `enabled:false` or `null` removes the block.
- **Cover:** `blocks.cover.props.{kicker,title,artist,album,meta,paragraphs,quote,background:{image,color,fit,position,overlay,overlayOpacity,opacity},logo:{src,width,height,opacity},accentBar:{enabled,side,text}}`. The same `theme` + `logo` interface drives cover, header/footer and end card; set titles/copy in `project` or override per block.
- **MIDI roll rules:** `rules.emptyTrackHideSec` (seconds without notes before a lane is removed), `rules.hideEmptyTracks`, `rules.barsPerScreen` (2/3/4 bars per page), `rules.playheadX` (fixed playhead position in px), `rules.noteNameMinGapPx`, `rules.noteNameMinDurSec`, `rules.labelStrategy` (`sparse|all|none`), `rules.lyricsLeadSec`. Row-height transitions use `motion.transitionSec` / `pageTransitionSec`.
- **Copy & lyrics:** `project.{title,artist,album,copy.*}`; `project.copy` holds brand, kicker, paragraphs, quote, end title/copy, footer strings and empty-state notes. Lyrics come only from real `meta.lyrics` / spec lyrics; never write invented words into the demo.
- **Motion:** `motion.{coverSeconds,endCardSeconds,transitionSec,pageTransitionSec,easing,particles:{enabled,count,opacity,seed,speed,sizeMin,sizeMax}}`. v0.2 only configures existing motion; do not promise new animation systems.
- **Output / profiles:** `output.profile` is `"preview"` (default; use `crf` or low `bitrate`) or `"final"`. For final set `profile:"final"` and clear inherited overrides: `crf:null`, `resolution:null`, `fps:null`, `bitrate:null` (→ 48M hard-CBR; measured ~43 Mbps) or an explicit `"40M"`–`"60M"`, `codec:"h264"`. Final must be 3840×2160; a mismatched `resolution`, `crf`, non-h264 codec, fps ≠ 30, target bitrate < 40M or unsupported layout is a validation error — never bypass it. Audio, if any: `output.audio.{path,offsetSec}` + `includeAudio`.

## Examples

```jsonc
// 2 bars per page, playhead a little left, hide silent lanes after 4s
{ "rules": { "barsPerScreen": 2, "playheadX": 300, "emptyTrackHideSec": 4 } }
```

```jsonc
// warm paper style: swap tokens, not code
{ "theme": { "colors": { "bg": "#f3eee4", "ink": "#2b241c", "accent": "#c45a2c", "surface": "#fffaf0", "coverBg": "#f3eee4" } },
  "layout": { "columns": { "left": 440, "right": 1810, "gap": 28 } } }
```

```jsonc
// final 4K delivery profile (layout stays 1920x1080 @ 30fps)
{ "output": { "profile": "final", "resolution": null, "fps": null, "crf": null, "bitrate": null, "codec": "h264" } }
```

## Checks

1. `validate_spec` → `valid:true`; read every warning.
2. `resolve_spec` → confirm the effective `theme` / `layout` / `output` (final resolves `resolution:"3840x2160"`, `bitrate:"48M"`, `crf:null`).
3. Render a still, then preview; keep the 4K gate from `skills/midi-breakdown/SKILL.md`.
