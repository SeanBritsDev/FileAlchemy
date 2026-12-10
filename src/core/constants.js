// Central table of every tunable the codec has. Nothing outside this file may
// invent geometry, palettes or parity counts — the decoder identifies a video
// by brute-forcing this exact table, so a profile that exists on one side and
// not the other silently breaks decoding.

export const PROTOCOL_VERSION = 2;

/** Marks the start of a frame record. Two bytes, checked before anything else. */
export const FRAME_MAGIC = 0xfa1c;

export const RECORD_KIND = {
  /** Carries the stream metadata block (filename, size, hash, geometry). */
  HEADER: 1,
  /** Carries a slice of the original file's bytes at `dataOffset`. */
  DATA: 2,
};

/** Sentinel `dataOffset` for records that are not file-byte slices. */
export const NO_OFFSET = 0xffffffff;

/**
 * Palettes are chosen for separation in *both* luma and chroma.
 *
 * Chroma subsampling (4:2:0 in every mainstream H.264/HEVC/AV1 delivery
 * profile) halves colour resolution, so colours that differ only in hue blur
 * into each other across cell boundaries. Every palette below therefore keeps
 * its entries far apart in luma as well, so a cell survives even when its
 * chroma has been averaged with a neighbour.
 *
 * Indices are the symbol values. Adjacent palette entries differ in as few
 * bits as possible, so the most likely misread costs one bit rather than all
 * of them.
 */
export const PALETTES = {
  // 1 bit/symbol, and the largest decision margin available to ANY palette.
  //
  // With only two symbols they can sit at opposite corners of the entire
  // colour space: 441 units apart (255*sqrt(3)). No four-symbol palette can
  // beat that — the best possible four-way separation is a regular tetrahedron
  // at 361 (see `c4x`), and four grey levels manage only 147.
  //
  // It also costs nothing in chroma, because there is none: both chroma planes
  // stay perfectly flat and compress to almost nothing. That is why this is
  // simultaneously the most robust palette AND smaller than every colour
  // option — it wins on both axes at once. Measured in RESEARCH R-009.
  bw: {
    bitsPerSymbol: 1,
    colors: [
      [0, 0, 0],
      [255, 255, 255],
    ],
  },
  // 2 bits/symbol: black, blue, white, red.
  //
  // Ordering is deliberate and is NOT the order the colours are usually named
  // in. Array index is the symbol value, so the order decides which misreads
  // are cheap. Sorted by brightness the colours run
  //
  //     black (luma 0) -> blue (29) -> red (76) -> white (255)
  //
  // and the closest pairs in brightness are the ones a damaged frame is most
  // likely to confuse. Laying them out as a Gray code -
  //
  //     black 00, blue 01, red 11, white 10
  //
  // - means every brightness-adjacent pair differs in exactly one bit, so the
  // most probable misread costs a single bit rather than both. That is the
  // difference between an error Reed-Solomon shrugs off and one it has to
  // spend twice as much parity on. Hence the array order below.
  //
  // Separation: every pair is at least 255 apart in RGB, and red/blue are
  // chroma-opposite (red loads +Cr, blue loads +Cb) so they stay far apart
  // even when luma drifts. The weak point is the reverse - luma alone puts
  // blue and red only 47 apart - so this palette depends on chroma surviving
  // in a way `bw` does not.
  c4rb: {
    bitsPerSymbol: 2,
    colors: [
      [0, 0, 0], // 00  black, luma 0
      [0, 0, 255], // 01  blue,  luma 29
      [255, 255, 255], // 10  white, luma 255
      [255, 0, 0], // 11  red,   luma 76
    ],
  },
  // 2 bits/symbol, luma only. Four evenly spaced grey levels, 85 apart.
  //
  // The point of this palette is what it does NOT contain: any chroma at all.
  // Both chroma planes stay perfectly flat, so they cost almost nothing to
  // encode, exactly as with black and white — while each cell still carries
  // two bits instead of one. A chroma-bearing palette of the same symbol count
  // (see `c4`) doubles the data but triples the cost of a frame, which is why
  // colour loses and grey wins. See RESEARCH R-009.
  //
  // The trade is decision margin: 85 apart instead of 255. The per-frame white
  // (ring) and black (separator) references make that recoverable, but it is
  // the reason this palette is paired with heavy parity.
  g4: {
    bitsPerSymbol: 2,
    colors: [
      [0, 0, 0],
      [85, 85, 85],
      [170, 170, 170],
      [255, 255, 255],
    ],
  },
  // 2 bits/symbol. The maximum-separation four-colour set in the RGB cube: a
  // regular tetrahedron, where EVERY pair of entries is exactly 361 units
  // apart (255*sqrt(2)).
  //
  // For comparison, adjacent `g4` levels are 147 apart and `c4`'s closest pair
  // is 255. This is the largest decision margin four symbols can have, which
  // is the whole reason it exists: it maximises the distance compression noise
  // must travel before a cell is misread.
  //
  // A second property matters as much as the distance. Each entry differs from
  // every other in exactly TWO of the three channels, so no single-channel
  // error — a colour cast, one channel clipping, chroma drifting — can move a
  // sample from one symbol to another. It has to corrupt two channels at once,
  // in agreement.
  //
  // Luma values are 0 / 105 / 178 / 226, so it stays readable even if the
  // video is converted to greyscale and the chroma is lost entirely.
  c4x: {
    bitsPerSymbol: 2,
    colors: [
      [0, 0, 0], // black,   luma 0
      [255, 0, 255], // magenta, luma 105
      [0, 255, 255], // cyan,    luma 178
      [255, 255, 0], // yellow,  luma 226
    ],
  },
  // 2 bits/symbol. Luma values 0 / 76 / 178 / 255 - evenly spread, and the two
  // mid entries are chroma-opposite so they stay distinguishable if luma drifts.
  c4: {
    bitsPerSymbol: 2,
    colors: [
      [0, 0, 0],
      [255, 0, 0],
      [0, 255, 255],
      [255, 255, 255],
    ],
  },
  // 3 bits/symbol. The eight RGB cube corners; symbol bits map directly to the
  // R/G/B axes, so a single-axis colour shift flips exactly one bit.
  c8: {
    bitsPerSymbol: 3,
    colors: [
      [0, 0, 0],
      [0, 0, 255],
      [0, 255, 0],
      [0, 255, 255],
      [255, 0, 0],
      [255, 0, 255],
      [255, 255, 0],
      [255, 255, 255],
    ],
  },
  // 4 bits/symbol. Four red levels x two green x two blue. The intermediate red
  // levels are only 85 apart, which compression will not reliably preserve -
  // this palette is for the lossless/controlled mode only.
  c16: {
    bitsPerSymbol: 4,
    colors: (() => {
      const out = [];
      for (const r of [0, 85, 170, 255]) {
        for (const g of [0, 255]) {
          for (const b of [0, 255]) out.push([r, g, b]);
        }
      }
      return out;
    })(),
  },
};

