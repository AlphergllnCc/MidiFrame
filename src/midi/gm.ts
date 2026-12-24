import type { NoteData, TrackData } from "../spec/types.js";

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

export function midiToName(midi: number): string {
  const m = Math.round(midi);
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

/** General MIDI percussion key map (channel 10 / zero-based channel 9). */
export const GM_DRUM_NAMES: Record<number, string> = {
  27: "Hi-Q",
  28: "Slap",
  29: "Scratch",
  30: "Scratch",
  31: "Sticks",
  32: "Click",
  33: "Metronome",
  34: "Metronome",
  35: "Kick",
  36: "Kick",
  37: "Rim",
  38: "Snare",
  39: "Clap",
  40: "Snare",
  41: "Low Tom",
  42: "Hat",
  43: "Low Tom",
  44: "Hat",
  45: "Mid Tom",
  46: "Open Hat",
  47: "Mid Tom",
  48: "Hi Tom",
  49: "Crash",
  50: "Hi Tom",
  51: "Ride",
  52: "China",
  53: "Ride Bell",
  54: "Tambourine",
  55: "Splash",
  56: "Cowbell",
  57: "Crash 2",
  58: "Vibraslap",
  59: "Ride 2",
  60: "Hi Bongo",
  61: "Low Bongo",
  62: "Mute Conga",
  63: "Open Conga",
  64: "Low Conga",
  65: "Hi Timbale",
  66: "Low Timbale",
  67: "Hi Agogo",
  68: "Low Agogo",
  69: "Cabasa",
  70: "Maracas",
  71: "Short Whistle",
  72: "Long Whistle",
  73: "Short Guiro",
  74: "Long Guiro",
  75: "Claves",
  76: "Hi Woodblock",
  77: "Low Woodblock",
  78: "Mute Cuica",
  79: "Open Cuica",
  80: "Mute Triangle",
  81: "Open Triangle",
  82: "Shaker",
  83: "Jingle Bell",
  84: "Bell Tree",
  85: "Castanets",
  86: "Mute Surdo",
  87: "Open Surdo",
};

export function drumLabel(midi: number): string {
  return GM_DRUM_NAMES[midi] ?? `Perc ${midi}`;
}

export type TrackRole = "drum" | "bass" | "other";

export function trackRole(track: TrackData): TrackRole {
  if (track.isDrum) return "drum";
  const hay = `${track.name ?? ""} ${track.instrument ?? ""}`.toLowerCase();
  if (/bass|低音|貝斯|贝斯/.test(hay)) return "bass";
  return "other";
}

export function trackColor(theme: { colors: Record<string, string>; tracks?: Record<string, string> }, track: TrackData): string {
  const explicit = theme.tracks?.[track.id];
  if (explicit) return explicit;
  const role = trackRole(track);
  if (role === "drum") return theme.colors.noteDrum ?? theme.colors.note;
  if (role === "bass") return theme.colors.noteBass ?? theme.colors.note;
  return theme.colors.note;
}

export function noteLabelFor(track: TrackData, note: NoteData): string {
  return track.isDrum ? drumLabel(note.midi) : midiToName(note.midi);
}

export function trackRangeLabel(track: TrackData, notes: NoteData[]): string {
  if (notes.length === 0) return "—";
  if (track.isDrum) {
    const names: string[] = [];
    for (const n of [...notes].sort((a, b) => a.time - b.time)) {
      const label = drumLabel(n.midi);
      if (!names.includes(label)) names.push(label);
      if (names.length >= 3) break;
    }
    return names.join(" · ");
  }
  const midis = notes.map((n) => n.midi);
  return `${midiToName(Math.min(...midis))} – ${midiToName(Math.max(...midis))}`;
}
