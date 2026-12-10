# Project Structure

```
file-alchemy/
├── docs/                        the project's persistent memory (see AI_CONTEXT.md)
├── prototypes/                  Node experiments, tests and benchmarks
│   ├── package.json             {"type":"module"}
│   ├── rs.test.mjs              Reed-Solomon correctness
│   ├── roundtrip.test.mjs       the core invariant
│   ├── corruption.test.mjs      damage tolerance
│   ├── corruption/simulate.js   controlled corruption transforms
│   ├── bench.mjs                capacity / robustness / throughput sweeps
│   ├── bench-drops.mjs          frame-drop sweep with proportional payloads
│   ├── bench-candidates.mjs     palette/geometry robustness comparison
│   └── make-icons.mjs           generates favicon.ico and the PNG app icons
├── public/
└── src/
    ├── core/                    THE CODEC — no React, no DOM, no browser APIs
    │   ├── package.json         {"type":"module"} so Node treats this as ESM
    │   ├── constants.js         profiles, palettes, protocol constants
    │   ├── encoder.js           plan + frame generation
    │   ├── decoder.js           incremental frame consumption + verification
    │   ├── ecc/
    │   │   ├── gf256.js         GF(2^8) arithmetic
    │   │   └── reedSolomon.js   RS encode/decode, interleaving, erasures
    │   ├── protocol/
    │   │   ├── record.js        frame record wire format
    │   │   └── metadata.js      stream metadata block + filename sanitising
    │   ├── frames/
    │   │   ├── layout.js        all frame geometry, derived from a profile
    │   │   ├── palette.js       symbol <-> colour, classification confidence
    │   │   ├── render.js        codewords -> RGBA
    │   │   └── sample.js        RGBA -> codewords + erasure hints
    │   └── util/
    │       ├── bits.js          MSB-first bit packing
    │       ├── crc32.js
    │       └── hash.js          SHA-256 via WebCrypto
    ├── video/                   browser-only container/codec layer
    │   ├── mp4Encoder.js        WebCodecs VideoEncoder + mp4-muxer
    │   └── mp4Decoder.js        mp4box demux + WebCodecs VideoDecoder
    ├── workers/
    │   └── codec.worker.js      all heavy work; encode | decode
    ├── app/                     application state and formatting
    │   ├── useCodecJob.js       worker lifecycle + job state machine
    │   ├── useTheme.js          light / dark / system preference
    │   ├── useHashRoute.js      #/page/section routing
    │   ├── stages.js            progress stage definitions
    │   └── format.js            all value formatting
    ├── ui/
    │   ├── pages/               HomePage.jsx, AboutPage.jsx
    │   ├── components/          Header, Footer, ThemeToggle, Converter,
    │   │                        EncodePanel, DecodePanel, DropZone,
    │   │                        Progress, Primitives
    │   └── styles/              tokens · base · app · brand
    ├── App.js
    └── index.js
```

## Dependency direction

```
ui  →  app  →  workers  →  video  →  core
                                      ↑
                          ui/app may read core/constants.js
                          and core/frames/layout.js for display only
```

Nothing flows the other way. `src/core` imports nothing from any other
directory in `src`.

## The one rule

**`src/core/**` must run unchanged in Node with no DOM, no canvas and no
React.** It may not import React, `document`, `window`, `ImageData`, or anything
from `src/ui` or `src/app`.

This is what makes `npm run test:core` possible, and it is why the codec's
byte-exactness can be verified in seconds without a headless browser.

Frames cross the boundary as `{ width, height, data: Uint8ClampedArray }` —
structurally identical to `ImageData`, so browsers convert for free and Node
needs no shim.

## Why `prototypes/` rather than `src/__tests__/`

The Node suite deliberately sits outside the CRA/Jest world. It runs on the raw
ESM source with `node --test`, with no transform step between the test and the
code under test. For a byte-exact binary format, removing the transpiler from
the equation is worth the unconventional location.

CRA's Jest remains available (`npm test`) for future React component tests.

## Scripts

| Command | Purpose |
|---|---|
| `npm start` | Dev server |
| `npm run build` | Production build |
| `npm run test:core` | **The important one.** Codec test suite in Node. |
| `npm test` | CRA/Jest (React components; currently none) |
| `npm run bench` | Capacity, robustness and throughput sweeps |
| `npm run bench:drops` | Frame-drop sweep with per-profile payloads |
| `npm run icons` | Regenerates the raster app icons from one geometry |
