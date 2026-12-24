#!/usr/bin/env node
/**
 * Generates the CC BY-NC-SA 4.0 synthetic demo material for midi-breakdown-kit.
 * Everything here is authored from scratch: no real song, no samples, no third-party media.
 * Outputs: examples/demo/demo-music.mid and examples/demo/meta.json.
 * Run `npm run demo` to also parse the MIDI and render cover/still/video.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import midiPkg from "@tonejs/midi";

const { Midi } = midiPkg;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const DEMO = path.join(ROOT, "examples", "demo");
fs.mkdirSync(DEMO, { recursive: true });

const BPM = 104;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const t = (bar, beat = 0) => (bar - 1) * BAR + beat * BEAT;

const midi = new Midi();
midi.name = "Eight-Bar Study in C";
midi.header.setTempo(BPM, 0);
midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });

const tracks = {
  lead: midi.addTrack(),
  bass: midi.addTrack(),
  keys: midi.addTrack(),
  pad: midi.addTrack(),
  drums: midi.addTrack(),
};
tracks.lead.name = "Lead Synth";
tracks.lead.channel = 0;
tracks.lead.instrument.number = 80; // GM 81: Lead 1 (square)
tracks.bass.name = "Bass";
tracks.bass.channel = 1;
tracks.bass.instrument.number = 38; // GM 39: Synth Bass 1
tracks.keys.name = "Electric Keys";
tracks.keys.channel = 2;
tracks.keys.instrument.number = 4; // GM 5: Electric Piano 1
tracks.pad.name = "Pad Strings";
tracks.pad.channel = 3;
tracks.pad.instrument.number = 48; // GM 49: String Ensemble 1
tracks.drums.name = "Drum Kit";
tracks.drums.channel = 9;

function note(track, bar, beat, durationBeats, pitch, velocity = 0.8) {
  track.addNote({
    midi: pitch,
    time: t(bar, beat),
    duration: durationBeats * BEAT,
    velocity,
  });
}

/* ----------------------------- harmony ----------------------------- */
// bar -> chord tones (keys), bass root, pad voicing
const HARMONY = {
  1: { keys: [57, 60, 64], bass: 45, pad: null }, // Am
  2: { keys: [57, 60, 64, 69], bass: 45, pad: null }, // Am
  3: { keys: [53, 57, 60, 65], bass: 41, pad: null }, // F
  4: { keys: [53, 57, 60, 64], bass: 41, pad: [53, 57, 60, 64] }, // Fmaj7, pad enters
  5: { keys: [48, 55, 60, 64], bass: 36, pad: [48, 55, 60, 64] }, // C
  6: { keys: [48, 55, 59, 64], bass: 36, pad: [48, 55, 59, 64] }, // Cmaj7
  7: { keys: [55, 59, 62, 67], bass: 43, pad: [55, 59, 62, 67] }, // G
  8: { keys: [55, 59, 62, 67], bass: 43, pad: [55, 59, 62, 67] }, // G
};

for (let bar = 1; bar <= 8; bar++) {
  const h = HARMONY[bar];
  // Electric keys: broken chord in eighths (keeps rests visible in the roll)
  const pattern = [0, 1, 2, 1, 3, 2, 1, 2];
  for (let i = 0; i < 8; i++) {
    note(tracks.keys, bar, i * 0.5, i === 3 ? 0.75 : 0.42, h.keys[pattern[i] % h.keys.length], 0.55 + (i % 2) * 0.08);
  }
  // Bass: syncopated root/fifth motion
  const b = h.bass;
  note(tracks.bass, bar, 0, 1.25, b, 0.9);
  note(tracks.bass, bar, 1.5, 0.45, b, 0.72);
  note(tracks.bass, bar, 2.25, 0.25, b + 12, 0.62);
  note(tracks.bass, bar, 2.75, 0.75, b, 0.82);
  note(tracks.bass, bar, 3.5, 0.42, bar % 2 === 1 ? b + 7 : b + 12, 0.66);
  // Pad: long notes from bar 4, with a small crescendo
  if (h.pad) {
    for (const pitch of h.pad) note(tracks.pad, bar, 0, 3.9, pitch, bar === 4 ? 0.42 : 0.52);
  }
}

