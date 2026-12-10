/* eslint-disable no-restricted-globals */
// All codec work happens here, off the UI thread.
//
// Encoding a gigabyte-scale file is minutes of solid CPU. On the main thread
// that is a frozen tab: no progress bar, no cancel button, no scrolling. The
// worker boundary is not an optimisation, it is what makes the progress and
// cancellation described in UX.md possible at all.
//
// Messages in:  { id, type: 'encode' | 'decode', ... }
// Messages out: { id, type: 'progress' | 'result' | 'error', ... }

import { planEncode } from '../core/encoder.js';
import { createDecoder, DECODE_STATUS } from '../core/decoder.js';
import { encodeToMp4 } from '../video/mp4Encoder.js';
import { decodeMp4Frames } from '../video/mp4Decoder.js';

/** Cancellation controllers, keyed by job id. */
const jobs = new Map();

const post = (msg, transfer) => self.postMessage(msg, transfer ?? []);

/** Errors reaching the UI must be actionable, never a raw stack trace. */
function toUserError(err) {
  const code = err?.code ?? 'UNEXPECTED';
  const known = {
    UNSUPPORTED_BROWSER: 'This browser cannot process video. Try recent Chrome, Edge or Opera.',
    NO_CODEC: 'No usable video encoder was found in this browser.',
    CANCELLED: 'Cancelled.',
    METADATA_TOO_LARGE: 'That file name is too long to encode. Try a shorter name.',
    NO_VIDEO_TRACK: 'That file has no video track File Alchemy can read.',
    DEMUX_FAILED: 'That video file could not be opened. It may be incomplete or corrupt.',
    NO_SAMPLES: 'That video contains no frames.',
    DECODER_FAILED: 'The video could not be decoded. It may use an unsupported codec.',
    ENCODER_FAILED: 'The video encoder failed part-way through.',
  };
  return {
    code,
    message: known[code] ?? err?.message ?? 'Something went wrong.',
    // Kept for the diagnostics panel; never rendered as primary UI copy.
    detail: [err?.diagnostics ? JSON.stringify(err.diagnostics) : null, err?.stack ?? String(err)]
      .filter(Boolean)
      .join('\n'),
  };
}

async function handleEncode(id, { buffer, name, mime, profileKey }) {
  const controller = new AbortController();
  jobs.set(id, controller);
  const bytes = new Uint8Array(buffer);

  post({ id, type: 'progress', stage: 'reading-file', frame: 0, total: 1 });

  const plan = await planEncode(bytes, { name, mime, profileKey });
  post({
    id,
    type: 'progress',
    stage: 'planning',
    frame: 0,
    total: plan.totalFrames,
    plan: {
      totalFrames: plan.totalFrames,
      durationSeconds: plan.durationSeconds,
      bytesPerFrame: plan.bytesPerFrame,
      profile: plan.profile.key,
      sha256: plan.meta.sha256,
      width: plan.layout.width,
      height: plan.layout.height,
    },
  });

  const { blob, frameCount, codec } = await encodeToMp4(plan, bytes, {
    signal: controller.signal,
    onProgress: (p) => post({ id, type: 'progress', ...p }),
  });

  post({ id, type: 'progress', stage: 'finalising', frame: frameCount, total: frameCount });
  post({
    id,
    type: 'result',
    result: {
      kind: 'encode',
      blob,
      frameCount,
      codec,
      videoBytes: blob.size,
      sourceBytes: bytes.length,
      durationSeconds: plan.durationSeconds,
      profile: plan.profile.key,
      sha256: plan.meta.sha256,
      suggestedName: `${name.replace(/\.[^.]+$/, '') || 'file'}.alchemy.mp4`,
    },
  });
  jobs.delete(id);
}

async function handleDecode(id, { buffer }) {
  const controller = new AbortController();
  jobs.set(id, controller);

  post({ id, type: 'progress', stage: 'reading-video', frame: 0, total: 1 });

  const decoder = createDecoder();
  let lastReported = 0;

  await decodeMp4Frames(buffer, {
    signal: controller.signal,
    onFrame: (frame, index, total) => {
      decoder.pushFrame(frame);
      // Throttle progress posts; one per frame floods the message channel and
      // costs more than the decoding does.
      if (index - lastReported >= 8 || index === total - 1) {
        lastReported = index;
        post({
          id,
          type: 'progress',
          stage: 'recovering-data',
          frame: index + 1,
          total,
          decoded: decoder.stats.framesDecoded,
        });
      }
    },
  });

  post({ id, type: 'progress', stage: 'verifying', frame: 1, total: 1 });
  const summary = await decoder.finish();

  const blob =
    summary.bytes && summary.status !== DECODE_STATUS.FAILED
      ? new Blob([summary.bytes], { type: summary.meta?.mime || 'application/octet-stream' })
      : null;

  post({
    id,
    type: 'result',
    result: {
      kind: 'decode',
      status: summary.status,
      reason: summary.reason,
      blob,
      filename: summary.filename,
      meta: summary.meta,
      hashMatch: summary.hashMatch,
      bytesRecovered: summary.bytesRecovered,
      bytesMissing: summary.bytesMissing,
      missingRanges: summary.missingRanges,
      profile: summary.profile,
      stats: summary.stats,
    },
  });
  jobs.delete(id);
}

self.onmessage = async (event) => {
  const { id, type } = event.data;

  if (type === 'cancel') {
    jobs.get(id)?.abort();
    jobs.delete(id);
    return;
  }

  try {
    if (type === 'encode') await handleEncode(id, event.data);
    else if (type === 'decode') await handleDecode(id, event.data);
    else throw new Error(`Unknown job type: ${type}`);
  } catch (err) {
    jobs.delete(id);
    post({ id, type: 'error', error: toUserError(err) });
  }
};
