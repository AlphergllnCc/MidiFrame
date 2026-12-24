import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { ResolvedSpec, SongData } from "../../src/spec/types.js";

export interface Media {
  midiName?: string; midiBase64?: string;
  audioName?: string; audioBase64?: string;
  metaName?: string; metaText?: string;
}
export interface Source {
  id: string;
  song: SongData | null;
  media: Media;
  audio: {name: string; path: string; bytes?: number} | null;
}
export interface Project {
  source: Source;
  spec: ResolvedSpec;
  presetId: string;
  hidden: string[];
  loop: {start: number; end: number; enabled: boolean};
  snap: "off" | "bar" | "beat";
}
export const defaultLoop = {start: 0, end: 0, enabled: false};
const fileKey = (s: string) => s.split(/[/\\]/).pop()?.replace(/[^\w.\-\u3000-\u9fff]/gu, "_").slice(-100) || "asset";
export function fromBase64(raw: string): Uint8Array<ArrayBuffer> {
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function base64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x6000) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000))));
  return parts.join("");
}
const limit = 256 * 1024 * 1024;
const fileTypes: Record<string,string> = {
  "image/svg+xml":"svg","image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif","image/avif":"avif","image/bmp":"bmp",
  "font/woff":"woff","font/woff2":"woff2","font/ttf":"ttf","font/otf":"otf","application/vnd.ms-fontobject":"eot",
};
type Files = Record<string, Uint8Array>;
const json = (o: any) => strToU8(JSON.stringify(o, null, 2) + "\n");
const absPath = /^(?:file:|[a-z]:[\\/]|\\\\|\/(?:Users|home|mnt|tmp|var|Volumes|private|opt|root)\/)/i;

// Only the explicit asset slots are remapped. A lyric / cue equal to a filename stays text.
function mapAssets(spec: any, convert: (v: string) => string) {
  const cover = spec.blocks?.cover?.props;
  const end = spec.blocks?.endCard?.props;
  const change = (o: any, k: string) => {
    if (o && typeof o[k] === "string" && o[k]) o[k] = convert(o[k]);
  };
  for (const o of [cover, end]) {
    change(o, "image"); change(o?.background,"image"); change(o,"logo"); change(o?.logo,"src");
  }
  for (const f of Object.values(spec.theme?.fonts ?? {})) change(f,"src");
}

export function projectZip(p: Project): Blob {
  const files: Files = {};
  const {media} = p.source;
  const spec = structuredClone(p.spec);
  const song = structuredClone(p.source.song);
  if (!song) throw Error("请先载入歌曲");
  const refs: Record<string, string> = {};
  if (media.midiBase64) files[refs.midi = "assets/score.mid"] = fromBase64(media.midiBase64);
  if (media.metaText) files[refs.meta = "assets/meta.json"] = strToU8(media.metaText);
  if (media.audioBase64) {
    const ext = (media.audioName || "").match(/\.(mp3|ogg|m4a|wav|aac|flac|opus|webm)$/i)?.[1] || "bin";
    files[refs.audio = "assets/audio." + ext] = fromBase64(media.audioBase64);
    spec.output.audio = {...spec.output.audio, path: refs.audio};
    song.audio = {...(typeof song.audio === "object" ? song.audio : {}), path: refs.audio};
  } else if (spec.output.audio?.path || song.audio || spec.audio) {
    throw Error("请先从素材区附加音频文件，再导出可移植工程");
  }
  delete spec.song;
  delete spec.audio;
  delete spec.project.assetBaseDir;
  const bundled: Record<string, string> = {};
  const seen = new Map<string,string>();
  mapAssets(spec, (value) => {
    if (seen.has(value)) return seen.get(value)!;
    const match = /^data:([^;,]+);base64,/i.exec(value);
    if (!match || !Object.hasOwn(fileTypes, match[1])) throw Error("封面、标志或字体仍是外部引用，请先在素材区嵌入文件");
    const path = "assets/media-" + (seen.size + 1) + "." + fileTypes[match[1]];
    files[path] = fromBase64(value.slice(match[0].length));
    bundled[path] = match[1];
    seen.set(value, path);
    return path;
  });
  const portable = (value: any) => strToU8(JSON.stringify(value, (key,s) => {
    if (typeof s !== "string" || !absPath.test(s)) return s;
    if (["text","translation","title"].includes(key)) throw Error("文本中包含本机路径，请检查后再导出");
    return fileKey(s);
  },2) + "\n");
  files["spec.json"] = portable(spec);
  files["song.json"] = portable(song);
  if (refs.meta) files[refs.meta] = portable(JSON.parse(media.metaText!));
  files["narration.json"] = json({timeBase:"global-sec",narration:spec.narration ?? {cues:[]}});
  files["manifest.json"] = json({
    format:"MidiFrame",version:1, spec:"spec.json", song:"song.json", narration:"narration.json",
    refs,bundled, names:{midi:media.midiName && fileKey(media.midiName), meta:media.metaName && fileKey(media.metaName),audio:media.audioName && fileKey(media.audioName)},
    editor:{presetId:p.presetId,hidden:p.hidden,snap:p.snap,loop:p.loop},
  });
  if (Object.values(files).reduce((s,v) => s + v.length,0) > limit) throw Error("工程数据超过 256 MiB，请精简素材后再试");
  return new Blob([new Uint8Array(zipSync(files,{level:0}))],{type:"application/zip"});
}

