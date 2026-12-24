import type { CSSProperties } from "react";
import type {
  BlocksSpec,
  FontSpec,
  LayoutSpec,
  MotionSpec,
  NarrationSpec,
  OutputSpec,
  ProjectSpec,
  ResolvedBlock,
  ResolvedSpec,
  RulesSpec,
  SongData,
  ThemeSpec,
} from "./types.js";
import { SPEC_VERSION } from "../version.js";

/* ----------------------------------------------------------------------------
 * All default values and all visual style builders live here.
 * Components read from these styles and from theme tokens; they never hardcode
 * colours, copy, asset paths or screen coordinates.
 * ------------------------------------------------------------------------- */

export const DEFAULT_THEME: ThemeSpec = {
  colors: {
    bg: "#EEF0E3",
    surface: "#F9FAF3",
    ink: "#13251B",
    muted: "#5D6E60",
    hairline: "#C7D0BE",
    accent: "#B7D94A",
    accentDeep: "#7DA42B",
    accentInk: "#10231A",
    coverBg: "#0C2118",
    coverInk: "#F4F6EA",
    coverBody: "#D9E3D2",
    coverMuted: "#A9BBA9",
    coverLine: "rgba(244, 246, 234, 0.28)",
    coverAccent: "#D7F06B",
    endBg: "#0B1E15",
    endInk: "#F4F6EA",
    endBody: "#D5DFCF",
    endMuted: "#9FB2A0",
    endAccent: "#D7F06B",
    rollBg: "#0E241A",
    rollLane: "#133024",
    rollBorder: "#274535",
    rollLaneBorder: "#1F3B2D",
    rollText: "#EEF3E4",
    rollMuted: "#95AB9C",
    rollFaint: "#587364",
    rollGrid: "rgba(237, 243, 228, 0.10)",
    rollBeat: "rgba(237, 243, 228, 0.055)",
    rollBar: "rgba(237, 243, 228, 0.18)",
    rollAxis: "rgba(237, 243, 228, 0.16)",
    note: "#D8F27A",
    noteBass: "#7FD3C1",
    noteDrum: "#F2C36B",
    noteLabel: "#10231A",
    noteLabelOnDrum: "#2B1D06",
    playhead: "#F7F2D9",
    sectionPillBg: "#B7D94A",
    sectionPillInk: "#10231A",
    progressTrack: "#C9D2C2",
    progressFill: "#7DA42B",
    particles: "#D7F06B",
    frame: "#D7F06B",
    narrationText: "#F7F8EE",
    narrationBg: "rgba(7, 22, 15, 0.86)",
    narrationBorder: "rgba(247, 248, 238, 0.22)",
    narrationAccent: "#D7F06B",
    narrationSpeaker: "#D7F06B",
  },
  fonts: {
    display: '"Bahnschrift", "Segoe UI", Arial, sans-serif',
    body: '"Georgia", "Times New Roman", "Songti SC", SimSun, "Noto Serif CJK SC", serif',
    sans: '"Segoe UI", "Microsoft YaHei", "PingFang SC", Arial, sans-serif',
    mono: '"Cascadia Mono", Consolas, "Courier New", monospace',
    narration: '"Segoe UI", "Microsoft YaHei", "PingFang SC", Arial, sans-serif',
  },
  fontWeights: { regular: 400, medium: 500, semibold: 600, bold: 700, black: 800 },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  alpha: { faint: 0.08, low: 0.16, mid: 0.45, high: 0.72 },
  textures: {
    stage: "radial-gradient(120% 130% at 82% 0%, rgba(183, 217, 74, 0.10), rgba(238, 240, 227, 0) 58%), linear-gradient(135deg, #F1F3E7 0%, #E7ECDB 100%)",
    cover:
      "linear-gradient(90deg, rgba(5, 20, 13, 0.96) 0%, rgba(5, 20, 13, 0.9) 34%, rgba(5, 20, 13, 0.5) 68%, rgba(5, 20, 13, 0.12) 100%)",
    overlay:
      "repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.03) 0px, rgba(255, 255, 255, 0.03) 1px, transparent 1px, transparent 4px)",
    end: "radial-gradient(120% 150% at 50% 18%, #17382A 0%, #0B1D15 58%, #07130D 100%)",
    endScrim: "linear-gradient(180deg, rgba(7, 19, 13, 0.55) 0%, rgba(7, 19, 13, 0.9) 100%)",
  },
  radii: { panel: 26, card: 22, note: 5, pill: 999, frame: 20 },
  shadows: {
    panel: "0 26px 60px rgba(7, 22, 15, 0.16)",
    card: "0 20px 50px rgba(7, 22, 15, 0.10)",
  },
  tracks: {},
};

