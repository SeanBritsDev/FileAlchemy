# Architecture Decision Records

Format per record: Context → Options → Decision → Reason → Consequences →
Reversible?

Do not silently change any of these. Amend the record, or add a superseding one.

---

## ADR-001 — Core codec is framework-free and DOM-free

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** The codec is the entire technical substance of the project and
must be provable byte-exact. UI frameworks change; binary formats must not.

**Options.**
1. Codec inside React components / hooks.
2. Codec as plain modules, UI on top.
3. Codec as a separately published package.

**Decision.** Option 2. `src/core/**` imports nothing from React, the DOM, or
`src/ui`. Frames cross the boundary as
`{ width, height, data: Uint8ClampedArray }` — structurally identical to
`ImageData`, so browsers convert for free and Node needs no shim.

**Reason.** It makes the round-trip invariant testable in Node with no browser,
and lets the UI be replaced without touching the format.

**Consequences.** Some ceremony converting at the boundary. Worth it: the entire
Node test suite exists because of this rule.

**Reversible?** Yes, but doing so would forfeit the test strategy.

---

## ADR-002 — Reed-Solomon over GF(256), interleaved, with erasures

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** Video pipelines damage data in localised bursts.

**Options.** Repetition coding · Hamming/BCH · Reed-Solomon · LDPC/Turbo · Fountain codes.

**Decision.** Systematic RS(255, 255−parity), interleaved symbol-wise across all
blocks in a frame, with erasure positions supplied by the sampler.

**Reason.** Symbol-level (burst-friendly), hard and checkable guarantees, small
enough to audit by hand, and erasure support roughly doubles correction power
using information the sampler already has. LDPC/Turbo need soft-decision input
this pipeline does not produce. Fountain codes are attractive for frame loss but
solve a problem redundancy passes already solve more simply.

**Consequences.** Parity costs 6–38% of capacity depending on profile. RS can
mis-correct past its capability, which forces ADR-003.

**Reversible?** Yes — the ECC layer is isolated behind
`protectRecord`/`recoverRecord`.

---

## ADR-003 — Three independent integrity layers

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** RS pushed past its capability can "correct" a block into a
different valid codeword, yielding plausible but wrong bytes.

**Decision.** Three layers, none optional:
1. **RS parity** repairs damage.
2. **CRC-32 per record** detects unrepaired damage. Only CRC-clean records are
   accepted.
3. **SHA-256 over the whole file** verifies the final result.

**Reason.** The project's one invariant is that a corrupted file is never
presented as a successful reconstruction. Detection must be independent of
repair.

**Consequences.** 4 bytes per record and one hash pass per file. Negligible.
Also enables safe brute-force profile detection (ADR-005).

**Reversible?** No. Removing any layer breaks the core promise.

---

## ADR-004 — Byte offset in every record

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** Frames may arrive out of order, be duplicated, or be missing.

**Options.** Implicit ordering by frame index · sequence numbers with a
reassembly protocol · absolute byte offset per record.

**Decision.** Every record carries `dataOffset`, the absolute byte offset of its
payload in the original file. Records are placed by offset, never by arrival
order.

**Reason.** One 4-byte field buys reorder immunity, turns dropped frames into
*named* holes instead of silent misalignment, and makes redundancy passes need
no coordination at all — the same record written three times writes identical
bytes to the same place.

**Consequences.** Files above 4 GB need a wider field. `MAX_DECLARED_FILE_BYTES`
is currently 8 GB, so this is a real near-term limit (see IMP-002).

**Reversible?** It is a format change, so it requires a protocol version bump.

---

## ADR-005 — Profile detection by brute force, validated by CRC

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** The decoder must handle any File Alchemy video without being told
how it was made, and must not be fooled by a video that is not one at all.

**Options.** Trust `profileId` in the record · sidecar file · visual beacon
encoding the profile · try every profile and validate.

**Decision.** Try each profile in `PROFILES` until one yields a CRC-clean
record, then lock it in.

**Reason.** Reading `profileId` requires knowing the geometry to read it, which
is circular. A sidecar defeats the purpose of a self-contained video. Brute
force is safe because a wrong profile produces essentially random bytes, which
pass CRC-32 with probability 2⁻³².

**Consequences.** Up to `PROFILES.length` sampling attempts per frame until the
first match — paid only for the leading frames. Adding a profile changes decode
cost slightly and must be added on both sides.

