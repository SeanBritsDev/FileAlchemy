// RGBA frames -> the original file bytes.
//
// The decoder is deliberately stateful and incremental: frames are pushed in
// as they are demuxed, and it never needs the whole video in memory. It also
// never needs the frames in order, because every record states its own byte
// offset within the original file.
//
// Its contract with the rest of the app is that it will not lie. A file is
// reported VERIFIED only when every byte was recovered *and* the SHA-256 of
// the reassembled bytes matches the digest recorded at encode time. Anything
// less is reported as partial, with the specific damage named.

import { RECORD_KIND, PROFILES, getProfile } from './constants.js';
import { computeLayout } from './frames/layout.js';
import { detectRing, sampleFrame } from './frames/sample.js';
import { recoverRecord } from './protocol/record.js';
import { decodeMetadata, sanitiseFilename } from './protocol/metadata.js';
import { sha256Hex } from './util/hash.js';

/**
 * Hard ceiling on a size declared by an untrusted video, to bound allocation.
 *
 * Pinned to 4 GiB because `dataOffset` in the frame record is a uint32 and
 * therefore cannot address a byte beyond that. Accepting a larger declared size
 * would mean allocating a buffer whose tail no record could ever fill.
 * Widening both together is tracked as IMP-002.
 */
export const MAX_DECLARED_FILE_BYTES = 4 * 1024 * 1024 * 1024 - 1;

export const DECODE_STATUS = {
  /** Every byte recovered and the SHA-256 matches. Safe to hand to the user. */
  VERIFIED: 'VERIFIED',
  /** Some bytes recovered, but the result is known not to match the original. */
  RECOVERED_WITH_ERRORS: 'RECOVERED_WITH_ERRORS',
  /** Nothing usable was recovered. */
  FAILED: 'FAILED',
};

export const DECODE_FAILURE = {
  NO_STREAM: 'NO_STREAM',
  NO_METADATA: 'NO_METADATA',
  NO_PAYLOAD: 'NO_PAYLOAD',
};

/**
 * Incremental decoder.
 *
 * Usage:
 *   const d = createDecoder();
 *   for (const frame of frames) d.pushFrame(frame);
 *   const result = await d.finish();
 */