export const DEFAULT_LAYOUT: LayoutSpec = {
  width: 1920,
  height: 1080,
  fps: 30,
  margin: { top: 28, right: 28, bottom: 24, left: 28 },
  safeArea: { top: 48, right: 64, bottom: 40, left: 64 },
  columns: { left: 520, right: 1240, gap: 32 },
  rowHeight: { header: 84, footer: 40, laneGap: 12, laneMin: 96, transitionSec: 0.2 },
  gaps: { block: 14, inline: 10, lyricNext: 24 },
  page: {
    width: 1240,
    labelWidth: 160,
    paddingX: 18,
    paddingY: 16,
    noteHeight: 16,
    axisWidth: 44,
    cornerRadius: 26,
    barNumberHeight: 26,
  },
  cover: {
    align: "left",
    contentTop: 128,
    textWidth: 1080,
    bodyWidth: 690,
    titleSize: 150,
    titleGap: 18,
    titleTracking: -0.025,
    titleLineHeight: 0.94,
    kickerSize: 15,
    kickerGap: 20,
    kickerTracking: 0.2,
    artistSize: 22,
    artistGap: 16,
    artistTracking: 0.14,
    dotSize: 5,
    ruleGap: 18,
    metaGap: 18,
    metaSize: 13,
    metaTracking: 0.13,
    bodyGap: 28,
    bodySize: 22,
    bodyLineHeight: 1.68,
    paraGap: 14,
    quoteGap: 22,
    quoteSize: 25,
    quotePad: 18,
    accentBarWidth: 22,
    accentInsetTop: 36,
    accentInsetBottom: 34,
    accentFontSize: 11,
    accentTracking: 0.34,
    logoWidth: 118,
    logoInset: 12,
  },
  endCard: {
    titleSize: 112,
    titleGap: 18,
    titleTracking: -0.02,
    kickerSize: 14,
    kickerGap: 18,
    kickerTracking: 0.24,
    artistSize: 19,
    artistTracking: 0.14,
    bodySize: 20,
    bodyLineHeight: 1.62,
    bodyWidth: 760,
    paraGap: 14,
    footerSize: 13,
    footerTracking: 0.12,
    footerGap: 26,
    logoWidth: 86,
    logoGap: 18,
  },
};

export const DEFAULT_RULES: RulesSpec = {
  emptyTrackHideSec: 5,
  hideEmptyTracks: true,
  barsPerScreen: 3,
  labelStrategy: "sparse",
  noteNameMinGapPx: 36,
  noteNameMinDurSec: 0.16,
  playheadX: 380,
  playheadWidth: 2,
  lyricsLeadSec: 0.35,
};

export const DEFAULT_MOTION: MotionSpec = {
  coverSeconds: 3,
  endCardSeconds: 2.4,
  transitionSec: 0.25,
  pageTransitionSec: 0.32,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  particles: {
    enabled: true,
    count: 16,
    opacity: 0.5,
    seed: 7,
    speed: 0.35,
    sizeMin: 2,
    sizeMax: 5,
  },
};

export const DEFAULT_OUTPUT: OutputSpec = {
  profile: "preview",
  resolution: null,
  fps: null,
  codec: "h264",
  crf: null,
  bitrate: null,
  audio: null,
  includeAudio: true,
  stillAtSec: null,
  jpegQuality: 90,
};

export const DEFAULT_PROJECT: ProjectSpec = {
  id: "untitled",
  title: "Untitled",
  artist: "",
  album: "",
  copy: {
    brand: "MIDI BREAKDOWN",
    kicker: "",
    paragraphs: [],
    quote: "",
    endTitle: "",
    endParagraphs: [],
    footer: "",
    footerRight: "",
    instrumentalNote: "Instrumental",
    lyricsLabel: "LYRICS",
    nextLabel: "NEXT",
    emptyRoll: "No active tracks",
  },
};

export const DEFAULT_BLOCKS: BlocksSpec = {
  order: ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay", "narration"],
  cover: {
    enabled: true,
    props: {
      kicker: null,
      title: null,
      artist: null,
      album: null,
      meta: null,
      paragraphs: null,
      quote: null,
      background: {
        image: null,
        color: null,
        fit: "cover",
        position: "50% 50%",
        overlay: null,
        overlayOpacity: 1,
        opacity: 1,
      },
      logo: null,
      accentBar: { enabled: true, side: "right", text: null },
    },
    style: {},
  },
  header: {
    enabled: true,
    props: {
      brand: null,
      logo: null,
      showBrand: true,
      showSection: true,
      showTempo: true,
      showMeter: true,
      showBarCounter: true,
      showClock: true,
      showProgress: true,
      labels: { bpm: "BPM", bars: "BARS", section: "SECTION" },
    },
    style: {},
  },
  midiRoll: {
    enabled: true,
    props: {
      showBarNumbers: true,
      showBeatGrid: true,
      showPitchAxis: true,
      showTrackInfo: true,
      emptyText: null,
    },
    style: {},
  },
  lyrics: {
    enabled: true,
    props: {
      label: null,
      showNext: true,
      showTranslation: true,
      showLineProgress: true,
      emptyText: null,
    },
    style: {},
  },
  footer: {
    enabled: true,
    props: { left: null, right: null },
    style: {},
  },
  endCard: {
    enabled: true,
    props: {
      kicker: null,
      title: null,
      artist: null,
      album: null,
      paragraphs: null,
      footer: null,
      background: {
        image: null,
        color: null,
        fit: "cover",
        position: "50% 50%",
        overlay: null,
        overlayOpacity: 1,
        opacity: 1,
      },
      logo: null,
    },
    style: {},
  },
  overlay: {
    enabled: true,
    props: { opacity: 1, frame: false },
    style: {},
  },
  narration: {
    enabled: true,
    props: {
      position: "bottom",
      maxWidthPct: 74,
      bottomPct: 6,
      topPct: 6,
      align: "center",
      showSpeaker: true,
      fontSize: 32,
      lineHeight: 1.42,
      paddingX: 28,
      paddingY: 14,
      radius: 16,
      gap: 16,
    },
    style: {},
  },
};

