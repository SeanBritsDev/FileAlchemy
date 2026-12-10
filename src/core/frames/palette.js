// Symbol <-> colour mapping, and the confidence measure that drives erasure
// reporting.
//
// Classification happens in a luma-weighted RGB space. Chroma subsampling and
// aggressive quantisation damage the colour-difference channels far more than
// they damage brightness, so weighting luma higher makes the nearest-colour
// decision lean on the channel most likely to have survived.

import { PALETTES } from '../constants.js';

// Rec. 601 luma coefficients, scaled so the weights sum to a convenient range.
const W_R = 0.299;
const W_G = 0.587;
const W_B = 0.114;

/** Extra pull toward luma agreement, on top of plain RGB distance. */
const LUMA_WEIGHT = 2.0;

export const luma = (r, g, b) => W_R * r + W_G * g + W_B * b;

/** @param {string} name */
export function getPalette(name) {
  const p = PALETTES[name];
  if (!p) throw new Error(`Unknown palette: ${name}`);
  return p;
}

function distance(r, g, b, target) {
  const dr = r - target[0];
  const dg = g - target[1];
  const db = b - target[2];
  const dl = luma(r, g, b) - luma(target[0], target[1], target[2]);
  return dr * dr + dg * dg + db * db + LUMA_WEIGHT * dl * dl;
}

/**
 * Nearest palette entry to a sampled colour.
 *
 * `confidence` is the normalised margin between the best and second-best
 * match: 1 means the sample sat exactly on a palette colour with a clear
 * runner-up, 0 means it fell on the decision boundary between two colours and
 * the answer is a coin flip. The frame sampler turns low confidence into RS
 * erasures, which is worth roughly double the correction power of letting a
 * guess through as an unknown-position error.
 *
 * @param {number} r @param {number} g @param {number} b
 * @param {{colors: number[][]}} palette
 * @returns {{ symbol: number, confidence: number }}
 */
export function classify(r, g, b, palette) {
  let best = 0;
  let bestD = Infinity;
  let secondD = Infinity;

  for (let i = 0; i < palette.colors.length; i++) {
    const d = distance(r, g, b, palette.colors[i]);
    if (d < bestD) {
      secondD = bestD;
      bestD = d;
      best = i;
    } else if (d < secondD) {
      secondD = d;
    }
  }

  // Distances are squared; compare in linear space so the margin is meaningful.
  const near = Math.sqrt(bestD);
  const next = Math.sqrt(secondD);
  const confidence = next === 0 ? 0 : Math.max(0, (next - near) / next);
  return { symbol: best, confidence };
}