**Reversible?** Yes.

---

## ADR-006 — Registration ring for geometry, not fixed coordinates

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** Platforms rescale and letterbox video. Fixed pixel coordinates
would break on any resize.

**Options.** Assume nominal frame size · QR-style corner finder patterns ·
a solid ring of known relative thickness.

**Decision.** A solid white ring, one cell thick, inside a black quiet zone and
outside a black separator. The decoder finds its bounding box by luminance
profile and derives cell size and payload origin from that measurement.

**Reason.** Simpler and more blur-tolerant than corner patterns, and it doubles
as the white reference for per-frame normalisation while the quiet zone and
separator supply black. One structure, three jobs.

**Consequences.** Costs 6 cells of each frame dimension. Does not handle
rotation, perspective, or cropping that removes the ring — all documented
limitations.

**Reversible?** Format change; needs a version bump.

---

## ADR-007 — All-intra video encoding (every frame a keyframe)

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** H.264 predicts most frames from their neighbours.

**Decision.** Force `keyFrame: true` on every frame.

**Reason.** Inter-frame prediction makes a frame's content depend on its
predecessors, so one damaged frame corrupts a run of successors and a dropped
frame corrupts everything referencing it. That is directly hostile to the
gap-tolerant, order-independent decoder. All-intra makes each frame
independently decodable.

**Consequences.** Substantially larger files — measured expansion is 19–107×
the source. Accepted: reliability outranks size, which the project states
explicitly.

**Reversible?** Yes, but it would break frame-loss tolerance.

---

## ADR-008 — Web Workers for all codec work

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** Encoding a large file is minutes of solid CPU.

**Options.** Main thread with `requestIdleCallback` yielding · Web Worker ·
server-side encoding.

**Decision.** A single module worker owns all encode/decode work. File buffers
are transferred, not copied.

**Reason.** On the main thread this is a frozen tab: no progress, no cancel, no
scrolling. Server-side is rejected outright by ADR-009. Yielding on the main
thread would be far slower and still janky.

**Consequences.** A message protocol to maintain, and results must be
structured-cloneable. Multi-worker parallelism is left as future work (IMP-005).

**Reversible?** Yes.

---

## ADR-009 — Entirely client-side processing

**Date:** 2026-08-21 · **Status:** Accepted

**Context.** People convert files they care about. Some are sensitive.

**Decision.** No server. Reading, encoding, decoding and verification happen in
the browser tab. There is no upload endpoint anywhere in this codebase.

**Reason.** It is a real guarantee rather than a policy promise, and it is
verifiable by anyone reading the network tab. It also removes an entire class of
operational and privacy risk.

**Consequences.** Bounded by browser memory and by WebCodecs availability
(Chromium-family only today). Very large files are limited by what the tab can
hold. Accepted.

**Reversible?** Adding a server would invalidate the product's central privacy
claim and must not be done casually.

---

## ADR-010 — Create React App retained for now

**Date:** 2026-08-21 · **Status:** Accepted, with a known expiry

**Context.** The project began as a CRA scaffold. CRA is no longer actively
developed; Vite is the current default.

**Options.** Migrate to Vite immediately · retain CRA · eject.

**Decision.** Retain CRA for this phase.

**Reason.** Priority order puts technical feasibility and correct round-trips
above tooling. CRA's webpack 5 handles module workers and `import.meta.url`
correctly, which is all that is actually needed. Migrating now would spend the
session's effort on build config instead of the codec.

**Consequences.** Slow dev server and builds; dated tooling. Because
`src/core/**` is framework-free and tested through Node directly, a later
migration touches only the app shell.

**Reversible?** Yes, easily — tracked as IMP-001.

---

## ADR-011 — Theme follows the operating system, with no in-app toggle

**Date:** 2026-08-21 · **Status:** SUPERSEDED by ADR-016

**Context.** The design is dark-first; luminance-based visual effects need dark
ground to read against.

**Decision.** Light and dark palettes driven purely by `prefers-color-scheme`.
No in-app switch.

**Reason.** A toggle means a third state to maintain and persist for no benefit
this app can articulate. People who want a light UI have already told their OS.

**Consequences.** Someone wanting light UI in a dark OS cannot have it.
Acceptable.

