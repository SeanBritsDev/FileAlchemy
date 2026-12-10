// Frame geometry. Every number the renderer and the sampler use about where
// things sit in a frame is derived here, from the profile alone, so the two
// sides can never drift apart.
//
// Layout, from the outside in:
//
//   +----------------------------------------+
//   |  quiet zone (black, >= 1 cell)          |   black reference for the
//   |  +----------------------------------+   |   sampler's normalisation
//   |  |  registration ring (white, 1 cell)|  |   <- detected by the decoder
//   |  |  +----------------------------+   |  |      to find scale + offset
//   |  |  |  separator (black, 1 cell)  |  |  |
//   |  |  |  +----------------------+   |  |  |
//   |  |  |  |  payload cell grid    |  |  |  |
//   |  |  |  +----------------------+   |  |  |
//   |  |  +----------------------------+   |  |
//   |  +----------------------------------+   |
//   +----------------------------------------+
//
// The ring is a solid, high-contrast rectangle of known relative thickness.
// Detecting its bounding box gives the decoder the effective cell size and the
// payload origin even after the video has been scaled or letterboxed, which is
// the single most common thing a platform does to an uploaded video.

import { PALETTES } from '../constants.js';
import { RS_BLOCK_SIZE } from '../ecc/reedSolomon.js';

/**
 * H.264 macroblock size. Frame geometry is aligned to this so that cell edges
 * land on macroblock boundaries — see the note in `computeLayout`.
 */
export const MACROBLOCK = 16;

/** Black margin outside the ring, in cells. Doubles as the black reference. */
export const QUIET_CELLS = 1;
/** Thickness of the white registration ring, in cells. */
export const RING_CELLS = 1;
/** Black gap between ring and payload, in cells, so bright cells cannot bleed. */
export const SEP_CELLS = 1;

/** Cells between the ring's outer edge and the payload grid, per side. */
export const BORDER_CELLS = RING_CELLS + SEP_CELLS;
/** Cells of non-payload structure on each side, including the quiet zone. */
export const MARGIN_CELLS = QUIET_CELLS + BORDER_CELLS;

/** Total record header bytes; see protocol/record.js. */
export const RECORD_HEADER_BYTES = 26;
export const RECORD_CRC_BYTES = 4;
export const RECORD_OVERHEAD_BYTES = RECORD_HEADER_BYTES + RECORD_CRC_BYTES;

/**
 * @typedef {object} Layout
 * @property {number} width @property {number} height @property {number} cellSize
 * @property {number} gridCols @property {number} gridRows @property {number} cellCount
 * @property {number} bitsPerSymbol
 * @property {number} originX @property {number} originY  payload grid top-left, px
 * @property {number} ringX @property {number} ringY @property {number} ringW @property {number} ringH
 * @property {number} codewordBytes  bytes the payload grid can carry
 * @property {number} rsBlockCount
 * @property {number} recordBytes    RS-protected record size (header+data+crc)
 * @property {number} dataBytesPerFrame  file bytes carried by one DATA record
 */

const cache = new Map();

/**
 * Computes the full geometry for a profile.
 * @param {import('../constants.js').PROFILES[number]} profile
 * @returns {Layout}
 */
export function computeLayout(profile) {
  const cached = cache.get(profile.key);
  if (cached) return cached;

  const { width, height, cellSize } = profile;
  const { bitsPerSymbol } = PALETTES[profile.palette];

  // The payload grid starts at the smallest macroblock-aligned offset that
  // still leaves room for the quiet zone, ring and separator. Everything else
  // is then derived from that origin, and the grid simply takes as many whole
  // cells as fit between the two margins.
  const minMargin = MARGIN_CELLS * cellSize;
  const origin = Math.ceil(minMargin / MACROBLOCK) * MACROBLOCK;

  const gridCols = Math.floor((width - origin * 2) / cellSize);
  const gridRows = Math.floor((height - origin * 2) / cellSize);
  if (gridCols < 8 || gridRows < 8) {
    throw new Error(`Profile ${profile.key}: frame too small for its cell size`);
  }

  // The ring's outer box spans the grid plus the ring and separator on each
  // side. Centring it leaves at least one cell of black quiet zone all round,
  // which is what lets the detector find the ring's edges at all.
  const structW = (gridCols + BORDER_CELLS * 2) * cellSize;
  const structH = (gridRows + BORDER_CELLS * 2) * cellSize;

  // The ring sits BORDER_CELLS inside the payload origin; whatever is left
  // over becomes quiet zone, which only helps the detector.
  const ringX = origin - BORDER_CELLS * cellSize;
  const ringY = origin - BORDER_CELLS * cellSize;

  const cellCount = gridCols * gridRows;
  const codewordBytes = Math.floor((cellCount * bitsPerSymbol) / 8);
  const rsBlockCount = Math.floor(codewordBytes / RS_BLOCK_SIZE);
  if (rsBlockCount < 1) {
    throw new Error(`Profile ${profile.key}: payload grid holds less than one RS block`);
  }

  const recordBytes = rsBlockCount * (RS_BLOCK_SIZE - profile.parity);
  const dataBytesPerFrame = recordBytes - RECORD_OVERHEAD_BYTES;
  if (dataBytesPerFrame < 32) {
    throw new Error(`Profile ${profile.key}: no useful payload room after overhead`);
  }

  const layout = {
    width,
    height,
    cellSize,
    gridCols,
    gridRows,
    cellCount,
    bitsPerSymbol,
    palette: profile.palette,
    parity: profile.parity,
    ringX,
    ringY,
    ringW: structW,
    ringH: structH,
    originX: origin,
    originY: origin,
    codewordBytes,
    rsBlockCount,
    recordBytes,
    dataBytesPerFrame,
  };
  cache.set(profile.key, layout);
  return layout;
}

/**
 * Number of frames a payload of `byteLength` needs, before header records and
 * repeat passes are added.
 */
export function dataFrameCount(layout, byteLength) {
  return Math.max(1, Math.ceil(byteLength / layout.dataBytesPerFrame));
}
