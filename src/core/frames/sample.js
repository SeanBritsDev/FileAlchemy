// RGBA pixels -> codeword bytes, plus the erasure hints that make the RS layer
// far more effective than it would be on its own.
//
// This module carries all of the codec's tolerance for what a video pipeline
// does to a frame:
//
//   rescaling / letterboxing -> the registration ring is located by luminance
//       profile, and every coordinate is derived from the *detected* box, not
//       from the nominal frame size. A 1920x1080 encode decoded from a 640x360
//       re-upload works because cell size is measured, not assumed.
//   brightness / contrast shifts -> ring (white) and quiet zone (black) give a
//       per-frame, per-channel reference pair used to renormalise samples.
//   blur / ringing / chroma bleed -> only the central 50% of each cell is
//       sampled, so edge contamination from neighbours is discarded.
//   compression artefacts -> cells that land near a decision boundary are
//       reported as erasures rather than guessed at.

import { BitWriter } from '../util/bits.js';
import { classify, getPalette, luma } from './palette.js';
import { BORDER_CELLS } from './layout.js';

/** Fraction of a row/column that must be bright for it to count as ring. */
const RING_PROFILE_THRESHOLD = 0.2;

/** Fraction of a cell's width/height sampled, centred. */
const CELL_SAMPLE_FRACTION = 0.5;

/** Below this classification margin a cell is reported as an RS erasure. */
const ERASURE_CONFIDENCE = 0.35;

/**
 * Locates the white registration ring.
 *
 * Scans inward from each edge for the first row/column whose bright-pixel
 * fraction crosses a threshold. Using a profile rather than a raw bright-pixel
 * bounding box means a handful of stray bright pixels in the quiet zone -
 * exactly what compression ringing produces against a hard black/white edge -
 * cannot drag the detected box outward.
 *
 * @param {{width:number,height:number,data:Uint8ClampedArray}} frame
 * @returns {{x:number,y:number,w:number,h:number} | null}
 */
export function detectRing(frame) {
  const { width, height, data } = frame;
  if (width < 16 || height < 16) return null;

  // Adaptive threshold: half way between the darkest and brightest luma present.
  let minL = 255;
  let maxL = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 240));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const l = luma(data[i], data[i + 1], data[i + 2]);
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
    }
  }
  if (maxL - minL < 24) return null; // a blank or uniform frame carries nothing
  const cut = (minL + maxL) / 2;

  const rowBright = new Int32Array(height);
  const colBright = new Int32Array(width);
  for (let y = 0; y < height; y++) {
    let i = y * width * 4;
    for (let x = 0; x < width; x++, i += 4) {
      if (luma(data[i], data[i + 1], data[i + 2]) >= cut) {
        rowBright[y]++;
        colBright[x]++;
      }
    }
  }

  const rowCut = width * RING_PROFILE_THRESHOLD;
  const colCut = height * RING_PROFILE_THRESHOLD;

  let top = 0;
  while (top < height && rowBright[top] < rowCut) top++;
  let bottom = height - 1;
  while (bottom > top && rowBright[bottom] < rowCut) bottom--;
  let left = 0;
  while (left < width && colBright[left] < colCut) left++;
  let right = width - 1;
  while (right > left && colBright[right] < colCut) right--;

  const w = right - left + 1;
  const h = bottom - top + 1;
  if (w < 16 || h < 16) return null;
  return { x: left, y: top, w, h };
}

/** Mean RGB over an axis-aligned box, clamped to the frame. */
function meanRGB(frame, x0, y0, x1, y1) {
  const { width, height, data } = frame;
  const xa = Math.max(0, Math.min(width - 1, Math.round(x0)));
  const xb = Math.max(xa, Math.min(width - 1, Math.round(x1)));
  const ya = Math.max(0, Math.min(height - 1, Math.round(y0)));
  const yb = Math.max(ya, Math.min(height - 1, Math.round(y1)));

  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = ya; y <= yb; y++) {
    let i = (y * width + xa) * 4;
    for (let x = xa; x <= xb; x++, i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
  }
  return n === 0 ? [0, 0, 0] : [r / n, g / n, b / n];
}

/**
 * Per-channel white and black references taken from the frame's own structure.
 * Renormalising against these absorbs brightness, contrast and colour-cast
 * changes without needing to know what the platform did.
 */
