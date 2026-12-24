import {useEffect,useMemo,useRef,useState} from "react";
import {anchorError,audioRateAt,audioTimeAt} from "../../src/spec/audio-sync.js";
import type {SongData, AudioOutSpec, AudioAnchor} from "../../src/spec/types.js";
import type {Timeline} from "../../src/engine/timeline.js";
import {fromBase64,type Project} from "./projects.js";

export function snapGrid(song:SongData|null,start:number,mode:Project["snap"]):number[] {
  if (!song||mode==="off"||!song.bars.length) return [];
  const points=new Set<number>();
  for(const b of song.bars){
    points.add(start+b.startSec);
    points.add(start+b.endSec);
    if(mode==="beat"){
      const beats=b.beatStartsSec?.length?b.beatStartsSec:Array.from({length:Math.max(1,Math.min(256,b.beats))},(_,i)=>b.startSec+i*(b.endSec-b.startSec)/b.beats);
      for(const t of beats)if(Number.isFinite(t))points.add(start+t);
    }
  }
  return [...points].sort((a,b)=>a-b);
}
export function nearest(t:number,points:number[]){
  if(!points.length||t<points[0]||t>points[points.length-1])return t;
  let a=0,b=points.length-1;
  while(a+1<b){const i=(a+b)>>1;if(points[i]<t)a=i;else b=i}
  return t-points[a]<=points[b]-t?points[a]:points[b];
}
function round(t:number){return Math.round(t*1000)/1000}
interface Peaks{values:Float32Array;duration:number}
async function decode(raw:Uint8Array<ArrayBuffer>):Promise<Peaks>{
  // Downsample on decode, then keep only a stereo peak envelope, never PCM in the project.
  const audio=await new OfflineAudioContext(1,1,8000).decodeAudioData(raw.buffer);
  const values=new Float32Array(Math.min(32000,audio.length));
  for(let ch=0;ch<Math.min(2,audio.numberOfChannels);ch++){
    const samples=audio.getChannelData(ch);
    for(let i=0;i<samples.length;i++){
      const bin=Math.floor(i*values.length/samples.length);
      values[bin]=Math.max(values[bin],Math.abs(samples[i]));
    }
  }
  return {values,duration:audio.duration};
}
function waveform(peaks:Peaks,cfg:AudioOutSpec,total:number){
  const {values,duration}=peaks;
  if(!duration)return "";
  const parts:string[]=[];
  for(let x=0;x<1200;x++){
    const t=audioTimeAt(x*total/1200,cfg);
    if(t<0||(!cfg.loop&&t>=duration))continue;
    const i=Math.floor(t%duration*values.length/duration);
    const end=Math.min(values.length,i+Math.ceil(total/1200*values.length/duration*audioRateAt(x*total/1200,cfg)));
    let y=0;
    for(let j=i;j<end;j++)y=Math.max(y,values[j]);
    y=Math.round(y*18);
    parts.push("M"+x+" "+(20-y)+"v"+(2*y+1));
  }
  return parts.join("");
}
interface Props {
  project:Project;edit:(fn:(p:Project)=>Project,field?:string)=>void;
  frame:number;tl:Timeline;cover:boolean;playing:boolean;seek:(t:number)=>void;points:number[];toast:(s:string)=>void;
  outputHint:string;rangeHint:string;canRenderRange:boolean;onRenderRange:()=>void;
}

