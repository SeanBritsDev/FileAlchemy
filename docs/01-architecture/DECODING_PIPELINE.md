# Decoding Pipeline — Video → File

Entry points: [`src/core/decoder.js`](../../src/core/decoder.js),
[`src/video/mp4Decoder.js`](../../src/video/mp4Decoder.js).

The decoder's guiding principle: **it must never lie**. A file is reported
`VERIFIED` only when every byte was recovered and the SHA-256 matches. Every
other outcome is reported as damaged, with the damage named.

## Stages

### 1. `reading-video`

The video is demuxed with mp4box.js and decoded with WebCodecs.

> **Ordering trap, learned the hard way.** mp4box fires `onReady`
> *synchronously during* `appendBuffer`, and only extracts samples for tracks
> whose extraction was armed at that moment. `setExtractionOptions()` and
> `start()` must therefore be called **inside** `onReady`, not after awaiting
> it. Arming them afterwards yields a perfectly parsed file with zero samples
> and no error. `nbSamples` must also be finite and modest — mp4box only emits
> a batch once it has that many samples queued.

### 2. `reading-frames`

Each decoded `VideoFrame` is drawn to a reused `OffscreenCanvas` and read back
as RGBA, then released immediately. Frames are never buffered: a resilient-mode
video runs to tens of thousands of frames.

### 3. `recovering-data` — per frame

#### `detectRing()`

Finds the white registration ring by luminance profile: scanning inward from
each edge for the first row/column whose bright-pixel fraction crosses a
threshold.

A *profile* is used rather than a bright-pixel bounding box because compression
ringing against a hard black/white edge scatters stray bright pixels into the
quiet zone, and those would drag a naive bounding box outward.

The detected box yields the effective cell size and the payload origin. This is
the entire mechanism behind rescaling tolerance: **cell size is measured, never
assumed**, so a 1920×1080 encode decodes correctly from a 640×360 re-upload.

Ring detection is profile-independent and runs once per frame even while
several profiles are still candidates.

#### `sampleFrame()`

1. **Reference levels.** The ring supplies white, the separator supplies black,
   per channel. Samples are renormalised against them, which absorbs brightness,
   contrast and colour-cast changes without needing to know what caused them.
2. **Cell sampling.** Only the central 50% of each cell is averaged, discarding
   edge bleed from neighbours.
3. **Classification.** Nearest palette colour in a luma-weighted RGB space —
   luma is weighted higher because compression damages chroma far more.
4. **Confidence.** The normalised margin between best and second-best match. A
   cell on a decision boundary scores near 0.
5. **Erasures.** Low-confidence cells are converted to byte-level RS erasures,
   spent **worst-confidence-first** against a budget of
   `rsBlockCount × parity`. The budget matters: RS corrects at most `parity`
   erasures per block, so flooding it past that turns recoverable blocks into
   failures.

#### `recoverRecord()`

Reed-Solomon decode, then the CRC-32 gate. **Only a CRC-clean record counts.**
RS can, when pushed past its capability, "correct" a block into a different
valid codeword and produce plausible-looking wrong bytes — normal behaviour for
the algorithm, and the CRC is what stops it reaching the user.

#### Profile detection

Until a record decodes cleanly, every profile in `PROFILES` is tried per frame.
The first CRC-clean record locks the profile for the rest of the video.

This brute force is safe precisely because of the CRC: a wrong profile produces
essentially random bytes, and random bytes pass CRC-32 with probability 2⁻³².

#### Placement

Records are stored by their declared `dataOffset`, never by arrival order. The
first CRC-clean copy of an offset wins; later redundancy passes carry identical
bytes and need no arbitration.

### 4. `verifying` — `finish()`

1. Allocate `meta.size` bytes and a per-byte coverage map.
2. Write each recovered chunk at its offset, marking coverage.
3. Walk the coverage map to compute recovered/missing counts and the list of
   missing byte ranges.
4. SHA-256 the assembled bytes and compare to the metadata digest.

## Result statuses

| Status | Meaning | UI treatment |
|---|---|---|
| `VERIFIED` | Full coverage **and** hash match | Primary download button; stated as identical |
| `RECOVERED_WITH_ERRORS` | Some bytes recovered, hash does not match or coverage incomplete | Amber banner; download labelled "Download anyway (damaged)" |
| `FAILED` | Nothing usable | No download offered; specific reason explained |

`FAILED` reasons:

- `NO_STREAM` — no frame produced a valid record. Either not a File Alchemy
  video, or the data was destroyed.
- `NO_METADATA` — payload frames survived but every header frame was lost.
- `NO_PAYLOAD` — metadata survived but no payload frames did.

## Untrusted input

The video is untrusted, and its metadata block sizes an allocation. Therefore:

- `meta.size` is bounded by `MAX_DECLARED_FILE_BYTES` (8 GB) before use
- every metadata field is type- and range-checked in `decodeMetadata`
- `dataOffset` values beyond the declared size are discarded
- the recovered filename passes through `sanitiseFilename` before it reaches a
  download, stripping path separators, control characters and reserved bytes
- a record whose protocol version is unrecognised is rejected, not guessed at

## Cancellation

An `AbortSignal` is checked between samples. On abort the decoder is closed and
partial state discarded.
