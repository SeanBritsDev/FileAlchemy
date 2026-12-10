# File Alchemy

Turn any file into a playable video, and turn that video back into the original
file — verified byte for byte.

```
Original file → binary protocol → error correction → pixel symbols → video frames → .mp4
     .mp4 → frames → symbol sampling → error correction → protocol → verified original file
```

The file is not *described* by the video. The file **is** the video: every byte
lives in the pixels.

Everything runs in the browser. There is no server.

## Quick start

```bash
npm install
```

```bash
npm start
```

Verify the codec (no browser needed, ~30 seconds):

```bash
npm run test:core
```

## What works

Byte-exact round-trips are verified for all four encoding profiles, both in
Node against simulated frames and in a real browser against genuine H.264.

The codec also recovers exactly from simulated chroma subsampling, brightness
and contrast shifts, colour casts, a 50% downscale-and-back, direct decoding at
640×360, blur, noise, a destroyed 300×200 region in every frame, duplicated
frames, and fully shuffled frame order.

Full measured results: [docs/08-research/RESEARCH.md](docs/08-research/RESEARCH.md).

## What does not

Resilience has **not** been validated against a real upload to a real platform.
The corruption simulator is optimistic in exactly the dimension the decoder
depends on, so those results are a lower bound on effort rather than a
guarantee. The app therefore makes no platform claim in either direction.

Other limitations — file-size ceilings, Chromium-only support, no tolerance for
rotation or cropping — are listed in
[docs/09-known-issues/KNOWN_ISSUES.md](docs/09-known-issues/KNOWN_ISSUES.md).

## Encoding

There is no mode to choose. Every encode uses `R-C4RB`: **black, blue, white
and red** — two bits per cell — on 16px cells, 38% Reed-Solomon parity, and the
whole stream emitted three times.

Three measured findings shape the geometry and the palette:

- **Cells must align to the H.264 macroblock grid.** Misaligned edges put hard
  transitions inside 16x16 blocks that intra prediction cannot model, and no
  bitrate or quantiser setting compensates.
- **Chroma costs bytes.** Colour stops the chroma planes being flat, roughly
  tripling per-frame cost — but it halves the frame count, which halves both
  encode time and video length.
- **Symbol ordering matters.** The colours are Gray-coded by brightness so the
  most likely misread costs one bit rather than two.

See [RESEARCH R-009](docs/08-research/RESEARCH.md).

| Original | Frames | Video length | Approx. video size | Approx. encode |
|---|---|---|---|---|
| 100 KB | ~345 | ~12 s | ~21 MB | ~6 s |
| 1 MB | ~3,400 | ~1.9 min | ~205 MB | ~1 min |
| 5 MB | ~17,000 | ~9.4 min | ~1.0 GB | ~5 min |

File Alchemy does not compress — it inflates, deliberately, in exchange for
recoverability.

**One known limitation:** the video must keep its colour. It survives 4:2:0
chroma subsampling, heavy quantisation, gamma shifts and a 50% downscale, but
an actual greyscale conversion collapses blue and red. A black-and-white
profile with no such weakness (`R-MB16`, 46% smaller but twice the frames)
remains in the codebase.

The other profiles remain because the decoder brute-forces all of them to
identify a video; they are simply never used for encoding.

## How it holds together

- **Reed-Solomon over GF(256)**, interleaved across each frame, with erasure
  hints from the pixel sampler.
- **Three independent integrity layers**: RS repairs damage, CRC-32 detects what
  it could not repair, SHA-256 verifies the final file.
- **Every record carries its own byte offset**, so frame reordering is
  irrelevant and dropped frames leave named gaps rather than silent corruption.
- **A registration ring in every frame** is measured, not assumed, so a 1080p
  encode still decodes after a downscale.
- **All-intra video**, so every frame is independently decodable.

Detail: [docs/01-architecture/](docs/01-architecture/).

## Project documentation

`docs/` is the project's persistent memory. Start at
**[docs/AI_CONTEXT.md](docs/AI_CONTEXT.md)** — current state, priorities, key
decisions and known risks, with links into everything else.

## Requirements

A Chromium-family browser (Chrome, Edge, Opera). Both directions need
[WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API);
Safari and Firefox support is incomplete. The app detects this and explains it
rather than failing obscurely.

## Licence

Unlicensed / private.
