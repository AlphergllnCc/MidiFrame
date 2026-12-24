import { Img } from "remotion";
import type { FrameBlockProps } from "../../spec/types.js";
import { endCardStyles } from "../../spec/defaults.js";
import { paraList, str, style } from "./shared.js";

/** Closing card. Uses the same theme / logo / background interfaces as the cover. */
export const EndCardBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, project, blockProps: p = {}, blockStyle, output } = props;
  const copy = (project.copy ?? {}) as Record<string, any>;
  const e = endCardStyles(spec);
  const bg = p.background ?? {};
  const title = str(p.title) || str(copy.endTitle) || str(project.title);
  const kicker = p.kicker != null ? str(p.kicker) : str(copy.kicker);
  const artist = str(p.artist) || str(project.artist);
  const album = str(p.album) || str(project.album);
  const paragraphs = p.paragraphs != null ? paraList(p.paragraphs) : paraList(copy.endParagraphs);
  const footer = p.footer != null ? str(p.footer) : str(copy.footerRight);
  const logo = p.logo && typeof p.logo === "object" && p.logo.src ? p.logo : null;
  const texts = [kicker, title, artist, album, ...paragraphs, footer].filter(Boolean);
  output.texts.push(...texts);
  output.positions.push({ x: Math.round(spec.layout.width / 2), y: Math.round(spec.layout.height / 2) });
  const overlay = bg.overlay !== undefined ? bg.overlay : spec.theme.textures.endScrim;

  return (
    <div data-block="endCard" style={style(e.root, blockStyle)}>
      {bg.image ? <Img src={str(bg.image)} style={e.bgImage} /> : null}
      {overlay !== "none" && overlay !== null ? <div style={e.scrim} /> : null}
      <div style={e.content}>
        {logo ? <Img src={str(logo.src)} style={style(e.logo, logo.style)} /> : null}
        {kicker ? <p style={e.kicker}>{kicker}</p> : null}
        {title ? <h2 style={e.title}>{title}</h2> : null}
        {artist || album ? (
          <div style={e.artistRow}>
            {artist ? <span>{artist}</span> : null}
            {artist && album ? <span style={e.dot} /> : null}
            {album ? <span style={e.album}>{album}</span> : null}
          </div>
        ) : null}
        {paragraphs.length > 0 ? (
          <div style={e.paragraphs}>
            {paragraphs.map((line, i) => (
              <p key={i} style={e.paragraph}>
                {line}
              </p>
            ))}
          </div>
        ) : null}
        {footer ? <p style={e.footer}>{footer}</p> : null}
      </div>
    </div>
  );
};
