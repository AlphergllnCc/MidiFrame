export interface FontSpec {
  family: string;
  src?: string | null;
  weight?: number | string;
  style?: string;
  format?: string;
  display?: string;
}

export interface ThemeSpec {
  colors: Record<string, string>;
  fonts: Record<string, string | FontSpec>;
  fontWeights: Record<string, number | string>;
  spacing: Record<string, number | string>;
  alpha: Record<string, number>;
  textures: Record<string, string>;
  radii: Record<string, number | string>;
  shadows: Record<string, string>;
  tracks: Record<string, string>;
  [key: string]: unknown;
}

export interface ProjectSpec {
  id: string;
  title: string;
  artist: string;
  album?: string;
  meta?: string[];
  copy?: Record<string, any>;
  assetBaseDir?: string | null;
  [key: string]: any;
}

export interface LayoutSpec {
  width: number;
  height: number;
  fps: number;
  margin: { top: number; right: number; bottom: number; left: number; [k: string]: number };
  safeArea: { top: number; right: number; bottom: number; left: number; [k: string]: number };
  columns: { left: number; right: number; gap: number; [k: string]: number };
  rowHeight: { header: number; footer: number; laneGap: number; laneMin: number; transitionSec: number; [k: string]: number };
  gaps: { block: number; inline: number; lyricNext: number; [k: string]: number };
  page: {
    width: number;
    labelWidth: number;
    paddingX: number;
    paddingY: number;
    noteHeight: number;
    axisWidth: number;
    cornerRadius: number | string;
    barNumberHeight: number;
    [k: string]: number | string;
  };
  cover: Record<string, any>;
  endCard: Record<string, any>;
  [key: string]: any;
}

export interface RulesSpec {
  emptyTrackHideSec: number;
  /** Start opening a silent lane this long before its next note. */
  emptyTrackLeadSec?: number;
  hideEmptyTracks: boolean;
  barsPerScreen: number;
  labelStrategy: "sparse" | "top" | "all" | "none";
  noteNameMinGapPx: number;
  noteNameMinDurSec: number;
  playheadX: number;
  playheadWidth: number;
  lyricsLeadSec: number;
  [key: string]: any;
}

export interface MotionSpec {
  coverSeconds: number;
  endCardSeconds: number;
  transitionSec: number;
  pageTransitionSec: number;
  easing: string;
  particles: {
    enabled: boolean;
    count: number;
    opacity: number;
    seed: number;
    speed: number;
    sizeMin: number;
    sizeMax: number;
    [key: string]: any;
  };
  [key: string]: any;
}

export interface AudioAnchor {
  videoSec: number;
  audioSec: number;
}

export interface AudioOutSpec {
  path: string;
  offsetSec?: number;
  anchors?: AudioAnchor[];
  gainDb?: number;
  bitrate?: string;
  loop?: boolean;
  [key: string]: any;
}

export interface OutputSpec {
  /** Delivery profile: preview = 1920x1080 review render, final = true 3840x2160 high-bitrate delivery. */
  profile: "preview" | "final";
  resolution: string | { width: number; height: number } | null;
  fps: number | null;
  codec: "h264" | "h265" | "vp8" | "vp9" | "av1";
  crf: number | null;
  bitrate: string | null;
  audio: AudioOutSpec | null;
  includeAudio: boolean;
  stillAtSec: number | null;
  jpegQuality: number;
  [key: string]: any;
}

export interface ResolvedBlock {
  enabled: boolean;
  props: Record<string, any>;
  style: Record<string, any>;
  [key: string]: any;
}

export interface BlocksSpec {
  order: string[];
  [blockId: string]: any;
}

export interface TrackData {
  id: string;
  name: string;
  index: number;
  channel: number;
  isDrum: boolean;
  instrument?: string | null;
  noteCount?: number;
  [key: string]: any;
}

export interface NoteData {
  trackId: string;
  midi: number;
  time: number;
  duration: number;
  velocity: number;
  name?: string;
  [key: string]: any;
}

export interface BarData {
  index: number;
  startSec: number;
  endSec: number;
  beats: number;
  beatUnit: number;
  bpm: number;
  beatStartsSec?: number[];
  [key: string]: any;
}

export interface SectionData {
  label: string;
  startBar: number;
  endBar: number;
  startSec: number;
  endSec: number;
  source?: string;
  [key: string]: any;
}

export interface LyricLine {
  startSec: number;
  endSec?: number | null;
  text: string;
  translation?: string | null;
  [key: string]: any;
}

export interface SongData {
  schemaVersion?: string;
  durationSec: number;
  tracks: TrackData[];
  notes: NoteData[];
  bars: BarData[];
  sections?: SectionData[];
  lyrics?: LyricLine[];
  audio?: string | AudioOutSpec | null;
  meta?: Record<string, any>;
  tempo?: Record<string, any>;
  source?: Record<string, any>;
  [key: string]: any;
}

export interface ResolvedSpec {
  schemaVersion: string;
  project: ProjectSpec;
  theme: ThemeSpec;
  layout: LayoutSpec;
  blocks: BlocksSpec;
  /** Optional narration overlay. Cue times are GLOBAL seconds (0 = first frame, including cover/intro). */
  narration?: NarrationSpec;
  effects?: VideoEffects;
  rules: RulesSpec;
  motion: MotionSpec;
  output: OutputSpec;
  song?: SongData | null;
  audio?: string | AudioOutSpec | null;
  [key: string]: any;
}

/** One narration cue. startSec/endSec are GLOBAL seconds (0 = first frame of the composition, cover included). */
export interface NarrationCue {
  id?: string;
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
  focusTracks?: string[];
  [key: string]: any;
}

/** All intervals use global composition seconds, inclusive start and exclusive end. */
export interface ShotCue {
  startSec: number;
  endSec: number;
  trackIds?: string[];
  zoom?: number;
}

export interface ChordCue {
  startSec: number;
  endSec: number;
  label: string;
}

export interface VideoEffects {
  focus?: { trackIds?: string[]; followNarration?: boolean; dim?: number };
  unison?: { enabled?: boolean; minTracks?: number; windowSec?: number; matchPitch?: boolean };
  velocity?: { brightness?: boolean; particles?: boolean };
  shots?: ShotCue[];
  chords?: ChordCue[];
}

export interface NarrationSpec {
  cues: NarrationCue[];
  [key: string]: any;
}

export type SpecInput = Record<string, any>;

export interface FrameBlockOutput {
  texts: string[];
  positions: Array<{ x: number; y: number }>;
}

/** Props passed by the engine to every block component. */
export interface FrameBlockProps {
  spec: ResolvedSpec;
  song: SongData | null;
  blockId: string;
  theme: ThemeSpec;
  layout: LayoutSpec;
  renderOutput: OutputSpec;
  rules: RulesSpec;
  motion: MotionSpec;
  project: ProjectSpec;
  blockProps: Record<string, any>;
  blockStyle: Record<string, any>;
  timeSec: number;
  contentTimeSec: number;
  phase: "cover" | "content" | "end";
  frame: number;
  timeline: Record<string, any>;
  output: FrameBlockOutput;
}

export const TOOL_NAMES = [
  "describe_capabilities",
  "get_schema",
  "validate_spec",
  "resolve_spec",
  "parse_midi",
  "render_cover",
  "render_still",
  "render_video",
  "inspect_frame",
  "get_song_summary",
  "get_song_range",
  "patch_spec",
  "render_contact_sheet",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];
