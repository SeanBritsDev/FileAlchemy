# Encoding Pipeline — File → Video

Entry points: [`src/core/encoder.js`](../../src/core/encoder.js) (frames),
[`src/video/mp4Encoder.js`](../../src/video/mp4Encoder.js) (video).

## Stages

The stage names below are the exact ids the worker reports and the UI displays.
They are a contract, not documentation prose — see
[`src/app/stages.js`](../../src/app/stages.js).

### 1. `reading-file`

The `File` is read to an `ArrayBuffer` and transferred into the worker as a
transferable, so it is moved rather than copied. A large file otherwise exists
twice in memory before encoding even starts.

### 2. `planning` — `planEncode()`

Computes everything knowable before pixel work:

- SHA-256 of the original bytes (the digest the decoder will verify against)
- the profile's layout: grid, cells per frame, bytes per frame
- the metadata block, and a check that it fits in one frame
- the frame sequence for one pass: a HEADER record every 24 data frames, a DATA
  record for each payload slice, and a trailing HEADER
- `totalFrames = passSequence.length × passes`, and therefore the exact video
  duration

Producing a plan before rendering is what allows honest progress: the UI has a
real denominator from the first moment.

### 3. `encoding-video` — `encodeFrames()` + WebCodecs

Per frame:

1. **`buildRecord()`** — assemble the fixed-size record: header fields, the
   payload slice (or metadata block), zero padding, and a CRC-32 over
   everything before the checksum field.
2. **`protectRecord()`** — Reed-Solomon encode into `rsBlockCount` blocks of
   255 bytes, interleaved symbol-wise so a burst of damage spreads across all
   blocks rather than destroying one.
3. **`renderFrame()`** — paint the quiet zone, registration ring and separator,
   then pack the codeword bytes MSB-first into `bitsPerSymbol`-wide symbols and
   fill each grid cell with its palette colour.
4. **WebCodecs** — wrap the RGBA buffer in a `VideoFrame` and encode it.

The frame buffer is **reused** between iterations. Consumers must copy or
consume a frame before pulling the next one.

### 4. `finalising`

`encoder.flush()`, then `muxer.finalize()`, producing an MP4 `Blob`.

## Video encoding settings, and why

| Setting | Value | Reason |
|---|---|---|
| Keyframes | **every frame** | Inter-frame prediction makes a frame's content depend on its predecessors. One damaged frame would then corrupt a run of successors, and a dropped frame would corrupt everything referencing it. All-intra makes each frame independently decodable — precisely what the gap-tolerant, order-independent decoder assumes. It costs a lot of file size and is worth it. |
| Rate control | `bitrateMode: 'quantizer'`, QP 0 | A bitrate target lets the encoder decide to spend fewer bits on our frames. A low quantiser tells it not to. Falls back to a very high fixed bitrate where quantiser mode is unavailable. |
| `latencyMode` | `quality` | There is no latency requirement here; there is a fidelity requirement. |
| Codec | H.264 High → Main → Baseline → VP9 | Tried in order via `VideoEncoder.isConfigSupported`. Nothing is assumed to exist. |
| Container | MP4, `fastStart: 'in-memory'` | Metadata at the front: the file plays without a full download, and platforms are less likely to remux it. |

### Backpressure

The encoder queue is capped at 8 frames. Without it, a long encode queues every
frame at once and the tab runs out of memory well before finishing.

## Why 4:2:0 chroma subsampling does not destroy this

Every mainstream delivery codec subsamples chroma to 4:2:0 — colour resolution
is halved in both axes, averaged over each 2×2 pixel block.

This would be fatal if cells were smaller than 2px or misaligned. They are
neither: the smallest cell size in any profile is 4px, and the grid origin is a
whole number of cells from a frame edge, so **every 2×2 chroma block lies
entirely within one cell**. Averaging a block of identical pixels returns that
same value. Chroma subsampling is therefore lossless for these frames, which is
why even the dense 16-colour profile survives a real H.264 round-trip.

What remains is DCT quantisation, which QP 0 minimises, and which the RS parity
absorbs.

## Performance characteristics

Measured single-threaded, in-browser, Chrome (see
[RESEARCH.md](../08-research/RESEARCH.md) for the full table):

- Frame generation: ~15–22 ms per 1920×1080 frame
- The video encoder, not the codec, dominates wall-clock time on large files

## Cancellation

`encodeFrames()` checks an `AbortSignal` before each frame and throws
`EncodeError('CANCELLED')`. The worker discards the partial muxer state; nothing
is written.
