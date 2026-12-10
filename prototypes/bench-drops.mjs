// Frame-drop sweep with each profile given a payload large enough to span
// many data frames — otherwise a profile with a huge bytes/frame appears
// immune simply because its whole payload sat in one surviving frame.
import { encodeToFrames } from '../src/core/encoder.js';
import { decodeFrames } from '../src/core/decoder.js';
import { computeLayout } from '../src/core/frames/layout.js';
import { PROFILES } from '../src/core/constants.js';
import * as sim from './corruption/simulate.js';

const DATA_FRAMES = 12;
const pad = (s, n) => String(s).padEnd(n);

function randomBytes(n, seed = 1) {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = (s >>> 24) & 0xff; }
  return out;
}

console.log(pad('profile', 10), pad('passes', 8), pad('payload', 10), pad('drop%', 7), pad('status', 24), 'missing bytes');
for (const p of PROFILES) {
  const l = computeLayout(p);
  const payload = randomBytes(l.dataBytesPerFrame * DATA_FRAMES, 31);
  const { frames } = await encodeToFrames(payload, { name: 'd.bin', profileKey: p.key });
  for (const frac of [0.05, 0.1, 0.2, 0.35]) {
    const r = await decodeFrames(sim.dropRun(frames, 0.25, frac));
    console.log(pad(p.key, 10), pad(p.passes, 8), pad(payload.length, 10),
      pad((frac * 100).toFixed(0) + '%', 7), pad(r.status, 24), r.bytesMissing);
  }
}
