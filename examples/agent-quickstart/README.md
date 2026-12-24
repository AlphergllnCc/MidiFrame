# Agent quickstart / 一句话改风格（可直接复制）

运行前：在 MidiFrame 安装目录打开终端；已完成安装和构建。本例只使用自带的 Demo MIDI，无录音，成片静音。所有相对路径以安装目录为基准。

任务：把现有作品换成深夜橙蓝配色，左栏放大；先预览静帧，再出一秒视频。

## CLI（逐条复制，不需要在 shell 中转义 JSON）

```sh
node dist/cli/index.js parse_midi examples/agent-quickstart/parse.json
node dist/cli/index.js patch_spec examples/agent-quickstart/patch.json
node dist/cli/index.js render_still examples/agent-quickstart/still.json
node dist/cli/index.js inspect_frame examples/agent-quickstart/inspect.json
```

先把 out/agent-quickstart/still.png 给用户审阅。确认静帧后才执行：

```sh
node dist/cli/index.js render_video examples/agent-quickstart/video.json
```

预期得到完整设计 examples/demo/agent-revised-spec.json，以及 out/agent-quickstart/sample.mp4（1920×1080、30 帧、1 秒，无音轨）。把完整 Spec 拖回 Studio，先对比，再应用；修改可以撤销。不传输原始 MIDI 或音频给第三方。

## MCP（完全一样的 JSON）

| 工具 | arguments（直接读取并传入该 JSON 对象，不要再包一层） |
|---|---|
| parse_midi | [parse.json](parse.json) |
| patch_spec | [patch.json](patch.json) |
| render_still | [still.json](still.json) |
| inspect_frame | [inspect.json](inspect.json) |
| render_video | [video.json](video.json)，仅在静帧通过后 |

重要：不要把 profile 当作 render_video 的顶层参数。patch.json 已把档位设到 patch.output.profile，写出的完整 Spec 是 spec.output.profile。frameRange=[120,149] 是全局时间轴 0-based、包含首尾的 30 帧；含片头，不是音乐时间轴。去掉 frameRange 才是完整视频。4K 最终渲染仍需额外验收及用户明确同意。

layout.columns.left + gap + layout.page.width 受画布可用宽度约束，不能只改左栏不改 page.width。[patch.json](patch.json) 同时调整 left/right/gap 和 page.width。将示例改到其他曲目时，复用 parse_midi 返回的 songPath；patch_spec 的 out 必须是同目录新文件以保留相对素材引用，且不覆盖已有文件。重复试验请给样例的输出文件另取名字，并同步其余参数文件里的引用。

工具返回 ok=false 时先读 message/ issues/ warnings，校验错误不应触发渲染。ok=true 时用 artifacts/metrics 确认实际输出路径、时长、分辨率和音轨，不能以按钮成功替代验收。
