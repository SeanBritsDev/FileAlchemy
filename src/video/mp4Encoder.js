// RGBA frames -> an .mp4 Blob, using WebCodecs for the codec and mp4-muxer for
// the container. Browser-only; nothing in src/core depends on this file.
//
// Two settings here matter more than anything else for recoverability:
//
// 1. EVERY frame is a keyframe (all-intra). Inter-frame prediction is the
//    enemy of this project: a predicted frame's content depends on frames
//    before it, so one damaged or dropped frame corrupts a run of successors.
//    All-intra makes every frame independently decodable, which is exactly the
//    property the decoder's out-of-order, gap-tolerant design assumes. It costs
//    a great deal of file size, and it is worth every byte.
//
// 2. Quantiser-mode encoding at the lowest QP the browser will accept, rather
//    than a target bitrate. A bitrate target lets the encoder decide to spend
//    fewer bits on our frames; a low QP tells it not to.

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { encodeFrames } from '../core/encoder.js';

/** Chrome will not queue unbounded work; keep the encoder fed but not flooded. */
const MAX_QUEUE_DEPTH = 8;

export class VideoEncodeError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'VideoEncodeError';
    this.code = code;
  }
}

/** True when this browser can encode at all. Checked before any UI is offered. */
export function isEncodingSupported() {
  return typeof globalThis.VideoEncoder === 'function' && typeof globalThis.VideoFrame === 'function';
}

/**
 * Picks a codec configuration the browser actually supports, most preferred
 * first. Never assume `avc1.640028` is available — it is not on every platform.
 */
async function selectConfig(width, height, frameRate, bitrate) {
  const candidates = [
    { codec: 'avc1.640028', muxer: 'avc' }, // H.264 High 4.0
    { codec: 'avc1.4d0028', muxer: 'avc' }, // H.264 Main 4.0
    { codec: 'avc1.42E028', muxer: 'avc' }, // H.264 Baseline 4.0
    { codec: 'vp09.00.10.08', muxer: 'vp9' },
  ];

  for (const candidate of candidates) {
    const base = {
      codec: candidate.codec,
      width,
      height,
      framerate: frameRate,
      latencyMode: 'quality',
    };

    // Quantiser mode is preferred where it exists, because it targets quality
    // directly. It is NOT widely available — Chrome on Windows rejects it — so
    // the bitrate path is the one that usually runs, and its target is the
    // effective size control. Both are tuned per profile.
    for (const tuning of [
      { bitrateMode: 'quantizer' },
      { bitrate, bitrateMode: 'variable' },
    ]) {
      const config = { ...base, ...tuning };
      try {
        const support = await globalThis.VideoEncoder.isConfigSupported(config);
        if (support?.supported) {
          return { config: support.config ?? config, muxerCodec: candidate.muxer, tuning };
        }
      } catch {
        // isConfigSupported throws on malformed configs on some builds; try the next.
      }
    }
  }
  return null;
}

/**
 * Encodes a planned stream to an MP4 Blob.
 *
 * @param {import('../core/encoder.js').EncodePlan} plan
 * @param {Uint8Array} bytes
 * @param {object} [options]
 * @param {(p: {stage: string, frame: number, total: number}) => void} [options.onProgress]
 * @param {AbortSignal} [options.signal]
 * @param {number} [options.quantizer] H.264 QP override; defaults to the
 *   profile's own `quantizer`. Higher means smaller files and noisier pixels.
 * @returns {Promise<{ blob: Blob, frameCount: number, codec: string, quantizer: number }>}
 */
export async function encodeToMp4(plan, bytes, { onProgress, signal, quantizer, bitrate } = {}) {
  if (!isEncodingSupported()) {
    throw new VideoEncodeError(
      'UNSUPPORTED_BROWSER',
      'This browser cannot encode video. File Alchemy needs WebCodecs, available in recent Chrome, Edge and Opera.',
    );
  }

  const { width, height } = plan.layout;
  const frameRate = plan.profile.frameRate;

  // The quantiser is the single biggest lever on output size, and the frames
  // are not photographs: nothing here needs to *look* good, it only needs to
  // survive being read back as symbols. Large flat cells plus Reed-Solomon
  // parity absorb far more quantisation noise than a visually lossless setting
  // implies. See RESEARCH R-009.
  const qp = quantizer ?? plan.profile.quantizer ?? 0;
  const targetBitrate = bitrate ?? plan.profile.videoBitrate ?? 8_000_000;

  const selected = await selectConfig(width, height, frameRate, targetBitrate);
  if (!selected) {
    throw new VideoEncodeError(
      'NO_CODEC',
      'No supported video encoder configuration was found in this browser.',
    );
  }

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: selected.muxerCodec, width, height, frameRate },
    // Metadata at the front: the resulting file plays without a full download,
    // and platforms are less likely to remux it.
    fastStart: 'in-memory',
  });

  let encoderError = null;
  const encoder = new globalThis.VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err;
    },
  });
  encoder.configure(selected.config);

  const microsPerFrame = Math.round(1e6 / frameRate);
  let encoded = 0;

  try {
    for await (const { frame, index, total } of encodeFrames(plan, bytes, { signal })) {
      if (encoderError) throw encoderError;
      if (signal?.aborted) throw new VideoEncodeError('CANCELLED', 'Encoding was cancelled.');

      // Backpressure: without this a long encode queues every frame at once and
      // the tab runs out of memory long before the video is finished.
      while (encoder.encodeQueueSize > MAX_QUEUE_DEPTH) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (encoderError) throw encoderError;
      }

      const videoFrame = new globalThis.VideoFrame(frame.data, {
        format: 'RGBA',
        codedWidth: frame.width,
        codedHeight: frame.height,
        timestamp: index * microsPerFrame,
        duration: microsPerFrame,
      });

      try {
        // keyFrame on every frame — see the note at the top of this file.
        const encodeOptions = { keyFrame: true };
        if (selected.tuning.bitrateMode === 'quantizer') {
          encodeOptions.avc = { quantizer: qp };
          // VP9's quantiser range is 0-63 rather than H.264's 0-51.
          encodeOptions.vp9 = { quantizer: Math.round((qp / 51) * 63) };
        }
        encoder.encode(videoFrame, encodeOptions);
      } finally {
        videoFrame.close();
      }

      encoded++;
      onProgress?.({ stage: 'encoding-video', frame: index + 1, total });
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
  } catch (err) {
    try {
      encoder.close();
    } catch {
      // Already closed or errored; the original failure is the one to report.
    }
    if (err instanceof VideoEncodeError) throw err;
    throw new VideoEncodeError('ENCODER_FAILED', 'The video encoder failed part-way through.', err);
  }

  encoder.close();
  return {
    blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }),
    frameCount: encoded,
    codec: selected.config.codec,
    quantizer: selected.tuning.bitrateMode === "quantizer" ? qp : null,
    bitrate: selected.tuning.bitrate ?? null,
  };
}
