import type { FrameBlockProps } from "../../spec/types.js";
import { lyricsStyles } from "../../spec/defaults.js";
import { formatClock, getLyricState } from "../timeline.js";
import { str, style } from "./shared.js";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Current lyric line, optional translation, upcoming line preview and per-line progress. */
export const LyricsBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, project, song, blockProps: p = {}, blockStyle, contentTimeSec, output } = props;
  const copy = (project.copy ?? {}) as Record<string, any>;
  const l = lyricsStyles(spec);
  const lyrics = song?.lyrics ?? [];
  const state = getLyricState(spec, song, contentTimeSec);
  const label = p.label != null ? str(p.label) : str(copy.lyricsLabel);
  const showLabel = p.showLabel !== false && Boolean(label);
  const showTranslation = p.showTranslation !== false;
  const showNext = p.showNext !== false;
  const showLineProgress = p.showLineProgress !== false;
  const emptyText = p.emptyText != null ? str(p.emptyText) : str(copy.instrumentalNote);
  const upcoming = !state.current && state.next;
  const line = state.current ?? state.next ?? null;
  const activeIndex = state.current ? state.currentIndex : state.nextIndex;
  const nextLine = state.current ? state.next : null;
  const nextIndex = state.current ? state.nextIndex : -1;

  if (lyrics.length === 0) {
    if (emptyText) output.texts.push(emptyText);
    return (
      <div data-block="lyrics" style={style(l.root, blockStyle)}>
        {showLabel ? (
          <div style={l.labelRow}>
            <span style={l.labelBar} />
            <span style={l.label}>{label}</span>
          </div>
        ) : null}
        <div style={l.card}>
          <div style={l.currentWrap}>
            <p style={l.empty}>{emptyText}</p>
          </div>
        </div>
      </div>
    );
  }

  const displayed = line ? (showTranslation && line.translation ? `${line.text}\n${line.translation}` : line.text) : "";
  if (line && displayed) output.texts.push(...displayed.split("\n"));
  if (nextLine) output.texts.push(nextLine.text);

  return (
    <div data-block="lyrics" style={style(l.root, blockStyle)}>
      {showLabel ? (
        <div style={l.labelRow}>
          <span style={l.labelBar} />
          <span style={l.label}>{label}</span>
        </div>
      ) : null}
      <div style={l.card}>
        <div style={l.lineIndex}>
          {activeIndex >= 0 ? `${pad2(activeIndex + 1)} / ${pad2(state.total)}` : `-- / ${pad2(state.total)}`}
        </div>
        <div style={l.currentWrap}>
          {line ? (
            <>
              <p style={{ ...l.current, opacity: upcoming ? spec.theme.alpha.high : 1 }}>{line.text}</p>
              {showTranslation && line.translation ? <p style={l.translation}>{line.translation}</p> : null}
            </>
          ) : (
            <p style={l.empty}>{emptyText}</p>
          )}
        </div>
        {showNext && nextLine ? (
          <div style={l.bottom}>
            <div style={l.divider} />
            <div style={l.nextLabel}>
              {(p.nextLabel != null ? str(p.nextLabel) : str(copy.nextLabel)) || "NEXT"}
              {nextIndex >= 0 ? ` · ${pad2(nextIndex + 1)}` : ""}
            </div>
            <p style={l.next}>{nextLine.text}</p>
          </div>
        ) : showLineProgress && state.current ? (
          <div style={l.progressRow}>
            <div style={l.progressTrack}>
              <div style={{ ...l.progressFill, width: `${Math.round(state.progress * 1000) / 10}%` }} />
            </div>
            <span style={l.counter}>{formatClock(state.current.startSec)}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};
