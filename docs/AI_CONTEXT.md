# AI_CONTEXT

**Read this first.** It is the entry point for any session working on this
project, and the file kept most current.

---

## CURRENT PROJECT STATE

**Working end to end.** A file can be encoded to a real MP4 in the browser and
decoded back to the original bytes, verified by SHA-256. This has been proven
both in Node against simulated frames and in a real browser against genuine
H.264.

- Codec: complete and tested (43 tests, `npm run test:core`)
- Video layer: complete (WebCodecs + mp4-muxer / mp4box)
- App: complete — marketing site + tool. Home (hero converter, how it works,
  specs, limits) and About (background, FAQ, contact). Light/dark/system theme.
- Docs: complete

**Last verified:** 2026-08-22. `npm run test:core` 43/43 passing;
`npm run build` compiles clean; full user path exercised in a real browser —
a 40 KB file encoded to an 8.6 MB MP4, decoded back as `VERIFIED` and
byte-identical, with filename and MIME preserved.

## CURRENT PRIORITY

**Validate resilience against a real platform upload
([IMP-004](06-improvements/IMPROVEMENTS.md#imp-004--validate-against-real-platform-re-encoding)).**

Everything currently claimed about compression resistance rests on a simulator
that is *optimistic in exactly the dimension the decoder depends on*: it
preserves local block means, and the decoder samples cell averages. Real
browser H.264 has been validated, but that is our own encoder at QP 0 — not a
platform's aggressive low-bitrate transcode.

Until this is measured, FEAT-005 stays EXPERIMENTAL and **no claim about any
named platform may appear in the UI.**

## ACTIVE WORK

Nothing in progress. The initial implementation is complete and committed to
documentation.

## BLOCKED WORK

| Item | Blocked on |
|---|---|
| Profile tuning | IMP-004 — do not tune against the simulator |
| [IMP-005](06-improvements/IMPROVEMENTS.md#imp-005--parallel-frame-generation-across-workers) parallel frames | A profile showing frame generation is actually the bottleneck. R-007 suggests it is not. |
| [IMP-002](06-improvements/IMPROVEMENTS.md#imp-002--support-files-larger-than-4-gb) >4 GiB files | Should land with IMP-006 so there is one protocol version bump, not two |

## IMPORTANT RECENT DECISIONS

Full records in [DECISIONS.md](05-decisions/DECISIONS.md). The ones most likely
to constrain your work:

- **ADR-001** — `src/core/**` is framework-free and DOM-free. This is what makes
  the codec testable in Node. Do not break it.
- **ADR-003** — Three independent integrity layers (RS repairs, CRC-32 detects,
  SHA-256 verifies). Not optional; removing any one breaks the core promise.
- **ADR-004** — Every record carries the absolute byte offset of its payload.
  This is what gives reorder immunity and named gaps.
- **ADR-007** — Every video frame is a keyframe. Expensive, and load-bearing for
  frame-loss tolerance.
- **ADR-009** — Entirely client-side. There is no server, and adding one would
  invalidate the product's central privacy claim.
- **ADR-013** — One forced encoding profile. No mode selection is offered.
  `ENCODE_PROFILE_KEY` is the single point of control.
- **ADR-014** — The metadata block is binary, not JSON, because it must fit in
  one frame of the least dense profile. Protocol is at v2.
- **ADR-016** — The app is a two-page site with a light/dark/system theme.
- **ADR-017** — The page background has ONE source of truth (base.css token).
- **ADR-015** — Frame geometry is aligned to the 16×16 H.264 macroblock grid.
  This is the dominant lever on video size; palette and bitrate are not. Do not
  change `cellSize` to something that does not divide 16 without re-measuring.

## KNOWN RISKS

| Risk | Severity |
|---|---|
| Resilience unvalidated against real platforms | **HIGH** — the headline claim rests on it |
| Whole file held in memory; real ceiling is browser memory | HIGH |
| VP9 fallback has never executed | MEDIUM |
| Chromium-family browsers only (WebCodecs) | MEDIUM |
| `L-DENSE` decodes at only 64% read confidence | LOW |
| Active palette does not survive greyscale conversion (K-9) | LOW |
| Encode time is the practical file-size limit (~3 MB before it is slow) | **HIGH** |

Full list: [KNOWN_ISSUES.md](09-known-issues/KNOWN_ISSUES.md).

---

## What the project is

File Alchemy encodes an arbitrary file's raw bytes into the pixels of a playable
video, and reconstructs the original from those pixels — verified byte for byte.

The file is not *described* by the video. The file **is** the video.

The hard part is that "playable video" and "unmodified bytes" are different
things: platforms transcode, rescale, recompress and drop frames. All the
technical substance is in surviving that.

## The one invariant

```
decode(encode(file)) === file      // byte for byte, verified by SHA-256
```

A feature that risks this is not a feature. If reconstruction cannot be
verified, the UI must say so and must not present the bytes as a success.

## Architecture in one diagram

```
UI (src/ui)  →  app state (src/app)  →  worker (src/workers)
                                              ↓
                              video container (src/video)
                                              ↓
    ┌─────────────────── src/core ────────────────────┐
    │ encoder/decoder → protocol → ECC → frames → util │
    └──────────────────────────────────────────────────┘
```

**`src/core/**` must run unchanged in Node with no DOM, no canvas, no React.**
Frames cross the boundary as `{ width, height, data: Uint8ClampedArray }`.

## Critical technical facts

- **Encoding always uses `R-C4RB`** (924 B/frame, 3× repeated, 16px cells;
  black / blue / white / red, Gray-coded by brightness).
  The other profiles exist only so the decoder can still identify videos made
  with them — they are not dead code, and must not be deleted.
- **The decoder is not told which profile a video used.** It brute-forces every
  profile until a CRC-32 passes. Safe because a wrong profile yields random
  bytes, which pass CRC-32 with probability 2⁻³².
- **Rescaling tolerance comes from measurement, not assumption.** Each frame
  carries a white registration ring; the decoder measures its bounding box to
  derive cell size and origin. A 1080p encode decodes from a 640×360 re-upload.
- **Reed-Solomon works within a frame only.** It cannot recover a dropped frame;
  only `passes > 1` does. This is why the forced profile has `passes: 3`.
- **Erasures roughly double correction power.** The sampler reports
  low-confidence cells, spent worst-first against a budget of
  `rsBlockCount × parity`. Overspending the budget turns recoverable blocks into
  failures.
- **4:2:0 chroma subsampling is effectively lossless here** because every 2×2
  chroma block sits inside a single cell (cells are ≥4px and grid-aligned).
- **`encodeFrames()` yields a reused buffer.** Copy or consume before pulling
  the next frame. The sharpest edge in the core API.
- **mp4box fires `onReady` synchronously during `appendBuffer`**, and
  `setExtractionOptions()`/`start()` must be called inside it. Getting this
  wrong yields a perfectly parsed file with zero samples and no error.
- **The metadata block must fit in ONE frame** of the least dense profile —
  288 bytes on `R-MAX`. Adding a field can silently break encoding entirely. A
  regression test guards this; do not remove it.
- **Video size is governed by macroblock alignment and chroma, not bitrate.**
  Any colour stops the chroma planes being flat and roughly doubles frame cost.
  Bitrate targets barely bind. Read R-009 before any size optimisation.
- **Two symbols separate better than four.** Black/white are 441 apart; the
  best four-colour set manages 361, four greys only 147. Fewer symbols is both
  more robust and cheaper — do not assume density is free.

## Design rules that must not be quietly dropped

1. A `RECOVERED_WITH_ERRORS` result never gets a primary-styled download button.
   The label is "Download anyway (damaged)".
2. Progress never advances on a timer. Stages map to phases the worker reports.
3. No literal colours, sizes or durations in component CSS — tokens only, and
   the page background is owned by `base.css` alone (ADR-017).
   Colour is a signal, not decoration: only selection and verification status
   are coloured (ADR-012).
4. Custom controls implement their full ARIA pattern, keyboard behaviour
   included.
5. All animation is decorative, so `prefers-reduced-motion` can remove it
   entirely.
6. Figures shown on the marketing pages are computed from `core/constants.js`
   at render time. Never hard-code a number that the codec already knows.
7. Build every internal link with `href(route, section)` from `useHashRoute.js`.
   The hash format is `#/[page]/[section]`; a second `#` cannot work.
8. The dark palette exists twice in `tokens.css` (media query + `[data-theme]`).
   Change one, change the other.
9. Icons are generated: `npm run icons`. Do not hand-edit the PNG or ICO.

## Read before making major changes

| If you are changing… | Read |
|---|---|
| Anything | This file, then [CONVENTIONS.md](03-development/CONVENTIONS.md) |
| The wire format | [DATA_FORMAT.md](01-architecture/DATA_FORMAT.md), ADR-004, ADR-006 |
| Error correction | [RESEARCH R-003](08-research/RESEARCH.md), ADR-002, ADR-003 |
| Encoding | [ENCODING_PIPELINE.md](01-architecture/ENCODING_PIPELINE.md), ADR-007 |
| Decoding | [DECODING_PIPELINE.md](01-architecture/DECODING_PIPELINE.md), ADR-005 |
| Profiles | [CONVENTIONS.md § Adding a profile](03-development/CONVENTIONS.md#adding-a-profile) |
| The UI | [DESIGN_SYSTEM.md](02-ui-ux/DESIGN_SYSTEM.md), [UX.md](02-ui-ux/UX.md), [ACCESSIBILITY.md](02-ui-ux/ACCESSIBILITY.md) |
| Build tooling | ADR-010, IMP-001 |

## Where everything lives

```
docs/00-project/      PROJECT.md, ROADMAP.md
docs/01-architecture/ ARCHITECTURE, DATA_FORMAT, ENCODING_PIPELINE, DECODING_PIPELINE
docs/02-ui-ux/        UI, UX, DESIGN_SYSTEM, ACCESSIBILITY
docs/03-development/  CODING_STANDARDS, CONVENTIONS, PROJECT_STRUCTURE
docs/04-features/     FEATURES.md          — product capabilities
docs/05-decisions/    DECISIONS.md         — ADRs
docs/06-improvements/ IMPROVEMENTS.md      — technical backlog
docs/07-testing/      TEST_STRATEGY, TEST_CASES
docs/08-research/     RESEARCH.md          — every measured result
docs/09-known-issues/ KNOWN_ISSUES.md      — limitations and open bugs
docs/10-changelog/    CHANGELOG.md
```

## Commands

```bash
npm run test:core
```

```bash
npm start
```

`npm run test:core` is the one that matters — it verifies the byte-exactness of
the codec in about 30 seconds without a browser.

## Working rules

- Check FEATURES/IMPROVEMENTS before starting; extend, do not duplicate.
- Documentation is part of the implementation. Run the
  [task completion protocol](03-development/CONVENTIONS.md#task-completion-protocol)
  when you finish something meaningful.
- Never claim robustness that has not been measured. Every number in
  RESEARCH.md came from a script in `prototypes/`; if you change something that
  moves those numbers, re-run the benchmarks.
- Never fake functionality. Mark experimental things experimental — in the docs
  *and* in the UI.
