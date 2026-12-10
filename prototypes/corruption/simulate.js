// Controlled corruption of RGBA frames, standing in for what a real video
// pipeline does to them.
//
// These are approximations, not a codec. They exist so robustness claims can
// be measured and falsified cheaply, long before anyone uploads anything to a
// real platform. Where a transform is a simplification of the real thing, the
// comment says so - the numbers these produce are a lower bound on effort, not
// a guarantee about YouTube.

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

export function cloneFrame(frame) {
  return {
    width: frame.width,
    height: frame.height,
    data: Uint8ClampedArray.from(frame.data),
  };
}

/** Deterministic PRNG so every reported result is reproducible. */
export function makeRandom(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x100000000;
  };
}

/** Additive per-channel Gaussian-ish noise. `sigma` is in 0-255 units. */
export function addNoise(frame, sigma, rand = makeRandom(7)) {
  const out = cloneFrame(frame);
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      // Sum of three uniforms approximates a normal well enough here.
      const n = (rand() + rand() + rand() - 1.5) * 2 * sigma;
      out.data[i + c] = clamp(out.data[i + c] + n);
    }
  }
  return out;
}

/** out = in * gain + bias. Models exposure/levels changes on re-encode. */
export function adjustLevels(frame, gain, bias) {
  const out = cloneFrame(frame);
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) out.data[i + c] = clamp(out.data[i + c] * gain + bias);
  }
  return out;
}

/** Per-channel multiplicative colour cast, e.g. a warm or cool grade. */
export function colorShift(frame, [gr, gg, gb]) {
  const out = cloneFrame(frame);
  const g = [gr, gg, gb];
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) out.data[i + c] = clamp(out.data[i + c] * g[c]);
  }
  return out;
}

/** Separable box blur, `radius` pixels. Stands in for softening and ringing. */
export function blur(frame, radius) {
  if (radius < 1) return cloneFrame(frame);
  const { width, height } = frame;
  const src = Uint8ClampedArray.from(frame.data);
  const tmp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);
  const span = radius * 2 + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          const xx = Math.min(width - 1, Math.max(0, x + k));
          sum += src[(y * width + xx) * 4 + c];
        }
        tmp[(y * width + x) * 4 + c] = sum / span;
      }
      tmp[(y * width + x) * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          const yy = Math.min(height - 1, Math.max(0, y + k));
          sum += tmp[(yy * width + x) * 4 + c];
        }
        out[(y * width + x) * 4 + c] = sum / span;
      }
      out[(y * width + x) * 4 + 3] = 255;
    }
  }
  return { width, height, data: out };
}

/** Bilinear resample to an arbitrary size. */
export function resize(frame, newWidth, newHeight) {
  const { width, height, data } = frame;
  const out = new Uint8ClampedArray(newWidth * newHeight * 4);
  const sx = width / newWidth;
  const sy = height / newHeight;

  for (let y = 0; y < newHeight; y++) {
    const fy = Math.min(height - 1, (y + 0.5) * sy - 0.5);
    const y0 = Math.max(0, Math.floor(fy));
    const y1 = Math.min(height - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < newWidth; x++) {
      const fx = Math.min(width - 1, (x + 0.5) * sx - 0.5);
      const x0 = Math.max(0, Math.floor(fx));
      const x1 = Math.min(width - 1, x0 + 1);
      const wx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = data[(y0 * width + x0) * 4 + c] * (1 - wx) + data[(y0 * width + x1) * 4 + c] * wx;
        const b = data[(y1 * width + x0) * 4 + c] * (1 - wx) + data[(y1 * width + x1) * 4 + c] * wx;
        out[(y * newWidth + x) * 4 + c] = a * (1 - wy) + b * wy;
      }
      out[(y * newWidth + x) * 4 + 3] = 255;
    }
  }
  return { width: newWidth, height: newHeight, data: out };
}

/** Downscale then upscale back, the classic "platform re-encode" damage. */
export function scaleRoundTrip(frame, factor) {
  const small = resize(
    frame,
    Math.max(16, Math.round(frame.width * factor)),
    Math.max(16, Math.round(frame.height * factor)),
  );
  return resize(small, frame.width, frame.height);
}

// --- YCbCr helpers, Rec. 601 full range -----------------------------------

const toY = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const toCb = (r, g, b) => 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
const toCr = (r, g, b) => 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

/**
 * 4:2:0 chroma subsampling: chroma averaged over each 2x2 block, luma kept.
 * This is not optional in real delivery - every mainstream H.264/HEVC/AV1
 * profile a browser or platform will produce does it - so it is the single
 * most important transform in this file.
 */
export function chromaSubsample420(frame) {
  const { width, height, data } = frame;
  const Y = new Float32Array(width * height);
  const Cb = new Float32Array(width * height);
  const Cr = new Float32Array(width * height);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    Y[p] = toY(r, g, b);
    Cb[p] = toCb(r, g, b);
    Cr[p] = toCr(r, g, b);
  }

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      let sb = 0;
      let sr = 0;
      let n = 0;
      for (let dy = 0; dy < 2 && y + dy < height; dy++) {
        for (let dx = 0; dx < 2 && x + dx < width; dx++) {
          const p = (y + dy) * width + (x + dx);
          sb += Cb[p];
          sr += Cr[p];
          n++;
        }
      }
      const mb = sb / n;
      const mr = sr / n;
      for (let dy = 0; dy < 2 && y + dy < height; dy++) {
        for (let dx = 0; dx < 2 && x + dx < width; dx++) {
          const p = (y + dy) * width + (x + dx);
          Cb[p] = mb;
          Cr[p] = mr;
        }
      }
    }
  }

  const out = new Uint8ClampedArray(data.length);
  for (let p = 0, i = 0; p < Y.length; p++, i += 4) {
    const y = Y[p];
    const cb = Cb[p] - 128;
    const cr = Cr[p] - 128;
    out[i] = clamp(y + 1.402 * cr);
    out[i + 1] = clamp(y - 0.344136 * cb - 0.714136 * cr);
    out[i + 2] = clamp(y + 1.772 * cb);
    out[i + 3] = 255;
  }
  return { width, height, data: out };
}

