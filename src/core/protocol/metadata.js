// The stream metadata block: everything needed to rebuild the original file
// that is not the file's own bytes.
//
// It is carried inside HEADER records, repeated throughout the video rather
// than written once at the start. A video that loses its opening seconds —
// trimmed, or its first frames dropped — is still fully decodable because the
// next header record restates everything.
//
// ## Why this is binary and not JSON
//
// The block must fit in a *single* frame, because a header split across frames
// would reintroduce exactly the fragility the repetition is there to remove.
// The most recoverable profile (R-MAX) carries only 288 payload bytes per
// frame, and a JSON block — 64 hex characters of digest alone, plus quoted
// keys — overran that. Packing the same information binary brings a typical
// block to around 100 bytes, which fits comfortably in every profile.
//
// Wire layout (big-endian), total = 40 + nameLen + mimeLen:
//
//   offset  size  field
//   0       1     metadata schema version
//   1       1     flags (reserved, must be 0)
//   2       4     original file size in bytes
//   6       32    SHA-256 of the original bytes, raw
//   38      1     nameLen  (UTF-8 bytes)
//   39      1     mimeLen  (UTF-8 bytes)
//   40      N     filename, UTF-8
//   40+N    M     MIME type, UTF-8
//
// Deliberately absent: frame counts, bytes-per-frame, pass count and profile
// key. All are derivable from the profile the decoder has already identified,
// and duplicating them here would only create a second source of truth that
// could disagree with the first.

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: false });

export const METADATA_VERSION = 2;

/** Fixed portion, before the variable-length name and MIME strings. */
const FIXED_BYTES = 40;
const MAX_STRING_BYTES = 255;

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

function hexToBytes(hex) {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bytesToHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += HEX[bytes[i]];
  return s;
}

/**
 * @typedef {object} StreamMetadata
 * @property {number} v      metadata schema version
 * @property {string} name   original filename as reported by the source
 * @property {string} mime   original MIME type, may be empty
 * @property {number} size   original file size in bytes
 * @property {string} sha256 lowercase hex digest of the original bytes
 */

/**
 * @param {StreamMetadata} meta
 * @returns {Uint8Array}
 */
export function encodeMetadata(meta) {
  const name = encoder.encode(meta.name ?? '');
  const mime = encoder.encode(meta.mime ?? '');
  if (name.length > MAX_STRING_BYTES || mime.length > MAX_STRING_BYTES) {
    throw new Error('METADATA_STRING_TOO_LONG');
  }

  const bytes = new Uint8Array(FIXED_BYTES + name.length + mime.length);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, METADATA_VERSION);
  view.setUint8(1, 0);
  view.setUint32(2, meta.size);
  bytes.set(hexToBytes(meta.sha256), 6);
  view.setUint8(38, name.length);
  view.setUint8(39, mime.length);
  bytes.set(name, FIXED_BYTES);
  bytes.set(mime, FIXED_BYTES + name.length);
  return bytes;
}

/**
 * Parses a metadata block read out of a HEADER record.
 *
 * Everything here arrives from an untrusted video, so each field is range
 * checked before it is allowed to size an allocation. A malformed block
 * returns null and the decoder simply waits for the next header record.
 *
 * @param {Uint8Array} bytes
 * @param {number} maxFileBytes hard ceiling on a declared file size
 * @returns {StreamMetadata | null}
 */
export function decodeMetadata(bytes, maxFileBytes) {
  if (!bytes || bytes.length < FIXED_BYTES) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(0) !== METADATA_VERSION) return null;
  if (view.getUint8(1) !== 0) return null;

  const size = view.getUint32(2);
  if (size > maxFileBytes) return null;

  const nameLen = view.getUint8(38);
  const mimeLen = view.getUint8(39);
  if (bytes.length < FIXED_BYTES + nameLen + mimeLen) return null;

  return {
    v: METADATA_VERSION,
    size,
    sha256: bytesToHex(bytes.subarray(6, 38)),
    name: decoder.decode(bytes.subarray(FIXED_BYTES, FIXED_BYTES + nameLen)),
    mime: decoder.decode(
      bytes.subarray(FIXED_BYTES + nameLen, FIXED_BYTES + nameLen + mimeLen),
    ),
  };
}

/**
 * Filenames come from an untrusted video. Strip anything that could escape a
 * download directory or confuse the host filesystem, and never let the result
 * be empty.
 * @param {string} name
 */
export function sanitiseFilename(name) {
  const RESERVED = '<>:"|?*/\\';
  const base = String(name).split(/[/\\]/).pop() ?? '';
  let out = '';
  for (const ch of base) {
    const code = ch.codePointAt(0);
    // Control characters, plus every byte Windows or POSIX treats specially.
    const reserved = code < 0x20 || code === 0x7f || RESERVED.includes(ch);
    out += reserved ? '_' : ch;
  }
  out = out.replace(/^[.\s]+/, '').trim().slice(0, 255);
  return out || 'recovered.bin';
}