/** Narration cues are optional; an empty list is the default and renders nothing. Times are GLOBAL seconds. */
export const DEFAULT_NARRATION: NarrationSpec = { cues: [] };

export function defaultSpec(): ResolvedSpec {
  return {
    schemaVersion: SPEC_VERSION,
    project: structuredClone(DEFAULT_PROJECT),
    theme: structuredClone(DEFAULT_THEME),
    layout: structuredClone(DEFAULT_LAYOUT),
    blocks: structuredClone(DEFAULT_BLOCKS),
    rules: structuredClone(DEFAULT_RULES),
    motion: structuredClone(DEFAULT_MOTION),
    output: structuredClone(DEFAULT_OUTPUT),
    narration: structuredClone(DEFAULT_NARRATION),
    effects: {},
    audio: null,
    song: null,
  };
}

/** Root stage style shared by cover, video content and end card. Every value comes from the spec. */
export function stageStyle(spec: ResolvedSpec): CSSProperties {
  const th = spec.theme;
  const l = spec.layout;
  return {
    position: "relative",
    width: l.width,
    height: l.height,
    backgroundColor: th.colors.bg,
    backgroundImage: th.textures.stage ?? "none",
    backgroundSize: "cover",
    backgroundPosition: "center",
    color: th.colors.ink,
    fontFamily: fontFamily(th, "sans"),
    overflow: "hidden",
  };
}

/* ----------------------------- token helpers ----------------------------- */

export function fontFamily(theme: ThemeSpec, key: string): string {
  const f = theme.fonts?.[key] as string | FontSpec | undefined;
  if (!f) return "sans-serif";
  if (typeof f === "string") return f;
  const family = f.family || "sans-serif";
  if (family.includes(",") || family.startsWith('"') || family.startsWith("'")) return family;
  return `"${family}", sans-serif`;
}

export function fontTokens(theme: ThemeSpec): FontSpec[] {
  const out: FontSpec[] = [];
  for (const value of Object.values(theme.fonts ?? {})) {
    if (value && typeof value === "object" && (value as FontSpec).src) out.push(value as FontSpec);
  }
  return out;
}

export function blockOf(spec: ResolvedSpec, name: string): ResolvedBlock | null {
  const b = spec.blocks?.[name];
  if (!b || typeof b !== "object") return null;
  return b as ResolvedBlock;
}

export function blockActive(spec: ResolvedSpec, name: string): boolean {
  const b = blockOf(spec, name);
  return Boolean(b && b.enabled !== false && Array.isArray(spec.blocks?.order) && spec.blocks.order.includes(name));
}

export function copyOf(spec: ResolvedSpec): Record<string, any> {
  return spec.project?.copy ?? {};
}

export function fontColor(theme: ThemeSpec, key: string, fallbackKey = "ink"): string {
  return theme.colors[key] ?? theme.colors[fallbackKey] ?? "#000000";
}

function alignValue(align: string): CSSProperties["alignItems"] {
  return align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start";
}

function textAlignValue(align: string): CSSProperties["textAlign"] {
  return align === "right" ? "right" : align === "center" ? "center" : "left";
}

/* ----------------------------- cover styles ----------------------------- */

export function coverPanelLeft(spec: ResolvedSpec): number {
  const c = spec.layout.cover;
  const safe = spec.layout.safeArea;
  if (c.align === "right") return spec.layout.width - safe.right - c.textWidth;
  if (c.align === "center") return (spec.layout.width - c.textWidth) / 2;
  return safe.left;
}

export function coverBackgroundStyle(spec: ResolvedSpec): CSSProperties {
  const th = spec.theme;
  const c = spec.layout.cover;
  const bg = blockOf(spec, "cover")?.props?.background ?? {};
  return {
    position: "absolute",
    inset: 0,
    backgroundColor: bg.color ?? th.colors.coverBg,
    fontFamily: fontFamily(th, "sans"),
    color: th.colors.coverInk,
    overflow: "hidden",
  };
}

