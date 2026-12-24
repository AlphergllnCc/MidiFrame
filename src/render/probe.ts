import { runProcess } from "./process.js";

export interface ImageInfo {
  format: string;
  width: number;
  height: number;
}

/** Pure JS dimension probe for PNG / JPEG / GIF / BMP; returns null for other formats. */
export function imageDimensions(buf: Buffer): ImageInfo | null {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { format: "png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 10 && buf.subarray(0, 3).toString("ascii") === "GIF") {
    return { format: "gif", width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (buf.length >= 26 && buf[0] === 0x42 && buf[1] === 0x4d) {
    return { format: "bmp", width: Math.abs(buf.readInt32LE(18)), height: Math.abs(buf.readInt32LE(22)) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break;
      const len = buf.readUInt16BE(i + 2);
      const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
      if (isSof) return { format: "jpeg", height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}

export interface VideoProbe {
  width: number;
  height: number;
  fps: number;
  nbFrames: number;
  durationSec: number;
  codec: string;
  codecProfile: string | null;
  pixelFormat: string | null;
  audioCodec: string | null;
  hasAudio: boolean;
  bitRate: number | null;
  formatName: string | null;
}

function parseFraction(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const [a, b] = value.split("/").map((x) => Number(x));
  if (!Number.isFinite(a)) return null;
  if (b === undefined) return a;
  if (!Number.isFinite(b) || b === 0) return null;
  return a / b;
}

function num(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** ffprobe wrapper. Returns null when ffprobe is unavailable instead of failing the render. */
export async function probeVideo(file: string): Promise<{ probe: VideoProbe | null; warning?: string }> {
  const bin = process.env.FFPROBE_PATH || "ffprobe";
  const r = await runProcess(
    bin,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    { timeoutMs: 60_000 },
  );
  if (r.spawnError === "ENOENT") return { probe: null, warning: "ffprobe not found; returned byte/dimension metrics from render config instead" };
  if (r.code !== 0) return { probe: null, warning: `ffprobe failed (exit ${r.code ?? "null"}${r.timedOut ? ", timed out" : ""}): ${r.stderr.trim().slice(0, 300)}` };
  try {
    const parsed = JSON.parse(r.stdout) as any;
    const streams: any[] = Array.isArray(parsed.streams) ? parsed.streams : [];
    const video = streams.find((s) => s.codec_type === "video");
    const audio = streams.find((s) => s.codec_type === "audio");
    const format = parsed.format ?? {};
    const fps = parseFraction(video?.avg_frame_rate) ?? parseFraction(video?.r_frame_rate) ?? 0;
    const durationSec = num(format.duration) ?? num(video?.duration) ?? 0;
    const nbFrames = num(video?.nb_frames) ?? Math.max(0, Math.round(durationSec * fps));
    return {
      probe: {
        width: num(video?.width) ?? 0,
        height: num(video?.height) ?? 0,
        fps: Math.round(fps * 1000) / 1000,
        nbFrames: Math.round(nbFrames),
        durationSec: Math.round(durationSec * 10000) / 10000,
        codec: String(video?.codec_name ?? "unknown"),
        codecProfile: video?.profile ? String(video.profile) : null,
        pixelFormat: video?.pix_fmt ? String(video.pix_fmt) : null,
        audioCodec: audio ? String(audio.codec_name ?? "unknown") : null,
        hasAudio: Boolean(audio),
        bitRate: num(format.bit_rate) ?? num(video?.bit_rate),
        formatName: format.format_name ? String(format.format_name) : null,
      },
    };
  } catch (err) {
    return { probe: null, warning: `ffprobe output could not be parsed: ${(err as Error).message}` };
  }
}
