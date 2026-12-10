// An .mp4 file -> RGBA frames, using mp4box.js to demux and WebCodecs to
// decode. Browser-only.
//
// Frames are handed to a callback one at a time and released immediately. A
// resilient-mode video runs to tens of thousands of frames; buffering them
// would exhaust memory long before decoding finished.
//
// Note that this deliberately does not care whether the file is the exact one
// File Alchemy produced. Any MP4 the browser can decode is fed through; the
// core decoder decides whether there is a File Alchemy stream in it.

import { createFile, DataStream, Endianness, MP4BoxBuffer } from 'mp4box';

export class VideoDecodeError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'VideoDecodeError';
    this.code = code;
  }
}

export function isDecodingSupported() {
  return typeof globalThis.VideoDecoder === 'function';
}

/**
 * mp4box needs its buffers tagged with the byte offset they start at. Feeding
 * the whole file in one go is simplest and is fine here: the browser already
 * has the file in memory once the user picked it.
 */
function toMp4BoxBuffer(arrayBuffer) {
  return MP4BoxBuffer.fromArrayBuffer(arrayBuffer, 0);
}

/** Builds the `description` VideoDecoder needs, from the sample entry's avcC/hvcC/vpcC box. */
function codecDescription(file, track) {
  const entry = file.getTrackById(track.id).mdia.minf.stbl.stsd.entries[0];
  const box = entry.avcC ?? entry.hvcC ?? entry.vpcC ?? entry.av1C;
  if (!box) return undefined; // VP8/VP9 in some muxes need no description

  const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
  box.write(stream);
  // The first 8 bytes are the box header, which the decoder does not want.
  return new Uint8Array(stream.buffer, 8);
}

/**
 * Demuxes and decodes an MP4, invoking `onFrame` for each decoded frame.
 *
 * @param {ArrayBuffer} arrayBuffer the video file
 * @param {object} options
 * @param {(frame: {width:number,height:number,data:Uint8ClampedArray}, index:number, total:number) => void} options.onFrame
 * @param {(p: {stage:string, frame:number, total:number}) => void} [options.onProgress]
 * @param {AbortSignal} [options.signal]
 */
export async function decodeMp4Frames(arrayBuffer, { onFrame, onProgress, signal }) {
  if (!isDecodingSupported()) {
    throw new VideoDecodeError(
      'UNSUPPORTED_BROWSER',
      'This browser cannot decode video frames. File Alchemy needs WebCodecs, available in recent Chrome, Edge and Opera.',
    );
  }

  const file = createFile();

  /** @type {{width:number,height:number} | null} */
  let dimensions = null;
  let totalSamples = 0;
  let decodedCount = 0;
  let canvas = null;
  let ctx = null;

  // Samples are collected during appendBuffer, not after it. mp4box fires
  // onReady synchronously while parsing, and only extracts samples for tracks
  // whose extraction was armed at that moment - so setExtractionOptions and
  // start() must happen inside onReady. Arming them after awaiting onReady
  // means appendBuffer has already finished and no sample is ever emitted.
  const collected = [];
  file.onSamples = (_id, _user, batch) => {
    collected.push(...batch);
  };

  const ready = new Promise((resolve, reject) => {
    file.onReady = (info) => {
      const track = info.videoTracks?.[0];
      if (!track) {
        reject(
          new VideoDecodeError(
            'NO_VIDEO_TRACK',
            'That file does not contain a video track this browser can read.',
          ),
        );
        return;
      }
      dimensions = { width: track.video.width, height: track.video.height };
      totalSamples = track.nb_samples;
      // Batch size must be finite and modest: mp4box only emits a batch once
      // it has that many samples queued.
      file.setExtractionOptions(track.id, null, { nbSamples: 100 });
      file.start();
      resolve(track);
    };
    file.onError = (err) =>
      reject(new VideoDecodeError('DEMUX_FAILED', 'The video file could not be read.', err));
  });

  // Note the ordering: the buffer is appended (which fires onReady), then
  // extraction is configured, and only then is the file flushed. Flushing
  // before extraction is set up means the final partial batch of samples is
  // never emitted, and the decode silently yields nothing.
  file.appendBuffer(toMp4BoxBuffer(arrayBuffer));
  file.flush(); // emits the trailing partial batch of samples

  const track = await ready;

  // A VideoFrame is a GPU-side handle; converting to RGBA needs a canvas.
  // One canvas is reused for every frame.
  canvas = new OffscreenCanvas(dimensions.width, dimensions.height);
  ctx = canvas.getContext('2d', { willReadFrequently: true });

  let decoderError = null;
  const decoder = new globalThis.VideoDecoder({
    output: (videoFrame) => {
      try {
        if (videoFrame.displayWidth !== canvas.width || videoFrame.displayHeight !== canvas.height) {
          canvas.width = videoFrame.displayWidth;
          canvas.height = videoFrame.displayHeight;
        }
        ctx.drawImage(videoFrame, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        onFrame(
          { width: imageData.width, height: imageData.height, data: imageData.data },
          decodedCount,
          totalSamples,
        );
        decodedCount++;
        onProgress?.({ stage: 'reading-frames', frame: decodedCount, total: totalSamples });
      } catch (err) {
        decoderError = err;
      } finally {
        videoFrame.close();
      }
    },
    error: (err) => {
      decoderError = err;
    },
  });

  decoder.configure({
    codec: track.codec,
    codedWidth: dimensions.width,
    codedHeight: dimensions.height,
    description: codecDescription(file, track),
    // Frames are all-intra and independent; there is nothing to gain from
    // holding a reorder buffer, and this keeps memory flat.
    optimizeForLatency: true,
  });

  // Yield once so any deferred delivery lands before the count is checked.
  await new Promise((resolve) => setTimeout(resolve, 0));

  if (collected.length === 0) {
    const err = new VideoDecodeError('NO_SAMPLES', 'The video contains no readable frames.');
    err.diagnostics = { trackId: track.id, nbSamples: track.nb_samples, codec: track.codec };
    throw err;
  }
  const samples = collected;

  try {
    for (const sample of samples) {
      if (signal?.aborted) throw new VideoDecodeError('CANCELLED', 'Decoding was cancelled.');
      if (decoderError) throw decoderError;

      while (decoder.decodeQueueSize > 8) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (decoderError) throw decoderError;
      }

      decoder.decode(
        new globalThis.EncodedVideoChunk({
          type: sample.is_sync ? 'key' : 'delta',
          timestamp: (1e6 * sample.cts) / sample.timescale,
          duration: (1e6 * sample.duration) / sample.timescale,
          data: sample.data,
        }),
      );
    }
    await decoder.flush();
    if (decoderError) throw decoderError;
  } catch (err) {
    try {
      decoder.close();
    } catch {
      // Already closed.
    }
    if (err instanceof VideoDecodeError) throw err;
    throw new VideoDecodeError('DECODER_FAILED', 'The video could not be decoded.', err);
  }

  decoder.close();
  return { frameCount: decodedCount, width: dimensions.width, height: dimensions.height };
}
