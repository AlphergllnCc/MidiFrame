import type { FrameBlockProps } from "../../spec/types.js";
import { overlayStyles } from "../../spec/defaults.js";
import { seededRandom } from "../motion.js";
import { style } from "./shared.js";

/** Non-interactive finishing layer: texture, optional hairline frame and deterministic particles. */
export const OverlayBlock: React.FC<FrameBlockProps> = (props) => {
  const { spec, theme, motion, blockProps: p = {}, blockStyle, timeSec } = props;
  const o = overlayStyles(spec);
  const particles = (motion.particles ?? {}) as Record<string, any>;
  const count = Math.max(0, Math.min(120, Math.trunc(Number(particles.count) || 0)));
  const rng = seededRandom(Number(particles.seed) || 1);
  const speed = Number(particles.speed ?? 0.35);
  const opacity = Number(particles.opacity ?? 0.5);
  const sizeMin = Number(particles.sizeMin ?? 2);
  const sizeMax = Number(particles.sizeMax ?? 5);
  const dots: React.ReactNode[] = [];
  if (particles.enabled !== false && count > 0) {
    for (let i = 0; i < count; i++) {
      const bx = rng();
      const by = rng();
      const size = sizeMin + (sizeMax - sizeMin) * rng();
      const phase = rng();
      const drift = speed * (0.25 + 0.75 * rng());
      const y = (((by - timeSec * drift * 0.035) % 1) + 1) % 1;
      const x = (((bx + Math.sin(timeSec * 0.25 + phase * Math.PI * 2) * 0.006) % 1) + 1) % 1;
      dots.push(
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${x * 100}%`,
            top: `${y * 100}%`,
            width: size,
            height: size,
            borderRadius: "50%",
            backgroundColor: theme.colors.particles,
            opacity: opacity * (0.3 + 0.7 * phase),
          }}
        />,
      );
    }
  }
  return (
    <div data-block="overlay" style={style(o.root, blockStyle)}>
      {theme.textures.overlay && theme.textures.overlay !== "none" ? <div style={o.texture} /> : null}
      {dots}
      {p.frame === true ? <div style={o.frame} /> : null}
    </div>
  );
};
