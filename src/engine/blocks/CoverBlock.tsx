import { Img } from "remotion";
import type { CSSProperties } from "react";
import type { FrameBlockProps } from "../../spec/types.js";
import { blockOf, coverStyles } from "../../spec/defaults.js";
import { asArray, paraList, str, style } from "./shared.js";

/**
 * Cover art block. Every colour, font, position and string is read from the
 * resolved spec / theme; the component only lays out the declared fields.
 */
export const CoverBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, project, song, blockProps: p = {}, blockStyle, output } = props;
  const copy = (project.copy ?? {}) as Record<string, any>;
  const c = coverStyles(spec);
  const bg = p.background ?? {};
  const title = str(p.title) || str(project.title);
  const artist = str(p.artist) || str(project.artist);
  const album = str(p.album) || str(project.album);
  const kicker = p.kicker != null ? str(p.kicker) : str(copy.kicker);
  const quote = p.quote != null ? str(p.quote) : str(copy.quote);
  const paragraphs = p.paragraphs != null ? paraList(p.paragraphs) : paraList(copy.paragraphs);
  const meta = p.meta != null ? paraList(p.meta) : project.meta != null ? paraList(project.meta) : [];
  const logo = p.logo && typeof p.logo === "object" && p.logo.src ? p.logo : null;
  const bar = p.accentBar && typeof p.accentBar === "object" ? p.accentBar : null;
  const barSide = bar?.side === "left" ? "left" : "right";
  const showBar = Boolean(bar && bar.enabled !== false);
  const empty = !title && !artist && !album && !kicker && !quote && paragraphs.length === 0 && meta.length === 0;

  const texts: string[] = [kicker, title, artist, album, ...meta, ...paragraphs, quote].filter(Boolean);
  output.texts.push(...texts);
  if (title) output.positions.push({ x: Math.round((c.content.left as number) ?? 0), y: Math.round((c.content.top as number) ?? 0) });

  const rootStyle: CSSProperties = style(c.root, blockStyle);
  if (bg.image) rootStyle.backgroundColor = bg.color ?? spec.theme.colors.coverBg;
  const overlay = bg.overlay !== undefined ? bg.overlay : spec.theme.textures.cover;

  return (
    <div data-block="cover" style={rootStyle}>
      {bg.image ? <Img src={str(bg.image)} style={c.bgImage} /> : null}
      {overlay !== "none" && overlay !== null ? <div style={c.scrim} /> : null}
      <div style={c.content}>
        {!empty ? (
          <>
            {kicker ? <p style={c.kicker}>{kicker}</p> : null}
            {title ? <h1 style={c.title}>{title}</h1> : null}
            {artist || album ? (
              <div style={c.artistRow}>
                {artist ? <span style={c.artist}>{artist}</span> : null}
                {artist && album ? <span style={c.dot} /> : null}
                {album ? <span style={c.album}>{album}</span> : null}
              </div>
            ) : null}
            {meta.length > 0 ? (
              <>
                <div style={c.hairline} />
                <p style={c.meta}>{meta.join(str(p.metaSeparator) || "  ·  ")}</p>
              </>
            ) : null}
            {paragraphs.length > 0 ? (
              <div style={c.paragraphs}>
                {paragraphs.map((line, i) => (
                  <p key={i} style={c.paragraph}>
                    {line}
                  </p>
                ))}
              </div>
            ) : null}
            {quote ? <blockquote style={c.quote}>{quote}</blockquote> : null}
          </>
        ) : null}
      </div>
      {showBar ? (
        <div style={{ ...c.accentBar, [barSide]: 0 }}>
          {bar?.text ? <span style={c.accentText}>{str(bar.text)}</span> : null}
        </div>
      ) : null}
      {logo ? <Img src={str(logo.src)} style={style(c.logo, logo.style)} /> : null}
      {song ? null : null}
    </div>
  );
};
