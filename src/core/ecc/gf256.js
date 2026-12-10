// GF(2^8) arithmetic with the RS-standard primitive polynomial 0x11D and
// generator alpha = 2. Log/antilog tables make multiply and divide O(1),
// which matters because RS decoding runs per 255-byte block per frame.

const PRIM = 0x11d;

export const EXP = new Uint8Array(512);
export const LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= PRIM;
  }
  // Duplicated tail so multiply can index EXP[a+b] without a modulo.
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

// Addition and subtraction are the same operation in GF(2^n).
export const add = (a, b) => a ^ b;
export const sub = (a, b) => a ^ b;

export function mul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

export function div(a, b) {
  if (b === 0) throw new Error('GF(256) divide by zero');
  if (a === 0) return 0;
  return EXP[(LOG[a] + 255 - LOG[b]) % 255];
}

export function inv(a) {
  if (a === 0) throw new Error('GF(256) inverse of zero');
  return EXP[255 - LOG[a]];
}

/** Supports negative exponents, which Forney's algorithm needs. */
export function pow(a, n) {
  if (a === 0) return 0;
  let e = (LOG[a] * n) % 255;
  if (e < 0) e += 255;
  return EXP[e];
}

// --- polynomials, stored most-significant coefficient first ---------------

export function polyMul(p, q) {
  const r = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i++) {
    if (p[i] === 0) continue;
    const lp = LOG[p[i]];
    for (let j = 0; j < q.length; j++) {
      if (q[j] !== 0) r[i + j] ^= EXP[lp + LOG[q[j]]];
    }
  }
  return r;
}

/** Coefficient-aligned XOR of two polynomials (right-aligned by degree). */
export function polyAdd(p, q) {
  const n = Math.max(p.length, q.length);
  const r = new Uint8Array(n);
  r.set(p, n - p.length);
  for (let i = 0; i < q.length; i++) r[n - q.length + i] ^= q[i];
  return r;
}

export function polyScale(p, s) {
  const r = new Uint8Array(p.length);
  for (let i = 0; i < p.length; i++) r[i] = mul(p[i], s);
  return r;
}

/** Horner evaluation of p at x, p being most-significant-coefficient first. */
export function polyEval(p, x) {
  let y = p[0];
  for (let i = 1; i < p.length; i++) y = add(mul(y, x), p[i]);
  return y;
}

/** Strips leading zero coefficients (always keeps at least one). */
export function polyTrim(p) {
  let i = 0;
  while (i < p.length - 1 && p[i] === 0) i++;
  return p.slice(i);
}

export const polyReverse = (p) => Uint8Array.from(p).reverse();