**Reversible?** Yes; would require duplicating the palette block under a
`[data-theme]` selector.

---

## ADR-012 — Colour is a signal, not decoration

**Date:** 2026-08-21 · **Status:** Accepted, supersedes the original visual
direction

**Context.** The first implementation used an animated two-blob gradient
background, gradient-filled headings and buttons, glow shadows, pill controls,
badges on every profile row, and a five-section landing page with a six-card
feature grid. It was busy, and the decoration was doing work that structure and
typography should have been doing. It also read as generated rather than
designed.

More seriously, it was a functional problem: with gradients and glow spread
across the interface, `VERIFIED` had to compete for attention with ordinary
chrome.

**Options.**
1. Keep the visual language and reduce its intensity.
2. Restrict colour to load-bearing roles and rebuild on type and spacing.
3. Go fully monochrome, including status.

**Decision.** Option 2. Exactly two things may be coloured: the current
selection (one accent), and verification status (green / amber / red).
Everything else is ink on surface.

Concretely removed: the ambient background, all gradients, glow shadows, the
`--gradient-transform` token family, pill radii, the button size modifier, the
decorative flow diagram, the feature-card grid, and every badge except the
`Experimental` marker. Filled status banners became a left rule plus a coloured
title. The landing page went from five sections to three.

**Reason.** Option 3 was rejected because status is the one place colour earns
its keep — a green/amber/red verdict is faster to read than any typographic
treatment of it. Option 1 would have preserved the underlying problem: colour
competing with itself.

Notably, the primary button is white-on-dark rather than accent-filled. That
reads as unmistakably primary without spending the accent, leaving accent free
to mean "selected" and nothing else.

**Consequences.** The interface is quieter and denser in information. There is
now exactly one `@keyframes` in the app. Future contributions must resist adding
colour for emphasis; if something needs to stand out, it should do so through
position, weight or space.

**Reversible?** Yes, but the constraint is the point. Loosening it should be a
deliberate decision recorded here, not a drift.

---

## ADR-013 — One forced encoding profile, no user choice

**Date:** 2026-08-21 · **Status:** Accepted, supersedes FEAT-004

**Context.** Four profiles were offered, spanning a ~360× density range, with a
picker explaining the trade-off. The trade-off is real but it is not one a user
can make well: choosing wrongly is only discovered later, when a video fails to
decode and the original file is gone.

**Options.**
1. Keep the picker.
2. Force the densest profile that survives our own encoder.
3. Force the most recoverable profile.
4. Choose automatically from file size.

**Decision.** Option 3. Every encode uses `R-MAX`: 1 bit per symbol in black
and white, 20px cells, 38% parity, and the whole stream emitted three times.
`ENCODE_PROFILE_KEY` is the single point where this is decided.

**Reason.** `R-MAX` is the only profile that survives frame loss at all —
Reed-Solomon works within a frame and cannot resurrect one that is gone. If the
tool makes the choice, it must make the one that cannot lose data.

Option 4 was rejected because it silently degrades safety exactly when a file
is large, which is when a re-encode is most likely and recovery matters most.

**Consequences.** Severe and accepted: 288 payload bytes per frame. A 1 MB file
becomes ~10,900 frames — roughly 6 minutes of video and 3 minutes of encoding;
5 MB is about half an hour of video. This makes encode time and video length the
practical file-size ceiling, well before memory becomes the limit.

Because the interface no longer asks, it instead *states* the projected video
length, frame count and encode time before the user commits, and warns
explicitly above 20,000 frames. Removing a decision does not license hiding its
consequences.

The other profiles remain in `PROFILES` and are **not** dead code: the decoder
brute-forces every entry to identify a video, so all of them must stay for
videos from other builds to remain decodable.

**Reversible?** Yes — one constant. Re-exposing the choice would mean
reinstating the picker and its warnings.

---

## ADR-014 — Metadata block is binary, not JSON

**Date:** 2026-08-21 · **Status:** Accepted, supersedes the v1 metadata format

**Context.** Forcing `R-MAX` (ADR-013) immediately broke encoding with
`METADATA_TOO_LARGE`. The metadata block must fit in a single HEADER record;
`R-MAX` carries 288 payload bytes, and the JSON block — 64 hex characters of
digest alone, plus quoted keys and an ISO timestamp — overran it.

This was a latent design flaw the whole time. It only surfaced because the
least dense profile became mandatory.

