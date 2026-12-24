import { useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { nearest } from "./SyncControls.js";
import { getTimeline } from "../../src/engine/timeline.js";
import type { NarrationCue, ResolvedSpec, SongData } from "../../src/spec/types.js";

interface NarrationPanelProps {
  spec: ResolvedSpec;
  song: SongData | null;
  frame: number;
  mode: "video" | "cover";
  onCuesChange: (cues: NarrationCue[]) => void;
  onSeekSec: (sec: number) => void;
  snapPoints?: number[];
  onApplySpec: (spec: ResolvedSpec) => void;
  onToast: (message: string) => void;
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}
function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
function basename(p: string): string {
  return p.split(/[\\/]/).pop() ?? p;
}

/**
 * Narration editor. Every cue is stored in `spec.narration.cues` and every time is
 * GLOBAL seconds (0 = first frame, cover/intro included). There is no second draft
 * store: what you see here is exactly what the exported Spec JSON / AI tools read.
 */
export default function NarrationPanel({ spec, song, frame, mode, onCuesChange, onSeekSec, snapPoints = [], onApplySpec, onToast }: NarrationPanelProps) {
  const tl = useMemo(() => getTimeline(spec, song), [spec, song]);
  const fps = tl.fps || 30;
  const totalT = Math.max(0.05, tl.totalSeconds);
  const coverSec = tl.coverFrames / fps;
  const contentSec = tl.contentSeconds;
  const endSec = tl.endStartSec;
  const minDur = 1 / fps;
  const snapTime=(t:number)=>Math.round(nearest(t,snapPoints)*fps)/fps;
  const cues: NarrationCue[] = Array.isArray(spec.narration?.cues) ? (spec.narration!.cues as NarrationCue[]) : [];
  const cuesRef = useRef(cues);
  cuesRef.current = cues;
  const onCuesRef = useRef(onCuesChange);
  onCuesRef.current = onCuesChange;
  const onSeekRef = useRef(onSeekSec);
  onSeekRef.current = onSeekSec;

  const [selected, setSelected] = useState<number | null>(cues.length ? 0 : null);
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const nextNumber = useRef(1);

  const globalT = mode === "cover" ? 0 : Math.max(0, Math.min(totalT, frame / fps));
  const contentT = Math.max(0, Math.min(contentSec, globalT - coverSec));
  const bars = song?.bars ?? [];
  const bar = bars.find((b) => contentT >= b.startSec && contentT < b.endSec) ?? null;
  const section = bar ? (song?.sections ?? []).find((s: any) => bar.index >= s.startBar && bar.index <= s.endBar) : null;
  let phaseLabel = "正片";
  if (coverSec > 0 && globalT < coverSec) phaseLabel = "封面";
  else if (tl.endActive && globalT >= tl.endStartSec - 1e-9) phaseLabel = "片尾";
  const barInfo = bar ? `第 ${bar.index + 1} / ${bars.length} 小节${section?.label ? ` · ${section.label}` : ""}` : "无小节数据";

  const isActive = (c: NarrationCue): boolean => {
    const s = Number(c.startSec);
    const e = Number(c.endSec);
    return Number.isFinite(s) && Number.isFinite(e) && e > s && globalT >= s - 1e-6 && globalT < e - 1e-6;
  };

  // All overlapping pairs, computed on valid cues. Overlaps are legal: the first cue in array order wins on screen.
  const overlaps = useMemo(() => {
    const spans = cues
      .map((c, i) => ({ i, id: c.id ?? `cue-${i}`, s: Number(c.startSec), e: Number(c.endSec), text: c.text ?? "" }))
      .filter((x) => Number.isFinite(x.s) && Number.isFinite(x.e) && x.e > x.s)
      .sort((a, b) => a.s - b.s || a.e - b.e);
    const pairs: Array<{ a: number; b: number; amount: number; label: string }> = [];
    for (let k = 1; k < spans.length; k++) {
      const p = spans[k - 1];
      const q = spans[k];
      const amount = Math.min(p.e, q.e) - Math.max(p.s, q.s);
      if (amount > 1e-6) pairs.push({ a: p.i, b: q.i, amount, label: `${p.id} ↔ ${q.id}` });
    }
    return pairs;
  }, [cues]);
  const overlapSet = useMemo(() => {
    const s = new Set<number>();
    for (const p of overlaps) {
      s.add(p.a);
      s.add(p.b);
    }
    return s;
  }, [overlaps]);

  const pct = (sec: number): string => `${Math.max(0, Math.min(100, (sec / totalT) * 100))}%`;
  const cueId = (c: NarrationCue, i: number): string => c.id ?? `cue-${i}`;

  const updateAt = (index: number, patch: Partial<NarrationCue>): void => {
    onCuesRef.current(cuesRef.current.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };
  const clampSpan = (s: number, e: number): { startSec: number; endSec: number } => {
    let start = Math.max(0, Math.min(totalT - minDur, s));
    let end = Math.max(start + minDur, Math.min(totalT, e));
    if (end > totalT) end = totalT;
    if (end - start < minDur) start = Math.max(0, end - minDur);
    return { startSec: round3(start), endSec: round3(end) };
  };
  const setStartInput = (i: number, raw: string): void => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    const c = cues[i];
    const end = Number(c.endSec);
    updateAt(i, clampSpan(Math.max(0, Math.min(v, end - minDur)), end));
  };
  const setEndInput = (i: number, raw: string): void => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    const c = cues[i];
    const start = Number(c.startSec);
    updateAt(i, clampSpan(start, Math.max(start + minDur, v)));
  };
  const shiftCue = (i: number, delta: number): void => {
    const c = cues[i];
    let s = Number(c.startSec) + delta;
    let e = Number(c.endSec) + delta;
    if (s < 0) {
      e -= s;
      s = 0;
    }
    if (e > totalT) {
      s -= e - totalT;
      e = totalT;
    }
    updateAt(i, clampSpan(s, e));
  };
  const snapTenth = (i: number): void => {
    const c = cues[i];
    let s = Math.round(Number(c.startSec) * 10) / 10;
    let e = Math.round(Number(c.endSec) * 10) / 10;
    if (e <= s) e = s + 0.1;
    if (e > totalT) {
      e = totalT;
      s = Math.max(0, e - 0.1);
    }
    updateAt(i, clampSpan(s, e));
  };
  const zeroCue = (i: number): void => {
    const c = cues[i];
    const dur = Math.max(minDur, Number(c.endSec) - Number(c.startSec));
    updateAt(i, clampSpan(0, dur));
  };
  const removeCue = (i: number): void => {
    const next = cuesRef.current.filter((_, k) => k !== i);
    onCuesRef.current(next);
    setSelected((cur) => (cur === null ? null : cur === i ? null : cur > i ? cur - 1 : cur));
    onToast(`已删除解说词 #${String(i + 1).padStart(2, "0")}`);
  };
  const addCue = (): void => {
    const start = Math.max(0, Math.min(totalT - minDur, round3(snapTime(frame / fps))));
    let end = Math.min(totalT, round3(start + 3));
    if (end - start < minDur) end = totalT;
    const id = `cue-${Date.now().toString(36)}-${nextNumber.current++}`;
    const next: NarrationCue[] = [...cuesRef.current, { id, startSec: round3(start), endSec: round3(end), text: "", speaker: "" }];
    onCuesRef.current(next);
    setSelected(next.length - 1);
    onToast(`已在 ${fmt(start)} 添加解说词（全局秒）；写上文字即可出现在预览`);
    setTimeout(() => {
      const el = document.getElementById(`cueText-${next.length - 1}`) as HTMLTextAreaElement | null;
      el?.focus();
    }, 40);
  };

  /** Drag whole bar or either handle. Drags snap to 1/fps, cue length >= 1 frame, bounds [0, total]. */
  const beginDrag = (e: ReactPointerEvent, index: number, kind: "move" | "start" | "end"): void => {
    e.preventDefault();
    e.stopPropagation();
    const lane = lanesRef.current;
    const cue = cuesRef.current[index];
    if (!lane || !cue) return;
    const rect = lane.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pxPerSec = rect.width / totalT;
    const origS = Number(cue.startSec);
    const origE = Number(cue.endSec);
    const dur = origE - origS;
    const startX = e.clientX;
    let moved = false;
    setSelected(index);
    if (kind === "move") onSeekRef.current(origS);
    const snapFrame = snapTime;
    const onMove = (ev: PointerEvent): void => {
      if (!moved && Math.abs(ev.clientX - startX) < 2) return;
      moved = true;
      const dx = (ev.clientX - startX) / pxPerSec;
      let s = origS;
      let en = origE;
      if (kind === "move") {
        s = snapFrame(origS + dx);
        en = s + dur;
        if (s < 0) {
          s = 0;
          en = Math.min(totalT, dur);
        }
        if (en > totalT) {
          en = totalT;
          s = Math.max(0, totalT - dur);
        }
      } else if (kind === "start") {
        s = Math.max(0, Math.min(snapFrame(origS + dx), origE - minDur));
      } else {
        en = Math.min(totalT, Math.max(snapFrame(origE + dx), origS + minDur));
      }
      onCuesRef.current(cuesRef.current.map((c, k) => (k === index ? { ...c, startSec: round3(s), endSec: round3(en) } : c)));
    };
    const onUp = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (!moved && kind !== "move") onSeekRef.current(origS);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onLanePointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const sec = ((e.clientX - rect.left) / rect.width) * totalT;
    onSeekRef.current(Math.max(0, Math.min(totalT, snapTime(sec))));
  };

  const narrationOn = (() => {
    const b = spec.blocks?.narration;
    const order = Array.isArray(spec.blocks?.order) ? spec.blocks.order : [];
    return Boolean(b && b.enabled !== false && order.includes("narration"));
  })();
  const toggleOnScreen = (on: boolean): void => {
    const prev = spec.blocks?.narration;
    const block = prev && typeof prev === "object" ? { ...prev, enabled: on } : { enabled: on, props: {}, style: {} };
    let order = Array.isArray(spec.blocks?.order) ? [...spec.blocks.order] : [];
    if (on && !order.includes("narration")) order = [...order, "narration"];
    onApplySpec({ ...spec, blocks: { ...(spec.blocks ?? { order }), order, narration: block } } as ResolvedSpec);
  };

  const exportNarration = (): void => {
    const payload = {
      format: "midi-breakdown-narration",
      formatVersion: 1,
      timeBase: "global-sec",
      note: "Cue times are GLOBAL seconds (0 = first frame of the film, cover/intro included). Render the same Spec JSON unchanged; the narration block reads spec.narration.cues.",
      projectId: spec.project?.id ?? null,
      fps,
      totalSec: round3(totalT),
      coverSec: round3(coverSec),
      narration: { cues },
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${spec.project?.id || "midi-breakdown"}-narration.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onToast(`已导出解说词 JSON（${cues.length} 条）`);
  };

  const importNarration = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let raw: any;
    try {
      raw = JSON.parse(await file.text());
    } catch (err) {
      onToast(`导入失败：JSON 解析错误（${(err as Error).message}）`);
      return;
    }
    const imported: any = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.narration?.cues)
        ? raw.narration.cues
        : Array.isArray(raw?.cues)
          ? raw.cues
          : raw?.spec && Array.isArray(raw.spec?.narration?.cues)
            ? raw.spec.narration.cues
            : null;
    if (!imported) {
      onToast("导入失败：找不到 narrations.cues（也接受 cues 数组或完整 Spec 的 narration.cues）");
      return;
    }
    if (imported.some((c: any) => !c || typeof c !== "object")) {
      onToast("导入失败：cues 里存在不是对象的条目");
      return;
    }
    const candidate = { ...spec, narration: { ...(spec.narration ?? {}), cues: imported } };
    try {
      const res = await fetch("/api/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ spec: candidate }) });
      const data = await res.json();
      if (!data.valid) {
        const first = data.issues?.find((i: any) => i.severity !== "warning");
        onToast(`导入未通过校验（${data.errorCount ?? 1} 项）：${first?.path ?? ""} ${first?.message ?? ""}`.trim());
        return;
      }
      onApplySpec(data.spec as ResolvedSpec);
      setSelected(imported.length ? 0 : null);
      onToast(`已导入 ${imported.length} 条解说词（已通过 validate_spec）`);
    } catch (err) {
      onToast(`导入失败：${(err as Error).message}`);
    }
  };

  // ---- timeline geometry ----------------------------------------------------
  const phases: Array<{ key: string; from: number; to: number; label: string }> = [];
  if (tl.coverActive && coverSec > 0) phases.push({ key: "cover", from: 0, to: coverSec, label: "封面" });
  if (contentSec > 0) phases.push({ key: "content", from: coverSec, to: coverSec + contentSec, label: "正片" });
  if (tl.endActive && tl.endSeconds > 0) phases.push({ key: "end", from: endSec, to: totalT, label: "片尾" });
  const lanesHeight = Math.max(58, 14 + cues.length * 26);

  return (
    <div className="narr-panel" id="narrationPanel" data-testid="narration-panel">
      <div className="narr-head">
        <div>
          <div className="eyebrow">NARRATION · 解说词</div>
          <p className="narr-desc">
            对着成片<strong>全局时间</strong>写；草稿就是 <code>spec.narration.cues</code>，导出 Spec JSON 后 AI 直接渲染。
          </p>
        </div>
        <button type="button" className="btn primary narr-add" id="narrationAdd" data-testid="narration-add" onClick={addCue}>
          ＋ 添加解说词
        </button>
      </div>

      <div className="narr-now" id="narrationNow" data-testid="narration-now" aria-live="polite">
        <span className="narr-now-phase">{phaseLabel}</span>
        <span className="mono">全局 {fmt(globalT)}</span>
        <span className="mono">内容 {fmt(contentT)}</span>
        <span>{barInfo}</span>
      </div>

      <div className="narr-tl-head">
        <span>GLOBAL TIMELINE · 含封面 / 片头 / 片尾</span>
        <span className="mono">{fmt(globalT)} / {fmt(totalT)}</span>
      </div>

      <div className="narr-lanes-wrap">
        <div
          className={`narr-lanes${mode === "cover" ? " is-cover" : ""}`}
          id="narrationTimeline"
          data-testid="narration-timeline"
          ref={lanesRef}
          style={{ height: lanesHeight }}
          onPointerDown={onLanePointerDown}
          title="点击空白处定位；拖动色块移动；拖两端改起止"
        >
          {phases.map((ph) => (
            <div key={ph.key} className={`narr-band ${ph.key}`} style={{ left: pct(ph.from), width: pct(ph.to - ph.from) }} data-phase={ph.key}>
              <span>{ph.label}</span>
            </div>
          ))}
          {bars.map((b) => {
            const gs = coverSec + b.startSec;
            return (
              <div key={`bar-${b.index}`} className="narr-bar-mark" style={{ left: pct(gs) }} title={`小节 ${b.index + 1} 起点 ${fmt(gs)}（全局）`}>
                <i />
                <span className="mono">{String(b.index + 1).padStart(2, "0")}</span>
              </div>
            );
          })}
          {cues.map((c, i) => {
            const s = Number(c.startSec);
            const e = Number(c.endSec);
            if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
            const active = isActive(c);
            return (
              <div
                key={cueId(c, i)}
                className={`cue-bar tone-${i % 4}${active ? " active" : ""}${selected === i ? " selected" : ""}${overlapSet.has(i) ? " overlap" : ""}`}
                data-cue-id={cueId(c, i)}
                data-testid={`cue-bar-${i}`}
                style={{ left: pct(s), width: pct(e - s), top: 8 + i * 26 }}
                onPointerDown={(ev) => beginDrag(ev, i, "move")}
                title={`${cueId(c, i)} · ${fmt(s)} → ${fmt(e)}（全局秒）· ${c.text?.trim() || "（空文本）"}`}
              >
                <span className="cue-handle left" data-cue-handle="start" onPointerDown={(ev) => beginDrag(ev, i, "start")} title="拖动改开始时间" />
                <span className="cue-bar-label">{c.text?.trim() ? c.text.trim() : "（空解说词）"}</span>
                <span className="cue-handle right" data-cue-handle="end" onPointerDown={(ev) => beginDrag(ev, i, "end")} title="拖动改结束时间" />
              </div>
            );
          })}
          <div className="narr-playhead" id="narrationPlayhead" data-testid="narration-playhead" style={{ left: pct(globalT) }}>
            <i />
          </div>
        </div>
      </div>
      <div className="narr-ruler mono" aria-hidden>
        <span>00:00</span>
        <span>{fmt(totalT / 2)}</span>
        <span>{fmt(totalT)}</span>
      </div>
      <div className="narr-legend">
        <span><i className="narr-dot" /> 点击色块 = 跳到该条</span>
        <span>拖色块 = 整条平移</span>
        <span>拖两端 = 改起止（吸附到帧）</span>
      </div>

      {overlaps.length ? (
        <div className="narr-overlap" id="narrationOverlap" data-testid="narration-overlap" role="status">
          <b>重叠提示（允许，不阻断）</b>：{overlaps.map((p) => `${p.label} 重叠 ${p.amount.toFixed(2)}s`).join("；")}。画面按数组顺序显示先命中的一条。
        </div>
      ) : null}

      <div className="narr-io">
        <button type="button" className="btn tiny" id="narrationExport" data-testid="narration-export" onClick={exportNarration}>
          导出解说词 JSON
        </button>
        <label className="btn tiny" htmlFor="narrationImportFile">
          导入解说词
        </label>
        <input id="narrationImportFile" data-testid="narration-import" type="file" accept=".json,application/json" className="visually-hidden" onChange={importNarration} />
        <label className="narr-toggle" title="取消勾选只隐藏画面上的解说词，不会删掉 cues；重新勾选即恢复">
          <input type="checkbox" id="narrationOnScreen" data-testid="narration-on-screen" checked={narrationOn} onChange={(e) => toggleOnScreen(e.target.checked)} />
          <span>画面显示解说词（blocks.narration）</span>
        </label>
      </div>

      <div className="narr-note">
        <strong>给 AI 的边界：</strong>cues 只能来自用户提供或用户在本编辑器打完导出的 Spec JSON。AI 不得编造用户未给的解说词，只能读取 <code>spec.narration.cues</code> 或按用户明确要求在已导出内容上微调时间/错字。
      </div>

      <div className="narr-list" id="narrationList">
        {cues.length === 0 ? (
          <div className="narr-empty">
            <div className="narr-empty-glyph">“ ”</div>
            <b>还没有解说词</b>
            <span>点右上「＋ 添加解说词」，会在当前播放头（<span className="mono">{fmt(globalT)}</span>）生成一条 3 秒 cue；然后直接写文字。</span>
          </div>
        ) : (
          cues.map((c, i) => {
            const s = Number(c.startSec);
            const e = Number(c.endSec);
            const active = isActive(c);
            return (
              <div
                key={cueId(c, i)}
                className={`cue-row tone-${i % 4}${active ? " active" : ""}${selected === i ? " selected" : ""}${overlapSet.has(i) ? " overlap" : ""}`}
                data-cue-row={cueId(c, i)}
                data-testid={`cue-row-${i}`}
                onClick={() => {
                  setSelected(i);
                  if (Number.isFinite(s)) onSeekRef.current(s);
                }}
              >
                <div className="cue-row-head">
                  <span className="cue-num mono">{String(i + 1).padStart(2, "0")}</span>
                  <span className="cue-range mono">{fmt(s)} → {fmt(e)}</span>
                  <span className="cue-dur mono">{(Number.isFinite(e - s) ? e - s : 0).toFixed(2)}s</span>
                  {active ? <span className="cue-live">● 播放中</span> : null}
                  <button
                    type="button"
                    className="cue-del"
                    data-cue-action="delete"
                    title="删除这条解说词"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      removeCue(i);
                    }}
                  >
                    删除
                  </button>
                </div>
                <textarea
                  id={`cueText-${i}`}
                  data-cue-text={i}
                  className="cue-text"
                  rows={2}
                  spellCheck={false}
                  placeholder="输入这一段的解说词…（会实时出现在预览里）"
                  value={c.text ?? ""}
                  onClick={(ev) => ev.stopPropagation()}
                  onFocus={() => setSelected(i)}
                  onChange={(ev) => updateAt(i, { text: ev.target.value })}
                  onKeyDown={(ev) => {
                    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
                      ev.preventDefault();
                      onSeekRef.current(s);
                    }
                  }}
                />
                <div className="cue-meta">
                  <label className="cue-time">
                    <span>开始 · 全局秒</span>
                    <input
                      type="number"
                      data-cue-start={i}
                      className="mono"
                      min={0}
                      max={totalT}
                      step={0.1}
                      value={Number.isFinite(s) ? Number(s.toFixed(2)) : 0}
                      onClick={(ev) => ev.stopPropagation()}
                      onChange={(ev) => setStartInput(i, ev.target.value)}
                    />
                  </label>
                  <label className="cue-time">
                    <span>结束 · 全局秒</span>
                    <input
                      type="number"
                      data-cue-end={i}
                      className="mono"
                      min={0}
                      max={totalT}
                      step={0.1}
                      value={Number.isFinite(e) ? Number(e.toFixed(2)) : 0}
                      onClick={(ev) => ev.stopPropagation()}
                      onChange={(ev) => setEndInput(i, ev.target.value)}
                    />
                  </label>
                </div>
                <div className="cue-row-foot">
                  <input
                    type="text"
                    className="cue-speaker"
                    data-cue-speaker={i}
                    placeholder="说话人 / 声部（可选）"
                    value={c.speaker ?? ""}
                    onClick={(ev) => ev.stopPropagation()}
                    onFocus={() => setSelected(i)}
                    onChange={(ev) => updateAt(i, { speaker: ev.target.value })}
                  />
                  <div className="cue-nudges" role="group" aria-label="微调时间">
                    <button type="button" data-cue-action="minus-frame" title="整条提前 1 帧" onClick={(ev) => { ev.stopPropagation(); shiftCue(i, -1 / fps); }}>
                      −1f
                    </button>
                    <button type="button" data-cue-action="plus-frame" title="整条推后 1 帧" onClick={(ev) => { ev.stopPropagation(); shiftCue(i, 1 / fps); }}>
                      +1f
                    </button>
                    <button type="button" data-cue-action="snap-tenth" title="开始、结束都对齐到 0.1 秒" onClick={(ev) => { ev.stopPropagation(); snapTenth(i); }}>
                      对齐 0.1s
                    </button>
                    <button type="button" data-cue-action="zero" title="开始对齐到 0 秒（保持时长）" onClick={(ev) => { ev.stopPropagation(); zeroCue(i); }}>
                      归零
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="narr-ai-hint">
        <div className="eyebrow">AI HAND-OFF</div>
        <p>
          打完草稿 → 点右上「导出 Spec JSON」（含 <code>narration</code>）→ AI 先 <code>validate_spec</code> / <code>resolve_spec</code>，再 <code>render_still</code> 检查解说词画面 → <code>render_video profile=preview</code> → 验收通过才 <code>profile=final</code>。
        </p>
      </div>
    </div>
  );
}