export const ENCODING_MODE = {
  LOSSLESS: 'lossless',
  RESILIENT: 'resilient',
};

/**
 * Frame profiles. `id` is written into every record, but the decoder never
 * trusts it before verifying a CRC - it tries each profile's geometry until
 * one produces a record whose checksum holds.
 *
 * cellSize is the dominant robustness knob. Anything below ~8px is destroyed
 * by 4:2:0 chroma subsampling combined with a platform downscale.
 */
export const PROFILES = [
  // Ordered most-likely-first: the decoder brute-forces this array until a
  // CRC passes, so the profile currently produced by ENCODE_PROFILE_KEY comes
  // first and the legacy decode-only profiles come last.
  {
    id: 15,
    key: 'R-C4RB',
    label: 'Resilient – Black, white, red, blue',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 16,
    palette: 'c4rb',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description:
      'Two bits per cell as black, blue, white and red on macroblock-aligned cells. Twice the payload per frame of black-and-white.',
  },
  {
    id: 8,
    key: 'R-MB16',
    label: 'Resilient – Macroblock aligned',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 16,
    palette: 'bw',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description:
      'Black and white, one cell per H.264 macroblock. Denser than R-MAX and far cheaper to compress.',
  },
  {
    id: 12,
    key: 'R-G4',
    label: 'Resilient – Four grey levels',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 16,
    palette: 'g4',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description:
      'Two bits per cell using four grey levels, keeping the chroma planes empty. Same geometry as R-MB16, twice the payload per frame.',
  },
  {
    id: 14,
    key: 'R-C4X',
    label: 'Resilient – Maximum separation',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 16,
    palette: 'c4x',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description:
      'Two bits per cell using the four furthest-apart colours available. Largest decision margin of any four-symbol palette.',
  },
  {
    id: 10,
    key: 'R-MB8',
    label: 'Resilient – 8px aligned',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 8,
    palette: 'bw',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description: 'Black and white, four cells per macroblock. Much denser; less downscale headroom.',
  },
  {
    id: 13,
    key: 'R-G4-8',
    label: 'Resilient – Four grey levels, 8px',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 8,
    palette: 'g4',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description: 'Four grey levels at four cells per macroblock. Densest option still worth testing.',
  },
  {
    id: 4,
    key: 'R-MAX',
    label: 'Resilient – Maximum',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 20,
    palette: 'bw',
    parity: 96,
    passes: 3,
    frameRate: 30,
    description:
      'Black and white only, very large cells, heavy parity, and the whole stream emitted three times. Longest videos, highest chance of recovery.',
  },
  {
    id: 3,
    key: 'R-STD',
    label: 'Resilient – Standard',
    mode: ENCODING_MODE.RESILIENT,
    width: 1920,
    height: 1080,
    cellSize: 12,
    palette: 'c4',
    parity: 64,
    passes: 1,
    frameRate: 30,
    description:
      'Large cells, four well-separated colours, 25% parity. Intended for videos that will be recompressed or resized.',
  },
  {
    id: 2,
    key: 'L-SAFE',
    label: 'Controlled – Safe',
    mode: ENCODING_MODE.LOSSLESS,
    width: 1920,
    height: 1080,
    cellSize: 8,
    palette: 'c8',
    parity: 32,
    passes: 1,
    frameRate: 30,
    description:
      'Good density with real error correction. Tolerates mild transcoding but is not intended for social platforms.',
  },
  {
    id: 1,
    key: 'L-DENSE',
    label: 'Controlled – Dense',
    mode: ENCODING_MODE.LOSSLESS,
    width: 1920,
    height: 1080,
    cellSize: 4,
    palette: 'c16',
    parity: 16,
    passes: 1,
    frameRate: 30,
    description:
      'Highest density. Assumes the video file is delivered byte-identical (local storage, direct file transfer). Will not survive re-encoding.',
  },
];

