import assert from "node:assert/strict";
import test from "node:test";
import { forStudioProfile } from "../ui/profile.js";

test("Studio keeps custom bitrate / CRF when the destination is unchanged", () => {
  const output = { profile: "final", bitrate: "60M", fps: 30, resolution: "3840x2160" };
  assert.deepEqual(forStudioProfile(output, "final"), output);
  assert.deepEqual(forStudioProfile({ crf: 25 }, "preview"), { profile: "preview", crf: 25 });
});

test("Studio resets incompatible encoder state across profiles without losing the edit", () => {
  const audio = { path: "track.wav", offsetSec: -0.21 };
  const output = { profile: "preview", crf: 27, fps: 30, resolution: "1920x1080", audio };
  assert.deepEqual(forStudioProfile(output, "final"), {
    profile: "final", codec: "h264", resolution: null, fps: null, crf: null, bitrate: null, audio,
  });
  assert.equal(output.crf, 27);
  assert.equal(forStudioProfile({ profile: "final", bitrate: "60M" }, "preview").bitrate, null);
});
