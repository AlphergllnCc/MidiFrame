/** File import and task handoff are deliberately explicit; do not infer a
 * metadata document from a malformed design. */
export function readJsonInput(text:string,name:string):{kind:"spec"|"meta";value:any}{
  let value:any;
  try{value=JSON.parse(text.replace(/^\uFEFF/,""));}
  catch{throw Error(name+" 不是有效 JSON。请让 Agent 检查 JSON 格式后重试。");}
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("JSON 必须是一个对象。");
  if(["schemaVersion","theme","layout","blocks","project","output","rules","motion","narration","effects","spec"].some(k=>Object.hasOwn(value,k))||/(?:^|[-_.])spec\.json$/i.test(name)){
    if(!Object.hasOwn(value,"schemaVersion"))throw Error("这像一份设计，但缺少 schemaVersion。请让 Agent 返回完整 Spec JSON，而不是零散的 patch 或工具结果。");
    return {kind:"spec",value};
  }
  const keys=Object.keys(value);
  if(!keys.length||keys.some(k=>["title","artist","album","offsetSec","audio","sections","lyrics"].includes(k)))return {kind:"meta",value};
  throw Error("无法判断 JSON 用途。请导入完整 Spec（含 schemaVersion）或曲目信息 meta.json（如 title、artist）。");
}
/** The transport end is exclusive, render_video's last frame is inclusive. */
export function selectionRange(start:number,end:number,fps:number,totalFrames:number):[number,number]|null{
  if(!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(fps)||fps<=0||start<0||end<=start)return null;
  const first=Math.round(start*fps),after=Math.min(totalFrames,Math.round(end*fps));
  return first<after?[first,after-1]:null;
}
export function friendlyImportError(e:unknown):string{
  const message=e instanceof Error?e.message:String(e);
  const isMidi=/MThd|Standard MIDI File|MIDI_(?:PARSE|INVALID)|invalid MIDI|unexpected end|MTrk/i.test(message);
  return (isMidi?"这个文件不是有效 MIDI 或已损坏。请在 DAW / Guitar Pro 中重新导出 .mid 后再试。":message)+" 原工程已保留。"+(isMidi?"（技术详情："+message+"）":"");
}
export function agentHandoff(v:{brief:string;title?:string;midi?:string;audio?:string;meta?:string;trackCount:number;noteCount:number;specFile:string}):string{
  return [
    "请帮我用 MidiFrame 修改当前作品，不改源码。",
    "作品："+(v.title||"未命名")+"（"+v.trackCount+" 轨，"+v.noteCount+" 音符）",
    "输入：完整设计 "+v.specFile+"；MIDI="+(v.midi||"需要我提供")+"；录音="+(v.audio||"无，预览可静音")+"；Meta="+(v.meta||"无"),
    "修改要求："+(v.brief.trim()||"按我接下来一句话的要求修改风格/排版"),
    "接入：已连接 MCP 就调用现有工具；否则在 MidiFrame 安装目录用 node dist/cli/index.js <工具名> <参数JSON文件>。先读 examples/agent-quickstart/README.md 或 docs/AI_USAGE.md；不要猜参数。",
    '用 patch_spec，specPath=我给你的设计文件路径，patch=改动对象，out=同目录新文件 agent-revised-spec.json。保留未点名的素材、文案、音频设置。栏宽若修改，检查 layout.columns.left + gap + layout.page.width 不超过可用宽度。',
    '档位写进 patch.output.profile="preview"，不是 render_video 顶层。先 render_still + inspect_frame；我确认静帧后才 render_video（specPath、songPath、out、frameRange，30fps 时 [120,149] 是 1 秒的含端点范围）。没有 songPath 时先 parse_midi {midi,out,summaryOnly:true}，复用返回的 songPath。',
    "请交付完整 agent-revised-spec.json（不是 patch 或工具结果），放回 Studio 拖入即可对比应用；附结果路径和 warnings。缺失音乐/文案不要编造；未经我明确同意不渲染4K。",
  ].join("\n");
}
