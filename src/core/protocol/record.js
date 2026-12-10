// The frame record: the fixed-size unit of data that one video frame carries.
//
// Every frame is self-describing. It states which stream it belongs to, which
// frame it is, and - crucially - the byte offset of its payload within the
// original file. That offset is what makes the decoder immune to frame
// reordering and to dropped frames: records are placed by offset, not by
// arrival order, and a missing record leaves a hole the decoder can name
// rather than a silent misalignment.
//
// Wire layout (big-endian), total length = layout.recordBytes:
//
//   offset  size  field
//   0       2     magic (0xFA1C)
//   2       1     protocol version
//   3       1     profile id
//   4       1     record kind (HEADER | DATA)
//   5       1     pass index (which redundancy pass emitted this frame)
//   6       4     stream id
//   10      4     frame index
//   14      4     total frames
//   18      4     data offset  (byte offset into the original file, or NO_OFFSET)
//   22      4     data length  (meaningful bytes in the data region)
//   26      N     data region  (zero-padded)
//   26+N    4     CRC-32 over bytes [0, 26+N)
//
// The record is then Reed-Solomon encoded and interleaved before it becomes
// pixels. The CRC is the final authority: RS can occasionally "correct" a
// badly damaged block into a different valid codeword, and only the checksum
// catches that.

import { FRAME_MAGIC, PROTOCOL_VERSION } from '../constants.js';
import { crc32 } from '../util/crc32.js';
import { RECORD_HEADER_BYTES, RECORD_CRC_BYTES } from '../frames/layout.js';
import { rsEncodeInterleaved, rsDecodeInterleaved } from '../ecc/reedSolomon.js';

/**
 * @typedef {object} RecordFields
 * @property {number} profileId @property {number} kind @property {number} passIndex
 * @property {number} streamId @property {number} frameIndex @property {number} totalFrames
 * @property {number} dataOffset @property {Uint8Array} data
 */

/** Bytes of `data` a record built for this layout can hold. */
export const recordDataCapacity = (layout) =>
  layout.recordBytes - RECORD_HEADER_BYTES - RECORD_CRC_BYTES;

/**
 * Serialises one record to its fixed-size byte form.
 * @param {import('../frames/layout.js').Layout} layout
 * @param {RecordFields} fields
 * @returns {Uint8Array}
 */
export function buildRecord(layout, fields) {
  const capacity = recordDataCapacity(layout);
  if (fields.data.length > capacity) {
    throw new Error(`Record data ${fields.data.length} exceeds capacity ${capacity}`);
  }

  const bytes = new Uint8Array(layout.recordBytes);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, FRAME_MAGIC);
  view.setUint8(2, PROTOCOL_VERSION);
  view.setUint8(3, fields.profileId);
  view.setUint8(4, fields.kind);
  view.setUint8(5, fields.passIndex);
  view.setUint32(6, fields.streamId >>> 0);
  view.setUint32(10, fields.frameIndex);
  view.setUint32(14, fields.totalFrames);
  view.setUint32(18, fields.dataOffset >>> 0);
  view.setUint32(22, fields.data.length);
  bytes.set(fields.data, RECORD_HEADER_BYTES);

  const crcEnd = layout.recordBytes - RECORD_CRC_BYTES;
  view.setUint32(crcEnd, crc32(bytes, 0, crcEnd));
  return bytes;
}

/**
 * Validates and parses a record produced by {@link buildRecord}.
 * Returns null if the record is not a plausible, checksum-clean File Alchemy
 * record. Callers must treat null as "this frame told us nothing", never as an
 * error worth surfacing - most frames of a damaged video fail here.
 *
 * @param {import('../frames/layout.js').Layout} layout
 * @param {Uint8Array} bytes
 * @returns {(RecordFields & { version: number }) | null}
 */
export function parseRecord(layout, bytes) {
  if (bytes.length !== layout.recordBytes) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) !== FRAME_MAGIC) return null;

  const crcEnd = layout.recordBytes - RECORD_CRC_BYTES;
  if (view.getUint32(crcEnd) !== crc32(bytes, 0, crcEnd)) return null;

  const dataLength = view.getUint32(22);
  if (dataLength > recordDataCapacity(layout)) return null;

  return {
    version: view.getUint8(2),
    profileId: view.getUint8(3),
    kind: view.getUint8(4),
    passIndex: view.getUint8(5),
    streamId: view.getUint32(6),
    frameIndex: view.getUint32(10),
    totalFrames: view.getUint32(14),
    dataOffset: view.getUint32(18),
    data: bytes.slice(RECORD_HEADER_BYTES, RECORD_HEADER_BYTES + dataLength),
  };
}

/**
 * Record bytes -> error-correcting codeword stream that goes onto the frame.
 * @returns {Uint8Array} exactly layout.rsBlockCount * 255 bytes
 */
export function protectRecord(layout, recordBytes) {
  return rsEncodeInterleaved(recordBytes, layout.parity);
}

/**
 * Codeword stream read off a frame -> record bytes, correcting what it can.
 * @param {import('../frames/layout.js').Layout} layout
 * @param {Uint8Array} codewords
 * @param {Set<number>} [erasures] codeword indices the sampler could not read confidently
 */
export function recoverRecord(layout, codewords, erasures) {
  const res = rsDecodeInterleaved(codewords, layout.parity, layout.recordBytes, erasures);
  if (!res.data) return { record: null, corrected: 0, failedBlocks: res.failedBlocks };
  const record = parseRecord(layout, res.data);
  return { record, corrected: res.corrected, failedBlocks: res.failedBlocks };
}
