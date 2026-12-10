# Features

Product capabilities. Technical work items live in
[IMPROVEMENTS.md](../06-improvements/IMPROVEMENTS.md).

Statuses: `PLANNED` · `IN PROGRESS` · `SHIPPED` · `EXPERIMENTAL` · `BLOCKED` · `REMOVED`

---

## FEAT-001 — File → Video encoding

**Status:** SHIPPED · **Priority:** CRITICAL

**User value.** Turn any file into a playable video that carries the file's
actual bytes.

**Implementation.** `src/core/encoder.js` → `src/video/mp4Encoder.js` →
`src/ui/components/EncodePanel.jsx`.

**Testing.** Byte-exact round-trip verified for all four profiles in
`prototypes/roundtrip.test.mjs`, and through a real browser H.264 encode
(RESEARCH R-005).

**Dependencies.** WebCodecs `VideoEncoder`, mp4-muxer.

---

## FEAT-002 — Video → File decoding

**Status:** SHIPPED · **Priority:** CRITICAL

**User value.** Recover the original file from the video, with an explicit
verdict on whether it is intact.

**Implementation.** `src/video/mp4Decoder.js` → `src/core/decoder.js` →
`src/ui/components/DecodePanel.jsx`.

**Testing.** Round-trip and corruption suites; real-browser round-trip.

---

## FEAT-003 — SHA-256 verification with honest status

**Status:** SHIPPED · **Priority:** CRITICAL

**User value.** You are told whether the file you just recovered is genuinely
the original, and never misled.

**Implementation.** Digest captured at encode time, carried in the metadata
block, recomputed after reassembly. Three statuses (`VERIFIED`,
`RECOVERED_WITH_ERRORS`, `FAILED`) with visually and textually distinct
treatments; a damaged download is labelled "Download anyway (damaged)".

**Testing.** `roundtrip.test.mjs` asserts damaged inputs never report
`VERIFIED`; `corruption.test.mjs` asserts the same under every simulated
transform.

---

## FEAT-004 — One forced encoding mode

**Status:** SHIPPED · **Priority:** HIGH · *(replaces "two encoding modes, four profiles")*

**User value.** Nothing to choose and nothing to get wrong. Every encode uses
the most recoverable settings the codec has.

**Implementation.** `ENCODE_PROFILE_KEY` in `src/core/constants.js` pins every
encode to `R-MB16`. The profile picker was removed.

**Consequence made visible.** The forced profile is far less dense than the
densest one, so the encode panel states projected video length, frame count and
encode time before the user commits, and warns above 20,000 frames. Removing a
decision does not license hiding its consequences.

See [ADR-013](../05-decisions/DECISIONS.md#adr-013--one-forced-encoding-profile-no-user-choice).

---

## FEAT-005 — Compression and transformation resilience

**Status:** EXPERIMENTAL · **Priority:** HIGH

**User value.** A video that still decodes after being rescaled, recompressed,
colour-shifted or partially destroyed.

**Implementation.** Registration ring, large cells, luma-separated palettes,
heavy parity, erasure hints, redundancy passes.

**Testing.** Verified against simulated damage (RESEARCH R-006) and a real
browser codec (R-005).

**Why still EXPERIMENTAL.** It has never been tested against an actual upload
to an actual platform. The simulator is optimistic in exactly the dimension the
decoder relies on. The UI says so plainly and makes no platform claim.

---

## FEAT-006 — Meaningful staged progress

**Status:** SHIPPED · **Priority:** MEDIUM

**User value.** See what the tool is actually doing and how far along it is.

**Implementation.** `src/app/stages.js` defines stages that map one-to-one onto
phases the worker reports. Frame counts are real; the plan supplies the
denominator before rendering starts. Where no denominator exists, the bar is
explicitly indeterminate rather than faking a percentage.

---

## FEAT-007 — Cancellation

**Status:** SHIPPED · **Priority:** MEDIUM

**Implementation.** `AbortSignal` checked between frames and samples; the
worker discards partial state.

**Testing.** `roundtrip.test.mjs` asserts `EncodeError('CANCELLED')`.

---

## FEAT-008 — Round-trip self-test

**Status:** REMOVED · *(was EXPERIMENTAL)*

Removed from the product. It exposed encoding internals and a mode selector to
people who should not have to think about either, which conflicts directly with
[ADR-013](../05-decisions/DECISIONS.md#adr-013--one-forced-encoding-profile-no-user-choice).

It earned its keep while it existed: it produced the real-browser measurements
in [RESEARCH R-005](../08-research/RESEARCH.md) and found two genuine bugs. That
verification now lives in the Node suite and in manual browser testing.

---

## FEAT-009 — Local-only processing

**Status:** SHIPPED · **Priority:** HIGH

**User value.** Sensitive files never leave the machine.

**Implementation.** No server exists in this codebase. All work happens in a
worker in the tab. Stated in the footer, on every screen.

**Constraint.** The claim must remain literally true. Do not add analytics that
transmit file names, sizes or hashes.

---

## FEAT-017 — Light / dark / system theme

**Status:** SHIPPED · **Priority:** MEDIUM

**User value.** The site matches how you already read, and can be overridden
either way.

**Implementation.** `src/app/useTheme.js` plus a three-option radiogroup in the
header. Applied before React mounts; tracks the OS live while set to system.

---

## FEAT-018 — About and contact page

**Status:** SHIPPED · **Priority:** MEDIUM

**User value.** Somewhere to find out what this is, how it is built, what is
unproven about it, and how to get in touch.

**Implementation.** `src/ui/pages/AboutPage.jsx`, hash-routed. Deliberately has
no invented company, team or customers — fabricating those would undermine
every honest claim elsewhere on the site.

**Contact.** The address lives in `src/app/site.js` and is referenced by both
the About page and the footer, so it cannot end up correct in one place and
stale in the other. Both render it as a `mailto:` with a prefilled subject.

---

## FEAT-010 — Landing page

**Status:** REMOVED

The application is now a single screen with no navigation. A separate marketing
page put a step between the user and the tool for no benefit; the one-line
explanation that survived sits above the converter itself.

---

## FEAT-011 — Damage report

**Status:** SHIPPED · **Priority:** MEDIUM

**User value.** When recovery is incomplete, see exactly which byte ranges are
missing, how many frames were usable, how many symbols were corrected, and the
mean read confidence.

**Implementation.** `DecodePanel.jsx`; ranges capped at 64 for display.

---

## Planned

| ID | Feature | Status | Priority | Notes |
|---|---|---|---|---|
| FEAT-012 | Real-platform validation report | PLANNED | HIGH | Upload a resilient encode to real platforms and publish the results. The most important open question in the project. |
| FEAT-013 | Frame preview during encoding | PLANNED | LOW | Show the actual frames being generated. Strong demo value; zero functional value. |
| FEAT-014 | Multi-file / folder encoding | PLANNED | LOW | Would require an archive step; adds a dependency. |
| FEAT-015 | Resume an interrupted decode | PLANNED | LOW | Depends on partial-state persistence. |
| FEAT-016 | WebM/VP9 output | PLANNED | MEDIUM | VP9 already exists as an encoder fallback but is untested end-to-end. |
