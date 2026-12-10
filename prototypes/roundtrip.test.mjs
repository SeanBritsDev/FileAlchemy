// The invariant everything else exists to serve:
//     decode(encode(file)) === file, byte for byte.
//
// These run against raw RGBA frames, not video files, so they isolate the
// codec from the container/codec layer. Compression damage is covered by
// corruption.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';

import { encodeToFrames } from '../src/core/encoder.js';
import { decodeFrames, DECODE_STATUS, DECODE_FAILURE } from '../src/core/decoder.js';
import { PROFILES } from '../src/core/constants.js';
import { computeLayout } from '../src/core/frames/layout.js';

function randomBytes(n, seed = 1) {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = (s >>> 24) & 0xff;
  }
  return out;
}

async function roundTrip(bytes, profileKey, name = 'test.bin', mime = '') {
  const { plan, frames } = await encodeToFrames(bytes, { name, mime, profileKey });
  const result = await decodeFrames(frames);
  return { plan, frames, result };
}

for (const profile of PROFILES) {
  test(`profile ${profile.key}: exact round-trip of random binary data`, async () => {
    const layout = computeLayout(profile);
    // Just over two data frames, so multi-frame assembly is actually exercised.
    const bytes = randomBytes(layout.dataBytesPerFrame * 2 + 137, 42);
    const { result } = await roundTrip(bytes, profile.key);

    assert.equal(result.status, DECODE_STATUS.VERIFIED, `status was ${result.status}`);
    assert.equal(result.bytesMissing, 0);
    assert.equal(result.hashMatch, true);
    assert.deepEqual(result.bytes, bytes);
  });
}

test('every profile can fit its own metadata block in one frame', async () => {
  // Regression: the metadata block must fit in a single HEADER record, and the
  // *least* dense profile is the one that can fail. R-MAX carries 288 payload
  // bytes, and the original JSON metadata block overran it — so forcing the
  // safest profile broke encoding entirely. Header metadata is deliberately
  // not split across frames, since that would reintroduce the fragility the
  // repetition exists to remove.
  const { planEncode: plan } = await import('../src/core/encoder.js');
  const bytes = randomBytes(1000, 4);

  for (const profile of PROFILES) {
    const layout = computeLayout(profile);
    const p = await plan(bytes, {
      name: 'a-reasonably-long-file-name-with.extension',
      mime: 'application/octet-stream',
      profileKey: profile.key,
    });
    assert.ok(
      p.metaBytes.length <= layout.recordBytes - 30,
      `${profile.key}: metadata ${p.metaBytes.length}B exceeds record capacity`,
    );
  }
});

test('metadata survives the round-trip', async () => {
  const bytes = randomBytes(5000, 5);
  const { result } = await roundTrip(bytes, 'R-STD', 'holiday photo.final.JPG', 'image/jpeg');

  assert.equal(result.status, DECODE_STATUS.VERIFIED);
  assert.equal(result.meta.name, 'holiday photo.final.JPG');
  assert.equal(result.meta.mime, 'image/jpeg');
  assert.equal(result.meta.size, bytes.length);
  assert.equal(result.filename, 'holiday photo.final.JPG');
});

test('profile is auto-detected without being told', async () => {
  const bytes = randomBytes(3000, 6);
  const { result } = await roundTrip(bytes, 'L-SAFE');
  assert.equal(result.profile, 'L-SAFE');
  assert.equal(result.status, DECODE_STATUS.VERIFIED);
});

test('empty file round-trips', async () => {
  const { result } = await roundTrip(new Uint8Array(0), 'R-STD', 'empty.dat');
  assert.equal(result.status, DECODE_STATUS.VERIFIED);
  assert.equal(result.meta.size, 0);
  assert.equal(result.bytes.length, 0);
});

