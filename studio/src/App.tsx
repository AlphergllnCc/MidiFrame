import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ChangeEvent, DragEvent } from "react";
import { Player } from "@remotion/player";
import type { PlayerRef } from "@remotion/player";
import { Breakdown, CoverComposition } from "../../src/engine/Root.js";
import { getTimeline } from "../../src/engine/timeline.js";
import { renderProfileUiModel } from "../../src/spec/profiles.js";
import type { ResolvedSpec, SongData } from "../../src/spec/types.js";
import { SchemaField, clone, resolveNode, setAt } from "./schema-form.js";
import type { Path } from "./schema-form.js";
import NarrationPanel from "./NarrationPanel.js";
import { STUDIO_BRAND } from "./brand.js";
import { ProjectTools, useProject } from "./ProjectTools.js";
import { defaultLoop } from "./projects.js";
import type { Media as PendingUpload, Project, Source } from "./projects.js";
import { SyncControls, nearest, snapGrid } from "./SyncControls.js";
import { VisualAssets } from "./VisualAssets.js";
import { effectiveRenderProfile, formatBitrate } from "../../src/spec/profiles.js";
import { readJsonInput, selectionRange, friendlyImportError, agentHandoff } from "./handoff.js";

interface Preset {
  id: string;
  name: string;
  note: string;
  swatch: string[];
  spec: ResolvedSpec;
  song: SongData | null;
}
interface DemoBoot {
  midiName: string;
  midiBase64: string;
  metaName: string;
  meta: Record<string, any>;
}
export interface StudioBoot {
  app: string;
  version: string;
  defaultPreset: string;
  presets: Preset[];
  demo: DemoBoot;
  prompt: string;
  mcpConfig: string;
  mcpConfigDisplay: string;
  cliCommands: string[];
  selfChecks: Array<{ id: string; label: string; command: string; expect: string }>;
  guideUrl: string;
  repoUrl: string;
  specSchema: any;
}

const boot: StudioBoot = (window as any).__STUDIO_BOOT__;

type PreviewMode = "video" | "cover";
type RenderKind = "cover" | "still" | "video";
type TabId = "theme" | "layout" | "blocks" | "narration";

interface RenderState {
  running: boolean;
  kind?: RenderKind;
  profile?: "preview" | "final";
  range?: [number, number];
  startedAt?: number;
  elapsedMs?: number;
  result?: any;
  error?: string;
}
interface ParseState {
  busy: boolean;
  error: string | null;
  note?: string;
}

const KIND_LABEL: Record<RenderKind, string> = { cover: "封面 PNG", still: "静帧 PNG", video: "MP4 视频" };
function renderKindLabel(kind?: RenderKind, profile?: "preview" | "final"): string {
  if (kind === "video" && profile) return profile === "final" ? "成片 4K MP4" : "预览 1080 MP4";
  return kind ? KIND_LABEL[kind] : "";
}
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i;
const TRACK_META: Array<[RegExp, string]> = [
  [/drum|kit|perc/i, "鼓组"],
  [/bass/i, "贝斯"],
  [/guitar|gtr/i, "吉他"],
  [/key|piano|rhodes|organ/i, "键盘"],
  [/lead|synth/i, "主音"],
  [/pad|string/i, "铺底"],
];

