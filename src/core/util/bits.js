// MSB-first bit packing helpers. Symbol streams are read/written MSB-first so
// that a partially decoded frame degrades predictably from the tail.

export class BitReader {
  /** @param {Uint8Array} bytes */
  constructor(bytes) {
    this.bytes = bytes;
    this.bitPos = 0;
  }

  get bitsRemaining() {
    return this.bytes.length * 8 - this.bitPos;
  }

  /** Reads `n` bits (n <= 24). Missing tail bits read as 0. */
  read(n) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const p = this.bitPos++;
      const byte = this.bytes[p >> 3] ?? 0;
      v = (v << 1) | ((byte >> (7 - (p & 7))) & 1);
    }
    return v;
  }
}

export class BitWriter {
  constructor() {
    this.bytes = [];
    this.cur = 0;
    this.nbits = 0;
  }

  /** Writes the low `n` bits of `v`, MSB-first. */
  write(v, n) {
    for (let i = n - 1; i >= 0; i--) {
      this.cur = (this.cur << 1) | ((v >> i) & 1);
      if (++this.nbits === 8) {
        this.bytes.push(this.cur & 0xff);
        this.cur = 0;
        this.nbits = 0;
      }
    }
  }

  finish() {
    if (this.nbits > 0) {
      this.bytes.push((this.cur << (8 - this.nbits)) & 0xff);
      this.cur = 0;
      this.nbits = 0;
    }
    return Uint8Array.from(this.bytes);
  }
}
