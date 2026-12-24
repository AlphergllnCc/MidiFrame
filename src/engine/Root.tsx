import { useMemo } from "react";
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from "remotion";
import type { FrameBlockOutput, ResolvedSpec, SongData } from "../spec/types.js";
import { blockActive, stageStyle } from "../spec/defaults.js";
import { clamp } from "./motion.js";
import { contentOrder, getTimeline, type Timeline } from "./timeline.js";
import { getBlock } from "./registry.js";
import { FontLoader } from "./FontLoader.js";
import "./blocks/index.js";

export interface RootProps {
  spec: ResolvedSpec;
  song?: SongData | null;
  [key: string]: unknown;
}

interface BlockSlotProps {
  spec: ResolvedSpec;
  song: SongData | null;
  blockId: string;
  timeSec: number;
  contentTimeSec: number;
  phase: "cover" | "content" | "end";
  timeline: Timeline;
}

function BlockSlot({ spec, song, blockId, timeSec, contentTimeSec, phase, timeline }: BlockSlotProps) {
  const Component = getBlock(blockId);
  if (!Component) return null;
  const cfg = spec.blocks?.[blockId];
  const blockProps = (cfg && cfg.props) || {};
  const blockStyle = (cfg && cfg.style) || {};
  const frameOutput: FrameBlockOutput = { texts: [], positions: [] };
  return (
    <Component
      spec={spec}
      song={song}
      blockId={blockId}
      theme={spec.theme}
      layout={spec.layout}
      renderOutput={spec.output}
      rules={spec.rules}
      motion={spec.motion}
      project={spec.project}
      blockProps={blockProps}
      blockStyle={blockStyle}
      timeSec={timeSec}
      contentTimeSec={contentTimeSec}
      phase={phase}
      frame={Math.round(timeSec * timeline.fps)}
      timeline={timeline}
      output={frameOutput}
    />
  );
}

function stage(spec: ResolvedSpec) {
  return { ...stageStyle(spec), position: "absolute" as const, inset: 0, width: spec.layout.width, height: spec.layout.height };
}

export const Breakdown: React.FC<RootProps> = ({ spec, song }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeSec = frame / fps;
  const tl = useMemo(() => getTimeline(spec, song ?? null), [spec, song]);
  const safeSong = song ?? null;

  let phase: "cover" | "content" | "end";
  if (tl.coverActive && timeSec < tl.coverFrames / fps) phase = "cover";
  else if (tl.endActive && timeSec >= tl.endStartSec - 1e-9) phase = "end";
  else phase = "content";

  const contentTime = clamp(timeSec - tl.coverFrames / fps, 0, tl.contentSeconds);

  return (
    <AbsoluteFill style={stage(spec)}>
      <FontLoader fonts={spec.theme.fonts} />
      {phase === "cover" && blockActive(spec, "cover") ? (
        <BlockSlot spec={spec} song={safeSong} blockId="cover" phase="cover" timeSec={timeSec} contentTimeSec={0} timeline={tl} />
      ) : null}
      {phase === "end" && blockActive(spec, "endCard") ? (
        <BlockSlot spec={spec} song={safeSong} blockId="endCard" phase="end" timeSec={timeSec} contentTimeSec={tl.contentSeconds} timeline={tl} />
      ) : null}
      {phase === "content"
        ? contentOrder(spec).map((id) => {
            if (!blockActive(spec, id) || !getBlock(id)) return null;
            return (
              <BlockSlot
                key={id}
                spec={spec}
                song={safeSong}
                blockId={id}
                phase="content"
                timeSec={timeSec}
                contentTimeSec={contentTime}
                timeline={tl}
              />
            );
          })
        : null}
      {blockActive(spec, "narration") && getBlock("narration") ? (
        <BlockSlot
          spec={spec}
          song={safeSong}
          blockId="narration"
          phase={phase}
          timeSec={timeSec}
          contentTimeSec={contentTime}
          timeline={tl}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export const CoverComposition: React.FC<RootProps> = ({ spec, song }) => {
  const tl = useMemo(() => getTimeline(spec, song ?? null), [spec, song]);
  return (
    <AbsoluteFill style={stage(spec)}>
      <FontLoader fonts={spec.theme.fonts} />
      {blockActive(spec, "cover") ? (
        <BlockSlot spec={spec} song={song ?? null} blockId="cover" phase="cover" timeSec={0} contentTimeSec={0} timeline={tl} />
      ) : null}
    </AbsoluteFill>
  );
};

function metadataFor(spec: ResolvedSpec, song: SongData | null | undefined) {
  const tl = getTimeline(spec, song ?? null);
  return {
    durationInFrames: tl.totalFrames,
    fps: tl.fps,
    width: spec.layout.width,
    height: spec.layout.height,
  };
}

export function RemotionRoot() {
  return (
    <>
      <Composition
        id="MidiBreakdown"
        component={Breakdown}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={1}
        defaultProps={{ spec: null as unknown as ResolvedSpec, song: null as SongData | null }}
        calculateMetadata={({ props }) => metadataFor(props.spec, props.song)}
      />
      <Composition
        id="MidiBreakdownCover"
        component={CoverComposition}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={1}
        defaultProps={{ spec: null as unknown as ResolvedSpec, song: null as SongData | null }}
        calculateMetadata={({ props }) => {
          const meta = metadataFor(props.spec, props.song);
          return { ...meta, durationInFrames: 1 };
        }}
      />
    </>
  );
}

export const REMOTION_COMPOSITIONS = ["MidiBreakdown", "MidiBreakdownCover"] as const;
