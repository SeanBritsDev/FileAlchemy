# Architecture

## Layering

The system is a stack. Each layer knows only about the one below it, and no
layer below the orchestrator knows that React exists.

```
┌─────────────────────────────────────────────┐
│ UI (React components)                        │  src/ui/
├─────────────────────────────────────────────┤
│ Application state (hooks, job lifecycle)     │  src/app/
├─────────────────────────────────────────────┤
│ Orchestration (encode/decode jobs, workers)  │  src/core/encoder.js, decoder.js
├─────────────────────────────────────────────┤
│ Binary protocol (records, metadata)          │  src/core/protocol/
├─────────────────────────────────────────────┤
│ Error correction (Reed-Solomon over GF(256)) │  src/core/ecc/
├─────────────────────────────────────────────┤
│ Pixel representation (layout, palette,       │  src/core/frames/
│   render, sample)                            │
├─────────────────────────────────────────────┤
│ Video container (WebCodecs + mux/demux)      │  src/video/
└─────────────────────────────────────────────┘
```

### The rule that matters

`src/core/**` must run unchanged in Node with no DOM, no canvas, and no React.
This is not architectural purity for its own sake — it is what makes the
byte-exactness of the codec testable. `prototypes/*.test.mjs` import `src/core`
directly and verify round-trips without a browser anywhere in the picture.

Concretely, `src/core` may not import:

- React or any React-adjacent library
- `document`, `window`, `HTMLCanvasElement`, `ImageData`
- anything from `src/ui` or `src/app`

Frames crossing the core boundary are plain objects:
`{ width, height, data: Uint8ClampedArray }`. This is structurally identical to
`ImageData`, so the browser side converts for free, and Node can construct one
with no shims.

## The encode path

```
File
 │  read as ArrayBuffer
 ▼
Uint8Array ──────► SHA-256 digest ──┐
 │                                   │
 │  planEncode()                     │  recorded in metadata so the
 ▼                                   │  decoder can verify the result
Plan { layout, metadata, frame sequence, totalFrames, duration }
 │
 │  encodeFrames()  — one frame at a time, buffer reused
 ▼
For each frame:
   buildRecord()      header + payload slice + CRC-32
   protectRecord()    Reed-Solomon, interleaved across blocks
   renderFrame()      codeword bytes → palette symbols → RGBA pixels
 │
 ▼
RGBAFrame  ──► VideoEncoder (WebCodecs) ──► muxer ──► .mp4 Blob
```

The plan is computed before any pixel work, so the UI can state the exact
output frame count, duration and approximate size up front. Progress is
therefore always measured against a real denominator.

## The decode path

```
.mp4 file
 │  demux + VideoDecoder (WebCodecs)
 ▼
RGBAFrame stream (order not guaranteed, gaps possible)
 │
 │  decoder.pushFrame() per frame
 ▼
For each frame:
   detectRing()       find the registration ring → scale + origin
   sampleFrame()      per-cell colour → symbol + confidence
                      low-confidence cells become RS erasures
   recoverRecord()    RS decode, then CRC-32 gate
 │
 │  records placed by their declared byte offset, not arrival order
 ▼
finish():
   assemble bytes, track coverage per byte
   SHA-256 the result, compare to the metadata digest
 ▼
{ status: VERIFIED | RECOVERED_WITH_ERRORS | FAILED, bytes, missingRanges, … }
```

### Why the decoder is order-independent

Every record carries `dataOffset` — the absolute byte offset of its payload in
the original file. Records are placed by offset. This buys three properties for
one field:

- **Frame reordering** is irrelevant.
- **Dropped frames** leave a *named* hole rather than silently shifting every
  subsequent byte.
- **Redundancy passes** need no coordination: the same record emitted three
  times writes the same bytes to the same place, and the first CRC-clean copy
  wins.

### Why profile detection is safe

The decoder is not told which profile a video used. It tries each profile in
`PROFILES` until one yields a record whose CRC-32 checks out, then locks that
profile in for the rest of the video.

Guessing wrong produces bytes that are essentially random, and random bytes
pass a CRC-32 with probability 2⁻³². The checksum is what makes brute-force
detection sound rather than reckless.

## Error correction strategy

Two independent mechanisms, deliberately not merged:

| Mechanism | Job | Failure mode it covers |
|---|---|---|
| Reed-Solomon, interleaved | *Repair* damaged symbols | Compression artefacts, blur, noise, a destroyed region |
| CRC-32 per record | *Detect* unrepaired damage | RS mis-correcting into a valid-but-wrong codeword |
| SHA-256 over the whole file | *Verify* the final result | Anything the two above missed |

RS can, when pushed past its correction capability, "correct" a block into a
different valid codeword — producing plausible-looking wrong bytes. This is not
a hypothetical; it is the normal behaviour of the algorithm. The CRC is what
stops that reaching the user, and the SHA-256 is the final backstop.

**Interleaving** is what makes RS appropriate here. A contiguous burst of
damage — a smeared macroblock, a lost slice — would otherwise concentrate in
one block and exceed its capability. Interleaving symbol-wise across all blocks
in a frame spreads a burst of `B` bytes into roughly `B / blockCount` errors per
block. See [reedSolomon.js](../../src/core/ecc/reedSolomon.js).

**Erasures** roughly double the effective correction power. RS corrects
`floor(parity/2)` errors at unknown positions but `parity` erasures at known
positions. The sampler knows which cells landed near a colour decision boundary
and reports them, so damage the sampler can *see* costs half as much as damage
it cannot. The erasure budget is spent worst-confidence-first, because
flooding RS with erasures past `parity` turns a recoverable block into a failed
one.

## Redundancy passes

Reed-Solomon operates *within* a frame. It cannot recover a frame that is gone
entirely. That is what `passes` is for: profiles with `passes > 1` emit the
whole record sequence more than once, so a contiguous run of dropped frames is
covered by a later pass.

This is why `R-MAX` survives a 25% contiguous frame drop and `R-STD` does not.
Single-pass profiles report the loss honestly rather than pretending.

## Frame buffer reuse

`encodeFrames()` yields the *same* buffer object each iteration. A long
resilient encode runs to tens of thousands of frames; allocating a fresh 8 MB
RGBA buffer per frame would churn hundreds of gigabytes. Consumers must consume
or copy a frame before requesting the next. This is documented at the call site
and is the single sharp edge in the core API.

## Threading

Encoding and decoding are CPU-bound and must not run on the UI thread. See
[DECISIONS.md → ADR-008](../05-decisions/DECISIONS.md#adr-008--web-workers-for-all-codec-work).

## Related

- [DATA_FORMAT.md](DATA_FORMAT.md) — the wire format, field by field
- [ENCODING_PIPELINE.md](ENCODING_PIPELINE.md)
- [DECODING_PIPELINE.md](DECODING_PIPELINE.md)
- [DECISIONS.md](../05-decisions/DECISIONS.md) — why each of these choices was made