export function coverStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const c = spec.layout.cover;
  const safe = spec.layout.safeArea;
  const props = blockOf(spec, "cover")?.props ?? {};
  const bg = props.background ?? {};
  const align = c.align ?? "left";
  const panelLeft = coverPanelLeft(spec);
  const overlay = bg.overlay === undefined || bg.overlay === null ? th.textures.cover : bg.overlay;
  const logo = props.logo;
  const logoPos: CSSProperties = { position: "absolute" };
  if (logo) {
    if (logo.position === "top-left") {
      logoPos.left = safe.left + c.logoInset;
      logoPos.top = safe.top + c.logoInset;
    } else if (logo.position === "bottom-left") {
      logoPos.left = safe.left + c.logoInset;
      logoPos.bottom = safe.bottom + c.logoInset;
    } else if (logo.position === "bottom-right") {
      logoPos.right = safe.right + c.logoInset;
      logoPos.bottom = safe.bottom + c.logoInset;
    } else {
      logoPos.right = safe.right + c.logoInset;
      logoPos.top = safe.top + c.logoInset;
    }
  }
  return {
    root: coverBackgroundStyle(spec),
    bgImage: {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: (bg.fit ?? "cover") as CSSProperties["objectFit"],
      objectPosition: bg.position ?? "50% 50%",
      opacity: bg.opacity ?? 1,
    },
    scrim: {
      position: "absolute",
      inset: 0,
      backgroundImage: overlay,
      backgroundSize: "cover",
      backgroundPosition: "center",
      opacity: bg.overlayOpacity ?? 1,
    },
    content: {
      position: "absolute",
      top: c.contentTop,
      left: panelLeft,
      width: c.textWidth,
      display: "flex",
      flexDirection: "column",
      alignItems: alignValue(align),
      textAlign: textAlignValue(align),
      zIndex: 2,
    },
    kicker: {
      margin: 0,
      marginBottom: c.kickerGap,
      fontFamily: fontFamily(th, "mono"),
      fontSize: c.kickerSize,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: `${c.kickerTracking}em`,
      textTransform: "uppercase",
      color: th.colors.coverAccent,
      lineHeight: 1.4,
    },
    title: {
      margin: 0,
      marginBottom: c.titleGap,
      maxWidth: c.textWidth,
      fontFamily: fontFamily(th, "display"),
      fontSize: c.titleSize,
      fontWeight: th.fontWeights.bold,
      lineHeight: c.titleLineHeight,
      letterSpacing: `${c.titleTracking}em`,
      color: th.colors.coverInk,
      whiteSpace: "pre-wrap",
    },
    artistRow: {
      display: "flex",
      alignItems: "center",
      justifyContent: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start",
      gap: c.artistGap,
      marginBottom: c.artistGap,
      fontFamily: fontFamily(th, "sans"),
      fontSize: c.artistSize,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: `${c.artistTracking}em`,
      textTransform: "uppercase",
      color: th.colors.coverInk,
      lineHeight: 1.3,
    },
    artist: { color: th.colors.coverInk },
    album: { color: th.colors.coverMuted, fontWeight: th.fontWeights.medium },
    dot: {
      width: c.dotSize,
      height: c.dotSize,
      borderRadius: "50%",
      backgroundColor: th.colors.coverAccent,
      flex: "0 0 auto",
    },
    hairline: {
      width: "100%",
      height: 1,
      backgroundColor: th.colors.coverLine,
      marginBottom: c.metaGap,
    },
    meta: {
      margin: 0,
      marginBottom: c.bodyGap,
      fontFamily: fontFamily(th, "mono"),
      fontSize: c.metaSize,
      letterSpacing: `${c.metaTracking}em`,
      textTransform: "uppercase",
      color: th.colors.coverMuted,
      lineHeight: 1.5,
    },
    paragraphs: {
      display: "flex",
      flexDirection: "column",
      alignItems: alignValue(align),
      gap: c.paraGap,
      width: c.bodyWidth,
      marginBottom: props.quote ? c.quoteGap : 0,
    },
    paragraph: {
      margin: 0,
      fontFamily: fontFamily(th, "body"),
      fontSize: c.bodySize,
      lineHeight: c.bodyLineHeight,
      color: th.colors.coverBody,
      textAlign: textAlignValue(align),
      whiteSpace: "pre-wrap",
    },
    quote: {
      margin: 0,
      maxWidth: c.bodyWidth,
      fontFamily: fontFamily(th, "body"),
      fontStyle: "italic",
      fontWeight: th.fontWeights.semibold,
      fontSize: c.quoteSize,
      lineHeight: 1.36,
      color: th.colors.coverAccent,
      borderLeft: align === "right" ? "none" : `3px solid ${th.colors.coverAccent}`,
      borderRight: align === "right" ? `3px solid ${th.colors.coverAccent}` : "none",
      paddingLeft: align === "right" ? 0 : c.quotePad,
      paddingRight: align === "right" ? c.quotePad : 0,
      textAlign: textAlignValue(align),
    },
    accentBar: {
      position: "absolute",
      top: 0,
      bottom: 0,
      [props.accentBar?.side === "left" ? "left" : "right"]: 0,
      width: c.accentBarWidth,
      backgroundColor: th.colors.accent,
      zIndex: 3,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    accentText: {
      writingMode: "vertical-rl",
      transform: props.accentBar?.side === "left" ? "none" : "rotate(180deg)",
      fontFamily: fontFamily(th, "mono"),
      fontSize: c.accentFontSize,
      letterSpacing: `${c.accentTracking}em`,
      textTransform: "uppercase",
      color: th.colors.accentInk,
      whiteSpace: "nowrap",
      paddingTop: c.accentInsetTop,
      paddingBottom: c.accentInsetBottom,
    },
    logo: {
      ...logoPos,
      width: logo?.width ?? c.logoWidth,
      height: "auto",
      opacity: logo?.opacity ?? 1,
      zIndex: 4,
    },
  };
}

/* ----------------------------- end card styles ----------------------------- */

