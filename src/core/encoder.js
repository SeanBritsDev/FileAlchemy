// File bytes -> a sequence of RGBA frames.
//
// This module knows nothing about video containers, canvases or React. It
// produces frames; whatever wraps it decides how those become an .mp4. That
// separation is what lets the whole pipeline be tested byte-for-byte in Node
// without a browser anywhere in sight.
//
// The frame sequence is planned up front, so the UI can state the exact frame
// count, video duration and output size before a single pixel is drawn -
// progress is measured against a real total, never an animated guess.

import {
  RECORD_KIND,
  NO_OFFSET,
  HEADER_REPEAT_INTERVAL,
  getProfile,
} from './constants.js';
import { computeLayout, dataFrameCount } from './frames/layout.js';
import { buildRecord, protectRecord, recordDataCapacity } from './protocol/record.js';
import { encodeMetadata, METADATA_VERSION } from './protocol/metadata.js';
import { renderFrame } from './frames/render.js';
import { sha256Hex } from './util/hash.js';

/** Raised for conditions the user can act on; carries a stable `code`. */
export class EncodeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EncodeError';
    this.code = code;
  }
}

function randomStreamId() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

/**
 * Builds the frame sequence for one pass: a header record at the start and
 * every HEADER_REPEAT_INTERVAL data frames thereafter.
 * @returns {Array<{kind: number, dataIndex: number}>}
 */
function buildPassSequence(totalDataFrames) {
  const seq = [];
  for (let i = 0; i < totalDataFrames; i++) {
    if (i % HEADER_REPEAT_INTERVAL === 0) {
      seq.push({ kind: RECORD_KIND.HEADER, dataIndex: -1 });
    }
    seq.push({ kind: RECORD_KIND.DATA, dataIndex: i });
  }
  // A trailing header means a video that is cut off at the start is still
  // decodable from its tail alone.
  seq.push({ kind: RECORD_KIND.HEADER, dataIndex: -1 });
  return seq;
}

/**
 * Plans an encode without doing any pixel work.
 *
 * @param {Uint8Array} bytes original file contents
 * @param {object} options
 * @param {string} options.name original filename
 * @param {string} [options.mime]
 * @param {string} options.profileKey
 * @returns {Promise<EncodePlan>}
 */
export async function planEncode(bytes, { name, mime = '', profileKey }) {
  const profile = getProfile(profileKey);
  const layout = computeLayout(profile);

  const totalDataFrames = dataFrameCount(layout, bytes.length);
  const sha256 = await sha256Hex(bytes);

  // Only what cannot be derived from the profile: everything else (frame
  // counts, bytes per frame, pass count) would be a second source of truth
  // that could disagree with the first.
  const meta = {
    v: METADATA_VERSION,
    name,
    mime,
    size: bytes.length,
    sha256,
  };

  // The stream id lives in the record header, not the metadata block, so that
  // a HEADER and a DATA frame can be matched to the same stream even when the
  // metadata itself is unreadable.
  const streamId = randomStreamId();

  let metaBytes;
  try {
    metaBytes = encodeMetadata(meta);
  } catch {
    throw new EncodeError(
      'METADATA_TOO_LARGE',
      'The file name or type is too long to record. Try a shorter file name.',
    );
  }
  if (metaBytes.length > recordDataCapacity(layout)) {
    throw new EncodeError(
      'METADATA_TOO_LARGE',
      'The file name or type is too long to fit in a single header frame. Try a shorter file name.',
    );
  }

  const passSequence = buildPassSequence(totalDataFrames);
  const totalFrames = passSequence.length * profile.passes;

  return {
    profile,
    layout,
    meta,
    metaBytes,
    streamId,
    passSequence,
    totalFrames,
    durationSeconds: totalFrames / profile.frameRate,
    /** Payload density actually achieved, useful for comparing profiles. */
    bytesPerFrame: layout.dataBytesPerFrame,
  };
}

/**
 * @typedef {Awaited<ReturnType<typeof planEncode>>} EncodePlan
 */

/**
 * Renders the planned frames, one at a time.
 *
 * Yields the *same* frame buffer each iteration to keep memory flat on long
 * encodes - consumers must copy or consume a frame before requesting the next.
 * A 20-minute resilient encode is ~36000 frames; allocating an 8 MB RGBA buffer
 * per frame would allocate close to 300 GB over the run.
 *
 * @param {EncodePlan} plan
 * @param {Uint8Array} bytes
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {AsyncGenerator<{frame: import('./frames/render.js').RGBAFrame, index: number, total: number}>}
 */
export async function* encodeFrames(plan, bytes, { signal } = {}) {
  const { layout, profile, metaBytes, passSequence, totalFrames } = plan;
  let reuse;
  let frameIndex = 0;

  for (let pass = 0; pass < profile.passes; pass++) {
    for (const step of passSequence) {
      if (signal?.aborted) throw new EncodeError('CANCELLED', 'Encoding was cancelled.');

      let data;
      let dataOffset;
      if (step.kind === RECORD_KIND.HEADER) {
        data = metaBytes;
        dataOffset = NO_OFFSET;
      } else {
        dataOffset = step.dataIndex * layout.dataBytesPerFrame;
        data = bytes.subarray(
          dataOffset,
          Math.min(dataOffset + layout.dataBytesPerFrame, bytes.length),
        );
      }

      const record = buildRecord(layout, {
        profileId: profile.id,
        kind: step.kind,
        passIndex: pass,
        streamId: plan.streamId,
        frameIndex,
        totalFrames,
        dataOffset,
        data,
      });

      const frame = renderFrame(layout, protectRecord(layout, record), reuse);
      reuse = frame;
      yield { frame, index: frameIndex, total: totalFrames };
      frameIndex++;
    }
  }
}

/**
 * Convenience wrapper that materialises every frame. Test-only: a real encode
 * of any size must stream, not collect.
 */
export async function encodeToFrames(bytes, options) {
  const plan = await planEncode(bytes, options);
  const frames = [];
  for await (const { frame } of encodeFrames(plan, bytes)) {
    frames.push({
      width: frame.width,
      height: frame.height,
      data: Uint8ClampedArray.from(frame.data),
    });
  }
  return { plan, frames };
}
