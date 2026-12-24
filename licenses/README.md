# Licences in this directory

- **This project's original work** — code, documentation, demo MIDI, demo copy, SVG artwork, specs, the Spec Studio UI and generated demo renders — is licensed under **CC BY 4.0**. The summary and attribution format are in [`../LICENSE`](../LICENSE) and [`../NOTICE.md`](../NOTICE.md).
- **Third-party dependencies** are not covered by CC BY 4.0; each package keeps its own licence (for example MIT, ISC, Apache-2.0, BSD, or the Remotion License). The attribution table is in [`../NOTICE.md`](../NOTICE.md); exact versions are pinned in `package-lock.json`; each installed package ships its own licence text under `node_modules/<package>/LICENSE*`, which is the authoritative text for that package.
- **Node.js** — `NODE-LICENSE.txt` is the upstream licence text for Node.js v24.19.0. Node is **not** bundled in the source zip or the Studio pack; users install Node.js separately.
- **Remotion** — the `remotion`, `@remotion/bundler`, `@remotion/renderer` and `@remotion/player` packages use the Remotion License (not CC BY 4.0 and not an OSI licence). Review it before commercial use. See `../NOTICE.md`.

The source zip and the Studio pack deliberately do not include `node_modules`; run `npm install` (source/dev) or `npm install --omit=dev` (Studio pack runtime) to obtain dependency licence files.