export function SyncControls({project,edit,frame,tl,cover,playing,seek,points,toast,outputHint,rangeHint,canRenderRange,onRenderRange}:Props){
  const {source,spec,snap,loop}=project;
  const raw=source.media.audioBase64;
  const cfg=spec.output.audio;
  const anchors=cfg?.anchors??[];
  const error=anchorError(anchors);
  const t=frame/tl.fps,total=tl.totalSeconds;
  const audio=useRef<HTMLAudioElement>(null);
  const [peaks,show]=useState<Peaks|null>(null);
  const [status,notify]=useState("");
  const [muted,mute]=useState(false);
  const [ready,loaded]=useState(0);
  const blocked=useRef(false);
  const playingAudio=useRef(false);
  useEffect(()=>{
    const el=audio.current;
    show(null);notify("");loaded(0);blocked.current=false;playingAudio.current=false;
    if(!raw||!el)return;
    let live=true;
    const buffer=fromBase64(raw);
    const url=URL.createObjectURL(new Blob([buffer]));
    el.src=url;notify("正在读取波形…");
    void decode(buffer).then(value=>{
      if(live){show(value);notify("")}
    }).catch(()=>{if(live)notify("此格式无法绘制波形")});
    return ()=>{
      live=false;el.pause();el.removeAttribute("src");el.load();URL.revokeObjectURL(url);
    };
  },[raw]);
  useEffect(()=>{
    const el=audio.current;if(!el)return;
    if(!playing)blocked.current=false;
    if(!cfg||!raw||!ready||error||cover||muted||!spec.output.includeAudio){
      el.pause();playingAudio.current=false;return;
    }
    let target=audioTimeAt(t,cfg);
    const rate=audioRateAt(t,cfg);
    if(cfg.loop&&target>=0)target%=ready;
    if(target<0||target>=ready||rate<0.25||rate>4){
      el.pause();playingAudio.current=false;return;
    }
    if(Math.abs(el.currentTime-target)>(playingAudio.current&&playing?0.085:0.001))el.currentTime=target;
    el.volume=Math.min(1,Math.max(0,10**((cfg.gainDb??0)/20)));
    el.playbackRate=rate;
    if(!playing){el.pause();playingAudio.current=false;return}
    if(el.paused&&!blocked.current){
      playingAudio.current=true;
      void el.play().catch((e:DOMException)=>{
        if(e.name==="AbortError")return;
        blocked.current=true;toast("试听未启动，请暂停后重新播放或检查音频格式");
      });
    }
  },[playing,t,raw,cfg,error,ready,muted,cover,spec.output.includeAudio,toast]);
  const wave=useMemo(()=>peaks&&cfg&&!error?waveform(peaks,cfg,total):"",[peaks,cfg,error,total]);
  const patch=(change:Partial<AudioOutSpec>,field="")=>edit(p=>({...p,spec:{...p.spec,output:{
    ...p.spec.output,audio:{path:"assets/"+source.media.audioName,...p.spec.output.audio,...change}
  }}}),field);
  const changeLoop=(a:number,b:number,enabled=loop.enabled)=>{
    const start=round(nearest(a,points)),end=round(nearest(b,points));
    if(start<0||end>total+0.001||Math.round(end*tl.fps)<=Math.round(start*tl.fps)){
      toast("循环终点须至少比起点晚一帧");return;
    }
    edit(p=>({...p,loop:{start,end:Math.min(total,end),enabled}}));
    if(enabled&&(t<start||t>=end))seek(start);
  };
  const changeAnchor=(index:number,v:Partial<AudioAnchor>)=>patch({
    anchors:anchors.map((a,i)=>i===index?{...a,...v}:a)
  },"anchor:"+index+Object.keys(v)[0]);
  const addAnchor=()=>{
    if(error)return;
    const snapped=nearest(t,points)-(cfg?.offsetSec??0);
    if(snapped<0){toast("当前播放头位于音频起点之前");return;}
    const videoSec=round(snapped);
    const audioSec=round(Math.max(0,audioTimeAt(videoSec,{...cfg,offsetSec:0})));
    if(anchors.some(a=>Math.abs(a.videoSec-videoSec)<0.001)){toast("当前位置已有锚点");return}
    patch({anchors:[...anchors,{videoSec,audioSec}].sort((a,b)=>a.videoSec-b.videoSec)});
  };
  const outside=cfg&&!error&&(audioRateAt(t,cfg)<0.25||audioRateAt(t,cfg)>4);
  const attached=Boolean(raw&&source.audio);
  return <div className="sync-controls" hidden={cover}>
    <audio ref={audio} id="syncAudio" hidden preload="auto" onLoadedMetadata={e=>loaded(e.currentTarget.duration)}
      onError={()=>{if(raw)notify("浏览器无法试听此格式")}}/>
    {attached&&<button className="wavebox" id="syncWave" aria-label="音频波形，点击定位" onClick={e=>{
      const r=e.currentTarget.getBoundingClientRect();seek(nearest((e.clientX-r.left)/r.width*total,points));
    }}>
      <svg viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden>
        {loop.enabled&&<rect x={loop.start/total*1200} width={(loop.end-loop.start)/total*1200} height="40" fill="var(--mist)"/>}
        <path d={wave} stroke="var(--dim)" strokeWidth="1.1"/>
        {!error&&anchors.map((a,i)=><path key={i} d={"M"+((a.videoSec+(cfg?.offsetSec??0))*1200/total)+" 0v12"} stroke="var(--ink)" strokeWidth="4"/>)}
      </svg>
      <i style={{left:t/total*100+"%"}}/>
    </button>}
    <div className="edit-row">
      <label>吸附 <select id="seekSnap" value={snap} onChange={e=>{
        const value=e.target.value as Project["snap"];edit(p=>({...p,snap:value}));
      }}><option value="off">自由</option><option value="beat">节拍</option><option value="bar">小节</option></select></label>
      <button id="markIn" title="当前帧设为开始" onClick={()=>changeLoop(t,loop.end>t?loop.end:total)}>入点 {loop.start.toFixed(2)}</button>
      <button id="markOut" title="当前帧设为结束" onClick={()=>changeLoop(loop.start,t)}>出点 {(loop.end||total).toFixed(2)}</button>
      <button id="loopToggle" aria-pressed={loop.enabled} onClick={()=>changeLoop(loop.start,loop.end||total,!loop.enabled)}>{loop.enabled?"停止循环":"区间循环"}</button>
      {attached&&<>
        <button id="syncMute" aria-pressed={muted} onClick={()=>mute(v=>!v)}>{muted?"恢复试听":"静音试听"}</button>
        <label>偏移 <input id="audioOffsetMs" type="number" step="1" value={Math.round((cfg?.offsetSec??0)*1000)}
          onChange={e=>patch({offsetSec:Number(e.target.value)/1000},"offset")}/> ms</label>
      </>}
    </div>
    <div className="edit-row range-export">
      <span id="wholeHint" className="range-hint">{outputHint}</span>
      <button id="renderRange" disabled={!canRenderRange} onClick={onRenderRange}>导出选段 1080</button>
      <span id="rangeHint" className="range-hint">{rangeHint}</span>
    </div>
    {attached&&<details id="audioAnchors"><summary>音频对齐 · {Array.isArray(anchors)?anchors.length:0} 个锚点
      <span>{error?"请检查锚点顺序":outside?"当前速度超出试听范围":!spec.output.includeAudio?"输出音频已关闭":status||"正值延后，负值提前"}</span>
    </summary>
    <div className="anchor-table">
      <div className="edit-row">
        <button id="addAnchor" disabled={!!error} onClick={addAnchor}>在播放头添加锚点</button>
        <button onClick={()=>patch({offsetSec:round(tl.contentStartSec)})}>对齐正片开头</button>
        <button onClick={()=>patch({anchors:[],offsetSec:0})}>重置校时</button>
      </div>
      <p>锚点先连接画面与音源的秒数，再统一叠加偏移。两列时间须分别递增。</p>
      {Array.isArray(anchors)&&anchors.map((a,i)=><div className="edit-row" key={i} data-anchor={i}>
        <label>画面秒 <input type="number" min="0" step="0.001" value={a?.videoSec??0} onChange={e=>changeAnchor(i,{videoSec:Number(e.target.value)})}/></label>
        <label>音源秒 <input type="number" min="0" step="0.001" value={a?.audioSec??0} onChange={e=>changeAnchor(i,{audioSec:Number(e.target.value)})}/></label>
        <button onClick={()=>seek(Math.max(0,(a?.videoSec||0)+(cfg?.offsetSec??0)))}>定位</button>
        <button onClick={()=>patch({anchors:anchors.filter((_,k)=>k!==i)})}>删除</button>
      </div>)}
    </div></details>}
  </div>;
}