export function createDecoder({ profileKey } = {}) {
  // Once a frame decodes cleanly under some profile, that profile is locked
  // in. Before that, every candidate profile is tried per frame - the cost is
  // paid only for the handful of frames before the first clean record.
  let layout = null;
  let lockedProfile = profileKey ? getProfile(profileKey) : null;
  if (lockedProfile) layout = computeLayout(lockedProfile);

  /** @type {Map<number, Uint8Array>} dataOffset -> recovered bytes */
  const chunks = new Map();
  let meta = null;
  let streamId = null;

  const stats = {
    framesSeen: 0,
    framesDecoded: 0,
    framesUnreadable: 0,
    headerFramesSeen: 0,
    symbolsCorrected: 0,
    confidenceSum: 0,
    confidenceSamples: 0,
  };

  const candidateProfiles = () => (lockedProfile ? [lockedProfile] : PROFILES);

  /**
   * Feeds one frame to the decoder.
   * @param {{width:number,height:number,data:Uint8ClampedArray}} frame
   * @returns {boolean} whether a valid record was recovered from this frame
   */
  function pushFrame(frame) {
    stats.framesSeen++;

    // Ring detection is profile-independent, so it runs once even when several
    // profiles are still in the running.
    const ring = detectRing(frame);
    if (!ring) {
      stats.framesUnreadable++;
      return false;
    }

    for (const profile of candidateProfiles()) {
      let candidateLayout;
      try {
        candidateLayout = computeLayout(profile);
      } catch {
        continue; // a profile whose geometry is invalid simply never matches
      }

      const sampled = sampleFrame(candidateLayout, frame, ring);
      if (!sampled) continue;

      const { record, corrected } = recoverRecord(
        candidateLayout,
        sampled.codewords,
        sampled.erasures,
      );
      // A CRC-clean record is the only thing that counts as a match. This is
      // also what makes profile detection safe: guessing wrong produces
      // garbage that cannot accidentally pass a CRC-32.
      if (!record) continue;

      if (!lockedProfile) {
        lockedProfile = profile;
        layout = candidateLayout;
      }
      if (streamId === null) streamId = record.streamId;
      // Ignore records from a different stream spliced into the same video.
      if (record.streamId !== streamId) return false;

      stats.framesDecoded++;
      stats.symbolsCorrected += corrected;
      stats.confidenceSum += sampled.meanConfidence;
      stats.confidenceSamples++;

      if (record.kind === RECORD_KIND.HEADER) {
        stats.headerFramesSeen++;
        if (!meta) meta = decodeMetadata(record.data, MAX_DECLARED_FILE_BYTES);
      } else if (record.kind === RECORD_KIND.DATA) {
        // First clean copy wins; later passes carry identical bytes, and both
        // passed a CRC, so there is nothing to arbitrate.
        if (!chunks.has(record.dataOffset)) chunks.set(record.dataOffset, record.data);
      }
      return true;
    }

    stats.framesUnreadable++;
    return false;
  }

  /** Assembles and verifies. Safe to call more than once. */
  async function finish() {
    const summary = {
      status: DECODE_STATUS.FAILED,
      reason: null,
      meta: null,
      bytes: null,
      filename: null,
      hashMatch: false,
      bytesRecovered: 0,
      bytesMissing: 0,
      missingRanges: [],
      profile: lockedProfile?.key ?? null,
      stats: {
        ...stats,
        meanConfidence:
          stats.confidenceSamples > 0 ? stats.confidenceSum / stats.confidenceSamples : 0,
      },
    };

    if (stats.framesDecoded === 0) {
      summary.reason = DECODE_FAILURE.NO_STREAM;
      return summary;
    }
    if (!meta) {
      summary.reason = DECODE_FAILURE.NO_METADATA;
      return summary;
    }

    summary.meta = meta;
    summary.filename = sanitiseFilename(meta.name);

    const out = new Uint8Array(meta.size);
    const covered = new Uint8Array(meta.size); // 1 byte per file byte; simple and fast enough

    for (const [offset, data] of chunks) {
      if (offset >= meta.size) continue; // stale or hostile offset
      const end = Math.min(offset + data.length, meta.size);
      out.set(data.subarray(0, end - offset), offset);
      covered.fill(1, offset, end);
    }

    let recovered = 0;
    const missingRanges = [];
    let runStart = -1;
    for (let i = 0; i < meta.size; i++) {
      if (covered[i]) {
        recovered++;
        if (runStart >= 0) {
          missingRanges.push([runStart, i - 1]);
          runStart = -1;
        }
      } else if (runStart < 0) {
        runStart = i;
      }
    }
    if (runStart >= 0) missingRanges.push([runStart, meta.size - 1]);

    summary.bytesRecovered = recovered;
    summary.bytesMissing = meta.size - recovered;
    // Cap the reported ranges: a badly damaged video can produce thousands,
    // and the UI only needs enough to describe the shape of the damage.
    summary.missingRanges = missingRanges.slice(0, 64);

    // A zero-length original is fully recovered by definition; only a non-empty
    // file with nothing recovered counts as a payload failure.
    if (recovered === 0 && meta.size > 0) {
      summary.reason = DECODE_FAILURE.NO_PAYLOAD;
      return summary;
    }

    summary.bytes = out;
    summary.hashMatch = summary.bytesMissing === 0 && (await sha256Hex(out)) === meta.sha256;
    summary.status = summary.hashMatch
      ? DECODE_STATUS.VERIFIED
      : DECODE_STATUS.RECOVERED_WITH_ERRORS;
    return summary;
  }

  return {
    pushFrame,
    finish,
    get profile() {
      return lockedProfile;
    },
    get layout() {
      return layout;
    },
    get metadata() {
      return meta;
    },
    get stats() {
      return stats;
    },
  };
}

/** Convenience wrapper for tests and small in-memory decodes. */
export async function decodeFrames(frames, options) {
  const decoder = createDecoder(options);
  for (const frame of frames) decoder.pushFrame(frame);
  return decoder.finish();
}
