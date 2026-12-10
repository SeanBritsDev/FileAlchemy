# Known Issues and Limitations

Honest list. If something does not work, it is written down here rather than
being quietly hoped about.

---

## Limitations by design

### L-1 — Output is very much larger than the input, and slow to produce

Every encode uses the most recoverable profile ([ADR-013](../05-decisions/DECISIONS.md#adr-013--one-forced-encoding-profile-no-user-choice)),
which carries 924 payload bytes per frame. Combined with all-intra encoding
([ADR-007](../05-decisions/DECISIONS.md#adr-007--all-intra-video-encoding-every-frame-a-keyframe)):

| Original | Frames | Video length | Video size | Approx. encode |
|---|---|---|---|---|
| 100 KB | ~345 | ~12 s | ~21 MB | ~6 s |
| 1 MB | ~3,400 | ~1.9 min | ~205 MB | ~1 min |
| 5 MB | ~17,000 | ~9.4 min | ~1.0 GB | ~5 min |

**Encode time and video length — not memory — are now the practical ceiling on
file size.** This is a deliberate trade, and the UI states the projection before
encoding starts, but it makes the tool unsuitable for large files today. See
K-3.

File Alchemy does not compress. It inflates, deliberately, in exchange for
recoverability.

### L-2 — Perfect reconstruction cannot be guaranteed under arbitrary transformations

The system maximises the chance of recovery through redundancy and error
correction. It does not, and cannot, promise recovery from unknown
transformations. What it *does* guarantee is that a failure is reported as a
failure — a damaged file is never presented as the original.

### L-3 — No tolerance for rotation, perspective, or cropping

Ring detection assumes an axis-aligned, uncropped frame. A rotated, skewed or
cropped video will not decode. A screen recording or a photograph of a screen
will not decode.

### L-4 — Frame interpolation is not handled

Duplicated frames are handled fine. Frames *blended* between two originals — as
30→60 fps interpolation produces — are not, and will simply fail their CRC.
Untested in practice.

### L-5 — Reed-Solomon cannot recover a frame that is gone

Parity operates *within* a frame. Surviving frame loss depends entirely on the
stream being emitted more than once, which is why the forced profile has
`passes: 3`. The single-pass profiles remain in the codebase for decoding only.

---

## Open issues

### K-1 — Resilience has never been validated against a real platform

**Severity:** HIGH · **Tracked as:** [IMP-004](../06-improvements/IMPROVEMENTS.md#imp-004--validate-against-real-platform-re-encoding)

All resilience results come from a simulator that is optimistic in exactly the
dimension the decoder depends on: `blockQuantise` pulls each 8×8 block toward
its mean, bilinear resampling preserves local means, and the decoder samples
cell averages.

Real H.264 has been validated end-to-end in-browser (RESEARCH R-005), which is
meaningful — but that is *our own* encoder at QP 0, not a platform's
aggressive low-bitrate transcode.

Until this is closed, FEAT-005 stays EXPERIMENTAL and no claim about any named
platform may appear anywhere in the UI.

### K-2 — Addressable payload is capped at 4 GiB

**Severity:** LOW · **Tracked as:** [IMP-002](../06-improvements/IMPROVEMENTS.md#imp-002--support-files-larger-than-4-gb)

The record offset field is a uint32. MAX_DECLARED_FILE_BYTES has been aligned
to match, so the constants no longer disagree, but the ceiling itself remains.
Academic while L-1 makes anything above a few megabytes impractical anyway.

### K-3 — Whole file is held in memory, and encode time compounds it

**Severity:** HIGH · **Tracked as:** [IMP-003](../06-improvements/IMPROVEMENTS.md#imp-003--streaming-file-reads-instead-of-one-arraybuffer)

The file is read into a single `ArrayBuffer` before encoding starts. Since the
forced profile also makes encoding slow (L-1), a large file now fails in two
ways at once: it may not fit, and it would take impractically long even if it
did.

The encode panel warns above 20,000 frames (~5.9 MB), which is honest but is
not a fix. Streaming reads plus faster frame generation are both needed before
this tool handles files of any real size.

### K-4 — Chromium-family browsers only

**Severity:** MEDIUM · **Tracked as:** none yet

WebCodecs is required for both directions. Safari and Firefox support is
incomplete. The app detects this and explains it rather than failing obscurely,
but there is no fallback path. A WebAssembly encoder would be the only route,
and that is a large undertaking with no current justification.

### K-5 — The VP9 fallback is untested

**Severity:** MEDIUM · **Tracked as:** [IMP-007](../06-improvements/IMPROVEMENTS.md#imp-007--test-the-vp9-encoder-fallback-end-to-end)

`selectConfig()` falls back to VP9, and `codecDescription()` has a `vpcC`
branch, but neither has ever run. Untested fallback code will execute precisely
on the machines where nothing else works.

### K-6 — L-DENSE has a thin confidence margin

**Severity:** LOW · **Tracked as:** [IMP-008](../06-improvements/IMPROVEMENTS.md#imp-008--reconsider-l-denses-read-confidence-margin)

64.4% mean read confidence on a 512 KB payload through a real H.264 encode,
against 100% for the forced profile. No longer reachable by encoding, since
that profile is decode-only now, but it still bounds how well an existing
L-DENSE video can be read back.

### K-7 — Progress during video encoding is frame-count based, not time based

**Severity:** LOW · **Tracked as:** none

Frames are reported as they are submitted to the encoder, not as they are
written. Near the end, the bar can sit at 100% while `flush()` and `finalize()`
complete. The `finalising` stage exists to make that legible, but the bar itself
is momentarily optimistic.

### K-9 — Videos do not survive greyscale conversion

**Severity:** LOW · **Tracked as:** [IMP-015](../06-improvements/IMPROVEMENTS.md#imp-015--embed-symbol-reference-patches-for-tone-curve-immunity)

The active palette (black / blue / white / red) puts blue at luma 29 and red at
luma 76 — only 47 apart. Anything that desaturates the video collapses them and
decoding fails.

This is **not** 4:2:0 chroma subsampling, which the palette passes: subsampling
halves chroma *resolution*, it does not remove chroma. Only an actual greyscale
conversion triggers this, which is uncommon in video pipelines.

The black-and-white profile (`R-MB16`) has no such weakness and remains in the
codebase; switching back is a one-constant change.

### K-8 — No test coverage for React components

**Severity:** LOW · **Tracked as:** none

CRA's Jest setup is present but only the codec is tested, through Node. The UI
has been verified manually in a browser. See
[TEST_STRATEGY.md](../07-testing/TEST_STRATEGY.md) for why this ordering was
chosen and what would change it.