/**
 * Coarse quantisation on 8x8 blocks: each block's channel values are pushed
 * toward the block mean by `strength`, then quantised to `step`. A crude but
 * directionally correct stand-in for DCT quantisation at a low bitrate.
 */
export function blockQuantise(frame, step, strength = 0.5) {
  const out = cloneFrame(frame);
  const { width, height, data } = out;
  for (let by = 0; by < height; by += 8) {
    for (let bx = 0; bx < width; bx += 8) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let n = 0;
        for (let y = by; y < Math.min(by + 8, height); y++) {
          for (let x = bx; x < Math.min(bx + 8, width); x++) {
            sum += data[(y * width + x) * 4 + c];
            n++;
          }
        }
        const mean = sum / n;
        for (let y = by; y < Math.min(by + 8, height); y++) {
          for (let x = bx; x < Math.min(bx + 8, width); x++) {
            const i = (y * width + x) * 4 + c;
            const pulled = data[i] * (1 - strength) + mean * strength;
            data[i] = clamp(Math.round(pulled / step) * step);
          }
        }
      }
    }
  }
  return out;
}

/** Destroys a rectangular region, as a lost slice or macroblock would. */
export function corruptBlock(frame, x, y, w, h, rand = makeRandom(3)) {
  const out = cloneFrame(frame);
  for (let py = y; py < Math.min(y + h, out.height); py++) {
    for (let px = x; px < Math.min(x + w, out.width); px++) {
      const i = (py * out.width + px) * 4;
      out.data[i] = rand() * 255;
      out.data[i + 1] = rand() * 255;
      out.data[i + 2] = rand() * 255;
    }
  }
  return out;
}

// --- frame-sequence level transforms --------------------------------------

/** Drops a fraction of frames at random. */
export function dropFrames(frames, fraction, rand = makeRandom(11)) {
  return frames.filter(() => rand() >= fraction);
}

/** Drops one contiguous run, as a trimmed clip or a lost GOP would. */
export function dropRun(frames, startFraction, lengthFraction) {
  const start = Math.floor(frames.length * startFraction);
  const count = Math.max(1, Math.floor(frames.length * lengthFraction));
  return [...frames.slice(0, start), ...frames.slice(start + count)];
}

/** Duplicates frames, as frame-rate conversion to a higher rate does. */
export function duplicateFrames(frames, fraction, rand = makeRandom(13)) {
  const out = [];
  for (const f of frames) {
    out.push(f);
    if (rand() < fraction) out.push(f);
  }
  return out;
}

/** Shuffles frames, the worst case for any order-dependent design. */
export function shuffleFrames(frames, rand = makeRandom(17)) {
  const out = [...frames];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The composite "uploaded to a platform" pipeline, applied per frame.
 * Order matters and mirrors a real encode: colour grade, scale, chroma
 * subsample, block quantise, then sensor-ish noise.
 */
export function platformReencode(frame, opts = {}) {
  const {
    scale = 0.75,
    quantStep = 24,
    quantStrength = 0.45,
    noiseSigma = 4,
    gain = 1.0,
    bias = 0,
    rand = makeRandom(23),
  } = opts;

  let f = frame;
  if (gain !== 1 || bias !== 0) f = adjustLevels(f, gain, bias);
  if (scale !== 1) f = scaleRoundTrip(f, scale);
  f = chromaSubsample420(f);
  f = blockQuantise(f, quantStep, quantStrength);
  if (noiseSigma > 0) f = addNoise(f, noiseSigma, rand);
  return f;
}

/**
 * Converts to greyscale, discarding chroma entirely.
 *
 * Worst case for any palette that leans on colour to separate its symbols: a
 * greyscale conversion somewhere in the pipeline collapses hue differences to
 * nothing, and only luma separation survives.
 */
export function toGreyscale(frame) {
  const out = cloneFrame(frame);
  for (let i = 0; i < out.data.length; i += 4) {
    const y = clamp(toY(out.data[i], out.data[i + 1], out.data[i + 2]));
    out.data[i] = y;
    out.data[i + 1] = y;
    out.data[i + 2] = y;
  }
  return out;
}

/** Per-channel gamma. Models a colour-management mismatch between tools. */
export function gamma(frame, g) {
  const out = cloneFrame(frame);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = clamp(255 * (v / 255) ** g);
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = lut[out.data[i]];
    out.data[i + 1] = lut[out.data[i + 1]];
    out.data[i + 2] = lut[out.data[i + 2]];
  }
  return out;
}

/**
 * Squeezes full-range 0-255 into video "limited range" 16-235 and back.
 * A genuinely common pipeline mismatch, and one that compresses every
 * palette's decision margins by about 14%.
 */
export function limitedRange(frame) {
  const out = cloneFrame(frame);
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) out.data[i + c] = clamp(16 + (out.data[i + c] * 219) / 255);
  }
  return out;
}
