// Robustness tests. These assert only what has actually been measured; where
// a profile is expected to fail, the test asserts that it fails *honestly*
// (reported as damaged) rather than returning wrong bytes as if they were right.

import test from 'node:test';
import assert from 'node:assert/strict';

import { encodeToFrames } from '../src/core/encoder.js';
import { decodeFrames, DECODE_STATUS } from '../src/core/decoder.js';
import * as sim from './corruption/simulate.js';

function randomBytes(n, seed = 1) {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = (s >>> 24) & 0xff;
  }
  return out;
}

const PAYLOAD = randomBytes(6000, 77);

async function run(profileKey, transform) {
  const { frames } = await encodeToFrames(PAYLOAD, { name: 'p.bin', profileKey });
  const damaged = transform(frames);
  const result = await decodeFrames(damaged);
  return result;
}

const perFrame = (fn) => (frames) => frames.map(fn);

test('R-STD survives 4:2:0 chroma subsampling', async () => {
  const r = await run('R-STD', perFrame(sim.chromaSubsample420));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives a heavy brightness and contrast shift', async () => {
  const r = await run('R-STD', perFrame((f) => sim.adjustLevels(f, 0.65, 40)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives a warm colour cast', async () => {
  const r = await run('R-STD', perFrame((f) => sim.colorShift(f, [1.15, 0.95, 0.8])));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives being downscaled to 50% and back', async () => {
  const r = await run('R-STD', perFrame((f) => sim.scaleRoundTrip(f, 0.5)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD decodes directly from a 640x360 downscale', async () => {
  // The decoder measures cell size from the registration ring, so it never
  // needs to be told the video was resized.
  const r = await run('R-STD', perFrame((f) => sim.resize(f, 640, 360)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives moderate blur', async () => {
  const r = await run('R-STD', perFrame((f) => sim.blur(f, 2)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives additive noise', async () => {
  const r = await run('R-STD', perFrame((f) => sim.addNoise(f, 22)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives a destroyed rectangular region per frame', async () => {
  // 300x200 of a 1920x1080 frame, roughly 3% of the payload area, obliterated.
  const r = await run('R-STD', perFrame((f) => sim.corruptBlock(f, 400, 300, 300, 200)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-STD survives duplicated frames', async () => {
  const r = await run('R-STD', (frames) => sim.duplicateFrames(frames, 0.3));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
});

test('R-STD survives frame reordering', async () => {
  const r = await run('R-STD', (frames) => sim.shuffleFrames(frames));
  assert.equal(r.status, DECODE_STATUS.VERIFIED);
});

test('R-STD survives the composite platform re-encode', async () => {
  const r = await run('R-STD', perFrame((f) => sim.platformReencode(f)));
  assert.equal(r.status, DECODE_STATUS.VERIFIED, JSON.stringify(r.stats));
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('R-MAX survives the composite re-encode plus a dropped run of frames', async () => {
  // Redundancy passes are what make dropped frames survivable: the same data
  // record is emitted three times, spread across the video.
  const r = await run('R-MAX', (frames) =>
    sim.dropRun(frames, 0.2, 0.25).map((f) => sim.platformReencode(f, { scale: 0.6 })),
  );
  assert.equal(r.status, DECODE_STATUS.VERIFIED, JSON.stringify(r.stats));
  assert.deepEqual(r.bytes, PAYLOAD);
});

test('single-pass profiles lose data to dropped frames, and say so', async () => {
  // This is a real, documented limitation of the single-pass profiles, not a
  // bug: with passes=1 a dropped data frame is simply gone. What matters is
  // that the decoder never presents the hole as a successful reconstruction.
  const r = await run('R-STD', (frames) => sim.dropRun(frames, 0.3, 0.2));
  assert.notEqual(r.status, DECODE_STATUS.VERIFIED);
  assert.equal(r.status, DECODE_STATUS.RECOVERED_WITH_ERRORS);
  assert.ok(r.bytesMissing > 0, 'missing bytes must be reported');
  assert.equal(r.hashMatch, false);
});

test('damage beyond correction capability never reports VERIFIED', async () => {
  const r = await run('L-DENSE', perFrame((f) => sim.platformReencode(f, { scale: 0.4 })));
  assert.notEqual(r.status, DECODE_STATUS.VERIFIED);
  if (r.bytes) assert.equal(r.hashMatch, false);
});
