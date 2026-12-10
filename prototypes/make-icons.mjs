// Generates the raster app icons from the same geometry as public/favicon.svg.
//
// Kept as a script rather than committed binaries with no provenance: if the
// mark changes, re-run `node prototypes/make-icons.mjs` and the PNG and ICO
// follow. Written by hand because pulling in an image library to draw six
// rectangles would be a poor trade.
//
// The raster version deliberately drops the document outline that the SVG has.
// At 16px a 1.8px stroke is mud; the four-cell grid alone stays legible, and it
// is the more distinctive half of the mark anyway.

import fs from 'node:fs';
import zlib from 'node:zlib';

const SS = 4; // supersampling factor, for antialiased corners

const COLOURS = {
  tileTop: [30, 41, 59],
  tileBottom: [11, 11, 13],
  blue: [37, 99, 235],
  white: [248, 250, 252],
  red: [239, 68, 68],
  slate: [71, 85, 105],
};

/** Draws the mark at `size` px into an RGBA buffer, supersampled then averaged. */
function draw(size) {
  const S = size * SS;
  const buf = new Uint8ClampedArray(S * S * 4);

  const radius = S * (7 / 32);
  const inRounded = (x, y) => {
    const r = radius;
    const cx = Math.min(Math.max(x, r), S - r);
    const cy = Math.min(Math.max(y, r), S - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };

  // Cell grid geometry, in 32-unit space scaled up.
  const u = S / 32;
  const cells = [
    { x: 15.5, y: 15.5, c: COLOURS.blue },
    { x: 22.5, y: 15.5, c: COLOURS.white },
    { x: 15.5, y: 22.5, c: COLOURS.red },
    { x: 22.5, y: 22.5, c: COLOURS.slate },
  ];
  const cellSize = 6 * u;
  const cellRadius = 1.2 * u;

  const inCell = (x, y, cell) => {
    const x0 = cell.x * u;
    const y0 = cell.y * u;
    const r = cellRadius;
    if (x < x0 || y < y0 || x > x0 + cellSize || y > y0 + cellSize) return false;
    const cx = Math.min(Math.max(x, x0 + r), x0 + cellSize - r);
    const cy = Math.min(Math.max(y, y0 + r), y0 + cellSize - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      if (!inRounded(x + 0.5, y + 0.5)) {
        buf[i + 3] = 0;
        continue;
      }
      // Vertical gradient for the tile.
      const t = y / S;
      let rgb = [
        COLOURS.tileTop[0] + (COLOURS.tileBottom[0] - COLOURS.tileTop[0]) * t,
        COLOURS.tileTop[1] + (COLOURS.tileBottom[1] - COLOURS.tileTop[1]) * t,
        COLOURS.tileTop[2] + (COLOURS.tileBottom[2] - COLOURS.tileTop[2]) * t,
      ];
      for (const cell of cells) {
        if (inCell(x + 0.5, y + 0.5, cell)) {
          rgb = cell.c;
          break;
        }
      }
      buf[i] = rgb[0];
      buf[i + 1] = rgb[1];
      buf[i + 2] = rgb[2];
      buf[i + 3] = 255;
    }
  }

  // Downsample by averaging each SS x SS block.
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * S + (x * SS + dx)) * 4;
          const alpha = buf[i + 3] / 255;
          r += buf[i] * alpha;
          g += buf[i + 1] * alpha;
          b += buf[i + 2] * alpha;
          a += buf[i + 3];
        }
      }
      const n = SS * SS;
      const aAvg = a / n;
      const cover = aAvg / 255 || 1;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / n / cover);
      out[o + 1] = Math.round(g / n / cover);
      out[o + 2] = Math.round(b / n / cover);
      out[o + 3] = Math.round(aAvg);
    }
  }
  return out;
}

// --- PNG encoding --------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function png(size, rgba) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }

  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** ICO wrapping PNG payloads — supported since Vista, and far smaller than BMP. */
function ico(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dir = [];
  for (const { size, data } of entries) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32BE(0, 8);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    dir.push(e);
    offset += data.length;
  }
  return Buffer.concat([header, ...dir, ...entries.map((e) => e.data)]);
}

const sizes = [16, 32, 48];
const icoEntries = sizes.map((size) => ({ size, data: png(size, draw(size)) }));
fs.writeFileSync('public/favicon.ico', ico(icoEntries));
fs.writeFileSync('public/apple-touch-icon.png', png(180, draw(180)));
fs.writeFileSync('public/icon-192.png', png(192, draw(192)));
fs.writeFileSync('public/icon-512.png', png(512, draw(512)));

console.log('wrote favicon.ico (16/32/48), apple-touch-icon.png, icon-192.png, icon-512.png');
