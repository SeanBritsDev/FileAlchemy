// Reed-Solomon correctness + capability-boundary tests.
// Run: node --test prototypes/
import test from 'node:test';
import assert from 'node:assert/strict';

import { rsEncode, rsDecodeBlock, rsEncodeInterleaved, rsDecodeInterleaved, RS_BLOCK_SIZE } from '../src/core/ecc/reedSolomon.js';

function randomBytes(n, seed = 1) {
  // Deterministic LCG so a failure is reproducible.
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = (s >>> 24) & 0xff;
  }
  return out;
}

test('encode is systematic', () => {
  const data = randomBytes(100, 7);
  const block = rsEncode(data, 32);
  assert.equal(block.length, 132);
  assert.deepEqual(block.subarray(0, 100), data);
});

test('clean block decodes with zero corrections', () => {
  const data = randomBytes(223, 3);
  const block = rsEncode(data, 32);
  const res = rsDecodeBlock(block, 32);
  assert.equal(res.ok, true);
  assert.equal(res.corrected, 0);
  assert.deepEqual(block.subarray(0, 223), data);
});

test('corrects up to floor(parity/2) errors at unknown positions', () => {
  const parity = 32;
  const data = randomBytes(223, 11);
  for (let errors = 1; errors <= parity / 2; errors++) {
    const block = rsEncode(data, parity);
    for (let i = 0; i < errors; i++) block[i * 7] ^= 0xa5;
    const res = rsDecodeBlock(block, parity);
    assert.equal(res.ok, true, `failed at ${errors} errors`);
    assert.equal(res.corrected, errors);
    assert.deepEqual(block.subarray(0, 223), data, `wrong data at ${errors} errors`);
  }
});

test('corrects up to `parity` erasures at known positions', () => {
  const parity = 32;
  const data = randomBytes(223, 13);
  const block = rsEncode(data, parity);
  const positions = [];
  for (let i = 0; i < parity; i++) positions.push(i * 6);
  for (const p of positions) block[p] = 0x00;
  const res = rsDecodeBlock(block, parity, positions);
  assert.equal(res.ok, true);
  assert.deepEqual(block.subarray(0, 223), data);
});

test('mixed erasures and errors within capability', () => {
  const parity = 64;
  const data = randomBytes(191, 17);
  const block = rsEncode(data, parity);
  // 32 erasures + 16 unknown errors = 32 + 2*16 = 64 = parity
  const erasures = [];
  for (let i = 0; i < 32; i++) {
    erasures.push(i * 2);
    block[i * 2] ^= 0x3c;
  }
  for (let i = 0; i < 16; i++) block[150 + i] ^= 0x77;
  const res = rsDecodeBlock(block, parity, erasures);
  assert.equal(res.ok, true);
  assert.deepEqual(block.subarray(0, 191), data);
});

test('reports failure beyond correction capability', () => {
  const parity = 16;
  const data = randomBytes(239, 19);
  const block = rsEncode(data, parity);
  for (let i = 0; i < 40; i++) block[i * 5] ^= 0xff;
  const res = rsDecodeBlock(block, parity);
  // It must not silently claim success with wrong bytes.
  if (res.ok) assert.deepEqual(block.subarray(0, 239), data);
  else assert.equal(res.ok, false);
});

test('interleaved round-trip survives a contiguous burst', () => {
  const parity = 64;
  const data = randomBytes(4000, 23);
  const stream = rsEncodeInterleaved(data, parity);
  const blockCount = Math.ceil(data.length / (RS_BLOCK_SIZE - parity));
  // A burst of blockCount*32 contiguous bytes = 32 errors per block = capability.
  const burst = blockCount * 32;
  for (let i = 0; i < burst; i++) stream[1000 + i] ^= 0x5a;
  const res = rsDecodeInterleaved(stream, parity, data.length);
  assert.equal(res.ok, true, `failedBlocks=${res.failedBlocks}`);
  assert.deepEqual(res.data, data);
});

test('interleaved decode flags failure when damage exceeds capability', () => {
  const parity = 32;
  const data = randomBytes(2000, 29);
  const stream = rsEncodeInterleaved(data, parity);
  for (let i = 0; i < stream.length; i++) if (i % 3 === 0) stream[i] ^= 0x9b;
  const res = rsDecodeInterleaved(stream, parity, data.length);
  assert.equal(res.ok, false);
});