test('single byte file round-trips', async () => {
  const bytes = Uint8Array.of(0xff);
  const { result } = await roundTrip(bytes, 'R-STD', 'one.bin');
  assert.equal(result.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(result.bytes, bytes);
});

test('all-zero and all-ones payloads round-trip', async () => {
  for (const fill of [0x00, 0xff]) {
    const bytes = new Uint8Array(4096).fill(fill);
    const { result } = await roundTrip(bytes, 'R-STD');
    assert.equal(result.status, DECODE_STATUS.VERIFIED, `fill 0x${fill.toString(16)}`);
    assert.deepEqual(result.bytes, bytes);
  }
});

test('frames may arrive in any order', async () => {
  const bytes = randomBytes(20000, 8);
  const { frames } = await encodeToFrames(bytes, { name: 'x.bin', profileKey: 'R-STD' });

  // Deterministic shuffle.
  const shuffled = [...frames];
  let s = 99;
  for (let i = shuffled.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const result = await decodeFrames(shuffled);
  assert.equal(result.status, DECODE_STATUS.VERIFIED);
  assert.deepEqual(result.bytes, bytes);
});

test('a video with no File Alchemy payload is reported, not guessed at', async () => {
  const noise = {
    width: 640,
    height: 360,
    data: new Uint8ClampedArray(640 * 360 * 4),
  };
  for (let i = 0; i < noise.data.length; i++) noise.data[i] = (i * 37) & 0xff;

  const result = await decodeFrames([noise, noise]);
  assert.equal(result.status, DECODE_STATUS.FAILED);
  assert.equal(result.reason, DECODE_FAILURE.NO_STREAM);
  assert.equal(result.bytes, null);
});

test('losing every header frame is reported as missing metadata, not success', async () => {
  const bytes = randomBytes(9000, 12);
  const { frames } = await encodeToFrames(bytes, { name: 'x.bin', profileKey: 'L-SAFE' });
  const { RECORD_KIND } = await import('../src/core/constants.js');
  const { computeLayout: cl } = await import('../src/core/frames/layout.js');
  const { getProfile } = await import('../src/core/constants.js');
  const layout = cl(getProfile('L-SAFE'));

  // Identify header frames by decoding each and dropping the HEADER ones.
  const { sampleFrame } = await import('../src/core/frames/sample.js');
  const { recoverRecord } = await import('../src/core/protocol/record.js');
  const kept = frames.filter((f) => {
    const s = sampleFrame(layout, f);
    const { record } = recoverRecord(layout, s.codewords, s.erasures);
    return record?.kind !== RECORD_KIND.HEADER;
  });

  assert.ok(kept.length < frames.length, 'expected some header frames to exist');
  const result = await decodeFrames(kept);
  assert.equal(result.status, DECODE_STATUS.FAILED);
  assert.equal(result.reason, DECODE_FAILURE.NO_METADATA);
});

test('plan reports a real frame count and duration before rendering', async () => {
  const bytes = randomBytes(100000, 15);
  const { planEncode } = await import('../src/core/encoder.js');
  const plan = await planEncode(bytes, { name: 'x.bin', profileKey: 'R-STD' });

  assert.ok(plan.totalFrames > 0);
  assert.equal(plan.durationSeconds, plan.totalFrames / plan.profile.frameRate);

  let rendered = 0;
  const { encodeFrames } = await import('../src/core/encoder.js');
  for await (const f of encodeFrames(plan, bytes)) {
    rendered++;
    assert.equal(f.total, plan.totalFrames);
  }
  assert.equal(rendered, plan.totalFrames, 'plan must match what is actually rendered');
});

test('encoding can be cancelled', async () => {
  const bytes = randomBytes(200000, 16);
  const { planEncode, encodeFrames, EncodeError } = await import('../src/core/encoder.js');
  const plan = await planEncode(bytes, { name: 'x.bin', profileKey: 'R-STD' });

  const controller = new AbortController();
  let seen = 0;
  await assert.rejects(
    async () => {
      for await (const _ of encodeFrames(plan, bytes, { signal: controller.signal })) {
        if (++seen === 3) controller.abort();
      }
    },
    (err) => err instanceof EncodeError && err.code === 'CANCELLED',
  );
});