/**
 * The single profile every encode uses.
 *
 * `R-C4RB` carries two bits per cell as black, blue, white and red, on 16px
 * cells (one H.264 macroblock each), with 38% parity and the whole stream
 * emitted three times. Repetition is the only thing that survives frame loss,
 * since Reed-Solomon works within a frame and cannot resurrect one that is
 * gone.
 *
 * Measured against the black-and-white profile it replaced (32 KB payload):
 *
 *   video size    7.09 MB   vs 4.87 MB   (46% larger)
 *   frames         117      vs 237       (half as many)
 *   video length   3.9 s    vs 7.9 s
 *   encode time    2.0 s    vs 3.9 s     (twice as fast)
 *
 * That is a real trade rather than a regression: colour costs bytes because
 * the chroma planes stop being flat, but halving the frame count halves both
 * the encode time and the video duration — and encode time, not file size, is
 * what currently limits usable file size (IMP-013).
 *
 * KNOWN LIMITATION: it does not survive a greyscale conversion. Blue and red
 * sit only 47 apart in luma, so discarding chroma collapses them. Every other
 * damage trial passes, including 4:2:0 chroma subsampling, heavy quantisation,
 * gamma curves and a 50% downscale. See RESEARCH R-009 and KNOWN_ISSUES K-9.
 *
 * NOTE: the other profiles are NOT dead code. The decoder brute-forces every
 * entry in PROFILES to identify a video, so all of them must stay here for
 * videos produced by earlier builds to remain decodable.
 */
export const ENCODE_PROFILE_KEY = 'R-C4RB';

/** @param {string} key */
export function getProfile(key) {
  const p = PROFILES.find((x) => x.key === key);
  if (!p) throw new Error(`Unknown profile: ${key}`);
  return p;
}

/** @param {number} id */
export function getProfileById(id) {
  return PROFILES.find((x) => x.id === id) ?? null;
}

/**
 * How often a metadata header record is repeated among the data records.
 * Metadata is small but total loss of it makes the whole video undecodable,
 * so it is cheap insurance to re-emit it regularly.
 */
export const HEADER_REPEAT_INTERVAL = 24;