export function endCardStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const e = spec.layout.endCard;
  const props = blockOf(spec, "endCard")?.props ?? {};
  const bg = props.background ?? {};
  return {
    root: {
      position: "absolute",
      inset: 0,
      overflow: "hidden",
      backgroundColor: bg.color ?? th.colors.endBg,
      backgroundImage: bg.image ? undefined : th.textures.end,
      backgroundSize: "cover",
      backgroundPosition: "center",
      fontFamily: fontFamily(th, "sans"),
      color: th.colors.endInk,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    },
    bgImage: {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: (bg.fit ?? "cover") as CSSProperties["objectFit"],
      objectPosition: bg.position ?? "50% 50%",
      opacity: bg.opacity ?? 1,
    },
    scrim: {
      position: "absolute",
      inset: 0,
      backgroundImage: bg.overlay ?? th.textures.endScrim,
      backgroundSize: "cover",
      opacity: bg.overlayOpacity ?? 1,
    },
    content: {
      position: "relative",
      zIndex: 2,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      textAlign: "center",
      width: spec.layout.safeArea ? spec.layout.width - spec.layout.safeArea.left - spec.layout.safeArea.right : "80%",
      paddingLeft: spec.layout.safeArea.left,
      paddingRight: spec.layout.safeArea.right,
    },
    logo: {
      width: props.logo?.width ?? e.logoWidth,
      height: "auto",
      opacity: props.logo?.opacity ?? 1,
      marginBottom: e.logoGap,
    },
    kicker: {
      margin: 0,
      marginBottom: e.kickerGap,
      fontFamily: fontFamily(th, "mono"),
      fontSize: e.kickerSize,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: `${e.kickerTracking}em`,
      textTransform: "uppercase",
      color: th.colors.endAccent,
      lineHeight: 1.4,
    },
    title: {
      margin: 0,
      marginBottom: e.titleGap,
      fontFamily: fontFamily(th, "display"),
      fontSize: e.titleSize,
      fontWeight: th.fontWeights.bold,
      lineHeight: e.titleLineHeight ?? 0.98,
      letterSpacing: `${e.titleTracking ?? -0.02}em`,
      color: th.colors.endInk,
    },
    artistRow: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: e.artistGap,
      marginBottom: e.titleGap,
      fontFamily: fontFamily(th, "sans"),
      fontSize: e.artistSize,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: `${e.artistTracking}em`,
      textTransform: "uppercase",
      color: th.colors.endInk,
      lineHeight: 1.3,
    },
    album: { color: th.colors.endMuted, fontWeight: th.fontWeights.medium },
    dot: {
      width: e.artistGap,
      height: e.artistGap,
      borderRadius: "50%",
      backgroundColor: th.colors.endAccent,
      transform: "scale(0.28)",
    },
    paragraphs: {
      display: "flex",
      flexDirection: "column",
      gap: e.paraGap,
      width: e.bodyWidth,
      maxWidth: "100%",
    },
    paragraph: {
      margin: 0,
      fontFamily: fontFamily(th, "body"),
      fontSize: e.bodySize,
      lineHeight: e.bodyLineHeight,
      color: th.colors.endBody,
      textAlign: "center",
    },
    footer: {
      margin: 0,
      marginTop: e.footerGap,
      fontFamily: fontFamily(th, "mono"),
      fontSize: e.footerSize,
      letterSpacing: `${e.footerTracking}em`,
      textTransform: "uppercase",
      color: th.colors.endMuted,
      lineHeight: 1.5,
    },
  };
}

/* ----------------------------- content geometry ----------------------------- */

export interface ContentGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
  rowTop: number;
  rowWidth: number;
  contentTop: number;
  contentHeight: number;
  contentLeft: number;
  contentWidth: number;
  rollLeft: number;
  rollWidth: number;
  footerTop: number;
  footerHeight: number;
  headerHeight: number;
  lyricsWidth: number;
  coverLeft: number;
}

export function contentGeometry(spec: ResolvedSpec): ContentGeometry {
  const l = spec.layout;
  const safe = l.safeArea;
  const width = l.width - safe.left - safe.right;
  const headerTop = safe.top;
  const headerHeight = l.rowHeight.header;
  const footerHeight = l.rowHeight.footer;
  const footerTop = l.height - safe.bottom - footerHeight;
  const contentTop = headerTop + headerHeight + l.gaps.block;
  const contentHeight = footerTop - l.gaps.block - contentTop;
  const contentLeft = safe.left;
  const contentWidth = width;
  const rollLeft = safe.left + l.columns.left + l.columns.gap;
  const rollWidth = l.page.width;
  return {
    left: safe.left,
    top: safe.top,
    width,
    height: l.height - safe.top - safe.bottom,
    rowTop: headerTop,
    rowWidth: width,
    contentTop,
    contentHeight,
    contentLeft,
    contentWidth,
    rollLeft,
    rollWidth,
    footerTop,
    footerHeight,
    headerHeight,
    lyricsWidth: l.columns.left,
    coverLeft: coverPanelLeft(spec),
  };
}

export { alignValue, textAlignValue };

/* ----------------------------- header styles ----------------------------- */

