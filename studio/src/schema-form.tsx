import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

/**
 * A small, schema-driven form renderer for schemas/spec.schema.json.
 * No field list is hard-coded: every control is derived from the schema and the
 * current (resolved) spec value. Known paths get nicer widgets (color picker,
 * font dropdown, range slider); unknown/complex shapes fall back to JSON.
 */
export type Path = Array<string | number>;
type Json = any;

export const joinPath = (path: Path): string => path.map(String).join(".");

export function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

export function setAt(root: Json, path: Path, value: Json): Json {
  if (path.length === 0) return value;
  const [head, ...rest] = path;
  if (Array.isArray(root)) {
    const copy = root.slice();
    const index = Number(head);
    copy[index] = setAt(copy[index], rest, value);
    return copy;
  }
  const base = root && typeof root === "object" ? { ...root } : {};
  const key = String(head);
  base[key] = setAt(base[key], rest, value);
  return base;
}

export function resolveNode(node: Json, root: Json): Json {
  if (!node || typeof node !== "object") return {};
  let out: Json = { ...node };
  if (out.$ref) {
    const name = String(out.$ref).split("/").pop() as string;
    const { $ref: _ref, ...siblings } = out;
    out = { ...resolveNode(root?.$defs?.[name] ?? {}, root), ...siblings };
  }
  if (Array.isArray(out.allOf)) {
    const merged: Json = { ...out };
    delete merged.allOf;
    merged.properties = { ...(merged.properties ?? {}) };
    for (const part of out.allOf) {
      const p = resolveNode(part, root);
      for (const [k, v] of Object.entries(p)) {
        if (k === "properties") Object.assign(merged.properties, v as Json);
        else if (k === "required") merged.required = Array.from(new Set([...(merged.required ?? []), ...((v as string[]) ?? [])]));
        else if (!(k in merged)) merged[k] = v;
      }
    }
    if (Object.keys(merged.properties).length === 0) delete merged.properties;
    out = merged;
  }
  return out;
}