**Options.**
1. Split metadata across multiple header frames.
2. Shorten the JSON keys and drop fields.
3. Pack the block binary.

**Decision.** Option 3, with the protocol version bumped to 2. Fixed 40-byte
header (version, flags, size, raw 32-byte digest, two length bytes) followed by
UTF-8 filename and MIME. A typical block is ~100 bytes.

Four fields were dropped entirely — profile key, bytes-per-frame, total data
frames and pass count — because all are derivable from the profile the decoder
has already identified. Keeping them would have created a second source of
truth that could disagree with the first. `createdAt` was dropped as unused.

**Reason.** Option 1 reintroduces exactly the fragility that repeating the
header exists to remove: a header split across frames fails when either frame
is lost. Option 2 only moves the cliff — a long filename would still overrun,
which is the "works until it doesn't" failure mode.

**Consequences.** Videos produced by protocol v1 no longer decode. Acceptable:
v1 existed only during this session and produced no artefacts anyone holds. A
regression test now asserts that *every* profile can fit its own metadata, so
this class of bug cannot return silently.

`METADATA_TOO_LARGE` still exists, but now only fires for filenames beyond
roughly 200 characters rather than for ordinary ones.

**Reversible?** It is a wire-format change; reverting requires another version
bump.

---

## ADR-015 — Macroblock alignment, and grey levels rather than colours

**Date:** 2026-08-21 · **Status:** Accepted, changes the forced profile to `R-MB16`

**Context.** Output videos were too large — roughly 230× the source. The
obvious suspects were investigated first and all turned out to be wrong:

| Hypothesis | Result |
|---|---|
| Use 4 *colours* instead of 2, halving the frame count | **2.4× *larger*.** Colour fills both chroma planes with hard edges; black-and-white leaves them empty. |
| Lower the bitrate target | **11% smaller for a 43× cut.** Never binding — an all-intra frame of high-entropy content has a hard floor. |
| Raise the quantiser (QP) | **No effect.** Chrome on Windows rejects `bitrateMode: 'quantizer'` outright, so every QP value was silently ignored. |

The actual cause was geometric. H.264 codes the frame in 16×16 macroblocks.
With 20px cells, cell edges fell at arbitrary offsets *inside* macroblocks, so
nearly every block contained a hard transition that intra prediction could not
model and the DCT had to spend many coefficients on.

**Decision.** Derive the payload origin as the smallest macroblock-aligned
offset that still leaves room for the quiet zone, ring and separator, use 16px
cells — exactly one macroblock each — and keep the black-and-white palette.

The palette question was investigated twice, and both rounds are worth
recording because the first was wrong.

*Round one* rejected colour after measuring only `c4` (black/red/cyan/white),
a palette designed to be chroma-distinct and therefore the worst possible case
for compression. The conclusion drawn — that more symbols per cell makes files
bigger — was wrong. The correct statement is that **chroma** makes files
bigger: four grey levels double the payload for only 1.58x the frame cost.

*Round two* asked whether grey levels are too close together to survive
compression. They are: `g4` fails under a gamma curve followed by noise, which
closes its top gap from 85 to 53. Testing the furthest-apart four colours
available (`c4x`, a regular tetrahedron at 361 units) confirmed that
separation fixes it — but also that **two symbols separate better than four**.

| Palette | Min separation | Video | Harsh trials |
|---|---|---|---|
| `g4` four grey | 147 | 3.78 MB | 17 / 18 |
| `c4x` four colour | 361 | 8.53 MB | 18 / 18 |
| `bw` black & white | **441** | 4.86 MB | 18 / 18 |

Black and white occupies opposite corners of the entire colour space, further
apart than any four-symbol arrangement can reach, and carries no chroma. It is
the most robust palette and cheaper than every colour option at once.

**Reason.** Measured against `R-MAX` on a 32 KB payload: **4.86 MB vs 7.51 MB
(35% smaller), 237 vs 360 frames, 3.9 s vs 5.7 s to encode**, passing every
damage trial.

The mechanism is worth stating precisely, because it is counter-intuitive:
per-frame cost barely moved (20,556 vs 20,863 bytes) *despite the frame
carrying 61% more cells*. Alignment did not make frames cheaper — it made the
additional cells nearly free.

