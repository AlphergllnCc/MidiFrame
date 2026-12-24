# Spec reference (`schemaVersion: "0.1"`)

The spec is the only design surface. If a value affects pixels, copy, timing or encoding, it belongs in the spec (or in a theme token it reads). The machine-readable source of truth is [`schemas/spec.schema.json`](../schemas/spec.schema.json); call `get_schema name="spec"` for the exact same schema. Defaults for every field live in [`src/spec/defaults.ts`](../src/spec/defaults.ts) and are visible via `resolve_spec`.

## Contents

1. [Lifecycle](#lifecycle)
2. [Merge and disabling rules](#merge-and-disabling-rules)
3. [Top-level fields](#top-level-fields)
4. [Theme](#theme)
5. [Layout](#layout)
6. [Blocks](#blocks)
7. [Rules](#rules)
8. [Motion](#motion)
9. [Effects](#effects)
10. [Output and audio](#output-and-audio)
11. [Embedded song / SongData](#embedded-song--songdata)
12. [Assets and paths](#assets-and-paths)
13. [Extending](#extending)

## Lifecycle

```
parse_midi ──► SongData (examples/demo/song.json)
                    │
spec.json ──► validate_spec ──► resolve_spec (effective spec; defaults filled)
                    │                 │
                    └────────────┬────┘
                                 ▼
               render_cover / render_still / render_video
                                 ▼
                            inspect_frame
```

`render_cover` needs only a spec. `render_still` / `render_video` need a `SongData` object (pass `song` or use `spec.song`; `parse_midi --out` writes one). The song is intentionally separate from the design spec so the same spec can be reused with another MIDI.

## Merge and disabling rules

| Input | Meaning |
| --- | --- |
| object | deep-merged over defaults, recursively. Unknown keys are preserved and passed through. |
| array | **replaces** the default/previous array as a whole (`blocks.order`, `meta`, `paragraphs`, `rules.labelStrategy.priority`, …). |
| `null` on `blocks.<id>` | disables the block (same effect as `enabled:false`); it is omitted from rendering. |
| `false` | turns a boolean feature off (`enabled:false`, `includeAudio:false`, `showGrid:false`, `particles.enabled:false`). |
| unknown token keys | allowed on `theme` and other open maps; preserved in the resolved spec for custom blocks/design systems. |
| unknown block id | ignored by the renderer; `validate_spec` reports a warning; it renders only after `registerBlock(name, component)`. |
| block present but not in `blocks.order` | not rendered; `validate_spec`/`resolve_spec` warn. |
| `null` for most other fields | either "unset → inherit default/derived value" (e.g. `cover.title`, `output.resolution`, `output.audio`) or invalid where the schema requires a concrete value. |

`resolve_spec` returns `spec` (effective), `defaults`, `warnings`; `validate_spec` returns `valid`, `issues` (`{path, message, keyword?, severity}`), `summary`. Paths use JSON Pointer (`/layout/width`, `/blocks/order`).

## Top-level fields

| Field | Required | Purpose |
| --- | --- | --- |
| `schemaVersion` | yes | Must be `"0.1"`. |
| `project` | yes | Identity and copy: `id`, `title`, `artist`, `album`, `copy`. |
| `theme` | yes | Design tokens: colors, fonts, weights, spacing, alpha, textures, radii, shadows, per-track colors, arbitrary custom groups. |
| `layout` | yes | Canvas size, fps, margins, safe area, columns, row heights, page/roll metrics, cover/end-card typography. |
| `blocks` | yes | `order` array + one entry per block id with `enabled`, `props`, `style`. |
| `rules` | no | MIDI roll behavior: empty-track hiding, bars per screen, note labels, playhead, lyric lead. |
| `motion` | no | Durations, easing, particle settings. |
| `effects` | no | Opt-in narration-linked track focus, unison, velocity accents, shots and authored chord labels. |
| `output` | no | Resolution/fps/codec/crf/bitrate/audio/still frame defaults. |
| `song` | no | Embedded `SongData` (alternative to passing `song` to render tools). |
| `audio` | no | Spec-level audio shortcut (path or audio object); see [Output and audio](#output-and-audio). |

Any additional top-level key is allowed and passed through untouched.

`project.copy` (all optional strings/arrays unless noted; defaults shown):

| Key | Default | Used by |
| --- | --- | --- |
| `brand` | `"MIDI BREAKDOWN"` | header brand; fallback cover accent-bar text |
| `kicker` | `""` | cover/end-card fallback kicker |
| `paragraphs` | `[]` | cover fallback paragraphs |
| `quote` | `""` | cover fallback quote |
| `endTitle` | `""` | end-card title fallback (`project.title` wins if set) |
| `endParagraphs` | `[]` | end-card fallback paragraphs |
| `footer` | `""` | footer left / end-card footer fallback; `""` hides it |
| `footerRight` | `""` | footer right |
| `instrumentalNote` | `"Instrumental"` | lyrics block when no timed lyric is active |
| `lyricsLabel` | `"LYRICS"` | lyrics kicker |
| `nextLabel` | `"NEXT"` | lyrics "next line" label |
| `emptyRoll` | `"No active tracks"` | MIDI roll empty state |

Block `props` override these fallbacks per block. A literal `null`/`""` for optional copy hides that element.

## Theme

`theme` is an open token map. The built-in groups below are known to the schema and default components; add any other group/token and read it from a custom block.

| Group | Type | Notes |
| --- | --- | --- |
| `colors` | string map | Any CSS color. Built-in names: `bg`, `surface`, `ink`, `muted`, `hairline`, `accent`, `accentDeep`, `accentInk`, `coverBg`, `coverInk`, `coverBody`, `coverMuted`, `coverLine`, `coverAccent`, `endBg`, `endInk`, `endBody`, `endMuted`, `endAccent`, `rollBg`, `rollLane`, `rollBorder`, `rollLaneBorder`, `rollText`, `rollMuted`, `rollFaint`, `rollGrid`, `rollBeat`, `rollBar`, `rollAxis`, `note`, `noteBass`, `noteDrum`, `noteLabel`, `noteLabelOnDrum`, `playhead`, `sectionPillBg`, `sectionPillInk`, `progressTrack`, `progressFill`, `particles`, `frame`. Extra keys are passed through. |
| `fonts` | string or `{src, family?}` | CSS font stack string, or a local font file (relative to the spec) + optional family name. The demo uses system/serif stacks only; no fonts are bundled. |
| `fontWeights` | number map | Read by components for display/body/UI weights. |
| `spacing`, `radii`, `shadows`, `alpha` | map | Shared design tokens read by built-ins/custom blocks. |
| `textures` | string map | CSS backgrounds: `stage` (content backdrop), `cover` (scrim over cover background), `end` (end-card texture). |
| `tracks` | slug → CSS color | Per-track note/label color. Slug is the kebab-case track id computed by `parse_midi` (e.g. `lead-synth`, `drum-kit`; demo). Missing entries fall back to `note` / `noteBass` / `noteDrum`. |

Component rules: built-in blocks contain **no hex colours, copy, coordinates or asset paths**. The only default colour literals are in `src/spec/defaults.ts` (and schemas for documentation); tests scan `src/` (excluding defaults) and `verify` fails on hits.

## Layout

`layout.width` / `layout.height` define the canvas (1920×1080 demo; set 1440×1080 for 4:3, etc.) and drive the composition size and block geometry. `output.resolution` can request a different render size (validated: aspect must match the layout; a warning is emitted if it does not).

| Key | Default | Notes |
| --- | --- | --- |
| `width`, `height` | 1920, 1080 | Source canvas; cover proportions, columns, roll all derive from these. |
| `fps` | 30 | Timeline fps; `output.fps` may override for render (defaults to this). |
| `margin` | `{top:28,right:28,bottom:24,left:28}` | Outer frame padding. |
| `safeArea` | `{top:48,right:64,bottom:40,left:64}` | Content-safe insets inside the frame. |
| `columns` | `{left:520,right:1240,gap:32}` | Left panel width, right roll start x, gap. |
| `rowHeight` | `{header:84,footer:40,laneGap:12,laneMin:96,transitionSec:0.2}` | Header/footer heights, minimal lane height, empty-lane transitions. |
| `gaps` | `{block:14,inline:10,lyricNext:24}` | Vertical rhythm. |
| `page` | `{width:1240,labelWidth:160,paddingX:18,paddingY:16,noteHeight:16,axisWidth:44,cornerRadius:26,barNumberHeight:26}` | MIDI roll page metrics. |
| `cover` | `coverLayout` | Cover typography/spacing: `align` (`left`/`center`/`right`), `contentTop`, `textWidth`, `bodyWidth`, `titleSize`, `titleGap`, `kickerSize`, `kickerGap`, `kickerTracking`, `artistSize`, `artistGap`, `ruleGap`, `metaGap`, `bodyGap`, `bodySize`, `bodyLineHeight`, `paraGap`, `quoteGap`, `quoteSize`, `accentBarWidth`, `accentInsetTop`, `accentInsetBottom`, `accentFontSize`, `accentTracking`, `logoWidth`, `logoInset`. Defaults in `defaults.ts`. |
| `endCard` | `{titleSize:96}` (demo overrides) | End-card title size. |

## Blocks

`blocks.order` is the ordered list of block ids to render. `blocks.<id>` accepts `{enabled?: boolean, props?: object, style?: cssStyle}`. `style` is a React inline-style object (camelCase CSS, e.g. `{ background: "#111", padding: 24, fontSize: "1.2em" }`) applied to the block root, overriding component values. It is **not** raw HTML/CSS text; no `dangerouslySetInnerHTML` is used. Unknown CSS properties pass through to React's style object.

Defaults: cover, header, midiRoll, lyrics, footer, endCard, overlay.

### `cover`
Rendered as its own composition (`MidiBreakdownCover`) for `render_cover`, and as the opening phase of the video/still timeline.

| Prop | Default | Meaning |
| --- | --- | --- |
| `kicker` | `null` → `project.copy.kicker` | Small top label. |
| `title` | `null` → `project.title` | Main title. |
| `artist` | `null` → `project.artist` | Artist line. |
| `album` | `null` → `project.album` | Album line (used in dot-separated meta). |
| `meta` | `null` → auto `[bars, BPM, meter, "N TRACKS"]` from the embedded song if present | Array of short facts. |
| `paragraphs` | `null` → `project.copy.paragraphs` | Body paragraphs. |
| `quote` | `null` → `project.copy.quote` | Pull quote (accent bar + italic). |
| `background` | `{image:null,color:null,fit:"cover",position:"50% 50%",overlay:null,overlayOpacity:1,opacity:1}` | `image`: local path; `color`: CSS background (used alone or under the image); `fit`: cover/contain/fill; `position`: CSS object-position; `overlay`: CSS gradient/image over background; `overlayOpacity`; `opacity` (image/color layer). Without either, falls back to `theme.colors.coverBg` + `theme.textures.cover`. |
| `logo` | `null` | `{src, position: "top-left"|"top-right"|"bottom-left"|"bottom-right", width?, opacity?}`; local image path. |
| `accentBar` | `{enabled:true,side:"right",text:null}` | Vertical accent strip: `left` or `right`, optional rotated text (falls back to brand + project id). |

### `header`
A one-line status bar over the content area.

| Prop | Default | Meaning |
| --- | --- | --- |
| `brand` | `null` → `project.copy.brand` | Left brand text. |
| `logo` | `null` | Optional logo `{src, width?, opacity?}` shown next to the brand. |
| `showBrand`, `showSection`, `showTempo`, `showMeter`, `showBarCounter`, `showClock`, `showProgress` | `true` | Toggle each element. |
| `labels` | `{bpm:"BPM",bars:"BARS",section:"SECTION"}` | Localizable labels. |

The section pill shows the current section label; progress bar shows current bar within the song. Clock shows `content time / total content duration`, plus total duration.

### `midiRoll`
The right-hand note grid. Geometry: fixed playhead at the note area's left edge plus `rules.playheadX` (excluding the pitch axis); time maps linearly to x at the playhead; the window shows `rules.barsPerScreen` bars (page width = `layout.page.width`, scaled to the available column). Notes are **not quantized**: start/duration/velocity come from the MIDI; rests are whitespace.

| Prop | Default | Meaning |
| --- | --- | --- |
| `showBarNumbers` | `true` | Bar numbers at the top of the grid. |
| `showBeatGrid` | `true` | Beat/bar grid lines. |
| `showPitchAxis` | `true` | Per-lane pitch labels on the left axis. |
| `showTrackInfo` | `true` | Track label, instrument name, note count. |
| `emptyText` | `null` → `project.copy.emptyRoll` | Text when no lane is active. |

Behavior from `rules`/`theme`:
- **Empty-track hiding**: `rules.hideEmptyTracks` + `rules.emptyTrackHideSec` (default 5 s). A track with no note in the trailing window is removed from the layout entirely (not shrunk/left empty), with `rowHeight.transitionSec` row-height transition. Tracks return when notes reappear. Empty tracks are never listed in the demo song because all five are active within the window at the sampled times.
- **Track colors**: `theme.tracks[slug]`, else role-based `note` / `noteBass` / `noteDrum`.
- **Note names**: `rules.labelStrategy` ∈ `sparse` (default: inside notes when they fit and are spaced ≥ `noteNameMinGapPx`; only same-onset highest note when collisions), `top` (names in the lane header area), `all`, `none`. `noteNameMinDurSec` filters very short notes. Notes carry at most one name; drum notes use GM drum names when available (`Crash`, `Hat`, `Kick`, `Open Hat`, …).
- **Playhead**: fixed offset (`rules.playheadX`) from the note area, width `rules.playheadWidth`; it does not move with time.

### `lyrics`
Left-panel "liner notes" card. The active line is the timed lyric whose `[startSec - lyricsLeadSec, endSec)` contains the content time; if none, the block shows `project.copy.instrumentalNote`.

| Prop | Default | Meaning |
| --- | --- | --- |
| `label` | `null` → `project.copy.lyricsLabel` | Small kicker. |
| `showNext` | `true` | Show the next line preview. |
| `showTranslation` | `true` | Show `translation` when present. |
| `showLineProgress` | `true` | Show `n / total` line counter. |
| `emptyText` | `null` | Replaces `project.copy.instrumentalNote` when there are no lyrics at all. |

Lyrics come only from `SongData.lyrics` (from `meta.json`); `parse_midi` never invents or aligns text. Without timed lyrics the panel stays in its empty/instrumental state (in the demo, every time window has lyrics except gaps outside lines).

### `footer`
| Prop | Default | Meaning |
| --- | --- | --- |
| `left` | `null` → `project.copy.footer` | Bottom-left line. |
| `right` | `null` → `project.copy.footerRight` | Bottom-right line. |

Empty strings hide the respective side; disabling the block hides the whole footer.

### `endCard`
Rendered as the closing phase of the video timeline. Props: `kicker`, `title`, `artist`, `album`, `paragraphs`, `footer`, `logo`, `background` — same shapes as cover, with fallbacks to `project.copy.endTitle` / `endParagraphs` / `footer`. The title defaults to `project.title`; `project.copy.endTitle` is used when set. Defaults: `kicker:null,title:null,artist:null,album:null,paragraphs:null,footer:null,logo:null,background:{…}`.

### `overlay`
Sits on top of the content area (after all blocks in the order). Props: `opacity` (default 1) and `frame` (default `false`: draw an accent frame inset by the overlay geometry). Ambient particles are controlled by `motion.particles`, not by this block.

### `narration` (added in v0.2)
Renders the active narration cue as a lower-third overlay on **all phases** (cover, content, end card). It is a normal block: put `"narration"` in `blocks.order` (the demo specs and the default order do), and use `blocks.narration = {enabled, props, style}`; set it to `null` or `enabled:false` to hide all cues without deleting them. It is not part of the per-screen `contentOrder`, so it never shifts the roll layout. With no cue covering the current time the block renders nothing (pixel-identical to a spec without narration).

Props (`blocks.narration.props`, all optional; `null`/omitted falls back to theme tokens):

| Prop | Default | Meaning |
| --- | --- | --- |
| `position` | `"bottom"` | `bottom` (lower third above the safe area) or `top`. |
| `width` | `null` → 72% of `layout.width` | Card max width; clamped to the safe area. |
| `maxLines` | 3 | Text is clamped with ellipsis after this many lines. |
| `showSpeaker` | true | Show the cue's `speaker` label when non-empty. |
| `bg`, `color`, `border`, `accent`, `speakerColor` | theme `narrationBg` / `narrationText` / `narrationBorder` / `narrationAccent` / `narrationSpeaker` | Per-block colour overrides. |
| `radius`, `padding`, `fontSize`, `lineHeight`, `fontWeight` | `0`, `14px 22px`, `30`, `1.45`, `500` | Geometry / typography (px numbers or CSS strings). |
| `bottom`, `top`, `left`, `right` | safe-area derived | Explicit inset offsets in px. |

`blocks.narration.style` is applied last to the root, as with every block. Default theme tokens (`theme.colors.narrationText`, `narrationBg`, `narrationBorder`, `narrationAccent`, `narrationSpeaker`; `theme.fonts.narration`) live in `src/spec/defaults.ts` and can be overridden in any spec.

## Narration (`spec.narration.cues`)

Narration is **user-authored data in the spec**, written by the Studio 「解说词」 tab (or by an editor/import): the JSON Spec is the single source of truth. The agent renders the exported spec as-is and **must not invent, rewrite or silently drop cues**.

```json
"narration": {
  "cues": [
    { "id": "cue-01", "startSec": 9.8, "endSec": 13.2, "text": "此刻铺底进来，像光换了一层。", "speaker": "讲解" }
  ]
}
```

- **Time base: GLOBAL seconds** on the finished film — `0` is the first frame, including cover, content and end card. `contentSec = globalSec − coverSeconds` (demo cover = 2.0 s). The Studio shows both global and content time and the current bar; the `narration` block also matches on `timeSec` (global). Do not add the cover offset twice.
- `id` is optional (the Studio generates one); `speaker` is optional. `text` must be non-empty. `startSec ≥ 0`, `endSec > startSec`; `startSec` beyond the film is invalid and a cue end beyond the film is a warning (clipped at the end). **Overlaps are allowed** and reported as warnings: the **first matching cue in array order wins**.
- Arrays replace: `narration.cues` replaces the default list as a whole (so `"narration": {"cues": []}` clears it). Objects deep-merge (`narration: {}` keeps defaults). Omitting `narration` uses the default `{cues: []}` and draws nothing.
- `validate_spec` reports `NARRATION_*` issues (`/narration/cues/<i>/text`, `/startSec`, `/endSec`, …) plus overlap / out-of-range warnings; `resolve_spec` returns the effective `narration` and warnings. Cue validation is independent of whether the block is enabled.
- **Rendering:** `render_still` / `render_video` with the same spec include narration automatically. Pick a still frame inside a cue (`startSec ≤ frame/fps < endSec`, global). The block draws nothing outside cues, so a still in a gap is unchanged. `inspect_frame` returns `texts` in `file.texts` (from all blocks, including the active cue).
- **Studio:** right-hand 「解说词」 tab. 「+ 添加解说词」 starts at the current playhead; drag a bar to move, drag an edge handle to trim, click to seek, edit text, `−1f/+1f`, snap to 0.1 s or 0 s, delete; overlaps show a warning. 「导出解说词 JSON」 emits `{format:"midi-breakdown-narration",formatVersion:1,timeBase:"global-sec",narration:{cues:[…]}}`; import accepts that file, `{cues:[…]}`, or a full spec; 「导出 Spec JSON」 always includes `narration`.
- **AI loop:** user writes in Studio → export Spec JSON → `validate_spec`/`resolve_spec` → `render_still` (frame inside a cue) → inspect the text → `render_video (spec.output.profile="preview")` → acceptance → `profile="final"`. See [skills/narration-editor/SKILL.md](../skills/narration-editor/SKILL.md).

## Rules

| Key | Default | Meaning |
| --- | --- | --- |
| `emptyTrackHideSec` | 5 | Trailing seconds without notes before a lane is removed. |
| `hideEmptyTracks` | true | Master switch for removing empty lanes. |
| `emptyTrackLeadSec` | rowHeight.transitionSec | Seconds before the next note to start restoring its lane. |
| `barsPerScreen` | 3 | Bars visible per roll page (1–8). The roll pages through the song; content duration follows the song. |
| `labelStrategy` | `"sparse"` | `sparse` \| `top` \| `all` \| `none`. |
| `noteNameMinGapPx` | 36 | Minimum horizontal gap used by sparse labels. |
| `noteNameMinDurSec` | 0.16 | Notes shorter than this are not named. |
| `playheadX` | 380 | Playhead offset from the note area (excluding the pitch axis); the grid, notes and playhead share this origin. |
| `playheadWidth` | 2 | Playhead stroke width. |
| `lyricsLeadSec` | 0.35 | Seconds a lyric line becomes active before its start. |

`rules.labelStrategy` may alternatively be an object `{mode, priority?, …}`? **No** — in `0.1` it is the enum above. Any additional rule keys are allowed; extra keys are preserved for custom blocks.

## Motion

| Key | Default | Meaning |
| --- | --- | --- |
| `coverSeconds` | 3 | Cover duration at the start of the video timeline. |
| `endCardSeconds` | 2.4 | End-card duration at the end. |
| `transitionSec` | 0.25 | Fade/hand-off duration between opening, content and end. |
| `pageTransitionSec` | 0.32 | Continuous roll scale interpolation between page metrics. |
| `easing` | `"cubic-bezier(0.22, 1, 0.36, 1)"` | CSS easing used by transitions. |
| `particles.enabled` | true | Ambient particle layer (content area). |
| `particles.count` | 16 | 0–120. |
| `particles.opacity` | 0.5 | 0–1. |
| `particles.seed` | 7 | Deterministic seed → identical frames across runs. |
| `particles.speed` | 0.35 | Movement speed. |
| `particles.sizeMin` / `sizeMax` | 2 / 5 | Dot size range in px. |

Timeline: `coverSeconds` + content duration (= last bar end; `max(last note, last bar end)` for the demo) + `endCardSeconds`. For the demo: 2.0 + 18.4615 + 2.0 = 22.4615 s → 674 frames at 30 fps (22.4667 s). `output.stillAtSec` is in **whole-composition seconds** (cover included): demo 9.8 s is frame 294, content time 7.8 s (bar 4, section B, five lanes live) — pick `coverSeconds + desired content time`.

## Effects

All these effects are opt-in. Shot and chord cue times are GLOBAL seconds including the cover;
a cue is active from its start (inclusive) to its end (exclusive).
Use actual track IDs from the parsed SongData (replace the illustrative IDs below).

```json
"effects": {
  "focus": {"trackIds":["track-a"], "followNarration":true, "dim":0.32},
  "unison":{"enabled":true,"minTracks":2,"windowSec":0.04,"matchPitch":false},
  "velocity":{"brightness":true,"particles":true},
  "shots":[{"startSec":3,"endSec":5,"trackIds":["track-a"],"zoom":2.5}],
  "chords":[{"startSec":3,"endSec":5,"label":"User-authored chord label"}]
}
```

- Focus dims non-focused tracks; when narration is enabled, an active cue's optional `focusTracks` array explicitly selects track IDs. Otherwise literal track-name mentions in cue text are used; if no match is found, the configured focus remains.
- Unison triggers a brief pulse from coincident past onsets across at least `minTracks` distinct tracks within `windowSec`. Set `matchPitch` to additionally require the same MIDI pitch.
- Velocity brightness and transient hit particles use existing MIDI velocity values. Particles are deterministic for seeking and parallel renders.
- Shots can temporarily restrict the roll to specified track IDs and zoom around the judge line (1 to 8). If no valid shot track is selected, the normal track selection is retained. Empty-lane behavior continues to follow `rules`; neighboring lanes expand when a lane fades out.
- Chord labels are user-supplied annotations in a dedicated row, not inferred or edited by the renderer.
- Shot and chord overlaps are reported as warnings; the first active cue in list order wins. No effect changes notes or audio.

## Output and audio

| Key | Default | Meaning |
| --- | --- | --- |
| `profile` | `"preview"` | `"preview"` (1080 review, CRF 28) or `"final"` (4K delivery, 2× scale, hard-CBR 48 Mbps). See the delivery gate below. |
| `resolution` | `null` → profile output size | `"1920x1080"` / `"3840x2160"` or `{width,height}`. Preview default = layout size (must be 1920×1080); final is fixed 3840×2160 and an explicit other value is a validation error. |
| `fps` | `null` → `layout.fps` | Render fps (≤ 120). Preview default = 30; final requires 30. |
| `codec` | `"h264"` | `h264` \| `h265` \| `vp8` \| `vp9` \| `av1`. |
| `crf` | `null` → 28 for preview | Preview H.264 quality (0–51). Final must have `crf: null` (hard-CBR only); a number with `profile:"final"` is a validation error. |
| `bitrate` | `null` → `"48M"` for final | Preview: optional `videoBitrate`, e.g. `"4M"`. Final: target 48M by default; accepted **40M–60M**; delivered as hard-CBR (`minrate=maxrate=bufsize=target`, x264 `filler=1`), measured around 90% of target. |
| `audio` | `null` | `null` \| path string (via spec-level `audio`/`song.audio`) \| `{path, offsetSec?, gainDb?, bitrate?, loop?, anchors?}`. |
| `includeAudio` | true | If false, the video stays silent even when audio is configured. |
| `stillAtSec` | `null` → 0 | Default time for `render_still` when `atSec` is not given. |
| `jpegQuality` | 90 | Used only for JPEG output / Remotion's internal frames. |

Video is always rendered **silent first**. If audio is configured, FFmpeg muxes a local audio source without re-encoding the video, encoding audio as AAC at 48 kHz. Only `.mp4`, `.m4v`, `.mov` outputs support audio muxing (`AUDIO_CONTAINER_UNSUPPORTED` otherwise); missing FFmpeg yields `FFMPEG_NOT_FOUND`. Neither `render_cover` nor `render_still` muxes audio. The shipped demo has no audio and remains silent (`hasAudio:false`).

Audio precedence (highest first): `spec.output.audio`, `spec.audio`, detached `song.audio`, embedded `spec.song.audio`. A path string is normalized to `{path}`. `output.includeAudio:false` disables every source. Relative audio paths resolve against the spec directory, otherwise `project.assetBaseDir`, otherwise cwd.

`offsetSec` is a delay on the global video clock: a positive value of 3 starts source time zero at video time 3; a negative offset starts partway into the source. Optional `anchors` are pairs of video and source seconds:

```json
{"path":"local-audio.wav","offsetSec":0,"anchors":[
  {"videoSec":10,"audioSec":9.8},
  {"videoSec":30,"audioSec":29.7}
]}
```

Each coordinate must be finite, non-negative, and strictly increasing in its own sequence.
Between anchors, source time is linearly interpolated; outside the anchors it continues at normal
speed. `offsetSec` delays the entire anchor mapping. FFmpeg time-stretches each mapped interval
with chained tempo filters and exact 48 kHz sample lengths. Silence fills time before source zero
and after the actual recording; looping happens only when `loop:true` is explicitly set.

A render's `frameRange` is inclusive and preserves the absolute composition clock: for example
`[300,329]` at 30 fps is global time 10–11 seconds (one second of output).
Its audio begins at the mapped source time for global time 10, not at source time zero.
The same anchor mapping is used by Studio and full/partial exports.

### Delivery gate: preview → acceptance → final 4K

1. `profile:"preview"` (default): 1920×1080, CRF 28, low bitrate. Use it for stills and review films; do not jump to 4K.
2. After the still and preview are **accepted by the user/host**, and only then, set `profile:"final"`. Final forces 3840×2160, 30 fps, H.264 High / `yuv420p`, hard-CBR 48M default (40M–60M allowed), `crf:null`; `layout` must be 1920×1080@30 so 2× scaling is exact. Silent by default; optional AAC mux.
3. Never render final before approval; never silently downgrade resolution or bitrate. An invalid combination fails validation loudly — it is not auto-fixed to a lower tier.
4. Measured sample: 30 frames (1.0 s, `--frame-range '[300,329]'`) → 3840×2160, 30 fps, H.264 High / `yuv420p`, **43.2 Mbps**, 5,402,566 bytes; 4K still → 3840×2160. Full 4K film was not rendered. `inspect_frame` exposes `codecProfile`, `pixelFormat`, measured `bitRate` and `videoBitrateMbps`.

## Embedded song / SongData

`SongData` (normalized by `parse_midi`; see `schemas/spec.schema.json#/$defs/song` for the exact schema):

- `schemaVersion`, `durationSec`, `tracks[]`, `notes[]`, `bars[]`, `sections[]`, `lyrics[]`, `audio?`, `meta?`, `tempo{initialBpm, changes[]}`, `source?`.
- Tracks: `{id, name, index, channel, isDrum, instrument, noteCount}`; drum = GM channel 9 and/or `isDrum` from the MIDI track.
- Notes: `{trackId, midi, time, duration, velocity, name}` — seconds, **not quantized**.
- Bars: `{index, startSec, endSec, beats, beatUnit, bpm, beatStartsSec[]}`; the first bar is index 0.
- Sections: only from MIDI markers or `meta.sections` (labels are author-supplied or the marker text). `startBar`/`endBar` are **zero-based inclusive**; `meta.sections` wins over markers.
- Lyrics: only `meta.lyrics` entries `{startSec, endSec, text, translation?}`.
- `meta.json` fields used: `title`, `artist`, `album`, `audio`, `sections`, `lyrics`. Unknown fields are kept in `song.meta`.

No `set_tempo` → 120 BPM with a warning; no `time_signature` → 4/4 with a warning; a first tempo/meter after tick 0 → assume defaults before it with a warning. `parse_midi` accepts a file path, `midiBase64`, and `meta` as a path or object; optional `out` writes `SongData` JSON.

## Assets and paths

- Relative paths are resolved against **the spec file's directory** when a spec was loaded from disk (`specPath`), otherwise against `project.assetBaseDir` if present, otherwise `cwd` / process cwd. The demo therefore uses `"logo.svg"`, `"cover-bg.svg"`, `"demo-music.mid"` relative to `examples/demo/`.
- Images (cover/end backgrounds, logos) and fonts referenced by a spec are read and inlined (data URLs) before bundling; image files must be ≤ 24 MiB and png/jpg/jpeg/webp/gif/svg/bmp/avif. Remotion's bundle uses `publicDir: null`, so nothing is served from a filesystem path at render time.
- Output paths (`out`) may be relative (resolved against cwd) or absolute; parent directories are created. Returned artifacts use absolute paths; do not commit them or paste them into release files.
- `scripts/demo.mjs` and the demo specs use only relative paths; no machine-specific absolute paths are stored in the repo.

## Extending

### Code-level blocks

```ts
import { registerBlock, type BlockComponent } from "midi-breakdown-kit";

const MyBadge: BlockComponent = ({ blockProps, blockStyle, theme, layout, timeSec, phase }) => (
  <div style={{ color: theme.colors.accent, fontSize: 20, ...blockStyle }}>{blockProps.label}</div>
);
registerBlock("myBadge", MyBadge);            // {replace:true} to override an existing name
```

- Name pattern: `[A-Za-z][A-Za-z0-9_-]*`; built-ins may be replaced with `registerBlock(name, component, {replace:true})`.
- Add `"myBadge"` to `blocks.order` and `blocks.myBadge: {enabled:true, props:{label:"…"}, style:{…}}`. The block receives `FrameBlockProps` (`src/spec/types.ts`): `spec`, `song`, `blockId`, `theme`, `layout`, `blockProps` (merged props), `blockStyle`, `timeSec`, `contentTimeSec`, `phase`, `width`, `height`, `fps`, `durationSec`, `frame`, `barIndex`, `barCount`, plus output collectors. Read `src/engine/blocks/*.tsx` for examples.
- Unknown blocks are ignored unless registered; unknown props on built-ins are ignored; unknown theme tokens are available to custom blocks via `theme`.
- A custom block must be registered in the same process as the render (e.g. before calling the TS API, or in your MCP host wrapper). It is a code extension, not something a spec can inject by itself.

### Spec-level customization

Everything built-in is overridable from the spec without code: palette (`theme.colors`), fonts (`theme.fonts` / local font files), track colors (`theme.tracks`), textures (`theme.textures`), column widths (`layout.columns`), safe area/margins, row heights, page metrics, cover typography/spacing, canvas size/aspect, block order, each block's `enabled`/`props`/`style`, every piece of copy, rules, motion and output. `examples/demo/spec.json` and `alternate.spec.json` demonstrate this on the same MIDI and the same components.
