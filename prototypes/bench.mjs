// Sweeps each profile against increasing damage to find where it actually
// breaks. Output feeds docs/08-research/RESEARCH.md. Run: npm run bench
import { encodeToFrames } from '../src/core/encoder.js';
import { decodeFrames, DECODE_STATUS } from '../src/core/decoder.js';
import { computeLayout } from '../src/core/frames/layout.js';
import { PROFILES } from '../src/core/constants.js';
import * as sim from './corruption/simulate.js';

function randomBytes(n, seed = 1) {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = (s >>> 24) & 0xff; }
  return out;
}

const payload = randomBytes(2500, 5);
const pad = (s, n) => String(s).padEnd(n);

console.log('\n=== Profile capacity (measured, not estimated) ===\n');
console.log(pad('profile', 10), pad('cell', 6), pad('grid', 12), pad('bytes/frame', 13), pad('parity%', 9), pad('MB/min@30fps', 13));
for (const p of PROFILES) {
  const l = computeLayout(p);
  const perMin = (l.dataBytesPerFrame * p.frameRate * 60) / p.passes / 1e6;
  console.log(
    pad(p.key, 10), pad(p.cellSize, 6), pad(`${l.gridCols}x${l.gridRows}`, 12),
    pad(l.dataBytesPerFrame, 13), pad(((p.parity / 255) * 100).toFixed(0) + '%', 9),
    pad(perMin.toFixed(2), 13),
  );
}

async function trial(profileKey, transform) {
  const t0 = performance.now();
  const { frames } = await encodeToFrames(payload, { name: 'b.bin', profileKey });
  const tEnc = performance.now() - t0;
  const damaged = transform ? transform(frames) : frames;
  const t1 = performance.now();
  const r = await decodeFrames(damaged);
  return { r, tEnc, tDec: performance.now() - t1, frames: frames.length };
}

console.log('\n=== Downscale tolerance (composite re-encode at varying scale) ===\n');
console.log(pad('profile', 10), pad('scale', 8), pad('status', 24), pad('missing', 9), 'confidence');
for (const p of PROFILES) {
  for (const scale of [1.0, 0.75, 0.5, 0.35, 0.25]) {
    const { r } = await trial(p.key, (fs) => fs.map((f) => sim.platformReencode(f, { scale })));
    console.log(
      pad(p.key, 10), pad(scale, 8), pad(r.status, 24), pad(r.bytesMissing, 9),
      r.stats.meanConfidence.toFixed(3),
    );
  }
}

console.log('\n=== Noise tolerance (additive sigma, no other damage) ===\n');
console.log(pad('profile', 10), pad('sigma', 8), pad('status', 24), 'framesDecoded/seen');
for (const p of PROFILES) {
  for (const sigma of [10, 25, 40, 60]) {
    const { r } = await trial(p.key, (fs) => fs.map((f) => sim.addNoise(f, sigma)));
    console.log(pad(p.key, 10), pad(sigma, 8), pad(r.status, 24), `${r.stats.framesDecoded}/${r.stats.framesSeen}`);
  }
}

console.log('\n=== Frame-drop tolerance (contiguous run dropped) ===\n');
console.log(pad('profile', 10), pad('passes', 8), pad('drop%', 8), pad('status', 24), 'missing bytes');
for (const p of PROFILES) {
  for (const frac of [0.05, 0.2, 0.4]) {
    const { r } = await trial(p.key, (fs) => sim.dropRun(fs, 0.25, frac));
    console.log(pad(p.key, 10), pad(p.passes, 8), pad((frac * 100).toFixed(0) + '%', 8), pad(r.status, 24), r.bytesMissing);
  }
}

console.log('\n=== Throughput (in-memory frames, single thread) ===\n');
console.log(pad('profile', 10), pad('frames', 8), pad('encode ms', 11), pad('decode ms', 11), 'ms/frame enc');
for (const p of PROFILES) {
  const { tEnc, tDec, frames } = await trial(p.key, null);
  console.log(pad(p.key, 10), pad(frames, 8), pad(tEnc.toFixed(0), 11), pad(tDec.toFixed(0), 11), (tEnc / frames).toFixed(1));
}
console.log('');
