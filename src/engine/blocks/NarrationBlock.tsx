import type { FrameBlockProps, NarrationCue, ResolvedSpec } from "../../spec/types.js";
import { blockOf, narrationStyles } from "../../spec/defaults.js";
import { style } from "./shared.js";

/**
 * Returns the narration cue active at a GLOBAL time (seconds, 0 = first frame).
 * When cues overlap, the first matching cue wins; callers may warn about overlaps.
 * No cue is active => undefined (the block renders nothing by default).
 */
export function activeNarrationCue(spec: ResolvedSpec, timeSec: number): NarrationCue | undefined {
  const cues = Array.isArray(spec.narration?.cues) ? spec.narration!.cues : [];
  return cues.find((c) => {
    if (!c || typeof c !== "object") return false;
    const s = Number(c.startSec);
    const e = Number(c.endSec);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return false;
    const t = Math.max(0, timeSec);
    return t >= s - 1e-6 && t < e - 1e-6;
  });
}

/**
 * Built-in narration overlay. Renders the active cue from `spec.narration.cues`
 * (GLOBAL seconds, so cues follow the finished film incl. cover/end cards).
 * All colours / fonts / geometry come from theme tokens and the `narration` block props via
 * `narrationStyles(spec)`; `blocks.narration.style` overrides the root inline style.
 * Without an active cue nothing is rendered. Disable with `blocks.narration.enabled: false`
 * or `blocks.narration: null`.
 */
export const NarrationBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, blockProps: p = {}, blockStyle, timeSec, output } = props;
  const cue = activeNarrationCue(spec, timeSec);
  if (!cue) return null;
  const n = narrationStyles(spec);
  const propsOut = blockOf(spec, "narration")?.props ?? p;
  const speaker = typeof cue.speaker === "string" ? cue.speaker.trim() : "";
  if (typeof cue.text === "string" && cue.text.trim().length > 0) output?.texts.push(cue.text);
  return (
    <div
      data-block="narration"
      data-narration-cue={cue.id ?? "cue"}
      style={style({ ...n.root }, blockStyle)}
    >
      <div style={n.card}>
        <div style={n.accent} />
        <div style={n.content}>
          {speaker && propsOut.showSpeaker !== false ? <div style={n.speaker}>{speaker}</div> : null}
          <div style={n.text}>{cue.text}</div>
        </div>
      </div>
    </div>
  );
};