export async function readZip(file: File): Promise<Project> {
  if (file.size > limit + 1024 * 1024) throw Error("工程 ZIP 超过 257 MiB");
  let bytes = 0, count = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()),{filter(entry) {
    bytes += entry.originalSize;
    if (++count > 250 || bytes > limit || !/^(?:assets\/)?[\w.-]+$/.test(entry.name) || entry.name.includes(".."))
      throw Error("工程文件路径或大小不符合要求");
    return true;
  }});
  const get = (key: string) => {
    if (!Object.hasOwn(files,key) || !files[key]) throw Error("工程缺少 " + key);
    return files[key];
  };
  const parse = (key:string) => JSON.parse(strFromU8(get(key)));
  const m = parse("manifest.json");
  if (m.format !== "MidiFrame" || m.version !== 1) throw Error("无法识别的 MidiFrame 工程格式");
  const spec = parse("spec.json") as ResolvedSpec;
  const song = parse("song.json") as SongData;
  const narration = parse("narration.json");
  if (!spec.narration && narration.narration) spec.narration = narration.narration;
  const {refs,names,editor} = m;
  const media: Media = {};
  if (refs.midi) Object.assign(media,{midiBase64:base64(get(refs.midi)),midiName:names.midi ?? "score.mid"});
  if (refs.meta) Object.assign(media,{metaText:strFromU8(get(refs.meta)),metaName:names.meta ?? "meta.json"});
  if (refs.audio) Object.assign(media,{audioBase64:base64(get(refs.audio)),audioName:names.audio ?? fileKey(refs.audio)});
  mapAssets(spec,(value) => {
    const mime = m.bundled?.[value];
    if (!mime || !Object.hasOwn(fileTypes,mime) || !value.startsWith("assets/")) throw Error("工程需要内置的图像或字体");
    return "data:" + mime + ";base64," + base64(get(value));
  });
  if (!refs.audio && (song.audio || spec.output?.audio || spec.audio)) throw Error("工程缺少内置音频");
  delete spec.audio;
  delete spec.song;
  if (!Array.isArray(song?.tracks) || !Array.isArray(song?.notes) || !Array.isArray(song?.bars) || !Number.isFinite(song.durationSec))
    throw Error("song.json 内容不完整");
  const loop = editor?.loop;
  return {
    source:{id:crypto.randomUUID(),song,media,audio:null},spec,
    presetId:typeof editor?.presetId === "string" ? editor.presetId : "",
    hidden:Array.isArray(editor?.hidden) ? editor.hidden.filter((x: string) => song.tracks.some((t) => t.id === x)) : [],
    snap:["bar","beat"].includes(editor?.snap) ? editor.snap : "off",
    loop:Number.isFinite(loop?.start) && Number.isFinite(loop?.end) && loop.start >= 0 && loop.end > loop.start ? loop : defaultLoop,
  };
}

// IndexedDB keeps the large, immutable song/audio once per source. Versions contain
// only lightweight edits plus a foreign key, and update both stores atomically.
export type Saved = {key:string; title:string; at:number; sourceId:string; edits:Omit<Project,"source">};
let dbReady: Promise<IDBDatabase> | undefined;
function db() {
  return dbReady ??= new Promise((accept, reject) => {
    const req = indexedDB.open("MidiFrame.Studio",1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("media");
      req.result.createObjectStore("versions",{keyPath:"key"});
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => accept(req.result);
  });
}
const read = <T,>(r: IDBRequest<T>): Promise<T> => new Promise((ok,fail) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
export async function listSaved(): Promise<Saved[]> {
  const conn = await db();
  return (await read<Saved[]>(conn.transaction("versions").objectStore("versions").getAll())).sort((a,b) => b.at-a.at);
}
export async function recall(key:string): Promise<Project> {
  const tx = (await db()).transaction(["versions","media"]);
  const item: Saved = await read(tx.objectStore("versions").get(key));
  if (!item) throw Error("没有找到这个版本");
  const source: Source = await read(tx.objectStore("media").get(item.sourceId));
  if (!source) throw Error("素材缺失");
  return {...item.edits,source};
}
export async function persist(state:Project, manual:boolean, keepPrevious:boolean) {
  const conn = await db();
  const tx = conn.transaction(["versions","media"],"readwrite");
  const done = new Promise<void>((ok,fail) => {
    tx.oncomplete = () => ok();
    tx.onabort = () => fail(tx.error);
  });
  const {source,...edits} = state;
  const media = tx.objectStore("media");
  const records = tx.objectStore("versions");
  const item: Saved = {
    key:manual ? crypto.randomUUID() : "draft", at:Date.now(), title:state.spec.project?.title || source.media.midiName || "未命名",
    sourceId:source.id, edits,
  };
  if (!await read(media.getKey(source.id))) media.put(source,source.id);
  if (keepPrevious && !manual) {
    const prior = await read(records.get("draft"));
    if (prior) records.put({...prior,key:crypto.randomUUID()});
  }
  records.put(item);
  const all: Saved[] = await read(records.getAll());
  const oldest = all.filter((v) => v.key !== "draft").sort((a,b)=>b.at-a.at).slice(12);
  for (const old of oldest) records.delete(old.key);
  const used = new Set(all.filter((v) => !oldest.includes(v)).map((v)=>v.sourceId));
  for (const key of await read(media.getAllKeys())) if (!used.has(String(key))) media.delete(key);
  return done;
}
