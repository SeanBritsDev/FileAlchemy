// Robustness comparison for the size-reduction candidates. Density is only
// worth having if the profile still survives the damage a video pipeline does.
import { encodeToFrames } from '../src/core/encoder.js';
import { decodeFrames, DECODE_STATUS } from '../src/core/decoder.js';
import { computeLayout } from '../src/core/frames/layout.js';
import { getProfile } from '../src/core/constants.js';
import * as sim from './corruption/simulate.js';

const CANDIDATES = ['R-C4RB', 'R-MB16', 'R-C4X'];
const pad = (s, n) => String(s).padEnd(n);

function randomBytes(n, seed = 1) {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = (s >>> 24) & 0xff; }
  return out;
}

const TRIALS = [
  ['clean', (fs) => fs],
  ['chroma 4:2:0', (fs) => fs.map(sim.chromaSubsample420)],
  ['levels 0.65/+40', (fs) => fs.map((f) => sim.adjustLevels(f, 0.65, 40))],
  ['blur r2', (fs) => fs.map((f) => sim.blur(f, 2))],
  ['noise s22', (fs) => fs.map((f) => sim.addNoise(f, 22))],
  ['scale 50%', (fs) => fs.map((f) => sim.scaleRoundTrip(f, 0.5))],
  ['decode @640x360', (fs) => fs.map((f) => sim.resize(f, 640, 360))],
  ['block 300x200 destroyed', (fs) => fs.map((f) => sim.corruptBlock(f, 400, 300, 300, 200))],
  ['platform re-encode', (fs) => fs.map((f) => sim.platformReencode(f))],
  ['quantise step48 s0.70', (fs) => fs.map((f) => sim.blockQuantise(f, 48, 0.7))],
  ['quantise step64 s0.85', (fs) => fs.map((f) => sim.blockQuantise(f, 64, 0.85))],
  ['quantise step96 s0.95', (fs) => fs.map((f) => sim.blockQuantise(f, 96, 0.95))],
  ['harsh re-encode @0.5', (fs) => fs.map((f) => sim.platformReencode(f, { scale: 0.5, quantStep: 64, quantStrength: 0.8, noiseSigma: 12 }))],
  ['greyscale (chroma lost)', (fs) => fs.map(sim.toGreyscale)],
  ['limited range 16-235', (fs) => fs.map(sim.limitedRange)],
  ['gamma 1.6', (fs) => fs.map((f) => sim.gamma(f, 1.6))],
  ['gamma 0.6 + noise s30', (fs) => fs.map((f) => sim.addNoise(sim.gamma(f, 0.6), 30))],
  ['drop 25% run', (fs) => sim.dropRun(fs, 0.2, 0.25)],
];

console.log('\nPayload: 4 data frames worth per profile (equal frame counts, not equal bytes)\n');
console.log(pad('trial', 26), CANDIDATES.map((c) => pad(c, 9)).join(''));

const results = {};
for (const key of CANDIDATES) {
  const layout = computeLayout(getProfile(key));
  const payload = randomBytes(layout.dataBytesPerFrame * 4, 91);
  results[key] = await encodeToFrames(payload, { name: 't.bin', profileKey: key });
  results[key].payload = payload;
}

for (const [label, transform] of TRIALS) {
  const row = [];
  for (const key of CANDIDATES) {
    const { frames, payload } = results[key];
    // eslint-disable-next-line no-await-in-loop
    const r = await decodeFrames(transform(frames));
    const ok = r.status === DECODE_STATUS.VERIFIED;
    row.push(pad(ok ? 'pass' : (r.bytesMissing > 0 ? `-${r.bytesMissing}B` : 'FAIL'), 9));
  }
  console.log(pad(label, 26), row.join(''));
}

console.log('\nCapacity:\n');
console.log(pad('profile', 10), pad('cell', 6), pad('grid', 11), pad('data/frame', 12), 'frames for 1MB');
for (const key of CANDIDATES) {
  const p = getProfile(key);
  const l = computeLayout(p);
  const df = Math.ceil(1e6 / l.dataBytesPerFrame);
  const total = (df + Math.ceil(df / 24) + 1) * p.passes;
  console.log(pad(key, 10), pad(p.cellSize, 6), pad(`${l.gridCols}x${l.gridRows}`, 11), pad(l.dataBytesPerFrame, 12), total.toLocaleString());
}
console.log('');