Robustness is unchanged from `R-MAX` and better than either colour option:
`R-MB16` passes all 18 damage trials, including severe quantisation, gamma
curves, limited-range conversion and total chroma loss. A strict improvement,
not a trade.

**Options not taken.** `R-MB8` (8px cells, four per macroblock) is 2.4× smaller
again — 3.07 MB, 51 frames — and passes every test *except* decoding directly
at 640×360, where cells fall to 2.7px. `R-MB4` additionally fails blur. Both
remain in `PROFILES`; adopting `R-MB8` would be a real robustness trade and
therefore a deliberate decision, not a default.

**Consequences.** Cell size must divide 16 for alignment to apply. The layout
now derives geometry from an aligned origin rather than centring the structure,
so quiet-zone margins are slightly asymmetric — harmless, since the detector
only needs the ring to be surrounded by black.

`PROFILES` is now ordered most-likely-first, since the decoder brute-forces it
in array order; the current profile is first and legacy decode-only profiles
last.

**Lessons worth keeping.**

1. The first round rejected a whole design direction on one badly chosen sample
   point. Test the *mechanism* (chroma cost, symbol separation), not the *label*
   ("colour").
2. Fewer symbols can be strictly better. Density is not free even when it looks
   free, because separation and compressibility both degrade with symbol count.

**Left on the table.** `g4` is 22% smaller and fails only to non-linear tone
curves, which reference patches in the frame border would defeat outright. See
IMP-015.

**Reversible?** Yes — geometry is derived, so changing `cellSize` or the
alignment rule reshapes every profile consistently. Existing videos would need
the old profile retained for decoding, which it is.

---

## ADR-016 — A real site: header, footer, two pages, three-state theme

**Date:** 2026-08-22 · **Status:** Accepted, supersedes ADR-011 and part of ADR-012

**Context.** The application was a single bare screen with no navigation, no
theme control and almost no explanation. That served the tool but not the
product: someone arriving cold had no way to judge whether any of it was
trustworthy, and no way to read how it works.

**Decision.**

1. **The converter lives in the hero**, not behind a call to action. The first
   thing on the page is the thing the product does.
2. **A real header and footer**, with primary navigation and a theme control.
3. **Two pages** — home and about/contact — routed through the URL hash.
4. **Three-state theme**: light, dark, or follow-system, persisted to
   localStorage and applied before React mounts so there is no flash.

**Reason.**

On theming: ADR-011 argued a toggle was a third state to maintain for no
benefit. That was wrong in one respect — plenty of people run a dark OS but
want a light page for reading long text, and the reverse. Keeping *system* as
the default preserves the original intent; the other two are an override, not
a replacement.

On routing: hash routing rather than a router dependency. Two pages do not
justify a library, and the hash needs no server configuration, which matters
for a purely static app that may be hosted anywhere.

On content: every figure on the home page is computed from the codec constants
at render time — grid size, bytes per frame, parity percentage, projected
frames for 1 MB. Marketing copy that restates numbers by hand drifts away from
the software within weeks. This cannot.

**Consequences.** Two palettes to maintain rather than one, and the dark block
is declared twice — once under `prefers-color-scheme`, once under
`[data-theme=dark]` — because plain CSS cannot express "these two selectors
share a body". They must stay in sync; the file says so.

ADR-012 (colour is a signal, not decoration) still holds and was not loosened:
the accent appears only on focus rings, the active drop zone, step numbers and
the progress fill, and status keeps green/amber/red.

**Reversible?** Yes.

---

## ADR-017 — One source of truth for the page background

**Date:** 2026-08-22 · **Status:** Accepted

**Context.** `index.css` painted the page background with literal colours so
there would be no flash before React mounted, while `tokens.css` defined the
same colour as `--surface-base`. Two sources of truth for one value.

**What went wrong.** The literal quietly won. Switching theme updated the
token but not the paint, because `html[data-theme=...] body { background: #fff }`
outranked `body { background: var(--surface-base) }`. The symptom looked like a
broken theme system; the cause was duplication.

**Decision.** `index.css` sets no colour at all. `base.css` owns the page
background via the token, and `initTheme()` applies the stored preference
before React renders, which removes the flash without needing a second copy of
the colour.

**Lesson.** The rule already written down for the codec — one source of truth,
derive everything else — applies to CSS just as literally.

**Reversible?** Yes, but do not reintroduce the duplication.