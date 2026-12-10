// Systematic Reed-Solomon over GF(256), block length 255.
//
// Why RS and not a modern soft-decision code: video re-encoding damages data
// in localized bursts (a macroblock, a smeared chroma edge, a dropped strip).
// RS is a symbol-level code, so a burst that ruins 8 adjacent pixels costs a
// handful of symbols rather than dozens of bits. It also gives a hard,
// checkable guarantee: with `parity` check symbols it corrects up to
// floor(parity/2) errors at unknown positions, or up to `parity` erasures
// whose positions are known. The frame decoder reports low-confidence cells as
// erasures, which roughly doubles correction power where it counts.
//
// The decoding path (syndromes -> Forney syndromes -> Berlekamp-Massey ->
// Chien search -> Forney magnitudes) follows the standard formulation used by
// the widely cross-checked `reedsolo` reference implementation. It is written
// out longhand rather than compressed, because a subtle indexing error here
// produces plausible-looking but wrong bytes.

import { EXP, LOG, add, mul, div, inv, pow, polyMul, polyAdd, polyScale, polyEval, polyReverse } from './gf256.js';

export const RS_BLOCK_SIZE = 255;

const generatorCache = new Map();

/** g(x) = prod_{i=0..parity-1} (x - alpha^i) */
function generatorPoly(parity) {
  const cached = generatorCache.get(parity);
  if (cached) return cached;
  let g = Uint8Array.of(1);
  for (let i = 0; i < parity; i++) g = polyMul(g, Uint8Array.of(1, pow(2, i)));
  generatorCache.set(parity, g);
  return g;
}

/**
 * Appends `parity` check symbols to `data`.
 * @param {Uint8Array} data @param {number} parity @returns {Uint8Array}
 */
export function rsEncode(data, parity) {
  if (data.length + parity > RS_BLOCK_SIZE) {
    throw new Error(`RS block too long: ${data.length} + ${parity} > ${RS_BLOCK_SIZE}`);
  }
  const g = generatorPoly(parity);
  const out = new Uint8Array(data.length + parity);
  out.set(data);
  // Synthetic long division of data*x^parity by g; the remainder is the parity.
  for (let i = 0; i < data.length; i++) {
    const coef = out[i];
    if (coef === 0) continue;
    const lc = LOG[coef];
    for (let j = 1; j < g.length; j++) out[i + j] ^= EXP[lc + LOG[g[j]]];
  }
  out.set(data); // restore the systematic prefix clobbered by the division
  return out;
}

/** Returns [0, S_0, ..., S_{parity-1}]; the leading zero keeps index math aligned. */
function calcSyndromes(block, parity) {
  const s = new Uint8Array(parity + 1);
  for (let i = 0; i < parity; i++) s[i + 1] = polyEval(block, pow(2, i));
  return s;
}

const anyNonZero = (arr) => arr.some((v) => v !== 0);

/** Locator polynomial for a known set of coefficient positions. */
function errataLocator(coefPositions) {
  let loc = Uint8Array.of(1);
  for (const p of coefPositions) loc = polyMul(loc, Uint8Array.of(pow(2, p), 1));
  return loc;
}

/** Omega(x) = S(x)*Lambda(x) mod x^(nsym+1). */
function errorEvaluator(synd, errLoc, nsym) {
  const product = polyMul(synd, errLoc);
  return product.slice(product.length - (nsym + 1));
}

/**
 * Removes the influence of known erasures from the syndromes so that
 * Berlekamp-Massey only has to solve for the remaining unknown errors.
 */
function forneySyndromes(synd, erasurePositions, blockLen) {
  const fsynd = Array.from(synd.slice(1));
  for (const p of erasurePositions) {
    const x = pow(2, blockLen - 1 - p);
    for (let j = 0; j < fsynd.length - 1; j++) {
      fsynd[j] = mul(fsynd[j], x) ^ fsynd[j + 1];
    }
  }
  return Uint8Array.from(fsynd);
}

/** Berlekamp-Massey: finds the error locator polynomial from the syndromes. */
function findErrorLocator(synd, nsym, erasureCount) {
  let errLoc = Uint8Array.of(1);
  let oldLoc = Uint8Array.of(1);
  const syndShift = synd.length > nsym ? synd.length - nsym : 0;

  for (let i = 0; i < nsym - erasureCount; i++) {
    const K = i + syndShift;
    let delta = synd[K];
    for (let j = 1; j < errLoc.length; j++) {
      delta ^= mul(errLoc[errLoc.length - 1 - j], synd[K - j]);
    }

    // oldLoc = oldLoc * x
    const shifted = new Uint8Array(oldLoc.length + 1);
    shifted.set(oldLoc, 0);
    oldLoc = shifted;

    if (delta !== 0) {
      if (oldLoc.length > errLoc.length) {
        const newLoc = polyScale(oldLoc, delta);
        oldLoc = polyScale(errLoc, inv(delta));
        errLoc = newLoc;
      }
      errLoc = polyAdd(errLoc, polyScale(oldLoc, delta));
    }
  }

  let start = 0;
  while (start < errLoc.length - 1 && errLoc[start] === 0) start++;
  errLoc = errLoc.slice(start);

  const errorCount = errLoc.length - 1;
  if (errorCount * 2 > nsym - erasureCount) return null; // beyond correction capability
  return errLoc;
}

/** Chien search: roots of the locator give the error positions. */
function findErrors(errLocReversed, blockLen) {
  const expected = errLocReversed.length - 1;
  const positions = [];
  for (let i = 0; i < blockLen; i++) {
    if (polyEval(errLocReversed, pow(2, i)) === 0) positions.push(blockLen - 1 - i);
  }
  return positions.length === expected ? positions : null;
}