export function headerStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const g = contentGeometry(spec);
  const h = spec.layout.rowHeight.header;
  const p = spec.layout.page;
  const gap = spec.layout.gaps.inline;
  return {
    root: {
      position: "absolute",
      left: g.left,
      top: g.top,
      width: g.width,
      height: h,
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
    },
    row: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: gap * 2,
      width: "100%",
      height: "100%",
    },
    leftGroup: { display: "flex", alignItems: "center", gap: gap * 1.2, minWidth: 0 },
    brandWrap: { display: "flex", alignItems: "center", gap: gap, minWidth: 0 },
    logo: { height: 30, width: "auto", display: "block", flex: "0 0 auto" },
    dot: { width: gap, height: gap, borderRadius: 2, backgroundColor: th.colors.accent, flex: "0 0 auto" },
    brand: {
      margin: 0,
      fontFamily: fontFamily(th, "mono"),
      fontSize: 14,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: "0.18em",
      textTransform: "uppercase",
      color: th.colors.ink,
      whiteSpace: "nowrap",
      lineHeight: 1.3,
    },
    sectionPill: {
      display: "flex",
      alignItems: "center",
      gap: gap,
      padding: "7px 18px",
      borderRadius: th.radii.pill,
      backgroundColor: th.colors.sectionPillBg,
      color: th.colors.sectionPillInk,
      fontFamily: fontFamily(th, "sans"),
      fontSize: 14,
      fontWeight: th.fontWeights.bold,
      letterSpacing: "0.08em",
      textTransform: "uppercase",
      whiteSpace: "nowrap",
      lineHeight: 1.25,
    },
    sectionDot: { width: 6, height: 6, borderRadius: "50%", backgroundColor: th.colors.sectionPillInk, flex: "0 0 auto" },
    stats: { display: "flex", alignItems: "center", gap: 18, flex: "0 0 auto" },
    stat: {
      display: "flex",
      alignItems: "baseline",
      gap: 6,
      fontFamily: fontFamily(th, "mono"),
      fontSize: 13,
      letterSpacing: "0.06em",
      color: th.colors.muted,
      whiteSpace: "nowrap",
      lineHeight: 1.2,
    },
    statValue: { color: th.colors.ink, fontWeight: th.fontWeights.semibold, fontSize: 15 },
    statLabel: { fontSize: 10, letterSpacing: "0.16em", textTransform: "uppercase", color: th.colors.muted },
    sep: { width: 1, height: 14, backgroundColor: th.colors.hairline, flex: "0 0 auto" },
    progressTrack: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: 2,
      backgroundColor: th.colors.progressTrack,
      borderRadius: 1,
      overflow: "hidden",
    },
    progressFill: { height: "100%", backgroundColor: th.colors.progressFill, borderRadius: 1 },
    _page: { barNumberHeight: p.barNumberHeight } as CSSProperties,
  };
}

/* ----------------------------- footer styles ----------------------------- */

export function footerStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const g = contentGeometry(spec);
  return {
    root: {
      position: "absolute",
      left: g.left,
      top: g.footerTop,
      width: g.width,
      height: g.footerHeight,
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spec.layout.gaps.inline * 2,
      borderTop: `1px solid ${th.colors.hairline}`,
      fontFamily: fontFamily(th, "mono"),
      fontSize: 11,
      letterSpacing: "0.12em",
      textTransform: "uppercase",
      color: th.colors.muted,
      lineHeight: 1.4,
    },
    left: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "62%" },
    right: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "right", maxWidth: "38%" },
  };
}

/* ----------------------------- lyrics styles ----------------------------- */

export function lyricsStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const g = contentGeometry(spec);
  return {
    root: {
      position: "absolute",
      left: g.contentLeft,
      top: g.contentTop,
      width: g.lyricsWidth,
      height: g.contentHeight,
      display: "flex",
      flexDirection: "column",
      boxSizing: "border-box",
    },
    labelRow: { display: "flex", alignItems: "center", gap: spec.layout.gaps.inline, marginBottom: spec.layout.gaps.block * 1.2 },
    labelBar: { width: 22, height: 2, backgroundColor: th.colors.accentDeep, borderRadius: 1 },
    label: {
      margin: 0,
      fontFamily: fontFamily(th, "mono"),
      fontSize: 11,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: "0.22em",
      textTransform: "uppercase",
      color: th.colors.accentDeep,
      lineHeight: 1.3,
    },
    card: {
      position: "relative",
      flex: "1 1 auto",
      minHeight: 0,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      backgroundColor: th.colors.surface,
      border: `1px solid ${th.colors.hairline}`,
      borderRadius: th.radii.card,
      boxShadow: th.shadows.card,
      padding: "34px 30px 28px",
      overflow: "hidden",
      boxSizing: "border-box",
    },
    lineIndex: {
      fontFamily: fontFamily(th, "mono"),
      fontSize: 11,
      letterSpacing: "0.2em",
      color: th.colors.muted,
      marginBottom: 16,
    },
    currentWrap: { display: "flex", flexDirection: "column", gap: 14, flex: "1 1 auto", justifyContent: "center" },
    current: {
      margin: 0,
      fontFamily: fontFamily(th, "body"),
      fontSize: 40,
      lineHeight: 1.42,
      fontWeight: th.fontWeights.semibold,
      color: th.colors.ink,
      whiteSpace: "pre-wrap",
    },
    translation: {
      margin: 0,
      fontFamily: fontFamily(th, "sans"),
      fontSize: 19,
      lineHeight: 1.62,
      color: th.colors.muted,
      whiteSpace: "pre-wrap",
    },
    empty: {
      margin: 0,
      fontFamily: fontFamily(th, "body"),
      fontStyle: "italic",
      fontSize: 29,
      lineHeight: 1.55,
      color: th.colors.muted,
      whiteSpace: "pre-wrap",
    },
    bottom: { marginTop: spec.layout.gaps.lyricNext, display: "flex", flexDirection: "column", gap: 0 },
    divider: { width: "100%", height: 1, backgroundColor: th.colors.hairline, marginBottom: 20 },
    nextLabel: {
      margin: 0,
      marginBottom: 10,
      fontFamily: fontFamily(th, "mono"),
      fontSize: 10,
      letterSpacing: "0.22em",
      textTransform: "uppercase",
      color: th.colors.muted,
    },
    next: {
      margin: 0,
      fontFamily: fontFamily(th, "body"),
      fontSize: 22,
      lineHeight: 1.5,
      color: th.colors.ink,
      opacity: th.alpha.high,
      whiteSpace: "pre-wrap",
    },
    progressRow: { display: "flex", alignItems: "center", gap: 12, marginTop: 22 },
    progressTrack: { flex: "1 1 auto", height: 2, backgroundColor: th.colors.hairline, borderRadius: 1, overflow: "hidden" },
    progressFill: { height: "100%", backgroundColor: th.colors.accentDeep, borderRadius: 1 },
    counter: {
      fontFamily: fontFamily(th, "mono"),
      fontSize: 11,
      letterSpacing: "0.12em",
      color: th.colors.muted,
      whiteSpace: "nowrap",
    },
  };
}

