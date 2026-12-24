/**
 * Fork-friendly brand constants for the Studio chrome only.
 * Change these (and the SVG files under studio/public/assets/) to make this
 * hand-off Studio your own; the renderer and the Spec formats do not depend on
 * any of these strings.
 */
export const STUDIO_BRAND = {
  owner: "Alpherg",
  suite: "MIDI BREAKDOWN",
  product: "Spec Studio",
  kicker: "MIDI BREAKDOWN · AI-FIRST RENDER KIT",
  tagline: "给 Agent 用的音乐拆解渲染台 · 人在这里看预览、打解说词",
  /** 16:9 horizontal logo, white for cobalt/deep surfaces */
  logoWhite: "/assets/alpherg-logo-white.svg",
  /** 16:9 horizontal logo, dark for paper surfaces */
  logoDark: "/assets/alpherg-logo-dark.svg",
  releaseUrl: "https://github.com/AlphergllnCc/MidiFrame/releases/latest",
  licenseUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  docs: {
    usage: "docs/AI_USAGE.md",
    spec: "docs/SPEC.md",
    tools: "docs/TOOLS.md",
    screenshots: "docs/",
  },
} as const;

export const STUDIO_SHORTCUTS = [
  { keys: "拖动时间轴", action: "逐帧定位；预览、解说词与属性面板实时联动" },
  { keys: "点击解说词轨道", action: "在当前播放头处新增一条 cue" },
  { keys: "改 token 文件", action: "studio/src/tokens.css 换整套界面配色" },
] as const;
