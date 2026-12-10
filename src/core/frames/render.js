// Codeword bytes -> RGBA pixels.
//
// Output is a plain {width, height, data: Uint8ClampedArray} so this module
// runs identically in a browser worker, on an OffscreenCanvas, and in Node
// under test. It deliberately does not know what a canvas is.

import { BitReader } from '../util/bits.js';
import { getPalette } from './palette.js';
import { BORDER_CELLS } from './layout.js';

/** @typedef {{ width: number, height: number, data: Uint8ClampedArray }} RGBAFrame */

function fillRect(data, width, x, y, w, h, r, g, b) {
  for (let py = y; py < y + h; py++) {
    let i = (py * width + x) * 4;
    for (let px = 0; px < w; px++) {
      data[i++] = r;
      data[i++] = g;
      data[i++] = b;
      data[i++] = 255;
    }
  }
}

/**
 * Renders one frame's codeword stream into pixels.
 *
 * @param {import('./layout.js').Layout} layout
 * @param {Uint8Array} codewords exactly layout.rsBlockCount * 255 bytes
 * @param {RGBAFrame} [reuse] frame buffer to draw into, to avoid reallocating
 *   one per frame; a long encode otherwise churns tens of megabytes per second
 * @returns {RGBAFrame}
 */
export function renderFrame(layout, codewords, reuse) {
  const { width, height, cellSize, gridCols, gridRows, originX, originY } = layout;
  const frame =
    reuse && reuse.width === width && reuse.height === height
      ? reuse
      : { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const { data } = frame;

  // Quiet zone: the decoder uses this as its black reference, so it must be
  // genuinely black and must surround the ring on all sides.
  fillRect(data, width, 0, 0, width, height, 0, 0, 0);

  // Registration ring: a solid white rectangle of known thickness. The decoder
  // finds its bounding box to recover scale and offset after any rescaling.
  const { ringX, ringY, ringW, ringH } = layout;
  fillRect(data, width, ringX, ringY, ringW, cellSize, 255, 255, 255);
  fillRect(data, width, ringX, ringY + ringH - cellSize, ringW, cellSize, 255, 255, 255);
  fillRect(data, width, ringX, ringY, cellSize, ringH, 255, 255, 255);
  fillRect(data, width, ringX + ringW - cellSize, ringY, cellSize, ringH, 255, 255, 255);

  // Separator: one black cell between ring and payload, so a bright payload
  // cell touching the ring cannot bleed into it and distort the detected box.
  const sepX = ringX + cellSize;
  const sepY = ringY + cellSize;
  const sepW = ringW - cellSize * 2;
  const sepH = ringH - cellSize * 2;
  fillRect(data, width, sepX, sepY, sepW, sepH, 0, 0, 0);

  // Payload grid.
  const palette = getPalette(layout.palette);
  const reader = new BitReader(codewords);
  const { bitsPerSymbol } = layout;

  for (let row = 0; row < gridRows; row++) {
    const y = originY + row * cellSize;
    for (let col = 0; col < gridCols; col++) {
      const [r, g, b] = palette.colors[reader.read(bitsPerSymbol)];
      fillRect(data, width, originX + col * cellSize, y, cellSize, cellSize, r, g, b);
    }
  }

  return frame;
}

export { BORDER_CELLS };