/* ----------------------------- midi roll styles ----------------------------- */

export function rollStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const g = contentGeometry(spec);
  const p = spec.layout.page;
  const safeBottomPad = typeof p.notePadBottom === "number" ? p.notePadBottom : 14;
  return {
    root: {
      position: "absolute",
      left: g.rollLeft,
      top: g.contentTop,
      width: g.rollWidth,
      height: g.contentHeight,
    },
    viewport: {
      position: "relative",
      width: "100%",
      height: "100%",
      overflow: "hidden",
      borderRadius: th.radii.panel,
      boxShadow: th.shadows.panel,
      backgroundColor: th.colors.rollBg,
    },
    page: {
      position: "absolute",
      inset: 0,
      display: "flex",
      flexDirection: "column",
      gap: spec.layout.rowHeight.laneGap,
      padding: `${p.paddingY}px ${p.paddingX}px`,
      backgroundColor: th.colors.rollBg,
      borderRadius: th.radii.panel,
      overflow: "hidden",
      boxSizing: "border-box",
      border: `1px solid ${th.colors.rollBorder}`,
    },
    lanes: { flex: "1 1 auto", minHeight: 0, display: "flex", flexDirection: "column", gap: spec.layout.rowHeight.laneGap },
    lane: { position: "relative", display: "flex", alignItems: "stretch", minHeight: 0, boxSizing: "border-box" },
    label: {
      position: "relative",
      width: p.labelWidth,
      flex: `0 0 ${p.labelWidth}px`,
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      gap: 4,
      paddingLeft: 16,
      paddingRight: 14,
      boxSizing: "border-box",
      overflow: "hidden",
    },
    colorBar: { position: "absolute", left: 0, top: 4, bottom: 4, width: 3, borderRadius: 2 },
    trackName: {
      fontFamily: fontFamily(th, "sans"),
      fontSize: 20,
      fontWeight: th.fontWeights.semibold,
      letterSpacing: "0.01em",
      color: th.colors.rollText,
      lineHeight: 1.2,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    },
    instrument: {
      fontFamily: fontFamily(th, "mono"),
      fontSize: 10,
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      color: th.colors.rollMuted,
      lineHeight: 1.3,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    },
    range: {
      fontFamily: fontFamily(th, "mono"),
      fontSize: 11,
      letterSpacing: "0.06em",
      color: th.colors.rollFaint,
      lineHeight: 1.3,
      whiteSpace: "nowrap",
    },
    band: {
      position: "relative",
      flex: "1 1 auto",
      minWidth: 0,
      backgroundColor: th.colors.rollLane,
      border: `1px solid ${th.colors.rollLaneBorder}`,
      borderRadius: 12,
      overflow: "hidden",
      boxSizing: "border-box",
    },
    axis: {
      position: "absolute",
      left: 0,
      top: p.barNumberHeight,
      bottom: safeBottomPad,
      width: p.axisWidth,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      alignItems: "flex-end",
      paddingRight: 8,
      boxSizing: "border-box",
      borderRight: `1px solid ${th.colors.rollAxis}`,
      zIndex: 4,
      pointerEvents: "none",
    },
    axisLabel: {
      fontFamily: fontFamily(th, "mono"),
      fontSize: 10,
      letterSpacing: "0.03em",
      color: th.colors.rollMuted,
      lineHeight: 1,
      whiteSpace: "nowrap",
    },
    grid: { position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1 },
    barLine: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: th.colors.rollBar },
    beatLine: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: th.colors.rollBeat },
    pitchLine: { position: "absolute", height: 1, backgroundColor: th.colors.rollGrid },
    barNumber: {
      position: "absolute",
      top: 7,
      fontFamily: fontFamily(th, "mono"),
      fontSize: 10,
      letterSpacing: "0.14em",
      color: th.colors.rollMuted,
      whiteSpace: "nowrap",
      lineHeight: 1,
    },
    notes: { position: "absolute", inset: 0, zIndex: 3, pointerEvents: "none" },
    chordRow: { position: "relative", display: "flex", alignItems: "center", gap: 18, minWidth: 0, color: th.colors.rollText },
    chordLabel: { fontFamily: fontFamily(th, "sans"), color: th.colors.playhead, fontWeight: 700,
      fontSize: 22, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "72%" },
    chordTrack: { position: "relative", height: 3, flex: 1, backgroundColor: th.colors.rollGrid },
    chordPlayed: { height: "100%", backgroundColor: th.colors.playhead },
    particle: { position: "absolute", backgroundColor: th.colors.particles, zIndex: 4, pointerEvents: "none" },
    note: {
      position: "absolute",
      borderRadius: th.radii.note,
      display: "flex",
      alignItems: "center",
      overflow: "hidden",
      boxSizing: "border-box",
      minWidth: 4,
    },
    noteLabel: {
      fontFamily: fontFamily(th, "mono"),
      fontSize: 10,
      fontWeight: th.fontWeights.bold,
      lineHeight: 1,
      letterSpacing: "0.01em",
      whiteSpace: "nowrap",
      paddingLeft: 4,
      pointerEvents: "none",
    },
    playhead: {
      position: "absolute",
      top: 0,
      bottom: 0,
      backgroundColor: th.colors.playhead,
      zIndex: 5,
      borderRadius: 1,
      boxShadow: `0 0 14px ${th.colors.playhead}`,
    },
    empty: {
      position: "absolute",
      inset: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 48,
      textAlign: "center",
      fontFamily: fontFamily(th, "body"),
      fontStyle: "italic",
      fontSize: 28,
      lineHeight: 1.5,
      color: th.colors.rollMuted,
      zIndex: 2,
    },
  };
}

