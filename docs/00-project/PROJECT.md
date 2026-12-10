# File Alchemy — Project

## What it is

File Alchemy turns an arbitrary file into a playable video, and turns that
video back into the original file, byte for byte.

```
Original file → binary protocol → error correction → pixel symbols → video frames → .mp4
    .mp4 → frames → symbol sampling → error correction → protocol → verified original file
```

The file is not *described* by the video. The file **is** the video: every byte
lives in the pixels.

## Why it is interesting

A video is one of the few data formats that every platform on the internet will
accept, store, and hand back to you. If arbitrary data can be made to survive
the round trip through a video pipeline, a video becomes a transport for
anything.

The hard part is that "playable video" and "unmodified bytes" are different
things. Platforms transcode, rescale, recompress, drop frames and subsample
chroma. A naive one-bit-per-pixel encoding is destroyed by any of these. The
entire technical substance of this project is in surviving that.

## Scope

**In scope**

- Arbitrary binary files. Not text, not images — bytes. `.exe`, `.iso`,
  `.zip`, unknown extensions, and files with no extension all get the same
  treatment.
- Client-side processing. Files never leave the browser (see
  [PRIVACY](../04-features/FEATURES.md#feat-009--local-only-processing)).
- Two honest operating modes: one optimised for byte-identical delivery, one
  optimised for surviving third-party re-encoding.
- Verifiable reconstruction. Every decode ends in a SHA-256 comparison against
  the digest recorded at encode time.

**Explicitly out of scope**

- Any claim that a File Alchemy video will survive *any* transformation. It
  will not. Limits are measured and documented in
  [RESEARCH.md](../08-research/RESEARCH.md) and
  [KNOWN_ISSUES.md](../09-known-issues/KNOWN_ISSUES.md).
- Steganography. The frames look like what they are: data. Nothing here hides
  anything from anyone.
- Compression. File Alchemy does not shrink files; it inflates them
  substantially. That is the cost of redundancy.

## The one invariant

Everything in this repository exists to protect a single property:

```
decode(encode(file)) === file      // byte for byte, verified by SHA-256
```

A feature that risks this invariant is not a feature. If reconstruction cannot
be verified, the UI must say so and must not present the bytes as a successful
recovery.

## Current state

See [AI_CONTEXT.md](../AI_CONTEXT.md) for live project state — it is the entry
point, and it is the file kept most current.

## Related documents

| Topic | Document |
|---|---|
| Where the project is going | [ROADMAP.md](ROADMAP.md) |
| How the system is put together | [ARCHITECTURE.md](../01-architecture/ARCHITECTURE.md) |
| The wire format | [DATA_FORMAT.md](../01-architecture/DATA_FORMAT.md) |
| Measured robustness | [RESEARCH.md](../08-research/RESEARCH.md) |
| What does not work yet | [KNOWN_ISSUES.md](../09-known-issues/KNOWN_ISSUES.md) |
