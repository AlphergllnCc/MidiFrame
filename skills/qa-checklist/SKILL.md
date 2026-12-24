---
name: qa-checklist
description: Review a midi-breakdown-kit cover, still, 1080 preview or 4K final before delivery. Use to check layout, tracks, lyrics timing, empty-lane hiding, real resolution/fps/frames/bitrate, audio caveats, and to enforce the 4K gate (only after the user accepts the preview).
---

# QA checklist — preview first, 4K only after sign-off

Use real output and `inspect_frame` / `metrics`; never pass a stage by assumption.

## A. Still (1080)

- `open` the PNG and look at it; run `inspect_frame` on it.
- Dimensions are **1920×1080** (preview) unless a non-default layout was requested; file is non-empty.
- Cover: title, artist, album, copy and logo come from the spec; no clipped/overflowing text, no placeholder or real third-party art.
- Roll: expected tracks are present; empty lanes require `rules.emptyTrackHideSec` / `hideEmptyTracks`; pitch axes and note names are readable; notes are not coarsely quantized; drum lanes render in the drum row.
- Lyrics/time: active line is correct at `atSec`; translation only when provided; next-line block only when real text exists. No invented lyrics.
- Header/footer: bar counter, section label, BPM/meter and clock are consistent; section names come from markers/meta only.
- No hard-coded style leakage: swapping `theme` / `layout` changes the image (use `examples/demo/alternate.spec.json`).

## B. Preview video (1080 low bitrate)

- `render_video` used `spec.output.profile:"preview"` or default output (not final).
- `inspect_frame`: width 1920 × height 1080, 30 fps, frames/duration as expected, codec h264, file non-empty. Report the real bitrate.
- Extract a frame with `inspect_frame {atSec, out}` and look at it: first frame/cover, a mid-timeline frame, the end card; no blank/black gaps beyond configured transitions.
- Check warnings: missing tempo (120 BPM/4/4 fallback), missing audio (silent), absent sections/lyrics/copy.
- Show the user: artifact path, bytes, dimensions, frames, duration, codec, bitrate, warnings — and ask for acceptance.

## C. Gate before 4K — mandatory

- [ ] The user saw the still and the 1080 preview.
- [ ] The user explicitly accepted them.
- [ ] The user explicitly said yes to rendering 4K (if not, ask first: “预览已验收，可以渲 4K 成片吗？”).
- [ ] No silent resolution/bitrate downgrade was applied.

If any box is unchecked: **do not render 4K**.

## D. Final (4K high bitrate) — after the gate

- Spec has `output.profile:"final"` with preview encoding overrides cleared (`crf:null`, `resolution:null`, `fps:null`; `bitrate:null` → 48M hard-CBR or `"40M"`–`"60M"`; `codec:"h264"`), layout 1920×1080 @ 30 fps, `validate_spec` valid.
- `inspect_frame` / `metrics`: **3840×2160**, 30 fps; H.264 High / yuv420p; video bitrate **≥32 Mbps (ideal 40–60 Mbps)**; frames/duration match; AAC 320k if audio is muxed. Never accept 1920×1080 or a 1080 upscale as final.
- Measured bitrate is checked on the file with `inspect_frame` (`file.bitRate`, `file.pixelFormat`, `file.codecProfile`). If measured bitrate is below 32 Mbps, report it as unmet and adjust (e.g. `bitrate:"60M"`); do not quietly call it delivered. Reference measurements with this implementation: 48M target → ~43 Mbps; 40M target → ~36 Mbps. Targets below 40M are a validation error precisely because hard-CBR measures roughly 10% under target.
- Audio: if `output.audio` is set, verify audio stream/codec with `inspect_frame`; if no audio was configured, say “silent” and do not claim loudness was checked. Do not claim audio mux e2e or full 4K-film acceptance beyond what was actually run.

## Delivery line

Return the spec, every artifact (absolute path, bytes, dimensions/duration), metrics (profile, width×height, fps, frames, codec, bitRate), warnings, and any unmet items. Mention what was not verified. See `skills/midi-breakdown/SKILL.md` for the workflow and `docs/AI_USAGE.md` for commands.
