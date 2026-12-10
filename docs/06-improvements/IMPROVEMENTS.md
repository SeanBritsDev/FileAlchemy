# Improvements

Technical backlog. Product capabilities live in
[FEATURES.md](../04-features/FEATURES.md).

Statuses: `IDEA` · `PLANNED` · `READY` · `IN PROGRESS` · `BLOCKED` · `COMPLETED` · `REJECTED`

**Before starting work, read this file.** Do not create a duplicate entry;
extend the existing one instead.

---

## IMP-001 — Migrate from Create React App to Vite

**Status:** READY · **Priority:** MEDIUM · **Added:** 2026-08-21
**Affected areas:** Build tooling

**Description.** Replace react-scripts with Vite.

**Reason.** CRA is no longer actively developed. Dev server start and rebuild
times are already noticeably slow, and this project rebuilds constantly while
tuning the codec.

**Implementation notes.** `src/core/**` is framework-free and tested through
Node directly, so the migration touches only the app shell. Two things need
care: the module worker (`new Worker(new URL(...), { type: 'module' })`, which
Vite supports natively) and the `src/core/package.json` `{"type":"module"}`
marker. Keep `npm run test:core` working throughout.

**Dependencies.** None. See [ADR-010](../05-decisions/DECISIONS.md#adr-010--create-react-app-retained-for-now).

---

## IMP-002 — Support files larger than 4 GB

**Status:** PLANNED · **Priority:** MEDIUM · **Added:** 2026-08-21
**Affected areas:** Protocol, decoder

**Description.** `dataOffset` is a `uint32`, capping addressable payload at
4 GiB. `MAX_DECLARED_FILE_BYTES` is 8 GB, so the two disagree.

**Reason.** A real limit, and the two constants being inconsistent is a bug
waiting to happen.

**Implementation notes.** Either widen `dataOffset` to 64-bit (record header
grows by 4 bytes, protocol version bump) or add a chunk-index field. Until
resolved, lower `MAX_DECLARED_FILE_BYTES` to 4 GiB so the constants agree —
that part is a one-line fix and should be done first.

**Dependencies.** Protocol version bump; see IMP-006.

---

## IMP-003 — Streaming file reads instead of one ArrayBuffer

**Status:** PLANNED · **Priority:** HIGH · **Added:** 2026-08-21
**Affected areas:** Worker, encoder orchestration

**Description.** The whole file is read into a single `ArrayBuffer` before
encoding starts.

**Reason.** This is the practical ceiling on file size, well below the protocol
limit. A multi-gigabyte file will fail on allocation, not on any codec limit.

**Implementation notes.** `encodeFrames` already consumes the payload as
offset-addressed slices, so the change is mostly mechanical: replace the
`Uint8Array` with a chunk provider backed by `Blob.slice()`. The SHA-256 pass
needs to become incremental over the same chunks, which WebCrypto's one-shot
`digest()` does not support — this is the real work, and likely needs a small
streaming SHA-256 implementation.

**Dependencies.** None.

---

## IMP-004 — Validate against real platform re-encoding

**Status:** READY · **Priority:** HIGH · **Added:** 2026-08-21
**Affected areas:** Research, profile tuning, product claims

**Description.** Upload resilient-mode encodes to real platforms, download the
result, and measure recovery.

**Reason.** The single most important unknown. Everything currently claimed
about resilience rests on a simulator that is optimistic in exactly the
dimension the decoder depends on: it preserves local block means, and the
decoder samples cell averages. Until this is done, FEAT-005 stays EXPERIMENTAL
and no platform claim may appear in the UI.

**Implementation notes.** Requires manual work outside the repo. Record for each
platform: profile, source size, video size, whether recovery verified, bytes
missing, mean read confidence. Publish in RESEARCH.md as R-009. Use the results
to tune profiles — likely candidates are larger cells and more passes.

**Dependencies.** None.

---

## IMP-005 — Parallel frame generation across workers

**Status:** IDEA · **Priority:** LOW · **Added:** 2026-08-21
**Affected areas:** Worker architecture

**Description.** Generate frames in several workers concurrently.

**Reason.** Frames are completely independent — embarrassingly parallel.

**Implementation notes.** **Measure first.** RESEARCH R-007 indicates the video
encoder, not frame generation, dominates browser wall-clock time, so this may
buy nothing. `VideoEncoder` needs frames in order, so parallel generation needs
a reorder buffer, which costs memory. Do not start this without a profile
showing frame generation is the bottleneck for a realistic file size.

---

## IMP-006 — Protocol versioning and forward compatibility

**Status:** PLANNED · **Priority:** MEDIUM · **Added:** 2026-08-21
**Affected areas:** Protocol

**Description.** A record with an unknown `version` is currently rejected
outright. There is no story for a decoder meeting a newer video.

**Reason.** Any format change (IMP-002, ADR-004/006 revisions) will break every
existing video. At minimum the failure should be explained rather than
appearing as "no File Alchemy data found".

**Implementation notes.** Detect a valid magic with an unknown version and
surface a distinct `UNSUPPORTED_VERSION` failure telling the user the video was
made by a newer version. Cheap, and much better than a misleading error.

---

## IMP-007 — Test the VP9 encoder fallback end-to-end

**Status:** READY · **Priority:** MEDIUM · **Added:** 2026-08-21
**Affected areas:** Video layer

**Description.** `selectConfig()` falls back to `vp09.00.10.08`, but that path
has never been exercised — every measurement so far used H.264.

**Reason.** Untested fallback code is not a fallback. It will run on exactly the
machines where nothing else works, i.e. where failure is least recoverable.

**Implementation notes.** Force the fallback by reordering candidates behind a
debug flag and run the self-test on all four profiles. Also verify the mp4box
`vpcC` description path in `codecDescription()`, which is likewise untested.

---

## IMP-008 — Reconsider `L-DENSE`'s read-confidence margin

**Status:** IDEA · **Priority:** LOW · **Added:** 2026-08-21
**Affected areas:** Profiles

**Description.** `L-DENSE` decodes correctly through a real H.264 encode but at
64.4% mean read confidence on a 512 KB payload, against 95–100% for the
resilient profiles.

**Reason.** It works, but with little margin. Confidence that low means the
16-colour palette's intermediate red levels (85 apart) are being pushed hard,
and anything additional touching the video will break it.

**Implementation notes.** Either accept and document it (it is a
controlled-delivery profile by design), or replace the `c16` palette with 16
colours chosen for greater minimum separation. Measure before changing.

---

## IMP-009 — Reduce output size for controlled modes

**Status:** IDEA · **Priority:** LOW · **Added:** 2026-08-21
**Affected areas:** Video layer

**Description.** All-intra encoding gives 19–107× expansion.

**Reason.** Size is the main practical objection to the whole idea.

**Implementation notes.** For controlled/lossless modes specifically — where
frame loss is not a concern because the file is expected to be delivered intact
— a sparse keyframe interval could shrink output considerably. This directly
contradicts [ADR-007](../05-decisions/DECISIONS.md#adr-007--all-intra-video-encoding-every-frame-a-keyframe),
so it must be a per-profile setting with the trade-off documented, never a
global default.

---

## IMP-013 — Make encoding fast enough for the forced profile

**Status:** READY · **Priority:** HIGH · **Added:** 2026-08-21
**Affected areas:** Encoder, worker architecture, video layer

**Description.** With `R-MAX` forced
([ADR-013](../05-decisions/DECISIONS.md#adr-013--one-forced-encoding-profile-no-user-choice)),
encode time is the practical file-size ceiling: roughly 3 minutes for 1 MB and
15 minutes for 5 MB.

**Reason.** The safety decision is right, but it currently limits the tool to
files of a couple of megabytes. This is now the single biggest thing standing
between File Alchemy and being generally useful.

**Implementation notes.** Measure before choosing an approach — this reopens
[IMP-005](#imp-005--parallel-frame-generation-across-workers) with the real
justification it previously lacked. Frames are independent, so generation
parallelises across workers; the video encoder needs them in order, so a reorder
buffer is required. Check first whether frame generation or the video encoder
dominates at `R-MAX`, since its frames are 1-bit and should generate quickly.

A second, cheaper avenue: `R-MAX` uses 20px cells and three passes. If real
platform data (IMP-004) shows 16px cells and two passes suffice, that alone is
roughly a 2x improvement.

**Dependencies.** Ideally informed by IMP-004.

---

## IMP-015 — Embed symbol reference patches for tone-curve immunity

**Status:** READY · **Priority:** MEDIUM · **Added:** 2026-08-21
**Affected areas:** Frame layout, renderer, sampler (protocol change)

**Description.** Put reference patches of every symbol level into the frame
border, and classify sampled cells against those measured values rather than
against the nominal palette.

**Reason.** The decoder currently normalises against two references — the white
ring and the black separator — which corrects any *linear* change in levels.
It cannot correct a *non-linear* one. That is exactly how the four-grey palette
fails: gamma 0.6 maps 0/85/170/255 to 0/132/202/255, closing the top gap from
85 to 53, and noise then carries cells over the boundary
([RESEARCH R-009](../08-research/RESEARCH.md)).

With a reference patch per level, the decoder measures where each level
actually landed in this frame and classifies against that, defeating gamma,
limited-range conversion and S-curves in one stroke — for any palette.

**Payoff.** It would make `R-G4` viable, which is **22% smaller** than the
current profile (3.78 MB vs 4.86 MB on a 32 KB payload) at the same geometry
and parity. It would also make future denser palettes practical, since symbol
separation stops being the binding constraint.

**Implementation notes.** The separator ring is already a known-position,
known-content region — patches could live there, or in a strip inside the quiet
zone. Cost is a few cells per frame, negligible. This is a **protocol change**
(version bump) because the decoder must know where to look; land it with
IMP-002 and IMP-006 so there is one bump rather than three.

Add the harsh-distortion trials from `prototypes/bench-candidates.mjs` to the
main corruption suite at the same time — the gamma-plus-noise case only exists
in the candidate bench today.

---

## Completed

| ID | Title | Completed |
|---|---|---|
| IMP-014 | Binary metadata block (protocol v2) | 2026-08-21 |
| IMP-010 | Fix mp4box sample extraction ordering | 2026-08-21 |
| IMP-011 | Chunk `getRandomValues` in the self-test | 2026-08-21 |
| IMP-012 | Zero-length files reported as `FAILED` | 2026-08-21 |

### IMP-014 — Binary metadata block (protocol v2)

**Status:** COMPLETED · **Priority:** CRITICAL

Forcing the most recoverable profile immediately broke encoding with
`METADATA_TOO_LARGE`. The metadata block must fit in a single HEADER record;
that profile carries 288 payload bytes, and the JSON block — 64 hex characters
of digest alone, plus quoted keys and an ISO timestamp — was larger.

Replaced with a binary block: fixed 40-byte header plus UTF-8 filename and MIME,
about 100 bytes in practice. Four fields were dropped as derivable from the
profile. A regression test now asserts every profile can fit its own metadata.
See [ADR-014](../05-decisions/DECISIONS.md#adr-014--metadata-block-is-binary-not-json).

### IMP-010 — Fix mp4box sample extraction ordering

**Status:** COMPLETED · **Priority:** CRITICAL

Demuxing produced a correctly parsed file with zero samples and no error.
mp4box fires `onReady` synchronously *during* `appendBuffer` and only extracts
samples for tracks armed at that moment; `setExtractionOptions()` and `start()`
were being called after awaiting `onReady`, by which point parsing had
finished. Fixed by arming extraction inside the `onReady` callback and using a
finite `nbSamples` batch size. Documented in
[DECODING_PIPELINE.md](../01-architecture/DECODING_PIPELINE.md).

### IMP-011 — Chunk `getRandomValues` in the self-test

**Status:** COMPLETED · **Priority:** MEDIUM

`crypto.getRandomValues` refuses buffers over 65536 bytes, so the 512 KB
self-test threw. Now filled in 64 KB chunks. Found by the self-test itself on
its first real run.

### IMP-012 — Zero-length files reported as FAILED

**Status:** COMPLETED · **Priority:** MEDIUM

A zero-length original recovers zero bytes, which the "nothing recovered" guard
misread as total failure. The guard now requires `meta.size > 0`. Covered by a
regression test.
