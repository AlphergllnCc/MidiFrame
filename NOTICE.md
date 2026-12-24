# NOTICE

Copyright (c) 2026 Alpherg / MidiFrame.

Starting with v0.3.1, this project's original material is offered under
**CC BY-NC-SA 4.0 (SPDX: CC-BY-NC-SA-4.0; see [LICENSE](LICENSE))**.
The official [license deed](https://creativecommons.org/licenses/by-nc-sa/4.0/)
and [legal code](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en)
govern noncommercial use, attribution and share-alike obligations. The unmodified
official legal text in LICENSE is from
<https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.txt>. This is a
source-available release, not OSI-approved open source.

Versions v0.3.0 and earlier were offered under CC BY 4.0; prior grants remain
effective for those versions and previously released material under their
original terms. Third-party components retain their own licenses. Versions below
match `package.json` / `package-lock.json` at v0.3.1.

## Attribution (CC BY-NC-SA 4.0)

Credit for the original project: **Alpherg / MidiFrame** — <https://github.com/AlphergllnCc/MidiFrame>.
When redistributing project-owned material under this license, retain attribution,
the license link, and modification notices; distributed adaptations must comply
with the share-alike requirements. Commercial use is not authorized by this license.

> MidiFrame by Alpherg — https://github.com/AlphergllnCc/MidiFrame — CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/).

Third-party components listed below keep their own licences; CC BY-NC-SA 4.0 does not override them.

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

Remotion is **not** covered by this project's CC BY-NC-SA 4.0 licence. At the pinned version it is offered under the Remotion License,
which permits free use for individuals and small teams/companies and requires a paid company license
for larger for-profit organizations. Review the current terms at
<https://www.remotion.dev/docs/license> and confirm they fit your use before distributing or
commercially deploying this kit. This project does not grant any rights to Remotion beyond its own
license. If that is a blocker, the render layer is isolated in `src/render/` and could be swapped
for another engine, but v0.1 ships Remotion as required.

## Demo assets and originality

The project-owned demo material under `examples/demo/` is included in v0.3.1
under the release license; CC BY 4.0 grants previously made on unchanged demo
material remain effective:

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