/* ----------------------------- lead line ----------------------------- */
// [bar, beat, duration, midi, velocity]
const LEAD = [
  // phrase 1 (bars 1-2)
  [1, 0, 0.5, 76, 0.86], [1, 0.5, 0.5, 74, 0.72], [1, 1, 0.9, 72, 0.86], [1, 2, 0.45, 69, 0.74], [1, 2.5, 0.45, 72, 0.8], [1, 3, 0.45, 76, 0.9], [1, 3.5, 0.42, 74, 0.72],
  [2, 0, 0.9, 69, 0.82], [2, 1, 0.45, 72, 0.72], [2, 1.5, 0.45, 74, 0.8], [2, 2, 0.9, 76, 0.9], [2, 3, 0.42, 74, 0.72], [2, 3.5, 0.42, 72, 0.72],
  // phrase 2 (bars 3-4)
  [3, 0, 0.5, 69, 0.82], [3, 0.5, 0.5, 72, 0.76], [3, 1, 0.9, 77, 0.92], [3, 2, 0.45, 76, 0.8], [3, 2.5, 0.45, 72, 0.74], [3, 3, 0.9, 69, 0.84],
  [4, 0, 0.9, 72, 0.82], [4, 1, 0.45, 74, 0.72], [4, 1.5, 0.45, 76, 0.82], [4, 2, 0.9, 77, 0.9], [4, 3, 0.9, 76, 0.78],
  // phrase 3 (bars 5-6, lift)
  [5, 0, 0.45, 79, 0.95], [5, 0.5, 0.45, 76, 0.8], [5, 1, 0.9, 72, 0.86], [5, 2, 0.45, 76, 0.82], [5, 2.5, 0.45, 79, 0.9], [5, 3, 0.45, 81, 0.94], [5, 3.5, 0.42, 79, 0.82],
  [6, 0, 0.9, 76, 0.86], [6, 1, 0.45, 74, 0.74], [6, 1.5, 0.45, 72, 0.78], [6, 2, 1.4, 71, 0.84], [6, 3.5, 0.42, 72, 0.74],
  // phrase 4 (bars 7-8)
  [7, 0, 0.45, 74, 0.86], [7, 0.5, 0.45, 79, 0.9], [7, 1, 0.9, 83, 0.96], [7, 2, 0.45, 81, 0.86], [7, 2.5, 0.45, 79, 0.8], [7, 3, 0.45, 76, 0.82], [7, 3.5, 0.42, 74, 0.74],
  [8, 0, 1.4, 79, 0.9], [8, 2, 0.9, 76, 0.82], [8, 3, 0.9, 72, 0.86],
];
for (const [bar, beat, dur, pitch, vel] of LEAD) note(tracks.lead, bar, beat, dur, pitch, vel);

/* ----------------------------- drums (channel 9) ----------------------------- */
// GM percussion: 36 kick, 38 snare, 42 closed hat, 46 open hat, 49 crash
for (let bar = 1; bar <= 8; bar++) {
  const fill = bar === 8;
  // hats in eighths; open hat on the last eighth of every second bar
  for (let i = 0; i < 8; i++) {
    const open = (bar % 2 === 0 && i === 7 && bar !== 8);
    note(tracks.drums, bar, i * 0.5, open ? 0.45 : 0.2, open ? 46 : 42, open ? 0.58 : 0.5 + (i % 2 === 0 ? 0.08 : 0));
  }
  // kick: beats 0 and 2, with a syncopated pickup before bar 5
  note(tracks.drums, bar, 0, 0.25, 36, 0.95);
  note(tracks.drums, bar, 2, 0.25, 36, 0.88);
  if (bar === 4 || bar === 8) note(tracks.drums, bar, 3.5, 0.2, 36, 0.72);
  // backbeat
  if (bar !== 8) {
    note(tracks.drums, bar, 1, 0.25, 38, 0.84);
    note(tracks.drums, bar, 3, 0.25, 38, 0.88);
  }
  // crash on section starts
  if (bar === 1 || bar === 5) note(tracks.drums, bar, 0, 1.5, 49, 0.62);
  // tom fill at the end of the phrase
  if (fill) {
    note(tracks.drums, bar, 3, 0.25, 41, 0.78);
    note(tracks.drums, bar, 3.5, 0.25, 43, 0.82);
    note(tracks.drums, bar, 3.75, 0.22, 45, 0.74);
  }
}

const bytes = midi.toArray();
fs.writeFileSync(path.join(DEMO, "demo-music.mid"), Buffer.from(bytes));

const meta = {
  title: "Eight-Bar Study in C",
  artist: "Demo Synth Quartet",
  album: "CC BY-NC-SA 4.0 Study No. 1",
  sections: [
    // Section bar ranges are zero-based and inclusive, matching SongData.sections.
    { label: "A · OPEN", startBar: 0, endBar: 3 },
    { label: "B · LIFT", startBar: 4, endBar: 7 },
  ],
  lyrics: [
    { startSec: 0.3, endSec: 4.35, text: "四件乐器，八个合成小节", translation: "Four instruments, eight synthetic bars." },
    { startSec: 4.9, endSec: 8.95, text: "铺底慢慢进来，像换了一层光", translation: "Then the pad arrives, as if the light changed." },
    { startSec: 9.5, endSec: 13.55, text: "换和弦，让音色自己说话", translation: "Chords turn; let the colors do the talking." },
    { startSec: 14.0, endSec: 17.8, text: "每一帧，都只来自一份 spec", translation: "Every frame comes from one spec, nothing else." },
  ],
};
fs.writeFileSync(path.join(DEMO, "meta.json"), JSON.stringify(meta, null, 2) + "\n", "utf8");

console.log(`generated ${path.join("examples", "demo", "demo-music.mid")} (${midi.tracks.length} tracks, ${midi.tracks.reduce((n, tr) => n + tr.notes.length, 0)} notes, ${(BAR * 8).toFixed(3)}s @ ${BPM} BPM)`);