function branchesOf(node: Json, root: Json): Json[] {
  const list = node.oneOf ?? node.anyOf;
  if (!Array.isArray(list)) return [];
  return list.map((b: Json) => resolveNode(b, root));
}
function isNullSchema(s: Json): boolean {
  return s?.type === "null" || s?.const === null;
}
function isPlainObject(v: unknown): v is Record<string, Json> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}
function inferType(node: Json, value: Json): string {
  if (node.enum) return "enum";
  const declared = Array.isArray(node.type) ? node.type.find((t: string) => t !== "null") : node.type;
  if (declared) return declared;
  if (node.properties || node.additionalProperties || node.patternProperties) return "object";
  if (node.items) return "array";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (Array.isArray(value)) return "array";
  if (isPlainObject(value)) return "object";
  return "string";
}
function seedFor(node: Json, root: Json): Json {
  const n = resolveNode(node, root);
  if (n.default !== undefined) return clone(n.default);
  const nonNull = branchesOf(n, root).filter((b: Json) => !isNullSchema(b));
  if (nonNull.length) return seedFor(nonNull[0], root);
  const type = inferType(n, undefined);
  if (type === "object") {
    const value: Json = {};
    for (const [k, s] of Object.entries(n.properties ?? {})) value[k] = seedFor(s as Json, root);
    return value;
  }
  if (type === "array") return [];
  if (type === "boolean") return false;
  if (type === "number" || type === "integer") return typeof n.minimum === "number" ? n.minimum : 0;
  if (type === "enum") return n.enum?.[0];
  return "";
}
function hexForInput(value: Json): string {
  if (typeof value !== "string") return "#000000";
  const v = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
  if (/^#[0-9a-fA-F]{8}$/.test(v)) return v.slice(0, 7);
  if (/^#[0-9a-fA-F]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "#000000";
}
function isColorPath(path: Path, value: Json): boolean {
  const s = path.map(String).join(".");
  if (path[0] === "theme" && (path[1] === "colors" || path[1] === "tracks") && path.length >= 3) return true;
  if (typeof value === "string" && /^#[0-9a-fA-F]{3,8}$/.test(value.trim())) return true;
  if (/(^|\.)(colors?|bg|background|accent|ink|surface|hairline|overlay|fill|stroke)$/i.test(s) && !/\.(background|overlay)$/.test(s)) return typeof value !== "object" || value == null;
  return false;
}
function isFontPath(path: Path): boolean {
  return path[0] === "theme" && path[1] === "fonts" && path.length === 3;
}
const LABELS: Record<string, string> = {
  project: "项目与文案 Project",
  title: "标题 Title",
  artist: "艺人 Artist",
  album: "专辑 Album",
  id: "项目 ID",
  meta: "元信息行 Meta lines",
  copy: "文案 Copy",
  brand: "品牌字 Brand",
  kicker: "眉题 Kicker",
  paragraphs: "正文段落 Paragraphs",
  quote: "引语 Quote",
  endTitle: "片尾标题 End title",
  endParagraphs: "片尾段落 End paragraphs",
  footer: "页脚 Footer",
  footerRight: "页脚右 Footer right",
  instrumentalNote: "纯音乐说明 Instrumental note",
  lyricsLabel: "歌词标签 Lyrics label",
  assetBaseDir: "素材根目录 Asset base dir",
  theme: "主题 Theme",
  colors: "配色 Colors",
  fonts: "字体 Fonts",
  fontWeights: "字重 Font weights",
  spacing: "间距 Spacing",
  alpha: "透明度 Alpha",
  textures: "纹理 Textures",
  radii: "圆角 Radii",
  shadows: "阴影 Shadows",
  tracks: "轨道配色 Track colors",
  layout: "布局 Layout",
  width: "画布宽 Width",
  height: "画布高 Height",
  fps: "帧率 FPS",
  margin: "外边距 Margin",
  safeArea: "安全区 Safe area",
  columns: "左右栏 Columns",
  left: "左栏起点 Left",
  right: "右栏起点 Right",
  gap: "间距 Gap",
  rowHeight: "行高 Row height",
  header: "页眉高 Header",
  laneGap: "轨道间隙 Lane gap",
  laneMin: "轨道最小高 Lane min",
  transitionSec: "行高过渡秒 Transition",
  page: "谱面 Page",
  cover: "封面 Cover",
  endCard: "片尾 End card",
  rules: "规则 Rules",
  emptyTrackHideSec: "空轨隐藏秒数 Empty-track hide",
  hideEmptyTracks: "隐藏空轨 Hide empty tracks",
  barsPerScreen: "每屏小节数 Bars per screen",
  labelStrategy: "音名标签策略 Labels",
  noteNameMinGapPx: "音名最小间距px",
  noteNameMinDurSec: "音名最短时值s",
  playheadX: "播放指针 X（固定）Playhead X",
  playheadWidth: "播放指针宽度 Playhead width",
  lyricsLeadSec: "歌词提前量s Lyrics lead",
  motion: "动效 Motion",
  particles: "粒子 Particles",
  enabled: "启用 Enabled",
  count: "数量 Count",
  opacity: "不透明度 Opacity",
  seed: "随机种子 Seed",
  speed: "速度 Speed",
  sizeMin: "最小尺寸 Min size",
  sizeMax: "最大尺寸 Max size",
  output: "输出 Output",
  clips: "输出分辨率 Resolution",
  resolution: "分辨率 Resolution",
  codec: "编码 Codec",
  crf: "CRF 质量",
  bitrate: "码率 Bitrate",
  audio: "音频 Audio",
  includeAudio: "包含音频 Include audio",
  stillAtSec: "静帧时间s Still at",
  jpegQuality: "JPEG 质量",
  blocks: "区块 Blocks",
  order: "顺序 Order",
  block: "区块 Block",
  style: "样式 Style（CSS-like）",
  props: "属性 Props",
  background: "背景 Background",
  image: "图片 Image",
  color: "颜色 Color",
  fit: "裁切 Fit",
  position: "位置 Position",
  overlay: "叠层 Overlay",
  overlayOpacity: "叠层不透明度 Overlay opacity",
  logo: "Logo",
  src: "图片地址 Src",
  align: "对齐 Align",
  textWidth: "文字宽度 Text width",
  bodyWidth: "正文宽度 Body width",
  titleSize: "标题字号 Title size",
  bodySize: "正文字号 Body size",
  accentBar: "竖条 Accent bar",
  side: "侧 Side",
  text: "文字 Text",
  label: "标签 Label",
  showBrand: "显示品牌",
  showSection: "显示段落",
  showTempo: "显示速度",
  showMeter: "显示拍号",
  showBarCounter: "显示小节计数",
  showClock: "显示时钟",
  showProgress: "显示进度",
  showBarNumbers: "显示小节号",
  showBeatGrid: "显示拍网格",
  showPitchAxis: "显示音高轴",
  showTrackInfo: "显示轨道信息",
  showNext: "显示下一句",
  showTranslation: "显示翻译",
  showLineProgress: "显示行进度",
  showLyrics: "显示歌词",
  emptyText: "空态文案 Empty text",
  hideWhenEmpty: "无内容时隐藏",
  labels: "标签文案 Labels",
  barNumbers: "小节号",
  showBackground: "显示背景",
};

function labelFor(path: Path, node: Json): string {
  const last = String(path[path.length - 1] ?? "value");
  return LABELS[last] ?? node.title ?? last;
}

function JsonFallback(props: { value: Json; label: string; onChange: (v: Json) => void }) {
  const { value, label, onChange } = props;
  const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="json-fallback">
      <textarea value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} rows={Math.min(10, Math.max(3, text.split("\n").length))} aria-label={`${label} JSON`} />
      <div className="json-row">
        {error ? <span className="err">{error}</span> : <span className="hint">复杂字段 · JSON 编辑</span>}
        <button
          type="button"
          className="mini"
          onClick={() => {
            try {
              onChange(JSON.parse(text));
              setError(null);
            } catch (e) {
              setError(`JSON 解析失败：${(e as Error).message}`);
            }
          }}
        >
          应用 JSON
        </button>
      </div>
    </div>
  );
}

interface FieldProps {
  schema: Json;
  root: Json;
  value: Json;
  path: Path;
  onChange: (path: Path, value: Json) => void;
  fontOptions: string[];
  depth?: number;
}

export function SchemaField(props: FieldProps) {
  const { schema, root, value, path, onChange, fontOptions, depth = 0 } = props;
  const node = useMemo(() => resolveNode(schema, root), [schema, root]);
  const pathStr = joinPath(path);
  const [newKey, setNewKey] = useState("");
  const branchList = useMemo(() => branchesOf(node, root).filter((b: Json) => !isNullSchema(b)), [node, root]);
  const nullable = Boolean(node.oneOf || node.anyOf);

  // Nullable branches: pick the branch matching the current value, or render a
  // primitive control / "enable" button when the value is null.
  if (nullable && !node.properties && !node.items) {
    if (value === null || value === undefined) {
      const pick = branchList[0] ?? node;
      const type = inferType(pick, undefined);
      if (type === "object" || type === "array") {
        return (
          <div className="field" data-field-path={pathStr}>
            <div className="field-label">{labelFor(path, node)}</div>
            <div className="null-field">
              <span className="null-chip">null · 未启用</span>
              <button type="button" className="mini" data-path-action={`enable:${pathStr}`} onClick={() => onChange(path, seedFor(pick, root))}>
                启用 / 添加
              </button>
            </div>
          </div>
        );
      }
      return (
        <SchemaField
          schema={pick}
          root={root}
          value={undefined}
          path={path}
          onChange={(p, v) => {
            if (v === "" || v === undefined) return onChange(p, null);
            onChange(p, v);
          }}
          fontOptions={fontOptions}
          depth={depth}
        />
      );
    }
    const vType = Array.isArray(value) ? "array" : typeof value === "object" ? "object" : typeof value;
    const chosen =
      branchList.find((b: Json) => {
        const t = inferType(b, value);
        return t === vType || (vType === "number" && t === "integer") || (t === "object" && vType === "object");
      }) ?? branchList[0] ?? node;
    return <SchemaField schema={chosen} root={root} value={value} path={path} onChange={onChange} fontOptions={fontOptions} depth={depth} />;
  }

  const type = inferType(node, value);
  const label = labelFor(path, node);
  const desc = node.description ? String(node.description) : undefined;

  // enum --------------------------------------------------------------
  if (type === "enum" || Array.isArray(node.enum)) {
    const options: Json[] = node.enum ?? [];
    const current = value === undefined ? "" : String(value);
    return (
      <label className="field" data-field-path={pathStr} title={desc}>
        <span className="field-label">{label}</span>
        <select data-path={pathStr} value={current} onChange={(e) => onChange(path, e.target.value)}>
          {options.map((o: Json) => (
            <option key={String(o)} value={String(o)}>
              {String(o)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  // boolean -----------------------------------------------------------
  if (type === "boolean") {
    return (
      <label className="field field-inline" data-field-path={pathStr} title={desc}>
        <span className="field-label">{label}</span>
        <input type="checkbox" data-path={pathStr} checked={value === true} onChange={(e) => onChange(path, e.target.checked)} />
      </label>
    );
  }

  // number / integer --------------------------------------------------
  if (type === "number" || type === "integer") {
    const num = typeof value === "number" && Number.isFinite(value) ? value : undefined;
    const hasRange = typeof node.minimum === "number" && typeof node.maximum === "number" && node.maximum > node.minimum && node.maximum - node.minimum <= 5000;
    const step = type === "integer" ? 1 : node.maximum - node.minimum <= 5 ? 0.01 : node.maximum - node.minimum <= 100 ? 0.1 : 1;
    return (
      <label className="field" data-field-path={pathStr} title={desc}>
        <span className="field-label">
          {label}
          {num !== undefined ? <span className="field-value">{num}</span> : null}
        </span>
        {hasRange ? (
          <div className="num-row">
            <input
              type="range"
              data-path={pathStr}
              data-range="true"
              min={node.minimum}
              max={node.maximum}
              step={step}
              value={num ?? node.minimum}
              onChange={(e) => onChange(path, Number(e.target.value))}
            />
            <input
              type="number"
              data-path-number={pathStr}
              min={node.minimum}
              max={node.maximum}
              step={step}
              value={num ?? ""}
              onChange={(e) => onChange(path, e.target.value === "" ? undefined : Number(e.target.value))}
            />
          </div>
        ) : (
          <input type="number" data-path={pathStr} step={type === "integer" ? 1 : "any"} value={num ?? ""} onChange={(e) => onChange(path, e.target.value === "" ? undefined : Number(e.target.value))} />
        )}
      </label>
    );
  }

  // string ------------------------------------------------------------
  if (type === "string") {
    if (isColorPath(path, value)) {
      const current = typeof value === "string" ? value : "";
      return (
        <label className="field field-color" data-field-path={pathStr} title={desc}>
          <span className="field-label">{label}</span>
          <span className="color-row">
            <input type="color" data-path={pathStr} data-color="true" value={hexForInput(value)} onChange={(e) => onChange(path, e.target.value.toUpperCase())} />
            <input type="text" data-path-text={pathStr} value={current} placeholder="#RRGGBB" spellCheck={false} onChange={(e) => onChange(path, e.target.value)} />
          </span>
        </label>
      );
    }
    if (isFontPath(path)) {
      const current = typeof value === "string" ? value : "";
      const options = Array.from(new Set([...fontOptions, current].filter(Boolean)));
      return (
        <label className="field" data-field-path={pathStr} title={desc}>
          <span className="field-label">{label}</span>
          <select data-path={pathStr} value={current} onChange={(e) => onChange(path, e.target.value)}>
            {!options.includes(current) ? <option value={current}>{current || "（未设置）"}</option> : null}
            {options.map((f) => (
              <option key={f} value={f}>
                {f.length > 46 ? `${f.slice(0, 44)}…` : f}
              </option>
            ))}
          </select>
        </label>
      );
    }
    if (node.format === "color" || node["x-widget"] === "color") {
      return (
        <label className="field field-color" data-field-path={pathStr}>
          <span className="field-label">{label}</span>
          <span className="color-row">
            <input type="color" value={hexForInput(value)} onChange={(e) => onChange(path, e.target.value.toUpperCase())} />
            <input type="text" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(path, e.target.value)} />
          </span>
        </label>
      );
    }
    const isLong = typeof value === "string" && (value.length > 70 || value.includes("\n"));
    return (
      <label className="field" data-field-path={pathStr} title={desc}>
        <span className="field-label">{label}</span>
        {isLong ? (
          <textarea data-path={pathStr} rows={Math.min(6, Math.max(2, Math.ceil(value.length / 60)))} value={value ?? ""} onChange={(e) => onChange(path, e.target.value)} />
        ) : (
          <input type="text" data-path={pathStr} value={value ?? ""} onChange={(e) => onChange(path, e.target.value)} spellCheck={false} />
        )}
      </label>
    );
  }

  // array -------------------------------------------------------------
  if (type === "array") {
    const arr: Json[] = Array.isArray(value) ? value : [];
    const items = resolveNode(node.items ?? {}, root);
    if ((items.type === "string" || items.type === undefined) && !items.properties && !items.enum) {
      return (
        <label className="field" data-field-path={pathStr} title={desc}>
          <span className="field-label">
            {label}
            <span className="field-value">{arr.length} 项</span>
          </span>
          <textarea
            data-path={pathStr}
            rows={Math.min(8, Math.max(2, arr.length + 1))}
            value={arr.join("\n")}
            placeholder="每行一项"
            onChange={(e) => onChange(path, e.target.value.split(/\r?\n/).filter((x) => x.length > 0))}
          />
        </label>
      );
    }
    return (
      <div className="field" data-field-path={pathStr}>
        <div className="field-label">
          {label}
          <span className="field-value">{arr.length} 项</span>
        </div>
        <JsonFallback value={arr} label={label} onChange={(v) => onChange(path, v)} />
      </div>
    );
  }

  // object ------------------------------------------------------------
  if (type === "object") {
    const obj: Record<string, Json> = isPlainObject(value) ? value : {};
    const props: Record<string, Json> = node.properties ?? {};
    const propKeys = Object.keys(props);
    const addl = node.additionalProperties && typeof node.additionalProperties === "object" ? node.additionalProperties : null;
    const isMap = propKeys.length === 0 && addl;
    const colorMap = isMap && path[0] === "theme" && (path[1] === "colors" || path[1] === "tracks");
    // Unknown / very free-form complex objects get a JSON fallback.
    if (propKeys.length === 0 && !addl) return <JsonFallback value={obj} label={label} onChange={(v) => onChange(path, v)} />;
    if (Object.keys(obj).length === 0 && isMap) {
      return (
        <div className="field" data-field-path={pathStr}>
          <div className="field-label">{label}</div>
          <div className="null-field">
            <span className="null-chip">空对象</span>
            {propKeys.map((k) => (
              <button key={k} type="button" className="mini" onClick={() => onChange([...path, k], seedFor(props[k], root))}>
                ＋ {k}
              </button>
            ))}
          </div>
        </div>
      );
    }
    const entries = isMap ? Object.keys(obj) : propKeys;
    return (
      <div className={`field-group${isMap ? " is-map" : ""}`} data-field-path={pathStr}>
        <div className="group-head">
          <span className="group-title">{label}</span>
          {isMap ? <span className="field-value">{entries.length} tokens · schema additionalProperties</span> : null}
        </div>
        <div className={colorMap && entries.length > 4 ? "color-grid" : "group-body"}>
          {entries.map((key) => {
            const childSchema = isMap ? addl : props[key];
            const childValue = isMap ? obj[key] : obj[key];
            const childPath: Path = [...path, key];
            return (
              <SchemaField
                key={key}
                schema={childSchema}
                root={root}
                value={childValue}
                path={childPath}
                onChange={onChange}
                fontOptions={fontOptions}
                depth={depth + 1}
              />
            );
          })}
        </div>
        {isMap ? (
          <div className="add-token">
            <input type="text" value={newKey} placeholder="＋ 新 token 名（透传）" onChange={(e) => setNewKey(e.target.value)} />
            <button
              type="button"
              className="mini"
              onClick={() => {
                const key = newKey.trim();
                if (!key || key in obj) return;
                onChange([...path, key], seedFor(addl, root));
                setNewKey("");
              }}
            >
              添加
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="field" data-field-path={pathStr}>
      <div className="field-label">{label}</div>
      <JsonFallback value={value} label={label} onChange={(v) => onChange(path, v)} />
    </div>
  );
}

export const fieldStyle: CSSProperties = {};
