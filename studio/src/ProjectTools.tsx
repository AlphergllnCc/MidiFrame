import {useCallback, useEffect, useRef, useState} from "react";
import type {ChangeEvent, SetStateAction} from "react";
import type {ResolvedSpec} from "../../src/spec/types.js";
import {listSaved, persist, projectZip, readZip, recall} from "./projects.js";
import type {Project, Saved} from "./projects.js";

interface Stack {past: Project[]; present:Project; future:Project[]; field:string; time:number}
export function useProject(initial:Project) {
  const [stack,set] = useState<Stack>(()=>({past:[],present:initial,future:[],field:"",time:0}));
  const edit = useCallback((change:(p:Project)=>Project,field="")=>{
    const time=Date.now();
    set(s=>{
      const present=change(s.present);
      if(present===s.present) return s;
      const coalesce=field && field===s.field && time-s.time<550 && !s.future.length;
      const past=coalesce?s.past:[...s.past.slice(-49),s.present];
      return {past,present,future:[],time,field};
    });
  },[]);
  const setSpec=useCallback((fn:SetStateAction<ResolvedSpec>,field="")=>{
    edit(p=>({...p,spec:typeof fn==="function"?fn(p.spec):fn}),field);
  },[edit]);
  const move=useCallback((redo:boolean)=>set(s=>{
    const available=redo?s.future:s.past;
    if(!available.length) return s;
    return {present:available[available.length-1],field:"",time:0,
      past:redo?[...s.past,s.present]:s.past.slice(0,-1),
      future:redo?s.future.slice(0,-1):[...s.future,s.present]};
  }),[]);
  useEffect(()=>{
    const hotkey=(e:KeyboardEvent)=>{
      if (!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.defaultPrevented) return;
      if ((e.target as HTMLElement)?.closest("textarea,input,select,[contenteditable]")) return;
      const k=e.key.toLowerCase();
      if(k==="z"||k==="y"){e.preventDefault();move(k==="y"||e.shiftKey)}
    };
    window.addEventListener("keydown",hotkey);
    return ()=>window.removeEventListener("keydown",hotkey);
  },[move]);
  return {project:stack.present,edit,setSpec,move,undoable:!!stack.past.length,redoable:!!stack.future.length};
}

interface Props {
  editor:ReturnType<typeof useProject>;
  restore:(p:Project,fromZip:boolean)=>Promise<void>;
  reset:()=>void;
  toast:(text:string)=>void;
  busy:boolean;
}
export function ProjectTools({editor,restore,reset,toast,busy}:Props) {
  const {project,undoable,redoable,move}=editor;
  const [versions,list]=useState<Saved[]>([]);
  const [status,setStatus]=useState("本机草稿");
  const [working,setWorking]=useState(false);
  const [resume,offer]=useState(false);
  const initial=useRef(project);
  const newSession=useRef(true);
  const current=useRef(project);
  current.current=project;
  const lastSaved=useRef(project);
  const queue=useRef(Promise.resolve());
  const refresh=useCallback(async()=>{
    const items=await listSaved();list(items);
    offer(newSession.current && items.some(v=>v.key==="draft") && initial.current===current.current);
  },[]);
  useEffect(()=>{void refresh().catch(()=>setStatus("本机存储不可用，请导出 ZIP"))},[refresh]);
  const store=useCallback((manual:boolean)=>{
    const snapshot=current.current;
    queue.current=queue.current.then(async()=>{
      if(!manual && snapshot===lastSaved.current) return;
      await persist(snapshot,manual,newSession.current);
      if(!manual){
        lastSaved.current=snapshot;newSession.current=false;
        if(snapshot===current.current)setStatus("草稿已保存");
      } else toast("版本已保存，可从本机历史恢复");
      await refresh();
    }).catch(()=>{setStatus("保存失败，请导出 ZIP");toast("本机存储空间不足或不可用，请导出工程 ZIP")});
  },[refresh,toast]);
  useEffect(()=>{
    if(project===lastSaved.current)return;
    setStatus("保存中…");
    const id=setTimeout(()=>store(false),450);
    return ()=>clearTimeout(id);
  },[project,store]);
  useEffect(()=>{
    const flush=()=>{if(document.visibilityState==="hidden")store(false)};
    const leave=(e:BeforeUnloadEvent)=>{
      if(current.current!==lastSaved.current){store(false);e.preventDefault();e.returnValue=""}
    };
    document.addEventListener("visibilitychange",flush);
    window.addEventListener("beforeunload",leave);
    return ()=>{document.removeEventListener("visibilitychange",flush);window.removeEventListener("beforeunload",leave)};
  },[store]);
  const load=async(key:string|File)=>{
    setWorking(true);
    try {
      const p=typeof key==="string"?await recall(key):await readZip(key);
      await restore(p,typeof key!=="string");
      offer(false);
    }catch(error){toast("恢复失败 · "+(error as Error).message)}
    finally{setWorking(false)}
  };
  const download=()=>{
    try {
      const url=URL.createObjectURL(projectZip(project));
      const a=document.createElement("a");a.href=url;
      a.download=(project.spec.project.id||"MidiFrame").replace(/[^\w.-]/g,"_")+".midiframe.zip";
      a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
      toast("ZIP 已导出，包含工程素材。分享前请确认素材授权");
    }catch(error){toast("导出失败 · "+(error as Error).message)}
  };
  const input=useRef<HTMLInputElement>(null);
  const onFile=(e:ChangeEvent<HTMLInputElement>)=>{
    const file=e.target.files?.[0];e.target.value="";if(file)void load(file);
  };
  const disabled=busy||working;
  return <div className="project-tools">
    <div className="edit-row">
      <button id="editorUndo" disabled={!undoable||disabled} onClick={()=>move(false)} title="Ctrl + Z">撤销</button>
      <button id="editorRedo" disabled={!redoable||disabled} onClick={()=>move(true)} title="Ctrl + Shift + Z">重做</button>
      {resume?<button id="resumeDraft" onClick={()=>load("draft")} disabled={disabled}>恢复上次草稿</button>:<small id="draftStatus">{status}</small>}
    </div>
    <details id="projectFiles">
      <summary>工程 ZIP 与版本历史</summary>
      <div className="edit-row">
        <button id="saveProject" className="btn tiny" disabled={disabled} onClick={download}>导出 ZIP</button>
        <button id="openProject" className="btn tiny" disabled={disabled} onClick={()=>input.current?.click()}>打开 ZIP</button>
        <input type="file" id="importProject" ref={input} accept=".zip" hidden onChange={onFile}/>
      </div>
      <p>ZIP 内含 MIDI、音频和画面素材。仅交给 AI 调参时，可用顶栏导出 Spec。</p>
      <div className="edit-row">
        <button id="saveVersion" disabled={disabled} onClick={()=>store(true)}>保存当前版本</button>
        <button id="resetProject" disabled={disabled} onClick={reset}>重置为示例</button>
      </div>
      <p>本机保留一个自动草稿与最近 12 个版本，点击记录即可恢复。</p>
      <div className="version-list">{versions.map(v=><button key={v.key} data-version={v.key} disabled={disabled} onClick={()=>load(v.key)}>
        <strong>{v.key==="draft"?"草稿 · ":""}{v.title}</strong>
        <small>{new Date(v.at).toLocaleString()}</small>
      </button>)}</div>
    </details>
  </div>;
}
