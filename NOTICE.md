# NOTICE

This project is released under the **Creative Commons Attribution 4.0 International License
(CC BY 4.0; see `LICENSE`)**. It builds on the following third-party software. Versions below
match `package.json` / `package-lock.json` at v0.3.0.

## Attribution (CC BY 4.0)

Credit for this project: **Alpherg / MidiFrame** — <https://github.com/AlphergllnCc/MidiFrame>.

When you share or adapt the original code, documentation, demo MIDI, demo copy or SVG artwork,
keep the "Alpherg / MidiFrame" credit, link to the repository and to the licence
(<https://creativecommons.org/licenses/by/4.0/>), and indicate if changes were made. Suggested format:

> midi-breakdown-kit / MidiFrame by Alpherg — https://github.com/AlphergllnCc/MidiFrame — licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).

Third-party components listed below keep their own licences; CC BY 4.0 does not override them.

## Runtime dependencies

| Package | Version | License | Role |
| --- | --- | --- | --- |
| `remotion` | 4.0.537 | Remotion License (source-available; see below) | React-based video framework used by the compositions. |
| `@remotion/renderer` | 4.0.537 | Remotion License | Programmatic `bundle` / `selectComposition` / `renderStill` / `renderMedia`. |
| `@remotion/bundler` | 4.0.537 | Remotion License | Webpack bundling of the engine entry. |
| `@modelcontextprotocol/sdk` | 1.32.3 | MIT | Official MCP server SDK (stdio JSON-RPC 2.0 transport). |
| `@tonejs/midi` | 2.0.28 | MIT | MIDI parsing (`parse_midi`). No hand-written MIDI parser. |
| `ajv` | 8.20.0 | MIT | JSON Schema (draft 2020-12) validation of specs, tool args and schemas. |
| `image-size` | 2.4.0 | MIT | Image dimension probing for `inspect_frame`. |
| `pngjs` | 7.0.0 | MIT | Contact sheets and pixel-level verification. |
| `fflate` | 0.8.4 | MIT | ZIP project exchange and release archives. |
| `@remotion/player` | 4.0.537 | Remotion License | Interactive Studio preview. |
| `react`, `react-dom` | 19.2.0 | MIT | UI runtime for Remotion compositions. |

Dev dependencies: `typescript` 5.9.3 (Apache-2.0), `@types/node` 26.6.6 (MIT), `@types/react` / `@types/react-dom` 19.2.0 (MIT), `@types/pngjs` 6.0.5 (MIT).

## ffmpeg / ffprobe

The toolkit calls the system `ffmpeg` and `ffprobe` executables when available (optional; required for
audio muxing and for ffprobe-backed video facts). They are **not bundled or redistributed** here.
See your ffmpeg build's license (FFmpeg is LGPL/GPL depending on build) for redistribution obligations.

## Remotion license — read before commercial use

Remotion is **not** covered by this project's CC BY 4.0 licence. At the pinned version it is offered under the Remotion License,
which permits free use for individuals and small teams/companies and requires a paid company license
for larger for-profit organizations. Review the current terms at
<https://www.remotion.dev/docs/license> and confirm they fit your use before distributing or
commercially deploying this kit. This project does not grant any rights to Remotion beyond its own
license. If that is a blocker, the render layer is isolated in `src/render/` and could be swapped
for another engine, but v0.1 ships Remotion as required.

## Demo assets and originality

Everything under `examples/demo/` is original to this project and released under the same
CC BY 4.0 license as the rest of the repository:

- `examples/demo/demo-music.mid` — synthesized by `scripts/generate-demo.mjs` with `@tonejs/midi`:
  8 bars, 104 BPM, 4/4, 5 tracks (lead synth, bass, electric keys, pad strings, GM drum kit),
  271 notes, no samples, no audio, no third-party melody.
- `examples/demo/meta.json` — original demo copy and timings (no real song lyrics).
- `examples/demo/song.json` — output of `parse_midi` on the above.
- `examples/demo/logo.svg`, `logo-alt.svg`, `cover-bg.svg` — original vector artwork written for this kit.
- `examples/demo/spec.json`, `alternate.spec.json` — original design specs and copy.

No real song audio/MIDI, album art, photograph, brand logo, watermark, lyric sheet, Guitar Pro file,
PDF, internal report or user asset is included. Nothing under `out/` (renders, screenshots, logs) is shipped.

## Fonts

No font files are bundled. Specs reference system font stacks (e.g. Georgia, Songti SC, SimSun,
Segoe UI, Microsoft YaHei, Consolas) or the generic families serif / sans-serif / monospace.
Custom font files can be referenced from a user's own spec (`theme.fonts.<name>.src`); it is the
user's responsibility to hold the appropriate license for any font they supply.

## Trademarks

Product and project names mentioned in this repository are used only for identification and do not
imply endorsement or affiliation. No third-party logos or trademarks are included.
