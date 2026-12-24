import { Img } from "remotion";
import type { FrameBlockProps } from "../../spec/types.js";
import { headerStyles } from "../../spec/defaults.js";
import { formatClock, getBarAt, getSectionAt } from "../timeline.js";
import { str, style } from "./shared.js";

/** Top status row: brand, current section, tempo / meter / bar counter / clock. */
export const HeaderBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, project, song, blockProps: p = {}, blockStyle, contentTimeSec, output } = props;
  const copy = (project.copy ?? {}) as Record<string, any>;
  const h = headerStyles(spec);
  const labels = (p.labels ?? {}) as Record<string, any>;
  const show = (p.show ?? {}) as Record<string, any>;
  const showBrand = show.brand !== false;
  const showTempo = show.tempo !== false;
  const showMeter = show.meter !== false;
  const showBars = show.bars !== false;
  const showClock = show.clock !== false;
  const showSection = show.section !== false;
  const brand = p.brand != null ? str(p.brand) : str(copy.brand) || str(project.title);
  const logo = p.logo ? (typeof p.logo === "string" ? { src: p.logo } : p.logo) : null;
  const stats = { bpm: p.bpm, meter: p.meter, barCount: p.barCount, totalBars: p.totalBars, clock: p.clock, totalClock: p.totalClock, section: p.section, ...(p.stats ?? {}) };

  let section: any = null;
  if (song) section = getSectionAt(song, contentTimeSec);
  const sectionLabel = showSection && section ? p.section != null ? str(p.section) : str(section.label) : "";

  const barInfo = song ? getBarAt(song, contentTimeSec) : null;
  const bpm = stats.bpm != null ? stats.bpm : barInfo?.bar?.bpm ?? song?.tempo?.initialBpm ?? null;
  const meter = stats.meter != null ? stats.meter : barInfo?.bar ? `${barInfo.bar.beats}/${barInfo.bar.beatUnit}` : null;
  const barCount = stats.barCount != null ? stats.barCount : barInfo ? barInfo.index + 1 : null;
  const totalBars = stats.totalBars != null ? stats.totalBars : song ? song.bars.length : null;
  const clock = stats.clock != null ? str(stats.clock) : song ? formatClock(contentTimeSec) : null;
  const totalClock = stats.totalClock != null ? str(stats.totalClock) : song ? formatClock(song.durationSec) : null;
  const progress = song ? Math.max(0, Math.min(1, contentTimeSec / Math.max(0.01, song.durationSec))) : 0;
  const label = (key: string, fallback: string) => (labels[key] != null ? str(labels[key]) : fallback);

  const texts: string[] = [];
  if (showBrand && brand) texts.push(brand);
  if (sectionLabel) texts.push(sectionLabel);
  if (showTempo && bpm != null) texts.push(`${bpm} ${label("bpm", "BPM")}`);
  if (showMeter && meter) texts.push(`${meter} ${label("meter", "TIME")}`);
  if (showBars && barCount != null) texts.push(`${barCount} / ${totalBars ?? "?"}`);
  if (showClock && clock) texts.push(clock);
  output.texts.push(...texts);
  const numeric = [["tempo", bpm, null], ["meter", meter, null], ["bars", barCount != null ? `${barCount} / ${totalBars ?? "?"}` : null, null], ["clock", clock ? `${clock}${totalClock ? ` / ${totalClock}` : ""}` : null, null]] as const;

  return (
    <div data-block="header" style={style(h.root, blockStyle)}>
      <div style={h.row}>
        <div style={h.leftGroup}>
          {showBrand ? (
            <div style={h.brandWrap}>
              {logo ? <Img src={str(logo.src)} style={style(h.logo, logo.style)} /> : null}
              {brand ? <span style={h.dot} /> : null}
              {brand ? <span style={h.brand}>{brand}</span> : null}
            </div>
          ) : null}
          {sectionLabel ? (
            <span style={h.sectionPill}>
              <span style={h.sectionDot} />
              {sectionLabel}
            </span>
          ) : null}
        </div>
        <div style={h.stats}>
          {numeric.map(([key, value], i) => {
            if (value == null || value === "" || !(key === "tempo" ? showTempo : key === "meter" ? showMeter : key === "bars" ? showBars : showClock)) return null;
            const isLast = i === numeric.length - 1;
            return (
              <div key={key} style={h.stat}>
                {i > 0 ? <span style={h.sep} /> : null}
                <span style={h.statValue}>
                  {value}
                  {key === "tempo" ? <span style={h.statLabel}> {label("bpm", "BPM")}</span> : null}
                  {key === "meter" ? <span style={h.statLabel}> {label("meter", "TIME")}</span> : null}
                  {key === "bars" ? <span style={h.statLabel}> {label("bars", "BARS")}</span> : null}
                </span>
                {isLast && key === "clock" && totalClock ? <span style={h.statLabel}> / {totalClock}</span> : null}
              </div>
            );
          })}
        </div>
      </div>
      <div style={h.progressTrack}>
        <div style={{ ...h.progressFill, width: `${progress * 100}%` }} />
      </div>
    </div>
  );
};