/** Forney's algorithm: computes and applies the magnitude at each position. */
function correctErrata(block, synd, positions) {
  const coefPos = positions.map((p) => block.length - 1 - p);
  const errLoc = errataLocator(coefPos);
  const errEval = polyReverse(errorEvaluator(polyReverse(synd), errLoc, errLoc.length - 1));

  const X = coefPos.map((c) => pow(2, c - 255));

  const magnitudes = new Uint8Array(block.length);
  for (let i = 0; i < X.length; i++) {
    const XiInv = inv(X[i]);

    // Formal derivative of the locator, evaluated as a product to sidestep
    // the characteristic-2 pitfalls of differentiating term by term.
    let locPrime = 1;
    for (let j = 0; j < X.length; j++) {
      if (j !== i) locPrime = mul(locPrime, add(1, mul(XiInv, X[j])));
    }
    if (locPrime === 0) return false;

    let y = polyEval(polyReverse(errEval), XiInv);
    y = mul(pow(X[i], 1), y);
    magnitudes[positions[i]] = div(y, locPrime);
  }

  for (let i = 0; i < block.length; i++) block[i] ^= magnitudes[i];
  return true;
}

/**
 * Decodes one RS block in place.
 * @param {Uint8Array} block data+parity, length <= 255
 * @param {number} parity
 * @param {number[]} [erasures] indices in `block` known to be unreliable
 * @returns {{ ok: boolean, corrected: number }}
 */
export function rsDecodeBlock(block, parity, erasures = []) {
  if (erasures.length > parity) return { ok: false, corrected: 0 };

  let synd = calcSyndromes(block, parity);
  if (!anyNonZero(synd)) return { ok: true, corrected: 0 };

  const fsynd = forneySyndromes(synd, erasures, block.length);
  const errLoc = findErrorLocator(fsynd, parity, erasures.length);
  if (!errLoc) return { ok: false, corrected: 0 };

  const errorPositions = findErrors(polyReverse(errLoc), block.length);
  if (!errorPositions) return { ok: false, corrected: 0 };

  const all = [...erasures, ...errorPositions];
  if (all.length === 0) return { ok: false, corrected: 0 };
  if (!correctErrata(block, synd, all)) return { ok: false, corrected: 0 };

  // RS can "correct" past its capability into a different valid codeword, so a
  // clean syndrome here is necessary but not sufficient; callers still verify
  // the recovered record with CRC-32.
  synd = calcSyndromes(block, parity);
  if (anyNonZero(synd)) return { ok: false, corrected: 0 };
  return { ok: true, corrected: errorPositions.length };
}

/**
 * Encodes `data` as a sequence of RS blocks, interleaved symbol-wise.
 *
 * Interleaving is what makes this survive video compression: a contiguous
 * burst of B damaged bytes is spread across all blocks, costing each block
 * only about B/blockCount errors instead of concentrating them in one block.
 *
 * @param {Uint8Array} data
 * @param {number} parity check symbols per 255-byte block
 * @returns {Uint8Array} interleaved codeword stream
 */
export function rsEncodeInterleaved(data, parity) {
  const k = RS_BLOCK_SIZE - parity;
  const blockCount = Math.max(1, Math.ceil(data.length / k));
  const blocks = [];
  for (let i = 0; i < blockCount; i++) {
    const chunk = new Uint8Array(k);
    chunk.set(data.subarray(i * k, Math.min((i + 1) * k, data.length)));
    blocks.push(rsEncode(chunk, parity));
  }
  const out = new Uint8Array(blockCount * RS_BLOCK_SIZE);
  for (let s = 0; s < RS_BLOCK_SIZE; s++) {
    for (let b = 0; b < blockCount; b++) out[s * blockCount + b] = blocks[b][s];
  }
  return out;
}

/** Number of interleaved bytes {@link rsEncodeInterleaved} produces for a payload. */
export function interleavedLength(dataLength, parity) {
  const k = RS_BLOCK_SIZE - parity;
  return Math.max(1, Math.ceil(dataLength / k)) * RS_BLOCK_SIZE;
}

/**
 * Inverse of {@link rsEncodeInterleaved}.
 * @param {Uint8Array} stream
 * @param {number} parity
 * @param {number} dataLength original data length in bytes
 * @param {Set<number>} [erasureIndices] indices into `stream` known to be bad
 */
export function rsDecodeInterleaved(stream, parity, dataLength, erasureIndices) {
  const k = RS_BLOCK_SIZE - parity;
  const blockCount = Math.max(1, Math.ceil(dataLength / k));
  if (stream.length < blockCount * RS_BLOCK_SIZE) {
    return { ok: false, data: null, corrected: 0, failedBlocks: blockCount };
  }

  const blocks = [];
  const blockErasures = [];
  for (let b = 0; b < blockCount; b++) {
    blocks.push(new Uint8Array(RS_BLOCK_SIZE));
    blockErasures.push([]);
  }
  for (let s = 0; s < RS_BLOCK_SIZE; s++) {
    for (let b = 0; b < blockCount; b++) {
      const idx = s * blockCount + b;
      blocks[b][s] = stream[idx];
      if (erasureIndices && erasureIndices.has(idx)) blockErasures[b].push(s);
    }
  }

  let corrected = 0;
  let failedBlocks = 0;
  for (let b = 0; b < blockCount; b++) {
    const res = rsDecodeBlock(blocks[b], parity, blockErasures[b]);
    if (res.ok) corrected += res.corrected;
    else failedBlocks++;
  }

  const data = new Uint8Array(blockCount * k);
  for (let b = 0; b < blockCount; b++) data.set(blocks[b].subarray(0, k), b * k);
  return {
    ok: failedBlocks === 0,
    data: data.subarray(0, dataLength),
    corrected,
    failedBlocks,
  };
}
