# Data Format — File Alchemy Protocol v2

This is the authoritative description of what is inside the pixels. It is an
internal protocol, independent of the video container: none of the information
below is stored in MP4 metadata, and the decoder never reads container
metadata to find it. A File Alchemy video re-muxed, re-encoded, or converted to
WebM still carries its own complete description.

Source of truth: [`src/core/protocol/record.js`](../../src/core/protocol/record.js),
[`src/core/protocol/metadata.js`](../../src/core/protocol/metadata.js),
[`src/core/constants.js`](../../src/core/constants.js).

## Levels of structure

```
Original file bytes
      │  sliced into fixed-size payloads
      ▼
Frame record          ← header + payload slice + CRC-32     (fixed size)
      │  Reed-Solomon, interleaved
      ▼
Codeword stream       ← rsBlockCount × 255 bytes
      │  packed MSB-first into symbols of `bitsPerSymbol`
      ▼
Palette symbols       ← one per grid cell
      │  drawn as solid cells
      ▼
One video frame
```

## Frame record

Fixed length per profile (`layout.recordBytes`). All integers big-endian.

| Offset | Size | Field | Notes |
|---|---|---|---|
| 0 | 2 | `magic` | `0xFA1C`. First thing checked. |
| 2 | 1 | `version` | Protocol version, currently `2`. |
| 3 | 1 | `profileId` | Advisory. Never trusted before the CRC passes. |
| 4 | 1 | `kind` | `1` = HEADER, `2` = DATA |
| 5 | 1 | `passIndex` | Which redundancy pass emitted this frame |
| 6 | 4 | `streamId` | Random per encode. Separates two streams spliced into one video. |
| 10 | 4 | `frameIndex` | Global frame number |
| 14 | 4 | `totalFrames` | Expected total, for progress reporting |
| 18 | 4 | `dataOffset` | **Byte offset into the original file.** `0xFFFFFFFF` for HEADER records. |
| 22 | 4 | `dataLength` | Meaningful bytes in the data region |
| 26 | N | `data` | Payload slice or metadata block, zero-padded |
| 26+N | 4 | `crc32` | CRC-32 (IEEE, reflected) over bytes `[0, 26+N)` |

**`dataOffset` is the load-bearing field.** Because each record states where its
bytes belong, the decoder is immune to frame reordering, tolerates dropped
frames as identifiable holes rather than silent corruption, and needs no
coordination between redundancy passes.

### Fixed-size records

Every record for a given profile is exactly the same length, including the last
one, which is zero-padded. This is deliberate: `dataLength` lives *inside* the
Reed-Solomon-protected region, so it cannot be read until after RS decoding —
and RS decoding needs to know the block count first. Fixing the record size per
profile breaks that circularity. The padding costs at most one frame's worth of
bytes per stream.

## Metadata block (HEADER records)

Binary, carried in the record's data region. Repeated every
`HEADER_REPEAT_INTERVAL` (24) data frames, plus once at the end of each pass,
so a video whose opening is trimmed remains decodable.

Total length = 40 + nameLen + mimeLen. Big-endian.

| Offset | Size | Field |
|---|---|---|
| 0 | 1 | metadata schema version (`2`) |
| 1 | 1 | flags (reserved, must be 0) |
| 2 | 4 | original file size in bytes |
| 6 | 32 | SHA-256 of the original bytes, **raw** |
| 38 | 1 | `nameLen` (UTF-8 bytes) |
| 39 | 1 | `mimeLen` (UTF-8 bytes) |
| 40 | N | filename, UTF-8 |
| 40+N | M | MIME type, UTF-8 |

