// SHA-256 via WebCrypto, which exists in browsers and in Node >= 19 as
// globalThis.crypto.subtle. Kept behind a helper so the protocol layer never
// touches a platform API directly.

/** @param {Uint8Array} bytes @returns {Promise<string>} lowercase hex digest */
export async function sha256Hex(bytes) {
  const view = bytes.buffer instanceof ArrayBuffer
    ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    : bytes;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', view);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
