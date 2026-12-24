import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ResolvedSpec, SongData } from "../spec/types.js";
import { KitError } from "../result.js";

const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
};

const FONT_MIME: Record<string, string> = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
};

export function resolveBaseDir(spec: Pick<ResolvedSpec, "project">, specPath?: string | null, cwd: string = process.cwd()): string {
  const assetBase = spec.project?.assetBaseDir;
  if (typeof assetBase === "string" && assetBase) return path.resolve(cwd, assetBase);
  if (specPath) return path.dirname(path.resolve(cwd, specPath));
  return cwd;
}

function isInlineOrRemote(value: string): boolean {
  return /^(data:|https?:|blob:)/i.test(value);
}

function localPathOf(src: string, baseDir: string, cwd: string): string {
  if (/^file:\/\//i.test(src)) {
    try {
      return fileURLToPath(src);
    } catch {
      throw new KitError("ASSET_PATH_INVALID", `Invalid file URL: ${src.slice(0, 120)}`);
    }
  }
  if (path.isAbsolute(src)) return src;
  const fromBase = path.resolve(baseDir, src);
  if (fs.existsSync(fromBase)) return fromBase;
  const fromCwd = path.resolve(cwd, src);
  if (fromCwd !== fromBase && fs.existsSync(fromCwd)) return fromCwd;
  return fromBase;
}

function inlineAsset(src: string, kind: "image" | "font", baseDir: string, cwd: string, label: string): string {
  if (isInlineOrRemote(src)) return src;
  const file = localPathOf(src, baseDir, cwd);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new KitError("ASSET_NOT_FOUND", `${label}: file not found: "${src}" (resolved to ${file})`, { label, src });
  }
  if (!stat.isFile()) throw new KitError("ASSET_NOT_FOUND", `${label}: not a file: "${src}"`, { label, src });
  if (stat.size > 24 * 1024 * 1024) throw new KitError("ASSET_TOO_LARGE", `${label}: asset exceeds 24 MiB: "${src}"`, { label, src, bytes: stat.size });
  const ext = path.extname(file).toLowerCase();
  const mime = (kind === "image" ? IMAGE_MIME : FONT_MIME)[ext];
  if (!mime) {
    throw new KitError("ASSET_TYPE_UNSUPPORTED", `${label}: unsupported ${kind} extension "${ext || "(none)"}" for "${src}"`, { label, src, ext });
  }
  try {
    return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
  } catch (err) {
    throw new KitError("ASSET_READ_FAILED", `${label}: failed to read "${src}": ${(err as Error).message}`, { label, src });
  }
}

interface MediaRef {
  owner: Record<string, any>;
  key: string;
  label: string;
}

/**
 * Clone a resolved spec + song and inline local image/font files as data URLs.
 * Relative paths resolve against project.assetBaseDir, else the spec file directory, else cwd.
 * Remote http(s)/data URLs are passed through untouched (never fetched by the server itself).
 */
export function prepareRenderInput(args: {
  spec: ResolvedSpec;
  song?: SongData | null;
  specPath?: string | null;
  cwd?: string;
}): { spec: ResolvedSpec; song: SongData; baseDir: string; warnings: string[]; imageSources: Record<string, string> } {
  const cwd = args.cwd ?? process.cwd();
  const baseDir = resolveBaseDir(args.spec, args.specPath, cwd);
  const spec = JSON.parse(JSON.stringify(args.spec)) as ResolvedSpec;
  const song = JSON.parse(JSON.stringify(args.song ?? { tracks: [], notes: [], bars: [], sections: [], markers: [] })) as SongData;
  const warnings: string[] = [];
  const imageSources: Record<string, string> = {};

  const coverProps = (spec.blocks?.cover?.props ?? {}) as Record<string, any>;
  const endProps = (spec.blocks?.endCard?.props ?? {}) as Record<string, any>;
  if (typeof coverProps.background === "string") coverProps.background = { image: coverProps.background };
  if (typeof endProps.background === "string") endProps.background = { image: endProps.background };

  const refs: MediaRef[] = [
    { owner: (coverProps.background ?? {}) as Record<string, any>, key: "image", label: "blocks.cover.props.background.image" },
    { owner: (endProps.background ?? {}) as Record<string, any>, key: "image", label: "blocks.endCard.props.background.image" },
  ];
  for (const ref of refs) {
    const src = ref.owner?.[ref.key];
    if (typeof src === "string" && src) {
      imageSources[ref.label] = src;
      ref.owner[ref.key] = inlineAsset(src, "image", baseDir, cwd, ref.label);
    }
  }
  for (const [owner, label] of [
    [coverProps, "blocks.cover.props.logo.src"],
    [endProps, "blocks.endCard.props.logo.src"],
  ] as Array<[Record<string, any>, string]>) {
    if (typeof owner.logo === "string") owner.logo = { src: owner.logo };
    if (owner.logo && typeof owner.logo === "object" && typeof owner.logo.src === "string") {
      imageSources[label] = owner.logo.src;
      owner.logo.src = inlineAsset(owner.logo.src, "image", baseDir, cwd, label);
    }
  }

  const fonts = (spec.theme.fonts ?? {}) as Record<string, any>;
  for (const [name, value] of Object.entries(fonts)) {
    if (value && typeof value === "object" && typeof value.src === "string" && value.src) {
      fonts[name] = { ...value, src: inlineAsset(value.src, "font", baseDir, cwd, `theme.fonts.${name}.src`) };
    }
  }
  return { spec, song, baseDir, warnings, imageSources };
}
