// Presentation-only formatting. Kept out of components so the same value is
// never formatted two different ways in two different places.

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** Human byte count. Uses SI units, because that is what file managers show. */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1000) return `${bytes} B`;
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${UNITS[unit]}`;
}

/** mm:ss, or h:mm:ss past an hour. */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  // A small file in a dense mode is a handful of frames, which rounds to
  // "0:00" and reads like a bug rather than a very short video.
  if (seconds > 0 && seconds < 1) return '<1s';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatCount(n) {
  return Number.isFinite(n) ? n.toLocaleString() : '—';
}

export function formatPercent(fraction, digits = 0) {
  if (!Number.isFinite(fraction)) return '—';
  return `${(fraction * 100).toFixed(digits)}%`;
}

/** Truncates a hash for display while keeping both ends recognisable. */
export function shortHash(hex) {
  if (typeof hex !== 'string' || hex.length < 16) return hex ?? '—';
  return `${hex.slice(0, 8)}…${hex.slice(-8)}`;
}

/**
 * Measured browser encode rate, ms per 1920x1080 frame (RESEARCH R-005:
 * 717 frames in 11.5 s). Hardware varies a great deal, so anything derived
 * from this must be presented as approximate.
 */
const ENCODE_MS_PER_FRAME = 16;

/**
 * What encoding this file will actually produce, before committing to it.
 *
 * The forced profile is the most survivable one the codec has, and it is also
 * by far the least dense — 288 payload bytes per frame. A file of any real
 * size therefore becomes a long video and a long wait, and the interface has
 * to say so before someone starts rather than after.
 *
 * @param {import('../core/frames/layout.js').Layout} layout
 * @param {{ passes: number, frameRate: number }} profile
 * @param {number} fileSize
 */
export function projectEncode(layout, profile, fileSize) {
  const dataFrames = Math.max(1, Math.ceil(fileSize / layout.dataBytesPerFrame));
  const headerFrames = Math.ceil(dataFrames / 24) + 1;
  const totalFrames = (dataFrames + headerFrames) * profile.passes;
  return {
    totalFrames,
    videoSeconds: totalFrames / profile.frameRate,
    encodeSeconds: (totalFrames * ENCODE_MS_PER_FRAME) / 1000,
  };
}

/**
 * A rough estimate of how large the output video will be, before encoding.
 *
 * Honest about being an estimate: the real size depends entirely on how the
 * H.264 encoder responds to the frame content, which is not knowable in
 * advance. The UI labels this as approximate and replaces it with the real
 * figure the moment encoding finishes.
 */
export function estimateVideoBytes(plan) {
  if (!plan) return null;
  // Measured, not guessed: an all-intra 1920x1080 frame of macroblock-aligned
  // four-colour cells costs about this much, and barely varies with the
  // bitrate target (RESEARCH R-009). Scaled by frame area so it stays
  // meaningful if a profile ever uses a different resolution.
  const areaRatio = (plan.width * plan.height) / (1920 * 1080);
  const bytesPerFrame = 60_600 * areaRatio;
  return Math.round(bytesPerFrame * plan.totalFrames);
}
