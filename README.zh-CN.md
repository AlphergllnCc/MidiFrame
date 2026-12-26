# midi-breakdown-kit

**简体中文** · [English](README.md)

![MidiFrame — 规范驱动的音乐可视化](docs/midiframe-hero.png)

**AI 优先、完全由规范（Spec）驱动的音乐拆解视频渲染工具包。**

只需给 AI Agent 一个 **MIDI 文件** 和一份 **JSON 配置（Spec）**，即可自动生成定制封面、静态预览帧以及完整的音乐拆解短视频。

> 本项目的主接口是给 AI Agent 用的：**MCP 工具 + JSON Schema + TypeScript API + 纯机器交互 CLI**，不提供写死的模板网站。另带一个**本地、单用户**的 **Spec Studio** 工作台，让人（或操作浏览器的 AI）用同一份 spec 实时预览并渲染；它只是同一引擎上的规格编辑器，不是在线模板站。
> 配色、字体、文案、封面图、布局、动效、渲染参数以及区块顺序全部由数据驱动。渲染器只提供默认值，不强加审美——所有内置视觉数值都是可替换的 `theme` / `layout` / `blocks.*.props` / `style` token。

[30 秒快速上手](#30-秒快速上手) · [MCP 配置](#mcp-server-配置) · [AI 调用指南](docs/AI_USAGE.md) · [Agent Skills](skills/README.md) · [Spec 规范文档](docs/SPEC.md) · [工具文档](docs/TOOLS.md)

## 下载 v0.3.1

- **[Windows Studio 便携包（ZIP）](https://github.com/AlphergllnCc/MidiFrame/releases/download/v0.3.1/midi-breakdown-kit-v0.3.1-studio-win64.zip)**：推荐普通 Windows 用户，包含预编译 Studio 与源码。
- [源码压缩包（ZIP）](https://github.com/AlphergllnCc/MidiFrame/releases/download/v0.3.1/midi-breakdown-kit-v0.3.1.zip)：适合开发者。
- [最新版本发布页](https://github.com/AlphergllnCc/MidiFrame/releases/latest)：查看后续版本及下载文件。

**Windows 快速启动：** 安装 [Node.js 20 或以上版本](https://nodejs.org/)，将 Windows 便携包解压到可写目录，双击 `start.bat`（或 `点我启动.bat`）。首次启动需要联网安装依赖，首次渲染会下载 Chrome Headless Shell。浏览器将打开 `http://127.0.0.1:4399/`（若端口占用则使用下一个可用端口）。仅解压不会运行程序。包内不含 Node、npm、Chrome、FFmpeg。

v0.3.1 采用 **CC BY-NC-SA 4.0 源码可用、非商业性、相同方式共享许可**；旧版 CC BY 4.0 已授予的权利不受影响，详见 [许可](#license)。

## v0.3.0 上手

**从源码运行**　在终端依次执行 `npm ci`、`npm run studio:build` 和 `npm run doctor`，通过后运行 `node dist/ui/server.js --open`。Windows 用户也可以在构建完成后双击 `start.bat`。音频导出需要另装 FFmpeg，视频信息检查需要 ffprobe。用 `npm run doctor -- --media` 检查两者。

**编辑与恢复**　导入 MIDI 和录音，在波形上对齐节拍，设置循环与校时锚点。将选定的轨道、素材和解说词保存到本地工程 ZIP，换电脑时导入工程。只想让 Agent 调整排版时可单独导出 Spec。详见[编辑器指南](docs/EDITOR.md)。

**长曲交接**　用 `parse_midi` 的 `out` 和 `summaryOnly` 保存曲谱。将 `songPath` 传给后续工具，按段读取音符。用 `patch_spec` 修改局部配置，通过 `render_contact_sheet` 核对多个时刻。审片的次序由使用者和宿主执行，CLI 和 MCP 不会代替人判断作品是否通过。

**画面编排**　可选的 `effects` 配置支持解说词联动、齐奏反馈、力度响应、轨道镜头和带时间戳的和弦。配置与时间基准见 [Spec 文档](docs/SPEC.md)。未提供的和弦与解说词保持空白。

## 给 Agent 用（30 秒）
- **只想一句话改当前作品？** 在 Studio 顶栏点「让 Agent 改当前作品」，填写一句要求，复制当前任务、下载设计 JSON；和原始 MIDI/录音一起交给 Agent。它返回的完整 Spec JSON 直接拖回工作台，先对比再应用，支持撤销。设置时间轴入点和出点，可单独导出 1080 选段，而非整曲。
- **[直接照抄的实测样例（CLI/MCP 共用 JSON 参数）](examples/agent-quickstart/README.md)**：换蓝橙配色与栏宽、产出静帧与一秒样片。档位写入 spec.output.profile，绝不是 render_video 顶层参数。

- **宿主 Agent 接入（推荐）**：把 [MCP 配置](#mcp-server-配置) 粘进 `mcpServers`（stdio，`node dist/mcp/server.js`，需 Node ≥ 20 且先 `npm install`）；或直接在 Studio 点顶栏 **「给 Agent 用 · AI 接入」**，一键复制 MCP 配置、CLI 命令与 Prompt。
- **把任务交给 Agent**：复制 [给 Agent 的 Prompt](docs/AI_USAGE.md#给-agent-用把接入方式交给宿主-agent)，或把 [Agent Skills](skills/README.md)（`midi-breakdown`、`spec-design`、`qa-checklist`、`narration-editor`）装进宿主的 skill 目录。只改 spec，不改组件；缺省数据不编造；交付 artifacts + metrics + warnings。
- **硬门禁（先预览，后 4K）**：`describe_capabilities → get_schema(spec) → parse_midi → validate_spec/resolve_spec → render_cover（可选）→ render_still 1080 → inspect_frame → 用户确认静帧 → render_video (spec.output.profile=preview)（1080 低码率）→ inspect_frame / 抽帧 → 用户验收预览并明确点头 → 只有这时才 render_video (spec.output.profile=final)（3840×2160 高码率）→ 交付 artifacts + metrics + warnings`。**没有确认静帧 / 预览之前绝不渲 4K，也绝不静默降分辨率或降码率。** 详见下文「交付档位：preview 1080 与 final 4K（硬门禁）」与 [skills/midi-breakdown/SKILL.md](skills/midi-breakdown/SKILL.md)。
- **不接 MCP 也能跑**：`node dist/cli/index.js describe_capabilities`（stdout 只有一行 JSON），或 TypeScript API `dist/api.js`；接入后 3 步自检见 [AI_USAGE.md](docs/AI_USAGE.md#给-agent-用把接入方式交给宿主-agent)。
- **解说词在 Studio 里写完再交给 Agent**：用户在 Studio 的 **「解说词」** 标签页对着成片时间轴写 cue → 导出 Spec JSON（`spec.narration.cues`，**全局秒**）→ Agent 校验/解析同一份 spec，在某个 cue 内的帧 `render_still` 确认文字出现 → `render_video (spec.output.profile="preview")` → 验收后才 `profile="final"`。**严禁编造或改写用户解说词。** 见 [skills/narration-editor/SKILL.md](skills/narration-editor/SKILL.md) 与 [docs/SPEC.md#narration-added-in-v02](docs/SPEC.md#narration-added-in-v02)。

面板截图：[docs/ui-spec-studio-agent.png](docs/ui-spec-studio-agent.png)（MCP 配置、CLI 命令、Prompt、硬门禁工作流与 3 步自检都在里面，可一键复制）。

---

## 核心特性一览

| 模块 | 说明 |
| --- | --- |
| **MCP Server** | 基于官方 `@modelcontextprotocol/sdk` 的 stdio 服务（`dist/mcp/server.js`），提供 13 个带输入/输出 JSON Schema 的工具，无需 HTTP 服务或端口。 |
| **JSON Schema** | 内置 `spec`、`tool-input`、`tool-output` 三套 Schema（draft 2020-12），使用 Ajv 校验，可通过 `get_schema` 直接读取。 |
| **TypeScript API** | 导出 `dispatchTool`、`resolveSpec`、`parseMidi`、渲染函数、`registerBlock` 及完整类型定义（`dist/api.d.ts`）。 |
| **CLI（机器通信）** | 仅用于自动化调用：**stdout 永远只输出一行 JSON**，日志与报错走 stderr，退出码为 `0`/`1`。 |
| **渲染引擎** | 基于 **Remotion 4**（`bundle` → `selectComposition` → `renderStill` / `renderMedia`），可选 `ffmpeg` 混流音频、`ffprobe` 读取媒体信息。 |
| **内置区块（Blocks）** | `cover`、`header`、`midiRoll`、`lyrics`、`footer`、`endCard`、`overlay`、`narration`；支持 `registerBlock(name, component)` 扩展自定义区块。 |
| **自带 Demo** | 包含 8 小节原创合成 MIDI、默认深绿配色方案，以及一套完全不同的暖纸衬线配色方案，不含任何第三方歌曲、音频、图片或歌词。 |
| **Spec Studio** | 本地单用户工作台（`npm run studio`），白底瑞士国际主义视觉（白色外壳、发丝边、黑色正文、Helvetica 系统字体；只有预览舞台保留深色）：拖入 MIDI → `@remotion/player` 实时预览 → schema 驱动表单编辑主题、布局/规则与区块 props → **解说词编辑器（成片时间轴）** → 导出 spec → Agent 交接面板 → 渲染封面/静帧、预览 1080 与带确认门禁的 4K。截图：[docs/ui-spec-studio.png](docs/ui-spec-studio.png)、[解说词编辑器](docs/ui-narration-editor.png)、[Agent 面板](docs/ui-spec-studio-agent.png)。 |
| **Agent Skills** | `skills/` 提供带 YAML frontmatter 的宿主 Agent 技能：`midi-breakdown`（工作流、预览→4K 门禁、交付）、`spec-design`（配色/版式/区块/规则）、`qa-checklist`（静帧/预览/4K 验收清单）、`narration-editor`（用户解说词 cue、全局时间基准、禁止编造）。把 `skills/` 放进宿主的 skill 目录，或把某个 `SKILL.md` 贴进 system prompt；见 [skills/README.md](skills/README.md)。 |

---

## 给 AI Agent 的标准工作流

1. 调用 `describe_capabilities`：获取工具列表、区块名称、可配置 token 组与版本信息。
2. 调用 `get_schema name="spec"`：获取必须遵守的配置 Schema；调用具体工具前可先查 `get_schema name="input", tool="<tool>"`。
3. 调用 `parse_midi`：将 MIDI 解析为标准化的 `SongData`（`tracks`、`notes`、`bars`、`sections`、`lyrics`）。**不会虚构段落**，段落仅来源于 MIDI marker 或 `meta.json`。
4. 调用 `validate_spec` / `resolve_spec`：修复校验报错，查看与默认值深度合并后的最终生效配置。
5. 依次执行渲染与检查：`render_cover`（可选）→ `render_still`（1080）→ `inspect_frame` → **用户确认静帧** → `render_video`（`output.profile: "preview"`，1080 低码率）→ `inspect_frame` → **用户验收预览并明确点头** → `render_video`（`output.profile: "final"`，3840×2160、高码率）→ `inspect_frame`。不得未确认就渲 4K，不得静默降级。
6. **如需调整视觉风格，只改 JSON Spec**（`theme`、`layout`、`blocks.order`、`blocks.<id>.{enabled,props,style}`、`project.copy`、`rules`、`motion`、`output`），无需修改任何组件代码。

所有工具调用（无论成功或失败）都返回统一信封格式：

```json
{
  "ok": true,
  "code": "OK",
  "message": "可选的人类可读说明",
  "artifacts": [{ "path": "out/demo/cover.png", "kind": "png", "bytes": 1704714 }],
  "metrics": { "width": 1920, "height": 1080 },
  "warnings": [],
  "logs": []
}
```

先检查 `ok`；仅当 `ok === true` 时读取其它负载字段；失败时 `ok: false`，带稳定的 `code` 与 `message`。工具入参和返回值都由 JSON Schema（draft 2020-12）描述，MCP 中同时以文本和 `structuredContent` 返回。CLI 的 stdout 永远只有一行 JSON，日志与诊断走 stderr。

更多提示词、循环与示例见 [docs/AI_USAGE.md](docs/AI_USAGE.md)。

## 13 个 MCP 工具

| 工具 | 做什么 | 关键输入 → 输出 |
| --- | --- | --- |
| `describe_capabilities` | 版本、工具清单、内置区块、可配置 token 组、运行时信息 | 无入参 → 能力清单 |
| `get_schema` | 取内置 JSON Schema；默认 `spec`，也可取 `input` / `output` / `all`，用 `tool` 定位单个工具 | `name`、`tool` → schema + 自校验指标 |
| `validate_spec` | 按 spec JSON Schema 与业务规则校验 | `spec` 或 `specPath` → `valid`、`issues`、`warnings` |
| `resolve_spec` | 把 spec 深合并进默认值，返回生效版 spec | `spec` 或 `specPath` → 生效 spec + `warnings` |
| `parse_midi` | 用 `@tonejs/midi` 解析 MIDI，可附 `meta.json` 补充元信息、歌词、段落 | `midi`（路径或对象）/ `midiBase64` + `meta` → `SongData` |
| `render_cover` | 渲染封面 PNG | `spec` / `specPath` + `out` → PNG |
| `render_still` | 渲染正片静帧 PNG；默认取 `output.stillAtSec`，也可传 `atSec` / `frame` | `spec` / `specPath` + `song` 或 `songPath` + `out` → PNG |
| `render_video` | 渲染 MP4（H.264）；配置音频后经 ffmpeg 封装 AAC | `spec` / `specPath` + `song` 或 `songPath` + `out` → MP4 + ffprobe 事实 |
| `inspect_frame` | 查看图像或视频尺寸、时长与编码 | `path`，视频可用 `atSec` 和 `out` 抽帧 |
| `get_song_summary` | 查看轨道、小节与时长摘要 | `songPath` 或 `song` |
| `get_song_range` | 查询时间或小节范围内的音符 | `songPath` 加时间或小节与可选轨道 |
| `patch_spec` | 深合并并校验局部修改 | `specPath`、`patch` 和可选 `out` |
| `render_contact_sheet` | 将多个时刻拼成一张 PNG 供审片 | `specPath`、`songPath`、`timesSec`、`out` |

工具详情、参数与返回字段见 [docs/TOOLS.md](docs/TOOLS.md)；参数和返回值的权威定义在 `schemas/tool-input.schema.json` 与 `schemas/tool-output.schema.json`。

## 8 个内置区块

| 块 id | 职责 | 主要可定制项（`blocks.<id>.props` / `style`） |
| --- | --- | --- |
| `cover` | 封面 | `title`、`artist`、`album`、`meta`、`paragraphs`、`quote`、`background`（图片或纯色、裁切、位置、叠层）、`logo`、`accentBar` |
| `header` | 顶栏 | 品牌 / logo、段落标签、BPM、拍号、小节进度、时钟、进度条；各元素可用开关收起 |
| `midiRoll` | 音轨卷轴 | 每屏小节数（`rules.barsPerScreen`）、固定播放指针 `rules.playheadX`、音高轴、音名、轨道行高与过渡、空轨隐藏、网格与拍点 |
| `lyrics` | 歌词 / 乐评侧栏 | 当前句、译文、下一句、行进度；内容来自 `song.lyrics`（`meta.json` 时间戳） |
| `footer` | 页脚 | 左右文案 |
| `endCard` | 片尾卡 | 文案、段落、背景、logo，结构与封面共享 token 体系 |
| `overlay` | 叠加层 | 可选环境粒子、画框等；不参与布局占位 |
| `narration` | 解说词叠层，按成片全局秒定位 | `narration.cues`、说话人、样式和关联轨道 |

- 每个块都有 `enabled`、`props`、`style`；`blocks.order` 决定顺序，未列出的块会被跳过并得到校验 warning。
- 所有内置区块从 `theme` / `layout` / `blocks.*.props` / `style` 读视觉值；组件默认值只在 `src/spec/defaults.ts`。
- 代码级扩展：`registerBlock(name, component)` 注册自定义块，再把它加进 `blocks.order` 与 `blocks.<name>`。未知块 id 只有在当前进程注册过才会渲染，否则被忽略并产生校验 warning。详见 [docs/SPEC.md](docs/SPEC.md#extending)。

## Spec Studio（本地工作台）

![MidiFrame Spec Studio 白底瑞士三栏工作台](docs/ui-spec-studio-swiss.png)

Spec Studio 是跑在本机 `127.0.0.1` 上的**单用户**工作台（不上云、无账号、无遥测）。它复用与 MCP / CLI / API 相同的 spec、Remotion 合成和工具层——预览看到什么，正式渲染就是什么。

- **左栏 · 素材**：拖入 `.mid`（必需）、可选音频与可选 `meta.json`；切换三套预设（深绿 Deep Green、暖纸 Warm Paper、瑞士网格 Swiss Grid）；逐轨开关显示。
- **中栏 · 实时画布**：真实的 `@remotion/player` 预览渲染合成；支持播放/暂停、拖动时间轴、读取帧号/时间、在正片与封面间切换。改主题色或 `rules.playheadX` 等立即生效，无需重启服务。
- **右栏 · 参数面板**：schema 驱动表单，编辑**主题**（颜色、字体）、**布局与规则**、**区块**（`enabled`、props）与独立的 **解说词** 标签页；另有 JSON 模式编辑整份 spec（动效、输出、自定义 token）。顶部可校验 spec、导出当前 spec JSON，或复制给 AI / MCP 配置的交接提示。
- **解说词编辑器**：右栏第四个标签页，直接对着成片时间轴（封面 / 内容 / 片尾，显示全局时间 + 内容时间 + 当前小节）编辑 `spec.narration.cues`。「+ 添加解说词」从当前播放头开始；可改文本、拖动整条、拖左右把手改起止、点击跳转、`-1f / +1f` 或对齐到 0.1 秒、删除；重叠会提示。播放时当前 cue 高亮并实时显示在预览里；「导出解说词 JSON」只导出 cue，「导入解说词」支持 cue JSON 或整份 spec，主「导出 Spec JSON」始终包含 `narration`。截图：[docs/ui-narration-editor.png](docs/ui-narration-editor.png)。该 block 默认启用，无 cue 覆盖时画面与未加解说词完全一致。字段/校验与 AI 闭环见 [docs/SPEC.md#narration-added-in-v02](docs/SPEC.md#narration-added-in-v02) 与 [skills/narration-editor/SKILL.md](skills/narration-editor/SKILL.md)。
- **改成你自己的（白底瑞士设计系统）**：所有外壳颜色、字体栈、间距 token 都在 [`studio/src/tokens.css`](studio/src/tokens.css)——改 `--field`（场色）、`--paper`（面板白）、`--deep`/`--ink`（黑墨）、`--amber`（唯一克制的强调色）即可整套换肤；`studio/src/white.css` 是叠在结构样式 `swiss.css` 上的白底主题层。logo 路径、产品名、kicker、标语与快捷键在 [`studio/src/brand.ts`](studio/src/brand.ts)。白底外壳使用 **黑色版** Alpherg logo（`studio/public/assets/alpherg-logo-dark.svg`）；白版留给深色场。三套 preset 就是 `examples/demo/*.spec.json`，复制一份即可加自己的。结构上已拆出 [`NarrationPanel.tsx`](studio/src/NarrationPanel.tsx) 与 schema 表单 [`schema-form.tsx`](studio/src/schema-form.tsx)，token 表与外壳 [`App.tsx`](studio/src/App.tsx)；地图与「改 X 去哪」见 [studio/README.md](studio/README.md)。
- **Agent 交接**：顶栏显眼的 **「给 Agent 用 · AI 接入」** 按钮（以及左栏提示）打开交接面板：真实 MCP 配置 + 复制按钮、最短 CLI/API 命令、可直接粘贴给 Agent 的 Prompt、预览→4K 硬门禁工作流、3 步自检命令。截图：[docs/ui-spec-studio-agent.png](docs/ui-spec-studio-agent.png)。
- **动作**：校验、渲染封面 PNG、渲染静帧 PNG、**预览 1080**（默认；`profile: "preview"`，CRF 28）、**渲成片 4K**（`profile: "final"`，48 Mbps hard-CBR）——服务端串行执行。4K 按钮带确认提示，只应在预览验收通过后再点。`docs/ui-spec-studio.png` 是冒烟测试拍下的真实截图，`out/ui-smoke.json` 是机器可读报告。

```bash
npm run studio        # npm install → 构建 server + studio → 打开 http://127.0.0.1:4173/
npm run studio:build  # 只构建 dist/ui/server.js + dist/studio/
npm run ui:smoke      # Playwright 冒烟（25 项）：下载入口、三栏、拖动/播放、实时编辑、Agent 面板 + 工作流、解说词编辑 + 带 cue 的真实静帧、4K 确认门禁（mock 请求）、skills 文件、真实封面渲染
```

`MIDI_STUDIO_PORT=4173` 可换端口（`npm run studio` 默认 4173；Windows 启动器用 4399，被占用则顺延）；`MIDI_STUDIO_NO_OPEN=1` 阻止自动开浏览器。UI 冒烟需要 Remotion 首次渲染下载的 Chrome Headless Shell（或 `CHROME_PATH`）。**功能范围：** 表单覆盖主题、布局/规则与区块 props；动效、输出与任意自定义 token 用 JSON 标签页编辑。预览可同时试听浏览器支持的音频，使用波形定位、偏移、对齐锚点、吸附与 A/B 循环校时；草稿保存在当前浏览器，跨设备请导出工程 ZIP。见[编辑工作台指南](docs/EDITOR.md)。快速冒烟会真的点击**渲染静帧**（带解说词 cue 可见）与**渲染封面**（Remotion → PNG）；视频按钮则在冒烟里拦截 `/api/render`，断言确认门禁与请求里准确的 `profile`（确认后才 `final`，否则 `preview`）。编辑器冒烟覆盖内置 Demo 的编辑、保存与恢复流程。成片渲染由 `npm run demo` 实测（674 帧、22.47 秒、1080 预览）；4K 档位见下方历史实测样本。

**从 Windows 便携包（`midi-breakdown-kit-v0.3.1-studio-win64.zip`）启动：** 先装 Node.js ≥ 20，解压到可写目录（解压本身不会运行任何东西），双击根目录的 **`点我启动.bat`**（或兼容名 `start.bat`，内容相同）。首次启动会执行 `npm install --omit=dev --no-audit --no-fund`（只装运行时依赖，需要联网），随后启动预构建的 Studio，自动打开默认浏览器并访问 `http://127.0.0.1:4399/`（若端口被占用会自动顺延，以窗口打印的 URL 为准）。缺 Node/npm 时窗口会明确提示安装 Node ≥ 20 并 `pause`；安装依赖或服务异常时窗口也会停住保留报错。`点我先看.txt` 是一句话说明，`START-HERE.txt` 是详细速览。包内带完整源码与预构建 `dist/`，但**不含 `node_modules`、Node 运行时、Chrome、ffmpeg**；要跑 `npm run demo`、`npm run verify`、`npm run ui:smoke` 或从源码构建，请先执行完整 `npm install`。

## 30 秒快速上手

需要 **Node.js ≥ 20** 与 npm。`ffmpeg` / `ffprobe` 可选：用于音频封装与视频事实探测；没有 ffprobe 时回退为字节数 / 尺寸信息。

```bash
npm install
npm run demo               # 构建 + 解析随包 Demo MIDI + 封面 + 静帧 + 视频 + inspect（串行）
npm run demo:alternate     # 同一 MIDI 换主题 / 版式 → alternate.png、alternate-cover.png + 像素对比
npm run verify             # 可复算验收 → out/verify-report.json
npm test                   # node:test 测试（schema、合并、解析、CLI、MCP、inspect）
npm run studio             # 构建并启动 Spec Studio → http://127.0.0.1:4173/
npm run ui:smoke           # Studio 浏览器冒烟（需要已缓存 Chrome Headless Shell）
```

`npm run demo` 写出：

| 产物 | 内容 |
| --- | --- |
| `out/demo/cover.png` | 由 `examples/demo/spec.json` 渲染的 1920×1080 封面 |
| `out/demo/still.png` | 1920×1080 正片静帧（`output.stillAtSec`，5 条轨道、歌词、播放指针） |
| `out/demo/demo.mp4` | 1920×1080、30 fps、H.264、22.47 s / 674 帧、无声 |
| `out/demo/summary.json` | 解析、渲染与 inspect 的结果与指标 |

`npm run demo:alternate` 写出 `out/demo/alternate.png`、`out/demo/alternate-cover.png` 与 `out/demo/alternate-summary.json`。`npm run verify` 不重新渲染：它检查已构建的 demo、跑 CLI 与 MCP smoke、用 Ajv 验 schema、逐像素对比 PNG、扫描 `src/` 的禁用词与硬编码 hex 色值（只允许 `src/spec/defaults.ts` 出现默认色值），并扫描发布文本里的本机用户名 / 绝对路径，结果写入 `out/verify-report.json`。

首次渲染会下载 Remotion 的 Chrome Headless Shell（缓存到 `node_modules/.remotion`），需要联网一次。渲染按设计串行：**不要对同一输出目录并行跑多个渲染**。Windows 上 Remotion / ffmpeg 的临时文件放在 `<cwd>/out/tmp/` 并自动清理，避免系统 temp 的权限问题；`out/` 全部不入库。

## 交付档位：preview 1080 与 final 4K（硬门禁）

`output.profile` 有两个值。顺序是硬门禁而非建议：Prompt、Studio 按钮和 [skills](skills/midi-breakdown/SKILL.md) 都写着同一条规则——**先预览；只有静帧与预览都验收通过，且用户明确点头后才渲 4K。**

| | `preview`（默认） | `final` |
| --- | --- | --- |
| 用途 | 快速审片、静帧、低码率预览片 | 交付母版，仅在验收通过后 |
| 分辨率 / fps | 1920×1080 @ 30 fps（按 layout） | **3840×2160 @ 30 fps**（2× layout，Remotion `scale: 2` 真 4K） |
| 视频 | H.264，CRF 28，`yuv420p` | H.264 High，`yuv420p`，**hard-CBR**，目标 **48 Mbps**（默认） |
| 实测 | 1080 静帧；`npm run demo` 674 帧预览（无声） | **43.2 Mbps**（30 帧 / 1 秒样本）；4K 静帧 3840×2160 |
| 音频（可选） | `output.audio` + `includeAudio` 时 AAC 320k | 同上 |

final 刻意严格：`layout` 必须是 1920×1080 @ 30 fps、`crf` 必须为 `null`；`resolution` / `fps` 可省略或写 3840×2160 / 30；`bitrate` 是目标码率，必须在 **40M–60M**（默认 48M）。本构建里 hard-CBR x264 实测约为目标的 90%，所以默认 48M 落在 43.2 Mbps；校验会拒绝低于 40M 的目标，`inspect_frame` 报告实测码率。**实测低于 32 Mbps 就是不合格，不叫 4K 成片。**

```json
"output": { "profile": "final", "resolution": null, "fps": null, "crf": null, "bitrate": null, "codec": "h264" }
```

```bash
node dist/cli/index.js validate_spec --spec examples/demo/spec.json
node dist/cli/index.js render_still --spec <final.spec.json> --song examples/demo/song.json --out out/final/still.png
node dist/cli/index.js render_video --spec examples/demo/spec.json --song examples/demo/song.json --out out/review/preview.mp4     # preview（1080，CRF 28）
node dist/cli/index.js render_video --spec <final.spec.json> --song examples/demo/song.json --out out/final/film.mp4              # final（4K，48M hard-CBR）
node dist/cli/index.js render_video --spec <final.spec.json> --song examples/demo/song.json --out out/final/qa.mp4 --frame-range '[300,329]'   # 短段 QA
```

**验收实测证据：**

- v0.2.0 历史 final 静帧：`3840×2160`，2,084,696 字节；`inspect_frame` 报告真实 4K 尺寸。
- v0.3.0 final 视频，30 帧（1.0 秒，第 300–329 帧）：`3840×2160`、30 fps、H.264 High / `yuv420p`、**43.22 Mbps**、5,402,566 字节，通过完整解码。
- preview（demo 全片）：`1920×1080`、30 fps、H.264、674 帧、22.47 秒、无声；默认 `npm run demo` 不会渲 4K。
- v0.3.0 本地音频测试：1080p 的 1 秒偏移截段、3 秒分段锚点截段，视频与 AAC 音频同长且完整解码通过；私人录音不随包分发。未跑全长 4K 或带音频的完整影片。

## MCP server 配置

`npm run build` 后把任意 stdio MCP host 指向 `dist/mcp/server.js`。用你机器上的绝对路径填 `args`：

```json
{
  "mcpServers": {
    "midi-breakdown-kit": {
      "command": "node",
      "args": ["<path-to-kit>/dist/mcp/server.js"],
      "cwd": "<path-to-kit>"
    }
  }
}
```

MCP 使用官方 `@modelcontextprotocol/sdk`，stdio JSON-RPC，无 HTTP 服务、无端口。13 个工具都声明 `inputSchema` 与 `outputSchema`，错误以 `isError: true` + 信封文本返回。可直接 `npm run mcp`；`node scripts/mcp-smoke.mjs` 会走 `initialize` → `tools/list` → `tools/call` 并写入 `out/mcp-smoke.json`。

## CLI（机器通信）

```bash
node dist/cli/index.js describe_capabilities
node dist/cli/index.js get_schema --json '{"name":"spec"}'
node dist/cli/index.js validate_spec --spec examples/demo/spec.json
node dist/cli/index.js parse_midi --midi examples/demo/demo-music.mid --meta examples/demo/meta.json --out examples/demo/song.json
node dist/cli/index.js render_still --spec examples/demo/spec.json --song examples/demo/song.json --out out/demo/still.png
echo '{"name":"input","tool":"render_video"}' | node dist/cli/index.js get_schema -
```

stdout 永远是一行 JSON（出错也一样），stderr 是进度与诊断。输入可用 `--json '{...}'`、JSON 文件位置参数、`--input file.json` 或 `-` 读 stdin。便捷参数：`--spec`（spec 路径或内联 JSON）、`--song`（载入为 `song`）、`--at-sec`、`--frame`、`--out`；其他 kebab-case 参数映射为 camelCase 工具参数。`ok: true` 时退出码 `0`，否则 `1`。Windows PowerShell 下不要用 `>` 重定向 stdout（会写成 UTF-16）；用 Node `spawnSync` 捕获或另行转成 UTF-8。

## TypeScript API

包入口导出 `dispatchTool`、`resolveSpec`、`parseMidi`、渲染函数、`registerBlock` 与全部类型（`dist/api.d.ts`）。MCP、CLI 和 TS API 共用 `src/tools/index.ts` 的同一套实现。

```ts
import { dispatchTool, resolveSpec, parseMidi, registerBlock } from "midi-breakdown-kit";

const parsed = await dispatchTool("parse_midi", { midi: "examples/demo/demo-music.mid", meta: "examples/demo/meta.json" });
const rendered = await dispatchTool("render_still", {
  specPath: "examples/demo/spec.json",
  song: parsed.song,
  out: "out/demo/still.png",
});
if (!rendered.ok) throw new Error(`${rendered.code}: ${rendered.message}`);
```

自定义区块的组件签名示例：

```ts
import { registerBlock } from "midi-breakdown-kit";

registerBlock("myBadge", ({ blockProps, blockStyle, theme }) => (
  <div style={{ color: theme.colors.accent, ...blockStyle }}>{blockProps.text}</div>
));
```

## Spec 速览与可定制约定

```json
{
  "schemaVersion": "0.1",
  "project": {
    "id": "demo-eight-bars",
    "title": "八小节拆解",
    "artist": "Demo Synth Quartet",
    "copy": { "brand": "MIDI BREAKDOWN / DEMO 01", "lyricsLabel": "SCORE NOTES" }
  },
  "theme": {
    "colors": { "bg": "#E9F0E2", "ink": "#0E2117", "accent": "#C4E45A", "rollBg": "#081F15" },
    "fonts": { "display": "\"Bahnschrift\", \"Segoe UI\", Arial, sans-serif", "body": "\"Georgia\", \"Songti SC\", SimSun, serif" }
  },
  "layout": { "width": 1920, "height": 1080, "fps": 30, "columns": { "left": 520, "right": 1240 } },
  "blocks": {
    "order": ["cover", "header", "midiRoll", "lyrics", "footer", "endCard", "overlay", "narration"],
    "cover": {
      "enabled": true,
      "props": {
        "title": "八小节拆解",
        "background": { "image": "cover-bg.svg", "color": "#061C13", "fit": "cover" },
        "logo": { "src": "logo.svg", "position": "bottom-right", "width": 84 }
      },
      "style": {}
    }
  },
  "rules": { "barsPerScreen": 3, "emptyTrackHideSec": 5, "playheadX": 380 },
  "motion": { "transitionSec": 0.25, "particles": { "enabled": true } },
  "output": { "profile": "preview", "resolution": null, "fps": 30, "codec": "h264", "crf": null, "audio": null, "stillAtSec": 9.8 },
  "narration": { "cues": [{ "startSec": 9.8, "endSec": 13.2, "text": "…" }] }
}
```

上面只是速览；权威定义是 `schemas/spec.schema.json`，完整字段解释见 [docs/SPEC.md](docs/SPEC.md)，`resolve_spec` 可以看到深合并后的最终结果。

配置组一览：`project`（id / title / artist / album / copy）；`theme`（可任意扩展的 token map：`colors`、`fonts`、`textures`、`tracks` 以及自定义组）；`layout`（`width`、`height`、`fps`、`margin`、`safeArea`、`columns`、`rowHeight`、`gaps`、`page`、`cover`、`endCard`）；`blocks`（`order` + 每块 `enabled` / `props` / `style`）；`rules`（`emptyTrackHideSec`、`barsPerScreen`、`labelStrategy`、`noteNameMinGapPx`、`noteNameMinDurSec`、`playheadX` 等）；`motion`；`output`（`profile` 预览/成片、`resolution`、`fps`、`codec`、`crf`、`bitrate`、`audio`、`includeAudio`、`stillAtSec`）；`narration.cues`（解说词，全局秒）；可选的 `audio` 与内嵌 `song`。

可定制约定：

- **`null` = 禁用，`false` = 关闭。** 例：`"cover": null` 禁用封面块；`enabled: false`、`includeAudio: false` 关闭对应开关。
- **对象深合并，数组整体替换。** 对象覆盖默认值；`blocks.order`、`paragraphs`、`meta`、`rules.labelStrategy.priority` 这类数组按整组替换。
- **未知 token 允许并透传。** `theme` 里的自定义组、额外顶层键、额外块 id 都会保留，便于携带你自己的设计系统数据；未注册的未知块不会渲染，只会产生校验 warning。
- **`layout.width` / `layout.height` 是画布、块坐标与画幅的唯一来源。** 16:9、4:3、竖屏等都由 spec 决定，组件里不写死坐标或颜色。
- **`blocks.order` 控制顺序。** 未列出的块会被跳过（`enabled` 依然生效）；`blocks.<id>.style` 是 CSS-like 任意对象，最终以 inline style 叠加在块根节点上。

## Demo 说明

随包 Demo **100% 合成、原创**：现有的 `examples/demo/demo-music.mid` 含 8 小节 / 104 BPM / 4/4，五条 GM 轨道分别是 lead square、synth bass、electric piano、string pad 与 GM 鼓通道 9。不含任何真实歌曲、音频、专辑封面、第三方 logo 或借用歌词；文案都在 `examples/demo/spec.json` 与 `examples/demo/meta.json`。

- [examples/demo/spec.json](examples/demo/spec.json)：深绿 + 荧光青柠、左对齐封面、同心环封面图、每屏 3 小节。
- [examples/demo/alternate.spec.json](examples/demo/alternate.spec.json)：暖纸 + 陶土色、居中衬线封面、logo 左下、每屏 2 小节、页脚关闭、粒子关闭、无歌词译文。**同一套组件、同一份 MIDI，完全不同的观感。**
- [examples/demo/swiss.spec.json](examples/demo/swiss.spec.json)：Spec Studio 的第三套预设——纸白、墨黑、一点信号红、Arial 风格标题字、每屏 4 小节、无卡片阴影、`labelStrategy: top`。
- [examples/demo/logo.svg](examples/demo/logo.svg)、[examples/demo/logo-alt.svg](examples/demo/logo-alt.svg)、[examples/demo/cover-bg.svg](examples/demo/cover-bg.svg) 是原创 demo 素材，由 spec 引用，绝不在组件里写死。
- [examples/demo/logo-swiss.svg](examples/demo/logo-swiss.svg) 是瑞士预设的原创 logo。

`npm run verify` 不重新渲染：它检查已构建的 demo、跑 CLI 与 MCP smoke、用 Ajv 验 schema、逐像素对比 PNG、扫描 `src/` 的禁用词与硬编码 hex 色值（只允许 `src/spec/defaults.ts` 出现默认色值），并扫描发布文本里的本机用户名 / 绝对路径，结果写入 `out/verify-report.json`。

## 项目目录

```
midi-breakdown-kit/
├─ src/
│  ├─ spec/        spec 类型、全部默认值、深合并、Ajv 校验、块默认值
│  ├─ midi/        @tonejs/midi → SongData、GM 鼓 / 音色映射、音名
│  ├─ render/      Remotion bundle + renderStill/renderMedia、ffmpeg mux、ffprobe、inspect
│  ├─ engine/      Root composition、时间线、块注册表、内置区块
│  ├─ tools/       MCP / CLI / TS API / Spec Studio 共用的单一实现
│  ├─ mcp/         官方 SDK stdio server
│  ├─ cli/         机器传输层
│  ├─ ui/          本地 Spec Studio HTTP 服务（仅 127.0.0.1）
│  ├─ engine/blocks/  内置区块，含 NarrationBlock（token 驱动的解说词叠层）
│  ├─ test/        node:test 测试
│  └─ api.ts       公共 TypeScript 接口
├─ studio/         React + Vite + @remotion/player 的 Spec Studio 源码（白底瑞士视觉）
│  ├─ src/tokens.css   全部外壳颜色/字体/间距 token（换肤改这里）
│  ├─ src/brand.ts     logo 路径、产品名、kicker、文档链接、快捷键
│  ├─ src/NarrationPanel.tsx  解说词时间轴编辑器
│  ├─ src/schema-form.tsx     schema 驱动字段
│  ├─ src/App.tsx      外壳（顶栏 / 左栏 / 中栏 / 右栏切换）
│  ├─ src/swiss.css    结构布局与组件样式
│  ├─ src/white.css    白底瑞士主题层：白底外壳、黑墨、Helvetica、方角控件
│  └─ README.md        目录结构 + 改颜色/logo/文案/字段的说明
├─ schemas/        spec / tool-input / tool-output JSON Schema（draft 2020-12）
├─ examples/demo/  合成 MIDI、meta、song、三套 spec、原创 SVG 素材
├─ scripts/        generate-demo、demo、alternate、verify、mcp-smoke、ui-smoke、build-portable
├─ docs/           AI_USAGE.md · SPEC.md · TOOLS.md · ui-spec-studio-swiss.png · ui-spec-studio-agent.png · ui-narration-editor.png · ui-narration-still.png
├─ skills/         宿主 Agent 技能：midi-breakdown · spec-design · qa-checklist · narration-editor（+ README）
├─ 点我启动.bat    Windows 便携包一键启动（缺依赖时先 npm install，再起 Studio 并打开 4399）
├─ start.bat       ASCII 兼容别名（与 点我启动.bat 内容相同）
├─ 点我先看.txt     解压后先看这一句：双击哪个文件、需要什么、打开哪个 URL
├─ START-HERE.txt  Windows 便携包速览
├─ prompts/        控制台中文提示（UTF-8；纯 ASCII 的 点我启动.bat 用 type 输出，避免 cmd 中文乱码）
├─ .github/workflows/ci.yml
├─ README.md / README.zh-CN.md
└─ LICENSE（CC BY-NC-SA 4.0） / NOTICE.md
```

## 诚实范围

- **没有模板画廊或托管服务。** 工具包的主要“用户”是 AI 或构建脚本；Spec Studio 是同一 spec 与引擎之上的可选本地单用户编辑器。表单覆盖主题、布局/规则与区块 props，动效、输出与自定义 token 用 JSON 标签页编辑。快速 UI 冒烟会真的点击**渲染封面**；视频按钮则用拦截的请求断言 4K 确认门禁与 `profile`，不在冒烟里渲染成片。
- **v0.2.0 的历史测试。** final 3840×2160 用一张 4K 静帧与一段 30 帧（1.0 秒）的 4K 片段验证：43.2 Mbps、H.264 High、`yuv420p`；刻意没有跑 22.47 秒的全长 4K。1080 预览由 `npm run demo` 端到端实测（674 帧）。Studio 的 4K 按钮有确认门禁，门禁由 mock 请求断言覆盖。
- **Demo 没有音频。** 视频默认无声。若 `output.audio`（或 `spec.audio` / `song.audio`）指向本地音频且 `includeAudio` 为 true，视频会用 ffmpeg 封装 AAC；这条路径没有被无声 demo 端到端验证，需要真实音频文件实测。
- **歌词不会自动对齐。** `parse_midi` 不做语音识别或强制对齐；`lyrics` 只来自 `meta.json` 里的时间戳（没有就缺省）。段落只来自 MIDI marker 或 `meta.json`，不编造。
- 可选效果使用逐帧计算，配置见 [Spec 文档](docs/SPEC.md)。
- **其他画幅未 e2e。** 16:9 的 1920×1080 demo 是自动验收目标；其他画幅由 `layout.width` / `layout.height` 与 `layout.cover` / `layout.endCard` 驱动，未纳入自动视觉测试。
- **Remotion 使用自己的许可（Remotion License，source-available）。** 它不属于本仓库的 CC BY-NC-SA 4.0 许可范围，个人 / 小团队免费，公司可能需要商业许可，详见 [NOTICE.md](NOTICE.md)。
- CI 工作流已写入 `.github/workflows/ci.yml`，但尚未在 GitHub 上真实运行。

## License

自 **v0.3.1** 起，本项目在新版中发布的自有原创内容采用
**Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International（CC BY-NC-SA 4.0；SPDX：CC-BY-NC-SA-4.0）**。
见 [LICENSE](LICENSE)、[许可摘要](https://creativecommons.org/licenses/by-nc-sa/4.0/) 和 [完整法律文本](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en)。
按照许可条款可非商业性复制、分享及改编；保留署名与许可链接，注明修改，分发改编作品须遵守相同方式共享条款。本版本为源码可用项目，并非符合 OSI 定义的开放源代码许可。

**旧版授权不变：** v0.3.0 及更早的版本按 CC BY 4.0（<https://creativecommons.org/licenses/by/4.0/>）发布。此前已授予的许可，包括已发布且未修改的旧版素材，仍按原条款有效，不追溯撤销。本次更改仅面向新版。第三方组件依然适用其自身许可，见 [NOTICE.md](NOTICE.md)。用户提供的音乐及素材不因使用本项目而获得授权。

v0.3.1 起建议署名：

```text
MidiFrame by Alpherg — https://github.com/AlphergllnCc/MidiFrame — CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)
```

---

[English version](README.md)
