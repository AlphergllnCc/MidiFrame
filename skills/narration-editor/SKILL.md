---
name: narration-editor
description: Use when a MIDI breakdown needs narration cues — how a host agent reads the narration an editor typed in Spec Studio, validates it, renders a still that shows it, and never invents commentary.
---

# Narration cues (Studio → Spec → Agent render)

The Studio has a **「解说词」** tab that edits `spec.narration.cues` on the real
timeline. The JSON Spec is the single source of truth: a cue typed in Studio is
exported with 「导出 Spec JSON」 and the same spec drives `render_still` /
`render_video`. Do not re-key the text from a screenshot.

## Data contract

```json
{
  "narration": {
    "cues": [
      { "id": "cue-01", "startSec": 9.8, "endSec": 13.2, "text": "此刻铺底进来，像光换了一层。", "speaker": "讲解" }
    ]
  }
}
```

- `startSec` / `endSec` are **global seconds** on the finished film (0 = first
  frame, including the cover and end card). The Studio shows both global time and
  content time / current bar; `rules.playheadX` does not change the time base.
- One cue must have non-empty `text` and `startSec < endSec` within the film.
  Overlaps are allowed but reported as warnings; first matching cue wins.
- The built-in `narration` block renders the active cue. It is off until a cue
  covers the current time; with no active cue the film is pixel-identical to a
  spec without narration. Hide it with `blocks.narration.enabled: false` or a
  block style override; never delete cues just to hide them.
- Theme tokens used by default: `narrationBg`, `narrationText`,
  `narrationBorder`, `narrationSpeaker`, `narrationAccent`, `fonts.narration`.
  Visual overrides live in `blocks.narration.props` / `.style`.

## Workflow

1. **The user or host editor types the narration** in Studio → 「解说词」:
   add at the playhead, edit text, drag bars/handles, nudge or snap to 0.1 s, then
   「导出 Spec JSON」 (or 「导出解说词 JSON」 for a cues-only file).
2. **Agent reads the exported spec.** Never invent narration the user did not give
   you. Do not add cues from MIDI knowledge; do not rewrite wording. You may only
   read the cues or make the micro-adjustments the user explicitly asked for
   (timing, a named typo). If a cue is empty or has no text, ask rather than fill it.
3. `validate_spec` → `resolve_spec` on the exported spec. Fix hard errors; report
   overlap warnings; don't silently drop cues.
4. `render_still` at a frame inside a cue (global `frame` ≈ `startSec × fps`,
   `fps` from `layout.fps`) → `inspect_frame` → confirm the cue text is visible
   and not clipped. Pass the whole spec; the narration is read from it.
5. `render_video (spec.output.profile="preview")` (1080 low bitrate; default). Inspect frames
   across cue boundaries and in gaps. Get user / host acceptance.
6. Only after acceptance: `render_video (spec.output.profile="final")` (3840×2160, ≥32 Mbps,
   target 48 Mbps). Deliver artifacts, metrics and warnings; list every cue that
   was not rendered or that still overlaps unconfirmed.

## Things that go wrong

- A cue at 5 s does **not** mean "5 s into the music": it means 5 s from the
  first film frame. Convert with `contentStartSec = coverSeconds` from the
  timeline before quoting content-bar positions.
- Cues in a spec without the narration block enabled exist in JSON but do not
  appear on screen. Check `blocks.order` includes `"narration"` and
  `blocks.narration.enabled !== false`.
- A still at a frame outside every cue (or a gap) shows no narration — that is
  correct, not a missing overlay. Choose a frame inside `[startSec, endSec)`.
- Importing a cues-only JSON replaces the cue list only; it does not change
  theme, layout, or project copy.
