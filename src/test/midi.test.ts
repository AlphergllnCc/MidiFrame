import test from "node:test";
import assert from "node:assert/strict";
import midiPkg from "@tonejs/midi";
import { parseMidi } from "../midi/parse.js";
import { PROJECT_ROOT } from "../paths.js";

const { Midi } = midiPkg as any;
const cwd = PROJECT_ROOT;
const MIDI = "examples/demo/demo-music.mid";
const META = "examples/demo/meta.json";

test("parse_midi: demo MIDI yields five tracks, 271 notes, eight bars and two meta sections", () => {
  const out = parseMidi({ midi: MIDI, meta: META, cwd });
  const song = out.song as any;
  assert.equal(out.midi.keptTrackCount, 5);
  assert.equal(out.midi.rawTrackCount, 5);
  assert.equal(out.midi.noteCount, 271);
  assert.equal(out.midi.barCount, 8);
  assert.equal(song.tracks.length, 5);
  assert.equal(song.notes.length, 271);
  assert.equal(song.bars.length, 8);
  assert.equal(song.tempo.initialBpm, 104);
  assert.equal(song.tempo.changes.length, 1);
  assert.ok(Math.abs(song.durationSec - 18.4615) < 0.01, `durationSec=${song.durationSec}`);
  assert.equal(song.sections.length, 2);
  assert.equal(song.sections[0].source, "meta");
  assert.equal(song.sections[0].startBar, 0);
  assert.equal(song.sections[0].endBar, 3);
  assert.equal(song.sections[1].startBar, 4);
  assert.equal(song.sections[1].endBar, 7);
  assert.equal(song.lyrics.length, 4);
  assert.ok(song.lyrics[0].text.length > 0);
  assert.ok(song.lyrics[0].translation);
  assert.equal(song.bars[0].beats, 4);
  assert.equal(song.bars[0].beatUnit, 4);
  assert.equal(song.bars[0].bpm, 104);

  const lead = song.tracks.find((t: any) => t.id === "lead-synth");
  const drums = song.tracks.find((t: any) => t.id === "drum-kit");
  assert.ok(lead, "lead-synth track");
  assert.equal(lead.noteCount, 46);
  assert.equal(lead.isDrum, false);
  assert.ok(drums, "drum-kit track");
  assert.equal(drums.isDrum, true);
  assert.equal(drums.channel, 9);
  assert.equal(drums.noteCount, 101);
  // Normalized notes use { trackId, midi, time, duration, velocity, name }.
  assert.ok(song.notes.every((n: any) => n.time >= 0 && n.time < 18.47 && n.duration > 0 && n.midi >= 0 && n.midi <= 127));
  assert.ok(song.notes.some((n: any) => n.trackId === "drum-kit"));
  assert.ok(song.notes.some((n: any) => n.trackId === "lead-synth" && n.name === "E5"));
});

test("parse_midi: without meta.json no sections or lyrics are fabricated", () => {
  const out = parseMidi({ midi: MIDI, cwd });
  const song = out.song as any;
  assert.equal(song.tracks.length, 5);
  assert.equal(song.notes.length, 271);
  assert.equal(song.bars.length, 8);
  assert.deepEqual(song.sections, []);
  assert.deepEqual(song.lyrics, []);
  assert.equal(song.meta?.sections, undefined);
});

test("parse_midi: a MIDI without tempo or time-signature events falls back to 120 BPM / 4/4 with warnings", () => {
  const m = new Midi();
  // Tone.js may prepopulate header defaults; clear them so the file really has no tempo / meter event.
  m.header.tempos.length = 0;
  m.header.timeSignatures.length = 0;
  const track = m.addTrack();
  track.name = "Solo";
  track.addNote({ midi: 60, time: 0, duration: 0.5, velocity: 0.8 });
  track.addNote({ midi: 62, time: 0.5, duration: 0.5, velocity: 0.8 });
  const bytes = m.toArray();
  const raw = new Midi(bytes);
  assert.equal(raw.header.tempos.length, 0, "fixture should contain no set_tempo");
  assert.equal(raw.header.timeSignatures.length, 0, "fixture should contain no time_signature");

  const out = parseMidi({ midiBase64: Buffer.from(bytes).toString("base64"), cwd });
  const song = out.song as any;
  assert.equal(song.tempo.initialBpm, 120);
  assert.equal(song.bars[0].beats, 4);
  assert.equal(song.bars[0].beatUnit, 4);
  assert.equal(song.bars[0].bpm, 120);
  assert.ok(out.warnings.some((w) => /no set_tempo event; assuming 120 BPM/.test(w)), out.warnings.join(" | "));
  assert.ok(out.warnings.some((w) => /no time_signature event; assuming 4\/4/.test(w)), out.warnings.join(" | "));
  assert.equal(song.tracks.length, 1);
  assert.equal(song.notes.length, 2);
  assert.deepEqual(song.sections, []);
  assert.deepEqual(song.lyrics, []);
});

test("parse_midi: meta.json lyrics/sections are validated and bad input fails cleanly", () => {
  const meta = {
    title: "T",
    artist: "A",
    album: "B",
    audio: null,
    sections: [{ label: "S", startBar: 0, endBar: 1 }],
    lyrics: [{ startSec: 0.2, endSec: 1.0, text: "你好", translation: "hello" }],
  };
  const out = parseMidi({ midi: MIDI, meta, cwd });
  const song = out.song as any;
  assert.equal(song.meta.title, "T");
  assert.equal(song.sections.length, 1);
  assert.equal(song.sections[0].label, "S");
  assert.equal(song.lyrics.length, 1);
  assert.equal(song.lyrics[0].text, "你好");

  assert.throws(() => parseMidi({ midi: "examples/demo/does-not-exist.mid", cwd }));
  assert.throws(() => parseMidi({ cwd }));
});