/* ----------------------------- overlay styles ----------------------------- */

export function overlayStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const m = spec.layout.margin;
  const props = blockOf(spec, "overlay")?.props ?? {};
  return {
    root: { position: "absolute", inset: 0, pointerEvents: "none", zIndex: 20 },
    texture: {
      position: "absolute",
      inset: 0,
      backgroundImage: th.textures.overlay,
      backgroundSize: "cover",
      opacity: props.opacity ?? 1,
    },
    frame: {
      position: "absolute",
      top: m.top,
      right: m.right,
      bottom: m.bottom,
      left: m.left,
      border: `1px solid ${th.colors.frame}`,
      borderRadius: th.radii.frame,
      opacity: th.alpha.high,
    },
  };
}

/* ---------------------------- narration styles ---------------------------- */

/**
 * Lower-third narration card. Every colour, font and geometry value is read from
 * theme tokens / layout safe areas / `blocks.narration.props`, so a spec can restyle
 * the overlay without touching code. `blocks.narration.style` is applied last by
 * NarrationBlock as a root inline-style override.
 */
export function narrationStyles(spec: ResolvedSpec): Record<string, CSSProperties> {
  const th = spec.theme;
  const l = spec.layout;
  const p = blockOf(spec, "narration")?.props ?? {};
  const num = (v: any, fallback: number, lo: number, hi: number): number => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const isTop = p.position === "top";
  const narrationFont = th.fonts.narration ?? th.fonts.sans;
  const narrationFamily = typeof narrationFont === "string" ? narrationFont : narrationFont?.family;
  const sansFamily = typeof th.fonts.sans === "string" ? th.fonts.sans : th.fonts.sans?.family;
  const offsetPct = num(isTop ? p.topPct : p.bottomPct, 6, 0, 45);
  const align = p.align === "left" ? "flex-start" : p.align === "right" ? "flex-end" : "center";
  return {
    root: {
      position: "absolute",
      left: 0,
      right: 0,
      [isTop ? "top" : "bottom"]: `${offsetPct}%`,
      display: "flex",
      justifyContent: align,
      paddingLeft: l.safeArea.left,
      paddingRight: l.safeArea.right,
      zIndex: 26,
      pointerEvents: "none",
      opacity: num(p.opacity, 1, 0, 1),
    },
    card: {
      position: "relative",
      display: "flex",
      flexDirection: "row",
      alignItems: "stretch",
      gap: num(p.gap, 16, 0, 80),
      maxWidth: `${num(p.maxWidthPct, 74, 20, 100)}%`,
      backgroundColor: String(p.bg ?? th.colors.narrationBg),
      border: `1px solid ${String(p.border ?? th.colors.narrationBorder)}`,
      borderRadius: num(p.radius, Number(th.radii.card) || 16, 0, 80),
      padding: `${num(p.paddingY, 14, 0, 80)}px ${num(p.paddingX, 28, 0, 120)}px`,
      boxShadow: th.shadows?.panel,
      color: String(p.color ?? th.colors.narrationText),
      fontFamily: narrationFamily ?? sansFamily,
      fontSize: num(p.fontSize, 32, 12, 120),
      lineHeight: num(p.lineHeight, 1.42, 1, 2.4),
    },
    accent: {
      flex: "0 0 auto",
      width: 4,
      borderRadius: 999,
      backgroundColor: String(p.accent ?? th.colors.narrationAccent),
    },
    content: {
      display: "flex",
      flexDirection: "column",
      gap: 4,
      minWidth: 0,
    },
    speaker: {
      fontFamily: sansFamily,
      fontWeight: Number(th.fontWeights.semibold ?? 600),
      fontSize: "0.62em",
      letterSpacing: "0.12em",
      textTransform: "uppercase",
      color: String(p.speakerColor ?? th.colors.narrationSpeaker),
    },
    text: {
      whiteSpace: "pre-wrap",
      fontWeight: Number(p.fontWeight ?? th.fontWeights.medium ?? 500),
    },
  };
}