function trackRoleLabel(track: any): string {
  const hay = `${track.id ?? ""} ${track.name ?? ""} ${track.instrument ?? ""}`;
  for (const [re, label] of TRACK_META) if (re.test(hay)) return label;
  return track.isDrum ? "鼓组" : "乐器";
}
function humanBytes(n?: number): string {
  if (!n && n !== 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`读取 ${file.name} 失败`));
    reader.onload = () => resolve(String(reader.result ?? "").split(",")[1] ?? "");
    reader.readAsDataURL(file);
  });
}
function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`读取 ${file.name} 失败`));
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.readAsText(file);
  });
}
function timecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}
function hexForInput(value: unknown): string {
  if (typeof value !== "string") return "#000000";
  const v = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
  if (/^#[0-9a-fA-F]{8}$/.test(v)) return v.slice(0, 7);
  if (/^#[0-9a-fA-F]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "#000000";
}
function basename(p: string): string {
  return p.split(/[\\/]/).pop() ?? p;
}

export default function App() {
  const initialPreset = boot.presets.find((p) => p.id === boot.defaultPreset) ?? boot.presets[0];
  const schemaRoot = boot.specSchema;

  const editor=useProject({
    source:{id:"builtin-"+boot.version,song:initialPreset.song,media:{midiName:boot.demo.midiName,midiBase64:boot.demo.midiBase64,metaName:boot.demo.metaName,metaText:JSON.stringify(boot.demo.meta)},audio:null},
    spec:initialPreset.spec,presetId:initialPreset.id,hidden:[],loop:defaultLoop,snap:"off",
  });
  const {project,edit,setSpec}=editor;
  const {spec,presetId,source,loop,snap}=project;
  const {song,audio:audioInfo}=source;
  const hiddenTracks=useMemo(()=>new Set(project.hidden),[project.hidden]);
  const [mode, setMode] = useState<PreviewMode>("video");
  const [tab, setTab] = useState<TabId>("theme");
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playerKey = [mode,presetId,source.id].join(":");

  const playerRef = useRef<PlayerRef | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageFit, setStageFit] = useState({ width: 760, height: 427 });

  const midiInfo = source.media.midiName ? {name:source.media.midiName} : null;
  const metaName = source.media.metaName;
  const [parseState, setParseState] = useState<ParseState>({ busy: false, error: null });
  const pendingRef = useRef<PendingUpload>(source.media);
  const requestId = useRef(0);
  useEffect(()=>{pendingRef.current=source.media;},[source]);

  const [validation, setValidation] = useState<{ valid: boolean; issues: any[]; errorCount?: number; warningCount?: number } | null>(null);
  const [jsonMode, setJsonMode] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const [renderState, setRenderState] = useState<RenderState>({ running: false });
  const [now, setNow] = useState(Date.now());
  const [helpOpen, setHelpOpen] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [brief,setBrief] = useState("");
  const [designReview,setDesignReview] = useState<{name:string; before:ResolvedSpec; after:ResolvedSpec; atSec:number}|null>(null);
  const currentProject = useRef(project); currentProject.current = project;
  const [toast, setToast] = useState<string | null>(null);

  const visibleSong = useMemo(() => {
    if (!song) return null;
    if (hiddenTracks.size === 0) return song;
    return {
      ...song,
      tracks: song.tracks.filter((t) => !hiddenTracks.has(t.id)),
      notes: song.notes.filter((n) => !hiddenTracks.has(n.trackId)),
    } as SongData;
  }, [song, hiddenTracks]);

  const tl = useMemo(() => getTimeline(spec, visibleSong), [spec, visibleSong]);
  const profileModel = useMemo(() => renderProfileUiModel(spec), [spec]);
  const durationFrames = mode === "cover" ? 1 : Math.max(1, tl.totalFrames);
  const fps = tl.fps || spec.layout.fps || 30;
  const totalSec = durationFrames / fps;
  const points=useMemo(()=>snapGrid(song,tl.contentStartSec,snap),[song,tl.contentStartSec,snap]);
  const liveLoop = useRef(loop);
  liveLoop.current = loop;
  const preview = effectiveRenderProfile(spec.output.profile==="preview"?spec:{layout:spec.layout,output:{profile:"preview"}});
  const previewEncoding=preview.videoBitrate ? formatBitrate(preview.videoBitrate) : "CRF "+preview.crf;

  const visibleSongRef = useRef(visibleSong);
  visibleSongRef.current = visibleSong;

  // ---- responsive stage sizing (fit composition into the stage area) --------
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ratio = Math.max(0.1, spec.layout.width / spec.layout.height);
    const measure = () => {
      const cw = Math.max(80, el.clientWidth - 28);
      const ch = Math.max(80, el.clientHeight - 28);
      let w = cw;
      let h = w / ratio;
      if (h > ch) {
        h = ch;
        w = h * ratio;
      }
      setStageFit({ width: Math.round(w), height: Math.round(h) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [spec.layout.width, spec.layout.height]);

  // ---- keep the frame valid when duration/spec changes ---------------------
  useEffect(() => {
    setFrame((f) => {
      const next = Math.min(Math.max(0, f), Math.max(0, durationFrames - 1));
      return next;
    });
  }, [durationFrames]);

  useEffect(() => {
    if (mode !== "cover") {
      try {
        playerRef.current?.seekTo(Math.min(frame, Math.max(0, durationFrames - 1)));
      } catch {
        /* player not ready yet */
      }
    }
  }, [durationFrames, playerKey]);

  // ---- Player events -> UI state -------------------------------------------
  useEffect(() => {
    const p = playerRef.current as any;
    if (!p || typeof p.addEventListener !== "function") return;
    const onFrame = (e: any) => {
      const f = Number(e?.detail?.frame);
      const {enabled,start,end}=liveLoop.current;
      if(enabled && end>start && end<=durationFrames/fps && f>=Math.round(end*fps) && p.isPlaying()) {
        p.seekTo(Math.round(start*fps));
        setFrame(Math.round(start*fps));
        return;
      }
      if (Number.isFinite(f)) setFrame(Math.max(0, Math.floor(f)));
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      const {enabled,start,end}=liveLoop.current;
      if(enabled && start<end && end<=durationFrames/fps){
        p.seekTo(Math.round(start*fps));p.play();
      } else setPlaying(false);
    };
    setPlaying(false);
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("play", onPlay);
    p.addEventListener("pause", onPause);
    p.addEventListener("ended", onEnded);
    return () => {
      try {
        p.removeEventListener("frameupdate", onFrame);
        p.removeEventListener("play", onPlay);
        p.removeEventListener("pause", onPause);
        p.removeEventListener("ended", onEnded);
      } catch {
        /* ignore */
      }
    };
  }, [playerKey,fps,durationFrames]);

  // ---- live schema validation (debounced, advisory only) -------------------
  useEffect(() => {
    const controller=new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/validate", { signal:controller.signal, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ spec }) });
        const data = await res.json();
        if (data && typeof data.valid === "boolean") {
          setValidation({ valid: data.valid, issues: data.issues ?? [], errorCount: data.errorCount, warningCount: data.warningCount });
        }
      } catch {
        /* validation is advisory; render still validates server-side */
      }
    }, 650);
    return () => {clearTimeout(t);controller.abort()};
  }, [spec]);

  // ---- render elapsed timer -------------------------------------------------
  useEffect(() => {
    if (!renderState.running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [renderState.running]);

  // ---- parse / upload -------------------------------------------------------
  const parseSource = useCallback(async (pending: PendingUpload): Promise<Source> => {
      let meta: any;
      if (pending.metaText) {
        try {
          meta = JSON.parse(pending.metaText);
        } catch (e) {
          throw new Error(`meta.json 不是合法 JSON：${(e as Error).message}`);
        }
      }
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          midiBase64: pending.midiBase64,
          midiName: pending.midiName ?? "input.mid",
          meta,
          audioBase64: pending.audioBase64,
          audioName: pending.audioName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || data.code || `parse_midi 失败（HTTP ${res.status}）`);
      const nextSong = data.song as SongData;
      if(data.audio?.path && typeof nextSong.audio==="object" && nextSong.audio)
        nextSong.audio={...nextSong.audio,path:"assets/"+(pending.audioName || "audio")};
      return {id:crypto.randomUUID(),media:pending,song:nextSong,audio:data.audio?.path?data.audio:null};
  },[]);
  const postParse = useCallback(async (pending: PendingUpload, note?: string) => {
    if (!pending.midiBase64) return;
    const ticket=++requestId.current;
    setParseState({ busy: true, error: null, note });
    try {
      const next=await parseSource(pending);
      if(ticket!==requestId.current)return;
      const nextSong = next.song!;
      edit(p=>{
        const same=p.source.media.midiBase64===pending.midiBase64;
        const output={...p.spec.output};
        const config=same && p.source.media.audioBase64===pending.audioBase64 ? output.audio : null;
        output.audio=next.audio ? {...config,path:"assets/"+next.audio.name} : null;
        if(next.audio && !config)output.includeAudio=true;
        const updated={...p.spec,output};delete updated.audio;delete updated.song;
        return {...p,spec:updated,source:next,hidden:same?p.hidden:[],loop:same?p.loop:defaultLoop};
      });
      setFrame(0);
      setPlaying(false);
      playerRef.current?.pause();
      setParseState({ busy: false, error: null, note: `已解析 ${nextSong.tracks.length} 条轨道 · ${nextSong.notes?.length ?? 0} 个音符 · ${nextSong.bars?.length ?? 0} 小节` });
      setToast(note ?? `MIDI 已解析：${nextSong.tracks.length} 条轨道`);
    } catch (e) {
      if(ticket!==requestId.current)return;
      pendingRef.current=source.media;
      setParseState({ busy: false, error: friendlyImportError(e) });
    }
  }, [edit,parseSource,source]);

  const reviewDesign = useCallback(async (raw: any, name:string) => {
    const snapshot=currentProject.current;
    const ticket=++requestId.current;
    setParseState({busy:true,error:null});
    try {
      const draft=structuredClone(raw);
      delete draft.song;
      // The imported design is not a replacement for uploaded source material.
      // Keep current bound recording and sync data; changing audio is the audio editor's job.
      delete draft.audio;
      if (draft.output && typeof draft.output==="object" && !Array.isArray(draft.output)) {
        draft.output.audio=snapshot.spec.output.audio;
        draft.output.includeAudio=snapshot.spec.output.includeAudio;
      }
      const res=await fetch("/api/validate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({spec:draft})});
      const data=await res.json();
      if(!res.ok||!data.valid)throw Error((data.issues??[]).slice(0,4).map((i:any)=>i.path+" "+i.message).join("；")||data.message||"Spec 校验失败");
      if(ticket!==requestId.current)return;
      if(snapshot!==currentProject.current)throw Error("校验期间工程发生变化，请重新选择设计文件");
      const after=data.spec as ResolvedSpec;
      after.output={...after.output,audio:snapshot.spec.output.audio,includeAudio:snapshot.spec.output.includeAudio};
      delete after.song; delete after.audio;
      playerRef.current?.pause();setPlaying(false);
      setDesignReview({name,before:snapshot.spec,after,atSec:Math.max(0,Math.min(Math.max(frame/fps,tl.contentStartSec),tl.endStartSec-1/fps))});
      setParseState({busy:false,error:null,note:"设计已校验：请先对比，再决定是否应用"});
    }catch(e){
      if(ticket!==requestId.current)return;
      setParseState({busy:false,error:friendlyImportError(e)});
    }
  },[frame,fps,tl.contentStartSec,tl.endStartSec]);

  const handleMidiFile = useCallback(
    async (file: File) => {
      try {
        const base64 = await readFileBase64(file);
        const prior=pendingRef.current;
        pendingRef.current = { ...(prior.midiBase64?{}:prior), midiName: file.name, midiBase64: base64 };
        await postParse(pendingRef.current, `上传 ${file.name} → parse_midi`);
      } catch (e) {
        setParseState({ busy: false, error: (e as Error).message });
      }
    },
    [postParse],
  );
  const handleMetaFile = useCallback(
    async (file: File) => {
      try {
        const text = await readFileText(file);
        const input=readJsonInput(text,file.name);
        if(input.kind==="spec"){await reviewDesign(input.value,file.name);return;}
        pendingRef.current = { ...pendingRef.current, metaName: file.name, metaText: text };
        if (pendingRef.current.midiBase64) await postParse(pendingRef.current, `合并 ${file.name} → parse_midi`);
        else setToast(`${file.name} 已就绪；再选 .mid 会一起解析`);
      } catch (e) {
        setParseState({ busy: false, error: friendlyImportError(e) });
      }
    },
    [postParse,reviewDesign],
  );
  const handleAudioFile = useCallback(
    async (file: File) => {
      try {
        const base64 = await readFileBase64(file);
        pendingRef.current = { ...pendingRef.current, audioName: file.name, audioBase64: base64 };
        if (pendingRef.current.midiBase64) await postParse(pendingRef.current, `附加音频 ${file.name} → parse_midi`);
        else setToast(`音频 ${file.name} 已就绪；再选 .mid 会一起解析`);
      } catch (e) {
        setParseState({ busy: false, error: (e as Error).message });
      }
    },
    [postParse],
  );

  const onDrop = useCallback(
    async (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const files=Array.from(e.dataTransfer.files ?? []);
      if(!files.length)return;
      try {
        const jsons=await Promise.all(files.filter(f=>/\.json$/i.test(f.name)).map(async file=>{
          const text=await readFileText(file);
          return {file,text,input:readJsonInput(text,file.name)};
        }));
        const designs=jsons.filter(x=>x.input.kind==="spec");
        if(designs.length){
          if(files.length!==1)throw Error("请先导入 MIDI、音频等素材，再单独拖入 Agent 的一份设计 JSON。");
          await reviewDesign(designs[0].input.value,designs[0].file.name);
          return;
        }
        if(jsons.length>1)throw Error("一次只能导入一份曲目信息 JSON。");
        let pending:PendingUpload=pendingRef.current.midiBase64&&files.some(f=>/\.midi?$/i.test(f.name))?{}:{...pendingRef.current};
        for(const file of files){
          if(/\.midi?$/i.test(file.name)) pending={...pending,midiName:file.name,midiBase64:await readFileBase64(file)};
          else if(/\.json$/i.test(file.name)) pending={...pending,metaName:file.name,metaText:jsons[0].text};
          else if(file.type.startsWith("audio/")||AUDIO_EXT.test(file.name)) pending={...pending,audioName:file.name,audioBase64:await readFileBase64(file)};
          else throw Error("不支持的文件："+file.name+"。请选择 MIDI、音频或 JSON；GP 曲谱请先转换成 MIDI。");
        }
        pendingRef.current=pending;
        if(pending.midiBase64)await postParse(pending);
        else setToast("还需要一个 .mid 文件");
      }catch(e){setParseState({busy:false,error:friendlyImportError(e)});}
    },[postParse,reviewDesign],
  );

  const loadDemo = useCallback(async () => {
    pendingRef.current = {
      midiName: boot.demo.midiName,
      midiBase64: boot.demo.midiBase64,
      metaName: boot.demo.metaName,
      metaText: JSON.stringify(boot.demo.meta),
    };
    await postParse(pendingRef.current, "Demo 素材 → parse_midi");
  }, [postParse]);

  const onFileInput = (kind: "midi" | "meta" | "audio") => async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const file of files) {
      if (kind === "midi") await handleMidiFile(file);
      else if (kind === "meta") await handleMetaFile(file);
      else await handleAudioFile(file);
    }
  };

  // ---- presets --------------------------------------------------------------
  const applyPreset = useCallback(
    (id: string) => {
      const p = boot.presets.find((x) => x.id === id);
      if (!p) return;
      playerRef.current?.pause();
      setPlaying(false);
      edit(cur=>({...cur,presetId:id,spec:{...cur.spec,theme:clone(p.spec.theme),layout:clone(p.spec.layout)}}));
      setFrame(0);
      setToast(`外观已切换为 ${p.name}，素材与解说词已保留`);
    },
    [edit],
  );

  const patchSpec = useCallback((path: Path, value: any) => {
    setSpec((prev) => setAt(prev, path, value),path.join("."));
  }, [setSpec]);

  const setTrackColor = (trackId: string, color: string) => {
    setSpec((prev) => ({ ...prev, theme: { ...prev.theme, tracks: { ...(prev.theme.tracks ?? {}), [trackId]: color } } }));
  };
  const toggleTrack = (trackId: string) => {
    edit((p) => {
      const next = new Set(p.hidden);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return {...p,hidden:[...next]};
    });
  };

  const restore = async (p:Project,fromZip:boolean) => {
    const ticket=++requestId.current;
    const data={...p};
    if(fromZip){
      const res=await fetch("/api/validate",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({spec:{...p.spec,song:p.source.song}})});
      const checked=await res.json();
      if(!checked.valid)throw Error(checked.issues?.[0]?.message||checked.message||"工程数据校验失败");
      data.spec=checked.spec;delete data.spec.song;
    }
    if(p.source.media.audioBase64){
      const next=await parseSource({midiBase64:boot.demo.midiBase64,...p.source.media});
      data.source={...p.source,id:next.id,audio:next.audio};
      if(!next.audio) throw Error("音频恢复失败");
    }
    if(ticket!==requestId.current)return;
    playerRef.current?.pause();setFrame(0);setPlaying(false);setMode("video");
    setJsonMode(false);setParseState({busy:false,error:null});
    edit(()=>data);setToast(fromZip?"工程已打开":"已恢复本机版本，可撤销");
  };
  const reset=()=>{
    if(!window.confirm("重置为示例工程？当前素材、文案与调参都会替换。可以撤销。"))return;
    requestId.current++;
    const next = boot.presets.find(p=>p.id===presetId)??initialPreset;
    pendingRef.current={};playerRef.current?.pause();setPlaying(false);
    setMode("video");setFrame(0);setJsonMode(false);setParseState({busy:false,error:null});
    const id=crypto.randomUUID();
    edit(()=>({source:{id,song:next.song,media:{midiName:boot.demo.midiName,midiBase64:boot.demo.midiBase64,metaName:boot.demo.metaName,metaText:JSON.stringify(boot.demo.meta)},audio:null},spec:next.spec,presetId:next.id,hidden:[],snap:"off",loop:defaultLoop}));
  };

  // ---- transport ------------------------------------------------------------
  const switchMode = (next: PreviewMode) => {
    if (next === mode) return;
    playerRef.current?.pause();
    setPlaying(false);
    setFrame(0);
    setMode(next);
    requestAnimationFrame(() => {
      try {
        playerRef.current?.seekTo(0);
      } catch {
        /* ignore */
      }
    });
  };
  const togglePlay = () => {
    const p = playerRef.current as any;
    if (!p || mode === "cover") return;
    if (playing) {
      p.pause();
      setPlaying(false);
    } else {
      if(loop.enabled && loop.end>loop.start && loop.end<=totalSec && (frame/fps<loop.start || frame/fps>=loop.end)){
        p.seekTo(Math.round(loop.start*fps));setFrame(Math.round(loop.start*fps));
      }else if (frame >= durationFrames - 1) {
        p.seekTo(0);
        setFrame(0);
      }
      p.play();
      setPlaying(true);
    }
  };
  const seekTo = (next: number) => {
    const clamped = Math.min(Math.max(0, Math.round(next)), Math.max(0, durationFrames - 1));
    setFrame(clamped);
    try {
      playerRef.current?.pause();
      playerRef.current?.seekTo(clamped);
    } catch {
      /* ignore */
    }
    setPlaying(false);
  };
  /** Narration timeline and cue rows use GLOBAL seconds; map them to frames (and leave cover mode if needed). */
  const seekGlobalSec = (sec: number) => {
    const target = Math.min(Math.max(0, Math.round(sec * fps)), Math.max(0, tl.totalFrames - 1));
    if (mode === "cover") {
      setMode("video");
      setPlaying(false);
      setFrame(target);
      setTimeout(() => {
        try {
          playerRef.current?.seekTo(target);
        } catch {
          /* player remounting; frame state is already the target */
        }
      }, 80);
      return;
    }
    seekTo(target);
  };

  const currentBarInfo = useMemo(() => {
    if (mode === "cover") return "封面 Cover";
    const t = frame / fps;
    if (tl.endActive && t >= tl.endStartSec - 1e-9) return "片尾 End card";
    const bars = song?.bars ?? [];
    if (!bars.length) return "无小节数据";
    const contentT = Math.max(0, t - tl.coverFrames / fps);
    const bar = bars.find((b) => contentT >= b.startSec && contentT < b.endSec) ?? bars[Math.min(bars.length - 1, Math.max(0, Math.floor((contentT / Math.max(0.001, tl.contentSeconds)) * bars.length)))];
    const section = (song?.sections ?? []).find((s: any) => bar.index >= s.startBar && bar.index <= s.endBar);
    return `第 ${bar.index + 1} / ${bars.length} 小节${section?.label ? ` · ${section.label}` : ""}`;
  }, [frame, fps, mode, song, tl]);

  // ---- JSON mode ------------------------------------------------------------
  const openJsonMode = () => {
    setJsonText(JSON.stringify(spec, null, 2));
    setJsonError(null);
    setJsonMode(true);
  };
  const applyJson = async () => {
    let raw: any;
    try {
      raw = JSON.parse(jsonText);
    } catch (e) {
      setJsonError(`JSON 解析失败：${(e as Error).message}`);
      return;
    }
    try {
      const res = await fetch("/api/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ spec: raw }) });
      const data = await res.json();
      if (!data.valid) {
        const lines = (data.issues ?? []).slice(0, 8).map((i: any) => `${i.path || "/"}: ${i.message}`);
        setJsonError(`Schema 校验未通过（${data.errorCount ?? lines.length} 项）：\n${lines.join("\n")}`);
        setValidation({ valid: false, issues: data.issues ?? [], errorCount: data.errorCount, warningCount: data.warningCount });
        return;
      }
      setSpec(data.spec as ResolvedSpec);
      setValidation({ valid: true, issues: data.issues ?? [], errorCount: 0, warningCount: data.warningCount });
      setJsonError(null);
      setJsonMode(false);
      setPlaying(false);
      setFrame(0);
      setToast("JSON 已应用（resolve_spec 补齐默认值）");
    } catch (e) {
      setJsonError(`校验请求失败：${(e as Error).message}`);
    }
  };

  // ---- export ---------------------------------------------------------------
  const exportSpec = () => {
    const blob = new Blob([`${JSON.stringify(spec, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${spec.project?.id || "midi-breakdown"}-spec.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setToast(`已导出 ${a.download}`);
  };

  // ---- render (serialized on the server) ------------------------------------
  const runRender = useCallback(
    async (kind: RenderKind, profile?: "preview" | "final", range?: [number,number]) => {
      if (renderState.running) return;
      playerRef.current?.pause();
      setPlaying(false);
      const startedAt = Date.now();
      setRenderState({ running: true, kind, profile, range, startedAt });
      setNow(startedAt);
      try {
        const body: any = { kind, spec, song: visibleSongRef.current };
        if (kind === "video" && profile) body.profile = profile;
        if(kind==="video"&&profile==="preview"&&range)body.frameRange=range;
        if (audioInfo) body.audio = { name: audioInfo.name, path: audioInfo.path };
        if (kind === "still") body.atSec = frame / fps;
        const res = await fetch("/api/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        let data: any;
        try {
          data = await res.json();
        } catch {
          data = { ok: false, code: "BAD_RESPONSE", message: `服务未返回 JSON（HTTP ${res.status}）`, logs: [] };
        }
        if (!res.ok || !data.ok) {
          setRenderState({ running: false, kind, profile, range, startedAt, elapsedMs: Date.now() - startedAt, result: data, error: data.message || data.code || `HTTP ${res.status}` });
          setToast(`渲染失败：${data.code || res.status}`);
        } else {
          setRenderState({ running: false, kind, profile, range, startedAt, elapsedMs: Date.now() - startedAt, result: data, error: undefined });
          setToast(`${renderKindLabel(kind, profile)} 渲染完成`);
        }
      } catch (e) {
          setRenderState({ running: false, kind, profile, range, startedAt, elapsedMs: Date.now() - startedAt, error: (e as Error).message });
        setToast("渲染请求失败");
      }
    },
    [audioInfo, fps, frame, renderState.running, spec],
  );

  // ---- misc UI --------------------------------------------------------------
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote(label);
    } catch {
      setCopyNote("复制失败，请手动全选复制");
    }
    setTimeout(() => setCopyNote(null), 2200);
  };

  const trackList = song?.tracks ?? [];
  const previewTimeline=getTimeline({...spec,output:{...spec.output,fps:preview.fps}},visibleSong);
  const range=selectionRange(loop.start,loop.end,previewTimeline.fps,previewTimeline.totalFrames);
  const previewAudio=audioInfo&&spec.output.includeAudio!==false?"有声（已附加录音）":"静音（未附加录音或关闭音频）";
  const taskPrompt=agentHandoff({brief,title:spec.project.title,midi:source.media.midiName,audio:source.media.audioName,meta:source.media.metaName,trackCount:trackList.length,noteCount:song?.notes?.length??0,specFile:(spec.project.id||"midi-breakdown")+"-spec.json"});
  const renderElapsed = renderState.running && renderState.startedAt ? Math.max(0, (now - renderState.startedAt) / 1000) : 0;
  const artifacts: any[] = renderState.result?.artifacts ?? [];
  const renderLogs: string[] = renderState.result?.logs ?? [];

  // Schema-derived sub-schemas for the tabs (still 100% from spec.schema.json).
  const projectSchemaResolved = useMemo(() => resolveNode(schemaRoot.properties.project, schemaRoot), [schemaRoot]);
  const themeSchema = schemaRoot.properties.theme;
  const layoutSchema = schemaRoot.properties.layout;
  const rulesSchema = schemaRoot.properties.rules;
  const blocksSchema = useMemo(() => resolveNode(schemaRoot.properties.blocks, schemaRoot), [schemaRoot]);
  const blockKeys = useMemo(() => Object.keys(blocksSchema.properties ?? {}).filter((k) => k !== "order"), [blocksSchema]);
  const restProjectSchema = useMemo(() => {
    const s = clone(projectSchemaResolved);
    for (const k of ["title", "artist", "album"]) delete s.properties?.[k];
    if (Array.isArray(s.required)) s.required = s.required.filter((k: string) => !["title", "artist", "album"].includes(k));
    return s;
  }, [projectSchemaResolved]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
            <img className="brand-logo" src={STUDIO_BRAND.logoDark} alt={`${STUDIO_BRAND.owner} logo`} />
          <div className="brand-text">
            <div className="brand-kicker">{STUDIO_BRAND.kicker}</div>
            <div className="brand-title">{STUDIO_BRAND.product}</div>
            <div className="brand-sub">{STUDIO_BRAND.tagline}</div>
          </div>
        </div>
        <div className="top-actions">
          <button type="button" className="btn agent-entry" id="helpOpen" data-testid="agent-entry" onClick={() => setHelpOpen(true)}>
            让 Agent 改当前作品<span className="agent-entry-extra"> · AI 接入</span>
          </button>
          <span className={`val-chip ${validation ? (validation.valid ? "ok" : "bad") : ""}`} id="validationChip" title="validate_spec 实时校验">
            <i /> {validation ? (validation.valid ? "Spec 有效" : `${validation.errorCount ?? validation.issues.length} 项错误`) : "校验中…"}
          </span>
          <button type="button" className="btn ghost" id="exportSpec" data-testid="export-spec" onClick={exportSpec}>
            导出 Spec JSON
          </button>
          <span className="top-sep" />
          <button type="button" className="btn soft" id="renderStill" disabled={renderState.running} onClick={() => runRender("still")}>
            渲染静帧
          </button>
          <button type="button" className="btn soft" id="renderCover" disabled={renderState.running} onClick={() => runRender("cover")}>
            渲染封面
          </button>
          <button type="button" className="btn primary" id="renderPreview" disabled={renderState.running||parseState.busy} onClick={() => runRender("video", "preview")} title={preview.width+"×"+preview.height+" · "+preview.fps+" fps · "+previewEncoding}>
            {renderState.running && renderState.kind === "video" && renderState.profile === "preview" && !renderState.range ? "渲染中…" : "整曲预览 1080"}
          </button>
          <button
            type="button"
            className="btn final-btn"
            id="renderVideo"
            disabled={renderState.running||parseState.busy||!profileModel.final.supported}
            onClick={() => {
              const ok = window.confirm(
                "确认渲染 4K 成片？\n\n请确认静帧与 1080 预览均已验收，用户已明确同意。\n\n3840×2160 · 30fps · H.264 · 目标 "+profileModel.final.bitrate+"\n首次 4K 渲染更慢。",
              );
              if (ok) runRender("video", "final");
            }}
            title={profileModel.final.summary}
          >
            {renderState.running && renderState.kind === "video" && renderState.profile === "final" ? "渲染中…" : "渲成片 4K"}
          </button>
        </div>
      </header>

      <main className="main">
        {/* ---------------- LEFT: import + presets + tracks ---------------- */}
        <aside className="panel left" aria-label="素材导入">
          <div className="panel-head">
            <div>
              <div className="eyebrow">01 / SOURCE</div>
              <h2>素材导入</h2>
            </div>
            <span className="panel-tag">MIDI → SongData</span>
          </div>
          <div className="panel-scroll">
            <ProjectTools editor={editor} restore={restore} reset={reset} toast={setToast} busy={parseState.busy}/>
            <div className="dropzone" id="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
              <div className="drop-icon">01</div>
              <div className="drop-title">拖入 MIDI / 音频 / JSON</div>
              <div className="drop-sub">MIDI 为曲谱；JSON 自动区分曲目信息与 Agent 设计。</div>
              <div className="drop-actions">
                <label className="file-btn primary-file" htmlFor="midiInput">
                  选择 .mid
                </label>
                <label className="file-btn" htmlFor="audioInput">
                  ＋ 音频
                </label>
                <label className="file-btn" htmlFor="metaInput">
                  ＋ JSON（设计 / 曲目信息）
                </label>
              </div>
              <input id="midiInput" data-testid="midi-input" className="visually-hidden" type="file" accept=".mid,.midi,audio/midi,audio/x-midi" onChange={onFileInput("midi")} />
              <input id="audioInput" data-testid="audio-input" className="visually-hidden" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={onFileInput("audio")} />
              <input id="metaInput" data-testid="meta-input" className="visually-hidden" type="file" accept=".json,application/json" onChange={onFileInput("meta")} />
              <button type="button" className="demo-link" id="demoLoad" onClick={loadDemo}>
                没带文件？载入自制 Demo 素材 →
              </button>
            </div>

            <a className="demo-link release-help" id="releaseDownload" href={STUDIO_BRAND.releaseUrl} target="_blank" rel="noreferrer">
              下载 / 更新 MidiFrame ↗
            </a>
            <div className="file-chips">
              {midiInfo ? (
                <span className="chip chip-midi" title="当前 SongData 来源">
                  <b>MIDI</b> {midiInfo.name}
                </span>
              ) : (
                <span className="chip chip-empty">
                  <b>MIDI</b> 预设自带的 demo 素材
                </span>
              )}
              {audioInfo ? (
                <span className="chip">
                  <b>AUDIO</b> {audioInfo.name} · {humanBytes(audioInfo.bytes)}
                </span>
              ) : null}
              {metaName ? (
                <span className="chip">
                  <b>META</b> {metaName}
                </span>
              ) : null}
            </div>

            {parseState.busy ? <div className="inline-status busy">调用 parse_midi 解析中…</div> : null}
            {parseState.error ? (
              <div className="inline-status error" role="alert">
                {parseState.error}
              </div>
            ) : null}
            {parseState.note && !parseState.busy && !parseState.error ? <div className="inline-status ok">{parseState.note}</div> : null}

            <VisualAssets spec={spec} setSpec={setSpec} toast={setToast}/>
            <button type="button" className="agent-callout" id="agentHint" data-testid="agent-hint" onClick={() => setHelpOpen(true)} title="这是给 AI 用的工具：打开 AI 接入面板">
              <span className="agent-entry-star">✦</span> 让 Agent 改当前作品 <span className="agent-callout-arrow">→</span>
            </button>

            <div className="section-head">
              <span className="eyebrow">PRESETS</span>
              <span className="section-note">同名 token，不同观感</span>
            </div>
            <div className="preset-list">
              {boot.presets.map((p) => (
                <button key={p.id} type="button" className={`preset-card ${presetId === p.id ? "active" : ""}`} data-preset={p.id} id={`preset-${p.id}`} onClick={() => applyPreset(p.id)}>
                  <span className="swatches" aria-hidden>
                    {p.swatch.map((c, i) => (
                      <i key={i} style={{ background: c }} />
                    ))}
                  </span>
                  <span className="preset-info">
                    <b>{p.name}</b>
                    <small>{p.note}</small>
                  </span>
                  <span className="preset-check">{presetId === p.id ? "●" : ""}</span>
                </button>
              ))}
            </div>

            <div className="section-head tracks-head">
              <span className="eyebrow">TRACKS</span>
              <span className="section-note">{trackList.length ? `${trackList.length} 条轨道 · 显示/配色` : "尚无轨道"}</span>
            </div>
            <div className="track-list" id="trackList" data-testid="track-list">
              {trackList.map((t: any) => {
                const hidden = hiddenTracks.has(t.id);
                const color = typeof spec.theme.tracks?.[t.id] === "string" ? (spec.theme.tracks[t.id] as string) : "#C4E45A";
                return (
                  <div key={t.id} className={`track-row ${hidden ? "is-hidden" : ""}`} data-track-id={t.id} data-track-name={t.name}>
                    <input
                      type="color"
                      className="track-color"
                      data-track-color={t.id}
                      aria-label={`${t.name} 颜色`}
                      value={hexForInput(color)}
                      onChange={(e) => setTrackColor(t.id, e.target.value.toUpperCase())}
                    />
                    <div className="track-text">
                      <div className="track-name">
                        {t.name}
                        <span className={`role role-${trackRoleLabel(t)}`}>{trackRoleLabel(t)}</span>
                      </div>
                      <div className="track-meta">
                        {t.instrument || "instrument —"} · {t.noteCount ?? 0} notes
                      </div>
                    </div>
                    <label className="switch" title={hidden ? "点击显示" : "点击隐藏（仅本次预览/渲染）"}>
                      <input type="checkbox" data-track-toggle={t.id} checked={!hidden} onChange={() => toggleTrack(t.id)} aria-label={`显示 ${t.name}`} />
                      <span className="switch-ui" />
                    </label>
                  </div>
                );
              })}
              {!trackList.length ? <div className="empty-note">拖入一个 .mid，或点上方“载入 Demo 素材”，轨道会出现在这里。</div> : null}
            </div>
            <div className="fineprint">
              工程 ZIP 保留隐藏轨道。单独导出的 Spec 仅含配色与设置。示例无声。
            </div>
          </div>
        </aside>

        {/* ---------------- CENTER: live Remotion Player ---------------- */}
        <section className="panel center" aria-label="实时预览台">
          <div className="review-head">
            <div>
              <div className="eyebrow">02 / LIVE CANVAS</div>
              <h2>
                实时预览台 <span className="head-meta">{spec.layout.width}×{spec.layout.height} · {fps} fps</span>
                <span className="profile-target" id="profileTarget" data-testid="profile-target" title="Player 始终是 1080p 审片预览；点右上「渲成片 4K」才走 4K 高码率成片">
                  <b>审片</b> {preview.width}×{preview.height} · {previewEncoding}
                  <i />
                  <b className={profileModel.final.supported ? "ok" : "bad"}>成片</b> {profileModel.final.label} · {profileModel.final.supported ? `${profileModel.final.width}×${profileModel.final.height} · ${profileModel.final.bitrate}` : "当前画布不支持"}
                </span>
              </h2>
            </div>
            <div className="mode-switch" role="group" aria-label="预览模式">
              <button type="button" data-preview-mode="video" className={mode === "video" ? "active" : ""} onClick={() => switchMode("video")}>
                正片
              </button>
              <button type="button" data-preview-mode="cover" className={mode === "cover" ? "active" : ""} onClick={() => switchMode("cover")}>
                封面
              </button>
            </div>
          </div>

          <div className="stage" ref={stageRef} id="playerStage" data-preview-mode-active={mode}>
            <div className="stage-backdrop" aria-hidden />
            <div
              className="player-frame"
              id="playerFrame"
              data-testid="player-frame"
              style={{ width: stageFit.width, height: stageFit.height }}
            >
              <Player
                key={playerKey}
                ref={playerRef}
                component={(mode === "cover" ? CoverComposition : Breakdown) as any}
                inputProps={{ spec, song: visibleSong } as any}
                durationInFrames={durationFrames}
                fps={fps}
                compositionWidth={spec.layout.width}
                compositionHeight={spec.layout.height}
                initialFrame={0}
                controls={false}
                loop={false}
                clickToPlay={false}
                doubleClickToFullscreen={false}
                spaceKeyToPlayOrPause={false}
                acknowledgeRemotionLicense
                style={{ width: "100%", height: "100%" }}
              />
            </div>
            {!song && mode === "video" ? <div className="stage-empty">还没有 SongData · 左侧拖入 .mid 后可预览正片</div> : null}
          </div>

          <div className="transport">
            <button type="button" className="play-btn" id="playToggle" onClick={togglePlay} disabled={mode === "cover"} aria-label={playing ? "暂停" : "播放"}>
              {playing ? "❚❚" : "▶"}
            </button>
            <div className="seek-col">
              <div className="bar-readout">
                <span className="bar-badge" id="barBadge">
                  {currentBarInfo}
                </span>
                <span className="seek-hint">{mode === "cover" ? "封面为单帧 · 切回正片可拖动时间轴" : "拖动定位 · 实时同步 midiRoll 与歌词"}</span>
              </div>
              <input
                id="seekSlider"
                data-testid="seek-slider"
                type="range"
                min={0}
                max={Math.max(0, durationFrames - 1)}
                step={1}
                value={Math.min(frame, Math.max(0, durationFrames - 1))}
                disabled={mode === "cover"}
                onChange={(e) => seekTo(nearest(Number(e.target.value)/fps,points)*fps)}
                aria-label="时间轴"
              />
              <div className="seek-ends">
                <span>00:00</span>
                <span>{timecode(totalSec)}</span>
              </div>
            </div>
            <div className="readouts">
              <div className="readout">
                <small>FRAME</small>
                <b id="frameReadout" data-testid="frame-readout">
                  {String(frame).padStart(4, "0")} <em>/ {String(Math.max(0, durationFrames - 1)).padStart(4, "0")}</em>
                </b>
              </div>
              <div className="readout">
                <small>TIME</small>
                <b id="timeReadout">
                  {timecode(frame / fps)} <em>/ {timecode(totalSec)}</em>
                </b>
              </div>
            </div>
          </div>

          <SyncControls project={project} edit={edit} frame={frame} tl={tl} cover={mode==="cover"}
            playing={playing} seek={seekGlobalSec} points={points} toast={setToast}
              outputHint={"整曲 "+tl.totalSeconds.toFixed(2)+"s · "+previewAudio}
              rangeHint={range?((range[1]-range[0]+1)/previewTimeline.fps).toFixed(2)+"s · "+previewAudio:"先在时间轴设置入点、出点"}
              canRenderRange={Boolean(range&&song&&!renderState.running&&!parseState.busy)}
              onRenderRange={()=>range&&runRender("video","preview",range)}/>

          {renderState.running || renderState.result || renderState.error ? (
            <div className={`render-task ${renderState.running ? "is-running" : renderState.error ? "is-error" : "is-done"}`} data-testid="render-status" data-state={renderState.running ? "running" : renderState.error ? "error" : "done"} id="renderStatus">
              <div className="render-main">
                {renderState.running ? (
                  <>
                    <div className="render-title">
                      <span className="spinner" /> 正在渲染 {renderState.range?"选段 · ":""}{renderKindLabel(renderState.kind, renderState.profile)}… <b>{renderElapsed.toFixed(1)}s</b>
                    </div>
                    <div className="progress indeterminate" aria-label="渲染中">
                      <i />
                    </div>
                    <div className="render-sub">后端串行队列 · dispatchTool → {renderState.kind === "cover" ? "render_cover" : renderState.kind === "still" ? "render_still" : "render_video"}。首次渲染需启动 Chrome Headless Shell。</div>
                  </>
                ) : renderState.error ? (
                  <>
                    <div className="render-title err">渲染失败 · {renderState.error}</div>
                    <div className="render-sub">
                      {renderState.result?.code ? <code>{renderState.result.code}</code> : null} {renderState.result?.message || ""}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="render-title ok">
                      渲染完成 · {renderState.range?"选段 · ":""}{renderKindLabel(renderState.kind, renderState.profile)} · {(Number(renderState.elapsedMs) / 1000).toFixed(1)}s
                    </div>
                    <div className="product-row">
                      {artifacts.map((a) => (
                        <a key={a.path} className="product-link" href={a.url ?? "#"} target="_blank" rel="noreferrer" data-artifact-link={a.kind}>
                          打开 {String(a.kind || "产物").toUpperCase()} · {humanBytes(a.bytes)} ↗
                        </a>
                      ))}
                      {artifacts[0]?.path ? <code className="product-path" title={artifacts[0].path}>{artifacts[0].path}</code> : null}
                    </div>
                    {artifacts.some((a) => a.kind === "mp4") && artifacts.find((a) => a.kind === "mp4")?.hasAudio !== undefined ? (
                      <div className="render-sub">
                        视频 {renderState.result?.metrics?.width ?? "—"}×{renderState.result?.metrics?.height ?? "—"} · {renderState.result?.metrics?.frames ?? "—"} 帧 · {Number(renderState.result?.metrics?.durationSec ?? 0).toFixed(2)}s
                        {renderState.result?.metrics?.bitRate ? ` · ${(Number(renderState.result.metrics.bitRate) / 1_000_000).toFixed(1)} Mbps` : ""}
                        {renderState.result?.metrics?.profile ? ` · ${renderState.result.metrics.profile}${renderState.result.metrics.scale ? ` ×${renderState.result.metrics.scale}` : ""}` : ""} · 音频：{renderState.result?.metrics?.audioMuxed ? "已混流" : "无（静音）"}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              {renderLogs.length ? (
                <details className="render-logs">
                  <summary>渲染日志 ({renderLogs.length})</summary>
                  <pre>{renderLogs.join("\n")}</pre>
                </details>
              ) : null}
            </div>
          ) : null}

          <div className="center-foot">
            <span>
              <i className="dot" /> Remotion Player · 改 spec 即时重绘，不需要等命令行静帧
            </span>
            <span className="mono">{mode === "cover" ? "CoverComposition" : "Breakdown"}</span>
          </div>
        </section>

        {/* ---------------- RIGHT: schema-driven inspector ---------------- */}
        <aside className="panel right" aria-label="参数面板">
          <div className="inspector-head">
            <div>
              <div className="eyebrow">03 / INSPECTOR</div>
              <h2>
                参数面板 <span className="head-meta">schema → form</span>
              </h2>
            </div>
            <button type="button" className={`btn tiny ${jsonMode ? "active" : ""}`} id="jsonModeToggle" onClick={() => (jsonMode ? setJsonMode(false) : openJsonMode())}>
              {jsonMode ? "表单模式" : "切换 JSON 模式"}
            </button>
          </div>

          {!jsonMode ? (
            <>
              <div className="tabs" role="tablist" aria-label="参数分组">
                <button type="button" role="tab" data-tab="theme" className={tab === "theme" ? "active" : ""} onClick={() => setTab("theme")}>
                  主题
                </button>
                <button type="button" role="tab" data-tab="layout" className={tab === "layout" ? "active" : ""} onClick={() => setTab("layout")}>
                  布局与规则
                </button>
                <button type="button" role="tab" data-tab="blocks" className={tab === "blocks" ? "active" : ""} onClick={() => setTab("blocks")}>
                  区块
                </button>
                <button type="button" role="tab" data-tab="narration" className={tab === "narration" ? "active" : ""} onClick={() => setTab("narration")}>
                  解说词
                  {Array.isArray(spec.narration?.cues) && spec.narration.cues.length > 0 ? <span className="tab-count">{spec.narration.cues.length}</span> : null}
                </button>
                <span className="tab-note">由 spec.schema.json 动态生成</span>
              </div>

              <div className="inspector-scroll" id="inspectorScroll">
                {tab === "theme" ? (
                  <>
                    <div className="form-section quick-project">
                      <div className="section-head">
                        <span className="eyebrow">PROJECT</span>
                        <span className="section-note">直接改，Player 立即重绘</span>
                      </div>
                      <label className="field">
                        <span className="field-label">标题 Title</span>
                        <input type="text" data-path="project.title" id="projectTitle" value={spec.project?.title ?? ""} onChange={(e) => patchSpec(["project", "title"], e.target.value)} />
                      </label>
                      <div className="two-col">
                        <label className="field">
                          <span className="field-label">艺人 Artist</span>
                          <input type="text" data-path="project.artist" value={spec.project?.artist ?? ""} onChange={(e) => patchSpec(["project", "artist"], e.target.value)} />
                        </label>
                        <label className="field">
                          <span className="field-label">专辑 Album</span>
                          <input type="text" data-path="project.album" value={spec.project?.album ?? ""} onChange={(e) => patchSpec(["project", "album"], e.target.value)} />
                        </label>
                      </div>
                    </div>
                    <div className="form-section">
                      <SchemaField schema={themeSchema} root={schemaRoot} value={spec.theme} path={["theme"]} onChange={patchSpec} fontOptions={fontOptions(spec)} />
                    </div>
                    <details className="form-details">
                      <summary>更多项目字段与文案（project / copy）</summary>
                      <SchemaField schema={restProjectSchema} root={schemaRoot} value={spec.project} path={["project"]} onChange={patchSpec} fontOptions={fontOptions(spec)} />
                    </details>
                  </>
                ) : null}

                {tab === "layout" ? (
                  <>
                    <div className="form-section">
                      <div className="section-head">
                        <span className="eyebrow">ASPECT</span>
                        <span className="section-note">改 width/height 即改画布；竖屏版式仍需调 columns</span>
                      </div>
                      <div className="aspect-row">
                        <button type="button" className={`aspect-btn ${spec.layout.width === 1920 && spec.layout.height === 1080 ? "active" : ""}`} data-aspect="16:9" onClick={() => { patchSpec(["layout", "width"], 1920); patchSpec(["layout", "height"], 1080); }}>
                          16:9 · 1920×1080
                        </button>
                        <button type="button" className={`aspect-btn ${spec.layout.width === 1080 && spec.layout.height === 1920 ? "active" : ""}`} data-aspect="9:16" onClick={() => setAspect(spec, "9:16", setSpec)}>
                          9:16 · 1080×1920
                        </button>
                        <button type="button" className={`aspect-btn ${spec.layout.width === 1440 && spec.layout.height === 1080 ? "active" : ""}`} data-aspect="4:3" onClick={() => setAspect(spec, "4:3", setSpec)}>
                          4:3 · 1440×1080
                        </button>
                      </div>
                      <SchemaField schema={layoutSchema} root={schemaRoot} value={spec.layout} path={["layout"]} onChange={patchSpec} fontOptions={fontOptions(spec)} />
                    </div>
                    <div className="form-section">
                      <SchemaField schema={rulesSchema} root={schemaRoot} value={spec.rules} path={["rules"]} onChange={patchSpec} fontOptions={fontOptions(spec)} />
                    </div>
                    <details className="form-details">
                      <summary>输出 Output 与动效 Motion</summary>
                      <SchemaField schema={schemaRoot.properties.output} root={schemaRoot} value={spec.output} path={["output"]} onChange={patchSpec} fontOptions={fontOptions(spec)} />
                      <SchemaField schema={schemaRoot.properties.motion} root={schemaRoot} value={spec.motion} path={["motion"]} onChange={patchSpec} fontOptions={fontOptions(spec)} />
                    </details>
                  </>
                ) : null}

                {tab === "blocks" ? (
                  <>
                  {schemaRoot.properties.effects && <details className="form-details" id="editorEffects">
                    <summary>演奏效果与镜头</summary>
                    <SchemaField schema={schemaRoot.properties.effects} root={schemaRoot} value={spec.effects??{}} path={["effects"]} onChange={patchSpec} fontOptions={fontOptions(spec)}/>
                  </details>}
                  <BlocksPanel
                    spec={spec}
                    setSpec={setSpec}
                    schemaRoot={schemaRoot}
                    blocksSchema={blocksSchema}
                    blockKeys={blockKeys}
                    setToast={setToast}
                  />
                  </>
                ) : null}

                {tab === "narration" ? (
                  <NarrationPanel
                    spec={spec}
                    song={visibleSong}
                    frame={frame}
                    mode={mode}
                    onCuesChange={(cues) => patchSpec(["narration", "cues"], cues)}
                    onSeekSec={seekGlobalSec}
                    snapPoints={points}
                    onApplySpec={(next) => setSpec(next)}
                    onToast={setToast}
                  />
                ) : null}
              </div>

              <div className="inspector-foot">
                {validation && !validation.valid ? (
                  <div className="issues">
                    {validation.issues.slice(0, 4).map((i: any, idx: number) => (
                      <div key={idx} className="issue">
                        <code>{i.path || "/"}</code> {i.message}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="foot-line">
                    <span>
                      <i className="dot" /> validate_spec：{validation ? (validation.valid ? "通过" : "未通过") : "…"}
                    </span>
                    <span className="mono" title="unknown tokens are passed through">
                      未知 token 透传 · style 覆盖
                    </span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="json-mode" id="jsonMode">
              <div className="json-hint">
                <b>JSON 模式</b> · 粘贴整段 Spec → 服务端 <code>/api/validate</code> 走 <code>validate_spec</code> + <code>resolve_spec</code>。未知 token 会保留。
              </div>
              <textarea id="jsonEditor" className="json-editor" spellCheck={false} value={jsonText} onChange={(e) => setJsonText(e.target.value)} />
              {jsonError ? (
                <pre className="json-error" role="alert">
                  {jsonError}
                </pre>
              ) : null}
              <div className="json-actions">
                <button type="button" className="btn ghost" onClick={() => setJsonMode(false)}>
                  取消
                </button>
                <button type="button" className="btn primary" id="jsonApply" onClick={applyJson}>
                  校验并应用
                </button>
              </div>
            </div>
          )}
        </aside>
      </main>

      {helpOpen ? (
        <div className="modal-backdrop" id="helpModal" role="dialog" aria-modal="true" aria-label="给 Agent 用的接入方式" onClick={(e) => { if (e.target === e.currentTarget) setHelpOpen(false); }}>
          <div className="modal agent-modal">
            <div className="modal-head">
              <div>
                <div className="eyebrow">AI-FIRST · HANDOFF</div>
                <h2>这是给 AI 用的工具：把接入方式交给你的 Agent</h2>
              </div>
              <button type="button" className="btn ghost" id="helpClose" onClick={() => setHelpOpen(false)}>
                关闭 ✕
              </button>
            </div>
            <section className="agent-quick" id="agentQuick">
              <b>一句话交接当前作品</b>
              <p>{spec.project.title||"未命名"} · {trackList.length} 条轨道 · {song?.notes?.length??0} 个音符</p>
              <label htmlFor="agentBrief">你想怎么改？</label>
              <textarea id="agentBrief" rows={2} value={brief} onChange={e=>setBrief(e.target.value)} placeholder="例如：做成深夜橙蓝风，左栏放大，先给我一秒样片"/>
              <div className="modal-row">
                <button type="button" className="btn primary" id="copyTask" onClick={()=>copyText(taskPrompt,"task")}>复制当前任务{copyNote==="task"?" · 已复制 ✓":""}</button>
                <button type="button" className="btn soft" id="downloadTaskSpec" onClick={exportSpec}>下载当前设计 JSON</button>
              </div>
              <p>把任务、下载的设计 JSON 和原始 MIDI/音频交给 Agent。将 Agent 返回的完整设计 JSON 拖回本站，对比后应用；不用改代码。</p>
              <details className="agent-preview-task"><summary>查看复制的任务文字</summary><textarea id="taskPreview" readOnly rows={8} value={taskPrompt}/></details>
            </section>
            <details id="agentAdvanced" className="agent-advanced"><summary>进阶：安装 MCP / CLI、完整技术协议</summary>
            <p className="modal-lead">
              Studio 只是给人看的预览 / 调参台；真正干活的是<b>宿主 Agent</b>。把下面任一方式交给它，让它自己读 Spec、跑渲染 —— <b>MCP 最推荐</b>；不接 MCP 也能用 CLI / API。
            </p>
            <div className="release-help-panel">
              <a className="btn soft" href={STUDIO_BRAND.releaseUrl} target="_blank" rel="noreferrer">最新版下载 ↗</a>
              <div>不需要 Git：打开下载页，在 Assets 下选择文件名以 studio-win64.zip 结尾的文件（不是 Source code），完整解压，安装 Node.js 20 或更新版本，再双击「点我启动.bat」。</div>
            </div>
            <div className="agent-workflow" id="agentWorkflow" data-testid="agent-workflow">
              <div className="agent-workflow-head">
                <b>Agent 工作流 · 硬门禁</b>
                <span>先审片，后成片</span>
              </div>
              <div className="agent-flow-steps">
                <span>① describe_capabilities</span>
                <span>② get_schema(spec)</span>
                <span>③ parse_midi</span>
                <span>④ validate_spec / resolve_spec</span>
                <span>⑤ render_cover（可选）→ render_still 1080 → inspect_frame</span>
                <span className="gate">⑥ 用户确认静帧 / 预览验收通过</span>
                <span>⑦ render_video preview 1080 → inspect_frame 抽帧验收</span>
                <span className="gate final">⑧ 验收通过且用户点头 → render_video（spec.output.profile=final）4K 高码率</span>
              </div>
              <div className="agent-flow-rule">
                <b>禁止</b>：没确认静帧 / 预览就直接渲 4K；禁止静默降分辨率 / 降档；禁止 1080 放大冒充 4K。preview=1920×1080 低码率；final=3840×2160，视频 ≥32 Mbps（目标 40–60 Mbps）。4K 前用户没点头必须先问。
              </div>
            </div>
            <div className="agent-grid">
              <section className="agent-card" id="agentMcpCard">
                <div className="agent-card-head">
                  <span className="agent-num">01</span>
                  <div>
                    <h3>MCP <em>推荐给宿主 Agent</em></h3>
                    <p>
                      stdio JSON-RPC 2.0，无 HTTP、无端口；stdout 专用于协议，日志走 stderr。需要 <b>Node.js ≥ 20</b>；在 kit 根目录执行 <code>npm install</code> 装依赖；源码包先 <code>npm run build</code>（可运行包已带 <code>dist/</code>）。启动命令就是 <code>node dist/mcp/server.js</code>，等价于 <code>npm run mcp</code>。
                    </p>
                  </div>
                </div>
                <div className="modal-label">
                  MCP 配置 · 粘到宿主 Agent 的 <code>mcpServers</code> <span>{copyNote === "mcp" ? "已复制 ✓" : ""}</span>
                </div>
                <pre className="mcp" id="helpMcp">{boot.mcpConfigDisplay}</pre>
                <div className="agent-copy-row">
                  <button type="button" className="btn primary" id="copyMcp" onClick={() => copyText(boot.mcpConfig, "mcp")}>
                    复制 MCP 配置
                  </button>
                  <span className="agent-copy-hint">
                    复制内容会填入本机绝对路径，可直接粘贴运行；界面显示 <code>&lt;path-to-kit&gt;</code> 占位，避免把机器路径带进截图。
                  </span>
                </div>
              </section>
              <section className="agent-card" id="agentCliCard">
                <div className="agent-card-head">
                  <span className="agent-num">02</span>
                  <div>
                    <h3>CLI / API <em>不接 MCP 也能跑</em></h3>
                    <p>
                      同一个工具层的机器接口。CLI 的 stdout <b>只有一行 JSON</b>（日志走 stderr，<code>ok:true</code> 才 exit 0）；TypeScript API 用 <code>dist/api.js</code> 的 <code>dispatchTool(name, args)</code>，与 MCP / CLI 完全同一实现。
                    </p>
                  </div>
                </div>
                <div className="modal-label">
                  最短可用命令 · 在 kit 根目录执行 <span>{copyNote === "cli" ? "已复制 ✓" : ""}</span>
                </div>
                <pre className="mcp" id="helpCli">{boot.cliCommands.join("\n")}</pre>
                <div className="agent-copy-row">
                  <button type="button" className="btn soft" id="copyCli" onClick={() => copyText(boot.cliCommands.join("\n"), "cli")}>
                    复制 CLI 命令
                  </button>
                  <span className="agent-copy-hint">
                    真实入口：<code>describe_capabilities</code> → <code>validate_spec</code> → <code>parse_midi</code> → <code>render_*</code>；<code>npm run demo</code> 跑全套。
                  </span>
                </div>
              </section>
            </div>
            <section className="agent-card agent-prompt-card">
              <div className="agent-card-head">
                <span className="agent-num">03</span>
                <div>
                  <h3>复制给 Agent 的 Prompt <em>直接粘贴给宿主 Agent</em></h3>
                  <p>
                    写明输入（midi / meta / audio / 文案）、工具流程、只改 spec 不改组件、缺省数据不编造，以及必须交付 artifacts + metrics + warnings。
                  </p>
                </div>
              </div>
              <textarea readOnly id="helpPrompt" className="agent-prompt" value={boot.prompt} rows={11} onFocus={(e) => e.currentTarget.select()} />
              <div className="modal-row">
                <button type="button" className="btn primary" id="copyPrompt" onClick={() => copyText(boot.prompt, "prompt")}>
                  复制给 Agent 的 Prompt{copyNote === "prompt" ? " · 已复制 ✓" : ""}
                </button>
                <a className="btn ghost" href={boot.guideUrl} target="_blank" rel="noreferrer">
                  docs/AI_USAGE.md ↗
                </a>
                <a className="btn ghost" href={boot.repoUrl} target="_blank" rel="noreferrer">
                  GitHub ↗
                </a>
              </div>
            </section>
            <section className="agent-selfcheck" id="agentSelfCheck">
              <div className="agent-selfcheck-head">
                <div>
                  <div className="eyebrow">SELF-CHECK · 3 STEPS</div>
                  <b>接入成功后，让 Agent 先跑这 3 步再动手</b>
                </div>
                <span>命令复制到终端即可；在 MCP 里则按同名工具调用。</span>
              </div>
              <ol>
                {boot.selfChecks.map((s) => (
                  <li key={s.id} data-selfcheck={s.id}>
                    <div className="selfcheck-line">
                      <b>{s.label}</b>
                      <code>{s.command}</code>
                    </div>
                    <div className="selfcheck-expect">期望：{s.expect}</div>
                  </li>
                ))}
              </ol>
            </section>
            <p className="modal-fine">
              Player 可实时预览，封面 / 静帧 / MP4 仍由后端 Remotion 渲染。示例素材为项目自制 MIDI，不含真实歌曲。自 v0.3.1 起，本项目自有内容采用 <a href={STUDIO_BRAND.licenseUrl} target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a>（署名、非商业性使用、相同方式共享）；已发布旧版本的许可保持不变。Remotion 等第三方组件继续使用各自许可证。
            </p>
            </details>
          </div>
        </div>
      ) : null}

      {designReview&&<div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="设计前后对比" id="designReview">
        <div className="modal design-review-modal">
          <h2>对比 Agent 返回的设计</h2>
          <p>{designReview.name} · 同一播放位置 {designReview.atSec.toFixed(2)}s · 保留原 MIDI、录音和校时。</p>
          <div className="design-comparison">
            {[["修改前",designReview.before],["修改后",designReview.after]].map(([label,item])=>{
              const visual=item as ResolvedSpec;
              const timeline=getTimeline(visual,visibleSong);
              return <div key={label as string}>
                <b>{label as string} · {visual.project.title||"未命名"}</b>
                <Player component={Breakdown as any} inputProps={{spec:visual,song:visibleSong} as any}
                  durationInFrames={timeline.totalFrames} fps={timeline.fps}
                  compositionWidth={visual.layout.width} compositionHeight={visual.layout.height}
                  initialFrame={Math.min(timeline.totalFrames-1,Math.round(designReview.atSec*timeline.fps))}
                  controls={false} style={{width:"100%",aspectRatio:visual.layout.width+"/"+visual.layout.height}}/>
              </div>;
            })}
          </div>
          <div className="modal-row">
            <button className="btn ghost" id="cancelDesign" onClick={()=>{setDesignReview(null);setParseState({busy:false,error:null,note:"已取消，当前工程不变"});}}>取消</button>
            <button className="btn primary" id="applyDesign" onClick={()=>{
              if(currentProject.current.spec!==designReview.before){setDesignReview(null);setParseState({busy:false,error:"工程已经变化，请重新导入此设计；原工程已保留。"});return;}
              setSpec(designReview.after);setDesignReview(null);
              setParseState({busy:false,error:null,note:"新设计已应用："+designReview.name+" · 可撤销"});
              setToast("新设计已应用，Ctrl+Z 或点撤销恢复");
            }}>应用新设计（可撤销）</button>
          </div>
        </div>
      </div>}

      {toast ? (
        <div className="toast" id="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

/** Font stacks come from the boot presets + the current theme; no hidden font list. */
function fontOptions(spec: ResolvedSpec): string[] {
  const out = new Set<string>();
  for (const p of boot.presets) {
    for (const v of Object.values(p.spec.theme?.fonts ?? {})) if (typeof v === "string") out.add(v);
  }
  for (const v of Object.values(spec.theme?.fonts ?? {})) if (typeof v === "string") out.add(v);
  for (const f of ["Arial, Helvetica, sans-serif", "Georgia, 'Songti SC', SimSun, serif", "'Segoe UI', 'Microsoft YaHei', sans-serif", "Consolas, 'Courier New', monospace"]) out.add(f);
  return Array.from(out);
}

function setAspect(spec: ResolvedSpec, aspect: "16:9" | "9:16" | "4:3", setSpec: (updater: (prev: ResolvedSpec) => ResolvedSpec) => void) {
  setSpec((prev) => {
    let next = prev;
    if (aspect === "16:9") next = setAt(setAt(next, ["layout", "width"], 1920), ["layout", "height"], 1080);
    else if (aspect === "4:3") next = setAt(setAt(next, ["layout", "width"], 1440), ["layout", "height"], 1080);
    else {
      next = setAt(setAt(next, ["layout", "width"], 1080), ["layout", "height"], 1920);
      // Necessary column changes for a usable portrait preview; the rest is still spec-driven.
      next = setAt(next, ["layout", "columns"], { left: 360, right: 636, gap: 20 });
      next = setAt(next, ["layout", "margin"], { top: 24, right: 20, bottom: 20, left: 20 });
      next = setAt(next, ["layout", "safeArea"], { top: 40, right: 32, bottom: 32, left: 32 });
    }
    return next;
  });
}

/* -------------------------------------------------------------------------- */
/*  Blocks tab: order (drag + up/down) + schema-generated props/style per block */
/* -------------------------------------------------------------------------- */
function BlocksPanel(props: {
  spec: ResolvedSpec;
  setSpec: (updater: (prev: ResolvedSpec) => ResolvedSpec) => void;
  schemaRoot: any;
  blocksSchema: any;
  blockKeys: string[];
  setToast: (s: string | null) => void;
}) {
  const { spec, setSpec, schemaRoot, blocksSchema, blockKeys, setToast } = props;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const order: string[] = Array.isArray(spec.blocks?.order) ? spec.blocks.order.filter((x: any) => typeof x === "string") : [];
  const allKnown = Array.from(new Set([...order, ...blockKeys]));
  const missing = blockKeys.filter((k) => !order.includes(k));

  const setOrder = (next: string[]) => {
    setSpec((prev) => ({ ...prev, blocks: { ...prev.blocks, order: next } }));
  };
  const move = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) return;
    const next = order.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setOrder(next);
    setToast(`区块顺序：${next.join(" → ")}`);
  };
  const toggleBlock = (key: string, enabled: boolean) => {
    setSpec((prev) => {
      const current = (prev.blocks as any)[key];
      if (!enabled) {
        if (current == null) return prev;
        return { ...prev, blocks: { ...prev.blocks, [key]: { ...current, enabled: false } } };
      }
      if (current != null) return { ...prev, blocks: { ...prev.blocks, [key]: { ...current, enabled: true } } };
      const blockSchema = resolveNode(blocksSchema.properties?.[key], schemaRoot);
      const nonNull = (blockSchema.oneOf ?? blockSchema.anyOf ?? []).map((b: any) => resolveNode(b, schemaRoot)).find((b: any) => b.type !== "null") ?? blockSchema;
      const seed: any = { enabled: true, props: {}, style: {} };
      for (const [pk, ps] of Object.entries(nonNull.properties?.props?.properties ?? {})) {
        const p = resolveNode(ps, schemaRoot);
        if (p.default !== undefined) seed.props[pk] = clone(p.default);
        else if (p.type === "boolean") seed.props[pk] = true;
      }
      return { ...prev, blocks: { ...prev.blocks, [key]: seed } };
    });
  };
  const removeFromOrder = (key: string) => setOrder(order.filter((k) => k !== key));
  const addToOrder = (key: string) => setOrder([...order, key]);

  return (
    <div className="blocks-panel" data-testid="blocks-panel">
      <div className="form-section">
        <div className="section-head">
          <span className="eyebrow">ORDER</span>
          <span className="section-note">拖动 ≡ 或用 ↑ ↓ · 顺序写入 blocks.order</span>
        </div>
        <div className="order-list" id="orderList">
          {order.map((key, i) => {
            const label = key === "cover" ? "封面 Cover" : key === "header" ? "页眉 Header" : key === "midiRoll" ? "谱面 MIDI Roll" : key === "lyrics" ? "歌词 Lyrics" : key === "footer" ? "页脚 Footer" : key === "endCard" ? "片尾 End Card" : key === "overlay" ? "叠层 Overlay" : key;
            return (
              <div
                key={key}
                className={`order-item ${dragIndex === i ? "dragging" : ""}`}
                data-order-key={key}
                data-order-index={i}
                draggable
                onDragStart={(e) => {
                  setDragIndex(i);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(i));
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragIndex ?? Number(e.dataTransfer.getData("text/plain"));
                  if (Number.isFinite(from)) move(from, i);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
              >
                <span className="drag-handle" aria-hidden>
                  ⠿
                </span>
                <span className="order-num">{String(i + 1).padStart(2, "0")}</span>
                <span className="order-name">{label}</span>
                <span className="order-key">{key}</span>
                <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`上移 ${key}`} data-order-up={key}>
                  ↑
                </button>
                <button type="button" className="icon-btn" disabled={i === order.length - 1} onClick={() => move(i, i + 1)} aria-label={`下移 ${key}`} data-order-down={key}>
                  ↓
                </button>
                <button type="button" className="icon-btn" onClick={() => removeFromOrder(key)} aria-label={`从顺序移除 ${key}`} title="从 blocks.order 移除（不删除 props）">
                  ✕
                </button>
              </div>
            );
          })}
        </div>
        {missing.length ? (
          <div className="order-add">
            <span className="field-value">未加入顺序：</span>
            {missing.map((k) => (
              <button key={k} type="button" className="mini" data-add-block={k} onClick={() => addToOrder(k)}>
                ＋ {k}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {order
        .filter((key) => blockKeys.includes(key) || (spec.blocks as any)[key] !== undefined)
        .map((key) => {
          const rawVal = (spec.blocks as any)[key];
          const active = rawVal != null && rawVal.enabled !== false;
          const label = key === "cover" ? "封面 Cover" : key === "header" ? "页眉 Header" : key === "midiRoll" ? "谱面 MIDI Roll" : key === "lyrics" ? "歌词 Lyrics" : key === "footer" ? "页脚 Footer" : key === "endCard" ? "片尾 End Card" : key === "overlay" ? "叠层 Overlay" : key;
          const blockSchema = blocksSchema.properties?.[key] ? resolveNode(blocksSchema.properties[key], schemaRoot) : null;
          const nonNull = blockSchema ? ((blockSchema.oneOf ?? blockSchema.anyOf ?? []).map((b: any) => resolveNode(b, schemaRoot)).find((b: any) => b.type !== "null") ?? blockSchema) : null;
          return (
            <div key={key} className={`block-card ${active ? "" : "is-off"}`} data-block-card={key}>
              <div className="block-card-head">
                <label className="block-toggle">
                  <input type="checkbox" data-path={`blocks.${key}.enabled`} data-block-enabled={key} checked={active} onChange={(e) => toggleBlock(key, e.target.checked)} />
                  <span className="switch-ui" />
                </label>
                <div className="block-title">
                  <b>{label}</b>
                  <span className="order-key">{key}</span>
                </div>
                <span className={`state-pill ${active ? "on" : "off"}`}>{active ? "启用" : "关闭 / null"}</span>
              </div>
              {active && nonNull ? (
                <details className="block-fields" open={key === "midiRoll" || key === "header"}>
                  <summary>props / style（schema 生成）</summary>
                  {nonNull.properties?.props ? (
                    <SchemaField schema={nonNull.properties.props} root={schemaRoot} value={(rawVal as any).props} path={["blocks", key, "props"]} onChange={(p, v) => setSpec((prev) => setAt(prev, p, v))} fontOptions={fontOptions(spec)} />
                  ) : null}
                  {nonNull.properties?.style ? (
                    <SchemaField schema={nonNull.properties.style} root={schemaRoot} value={(rawVal as any).style ?? {}} path={["blocks", key, "style"]} onChange={(p, v) => setSpec((prev) => setAt(prev, p, v))} fontOptions={fontOptions(spec)} />
                  ) : null}
                </details>
              ) : (
                <div className="block-off-note">{active ? "schema 未声明该自定义块；props 可在 JSON 模式编辑。" : "已关闭：补间动画/布局会跳过此块。打开开关可继续编辑 props。"}</div>
              )}
            </div>
          );
        })}
      <div className="fineprint">
        区块顺序与开关都写入 <code>blocks.order</code> / <code>blocks.&lt;id&gt;.enabled</code>；自定义块可用 <code>registerBlock()</code> 代码级注册（见 docs/SPEC.md）。
      </div>
    </div>
  );
}
