import { useEffect, useMemo, useState } from "react";
import { continueRender, delayRender } from "remotion";

interface FontDef {
  family: string;
  src: string;
  weight: string;
  style: string;
  display: string;
}

function collectFonts(fonts: Record<string, unknown> | undefined): FontDef[] {
  const defs: FontDef[] = [];
  for (const [key, value] of Object.entries(fonts ?? {})) {
    if (!value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    if (typeof v.src !== "string" || !v.src) continue;
    defs.push({
      family: typeof v.family === "string" && v.family ? v.family : key,
      src: v.src,
      weight: v.weight == null ? "400" : String(v.weight),
      style: typeof v.style === "string" && v.style ? v.style : "normal",
      display: typeof v.display === "string" && v.display ? v.display : "swap",
    });
  }
  return defs;
}

/**
 * Registers file-backed fonts declared in `theme.fonts` as `{family, src}`.
 * String values are system font stacks and need no loading.
 */
export const FontLoader: React.FC<{ fonts?: Record<string, unknown> }> = ({ fonts }) => {
  const key = useMemo(() => JSON.stringify(fonts ?? {}), [fonts]);
  const defs = useMemo(() => collectFonts(fonts), [fonts]);
  const [handle] = useState(() => delayRender("midi-breakdown-kit: load theme fonts", { timeoutInMilliseconds: 15000 }));
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    const finish = () => {
      if (!active) return;
      active = false;
      setFinished(true);
      continueRender(handle);
    };
    if (defs.length === 0 || typeof document === "undefined" || typeof FontFace === "undefined") {
      finish();
      return () => {
        active = false;
      };
    }
    const run = async () => {
      for (const d of defs) {
        try {
          const face = new FontFace(d.family, `url(${JSON.stringify(d.src)})`, {
            weight: d.weight,
            style: d.style,
            display: d.display as FontFaceDescriptors["display"],
          });
          document.fonts.add(face);
          await Promise.race([
            face.load(),
            new Promise((resolve) => setTimeout(resolve, 6000)),
          ]);
        } catch (err) {
          console.warn(`[midi-breakdown-kit] font "${d.family}" could not be loaded: ${String(err)}`);
        }
      }
      try {
        await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]);
      } catch {
        /* fonts.ready is best-effort */
      }
      finish();
    };
    void run();
    return () => {
      active = false;
    };
  }, [key, defs, handle]);

  void finished;
  return null;
};