**Why binary rather than JSON.** The block must fit in a *single* frame — a
header split across frames fails when either frame is lost, which is exactly
the fragility that repeating the header exists to remove. The mandatory
profile carries only 288 payload bytes per frame, and a JSON block (64 hex
characters of digest alone, plus quoted keys) overran it. Binary brings a
typical block to ~100 bytes. See
[ADR-014](../05-decisions/DECISIONS.md#adr-014--metadata-block-is-binary-not-json).

**Deliberately absent:** profile key, bytes-per-frame, total data frames and
pass count. All are derivable from the profile the decoder has already
identified; storing them would create a second source of truth that could
disagree with the first.

Every field is range-checked on parse. The block arrives from an untrusted
file, and `size` in particular sizes an allocation, so it is bounded by
`MAX_DECLARED_FILE_BYTES` before use. `name` passes through
`sanitiseFilename` before it ever reaches a download.

## Frame layout

```
┌──────────────────────────────────────────────┐
│ quiet zone — solid black, ≥ 1 cell            │  black reference
│  ┌────────────────────────────────────────┐   │
│  │ registration ring — solid white, 1 cell │  │  ← detected by the decoder
│  │  ┌──────────────────────────────────┐   │  │     to recover scale + origin
│  │  │ separator — solid black, 1 cell   │  │  │
│  │  │  ┌────────────────────────────┐   │  │  │
│  │  │  │ payload grid               │   │  │  │
│  │  │  │ gridCols × gridRows cells  │   │  │  │
│  │  │  └────────────────────────────┘   │  │  │
│  │  └──────────────────────────────────┘   │  │
│  └────────────────────────────────────────┘   │
└──────────────────────────────────────────────┘
```

- **Quiet zone** gives the ring something to be detected *against*, and supplies
  a black reference level.
- **Registration ring** is the geometry beacon. Its bounding box is measured per
  frame, and every payload coordinate is derived from that measurement. This is
  why a 1920×1080 encode decodes correctly from a 640×360 re-upload — cell size
  is *measured*, never assumed.
- **Separator** stops a bright payload cell touching the ring and distorting the
  detected box.

Each cell is filled with a solid palette colour. Only the central 50% of a cell
is sampled on the way back, so edge bleed from neighbours is discarded.

## Profiles

A profile fixes frame size, cell size, palette, parity and repetition. Measured
capacities at 1920×1080:

| Profile | Mode | Cell | Grid | bits/sym | Parity | Passes | Bytes/frame | Payload @30fps |
|---|---|---|---|---|---|---|---|---|
| `L-DENSE` | Controlled | 4 px | 472×262 | 4 | 16 (6%) | 1 | 57 808 | ~104 MB/min |
| `L-SAFE` | Controlled | 8 px | 232×127 | 3 | 32 (13%) | 1 | 9 559 | ~17.2 MB/min |
| `R-STD` | Resilient | 12 px | 152×82 | 2 | 64 (25%) | 1 | 2 262 | ~4.1 MB/min |
| `R-MAX` | Resilient | 20 px | 89×47 | 1 | 96 (38%) | 3 | 288 | ~0.17 MB/min |
| `R-G4` | Resilient | 16 px | 114×61 | 2 | 96 (38%) | 3 | 924 | ~0.55 MB/min |
| `R-C4X` | Resilient | 16 px | 114×61 | 2 | 96 (38%) | 3 | 924 | ~0.55 MB/min |
| `R-MB16` | Resilient | 16 px | 114×61 | 1 | 96 (38%) | 3 | 447 | ~0.27 MB/min |
| `R-MB8` | Resilient | 8 px | 232×127 | 1 | 96 (38%) | 3 | 2 196 | ~1.3 MB/min |

**Every encode uses `R-C4RB`.** Its 16px cell is exactly one H.264 macroblock,
and its four colours carry two bits per cell — halving the frame count, and so
the encode time and video length, at the cost of ~46% more bytes than black and
white. The choice is not exposed; see
[ADR-013](../05-decisions/DECISIONS.md#adr-013--one-forced-encoding-profile-no-user-choice)
and [ADR-015](../05-decisions/DECISIONS.md#adr-015--frame-geometry-is-aligned-to-the-h264-macroblock-grid).

The other three remain in `PROFILES` and are **not** dead code: the decoder
brute-forces every entry to identify a video, so all must stay for videos from
other builds to remain decodable.

## Palettes

Chosen for separation in **both** luma and chroma. 4:2:0 chroma subsampling is
universal in delivered video, so colours that differ only in hue blur together;
every palette therefore also separates in brightness.

| Palette | bits/symbol | Colours |
|---|---|---|
| `bw` | 1 | black, white — 441 apart, the largest margin any palette can have, and no chroma cost |
| `c4rb` | 2 | **black / blue / white / red — the palette in use.** Gray-coded by brightness; min separation 255; depends on chroma surviving |
| `g4` | 2 | four grey levels, 0 / 85 / 170 / 255 — no chroma, but only 147 apart; fails under a gamma curve plus noise |
| `c4x` | 2 | black / magenta / cyan / yellow — the furthest-apart four colours possible (361), but ~1.75x the file size of `bw` |
| `c4` | 2 | black, red, cyan, white — luma 0 / 76 / 178 / 255 |
| `c8` | 3 | the eight RGB cube corners; symbol bits map to the R/G/B axes |
| `c16` | 4 | 4 red levels × 2 green × 2 blue — controlled modes only |

In `c8`, a single-axis colour shift flips exactly one bit, which is the
cheapest possible failure. In `c16` the intermediate red levels are only 85
apart, which compression will not reliably preserve — hence controlled-only.

## Symbol packing

Codeword bytes are packed MSB-first into `bitsPerSymbol`-wide symbols, filled
across the grid left-to-right, top-to-bottom. Any bits left over in the final
partial cell are zero.

## Version compatibility

`version` is checked on parse; a record from a future protocol version is
rejected rather than misinterpreted. There is no forward compatibility story
yet — see [IMP-006](../06-improvements/IMPROVEMENTS.md).
