import {useRef} from "react";
import type {ChangeEvent,SetStateAction} from "react";
import type {ResolvedSpec} from "../../src/spec/types.js";
import {setAt} from "./schema-form.js";

const IMAGE:Record<string,string>={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",svg:"image/svg+xml",webp:"image/webp",gif:"image/gif",bmp:"image/bmp",avif:"image/avif"};
const FONT:Record<string,string>={woff:"font/woff",woff2:"font/woff2",ttf:"font/ttf",otf:"font/otf",eot:"application/vnd.ms-fontobject"};
type Slot="cover"|"end"|"logo"|"font";
export function VisualAssets({spec,setSpec,toast}:{spec:ResolvedSpec;setSpec:(fn:SetStateAction<ResolvedSpec>,field?:string)=>void;toast:(s:string)=>void}){
  const fontTarget=useRef<HTMLSelectElement>(null);
  const upload=(slot:Slot)=>async(e:ChangeEvent<HTMLInputElement>)=>{
    const file=e.target.files?.[0];e.currentTarget.value="";if(!file)return;
    try {
      const ext=file.name.split(".").pop()?.toLowerCase()??"";
      const mime=(slot==="font"?FONT:IMAGE)[ext];
      if(!mime)throw Error("不支持的素材格式");
      if(file.size>24*1024*1024)throw Error("单个画面或字体素材不能超过 24 MiB");
      // Keep an embedded data URL, not an object URL or a machine-local filename:
      // the exact same value survives undo, autosave, the ZIP and the renderer.
      const url=await new Promise<string>((ok,fail)=>{
        const r=new FileReader();r.onerror=()=>fail(Error("无法读取文件"));
        r.onload=()=>ok("data:"+mime+";base64,"+String(r.result).split(",")[1]);
        r.readAsDataURL(file);
      });
      if(slot==="font"){
        const key=fontTarget.current?.value??"display";
        setSpec(cur=>{
          const prior=cur.theme.fonts?.[key];const name=file.name.replace(/\.[^.]+$/,"").replace(/["'\\;]/g,"_");
          const family=typeof prior==="object"&&prior?.family?prior.family:name;
          return setAt(cur,["theme","fonts",key],{...(typeof prior==="object"?prior:{}),family,src:url});
        });
      }else setSpec(cur=>{
        // Blocks may be null or legacy string-valued; create only the slot needed.
        const id=slot==="end"?"endCard":"cover";
        const block={...(cur.blocks[id]??{}),props:{...(cur.blocks[id]?.props??{})}};
        const k=slot==="logo"?"logo":"background";const prop=block.props[k];
        block.props[k]={...(prop&&typeof prop==="object"?prop:{}),[slot==="logo"?"src":"image"]:url};
        return setAt(cur,["blocks",id],block);
      });
      toast(file.name+" 已嵌入工程");
    }catch(error){toast((error as Error).message)}
  };
  return <details className="visual-assets">
    <summary>封面、标志与字体</summary>
    <div className="asset-embed-grid">
      {(["cover","end","logo"] as const).map((id,i)=><label key={id}>{["封面图","片尾图","封面标志"][i]}
        <input id={"visual-"+id} type="file" accept="image/*,.svg" onChange={upload(id)}/>
      </label>)}
      <label>字体角色<select ref={fontTarget} defaultValue={Object.keys(spec.theme.fonts??{})[0]}>
        {Object.keys(spec.theme.fonts??{}).map(k=><option key={k}>{k}</option>)}
      </select><input id="visual-font" type="file" accept=".woff,.woff2,.ttf,.otf,.eot" onChange={upload("font")}/></label>
    </div>
    <p>文件嵌入 Spec 和工程 ZIP；仅使用你有权分享的素材。</p>
  </details>;
}