function referenceLevels(frame, ring, cellW, cellH) {
  // White: the middle of the ring's top and bottom bars.
  const midX = ring.x + ring.w / 2;
  const white = [0, 0, 0];
  const topBar = meanRGB(frame, midX - cellW, ring.y + cellH * 0.25, midX + cellW, ring.y + cellH * 0.75);
  const botBar = meanRGB(
    frame,
    midX - cellW,
    ring.y + ring.h - cellH * 0.75,
    midX + cellW,
    ring.y + ring.h - cellH * 0.25,
  );
  for (let c = 0; c < 3; c++) white[c] = (topBar[c] + botBar[c]) / 2;

  // Black: the separator ring just inside the white ring.
  const sepY = ring.y + cellH * 1.5;
  const black = meanRGB(frame, midX - cellW, sepY - cellH * 0.25, midX + cellW, sepY + cellH * 0.25);

  return { white, black };
}

/**
 * Reads a frame's payload grid back into codeword bytes.
 *
 * @param {import('./layout.js').Layout} layout
 * @param {{width:number,height:number,data:Uint8ClampedArray}} frame
 * @param {{x:number,y:number,w:number,h:number}} [ring] pre-detected ring
 * @returns {{ codewords: Uint8Array, erasures: Set<number>, meanConfidence: number } | null}
 */
export function sampleFrame(layout, frame, ring) {
  const box = ring ?? detectRing(frame);
  if (!box) return null;

  const { gridCols, gridRows, bitsPerSymbol } = layout;
  // The detected box is the ring's outer edge, spanning grid + ring + separator
  // on both sides. Everything else follows from that single measurement.
  const cellW = box.w / (gridCols + BORDER_CELLS * 2);
  const cellH = box.h / (gridRows + BORDER_CELLS * 2);
  if (cellW < 1.2 || cellH < 1.2) return null; // scaled down past legibility

  const originX = box.x + BORDER_CELLS * cellW;
  const originY = box.y + BORDER_CELLS * cellH;

  const { white, black } = referenceLevels(frame, box, cellW, cellH);
  const scale = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const span = white[c] - black[c];
    // A degenerate span means the reference read is unusable; fall back to the
    // identity mapping rather than amplifying noise into nonsense.
    scale[c] = span > 16 ? 255 / span : 0;
  }

  const palette = getPalette(layout.palette);
  const writer = new BitWriter();
  const inset = (1 - CELL_SAMPLE_FRACTION) / 2;
  const candidates = [];
  let confidenceSum = 0;

  for (let row = 0; row < gridRows; row++) {
    const cy = originY + row * cellH;
    for (let col = 0; col < gridCols; col++) {
      const cx = originX + col * cellW;
      const raw = meanRGB(
        frame,
        cx + cellW * inset,
        cy + cellH * inset,
        cx + cellW * (1 - inset),
        cy + cellH * (1 - inset),
      );

      const norm = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        norm[c] = scale[c] === 0 ? raw[c] : Math.max(0, Math.min(255, (raw[c] - black[c]) * scale[c]));
      }

      const { symbol, confidence } = classify(norm[0], norm[1], norm[2], palette);
      writer.write(symbol, bitsPerSymbol);
      confidenceSum += confidence;

      if (confidence < ERASURE_CONFIDENCE) {
        const cellIndex = row * gridCols + col;
        candidates.push({ cellIndex, confidence });
      }
    }
  }

  const codewords = writer.finish();

  // Turn the least confident cells into byte-level erasures, worst first.
  // The budget matters: RS corrects at most `parity` erasures per block, and
  // flooding it with erasures past that point turns recoverable blocks into
  // failures. Spending the budget on the genuinely worst cells is strictly
  // better than spending it on whichever cells happened to come first.
  const budget = layout.rsBlockCount * layout.parity;
  candidates.sort((a, b) => a.confidence - b.confidence);

  const erasures = new Set();
  for (const c of candidates) {
    if (erasures.size >= budget) break;
    const firstBit = c.cellIndex * bitsPerSymbol;
    const lastBit = firstBit + bitsPerSymbol - 1;
    for (let byte = firstBit >> 3; byte <= lastBit >> 3; byte++) {
      if (byte < codewords.length) erasures.add(byte);
    }
  }

  return {
    codewords,
    erasures,
    meanConfidence: confidenceSum / layout.cellCount,
  };
}
