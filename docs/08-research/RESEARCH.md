# Research

Every number here was measured by code in this repository. Nothing is
estimated, and nothing is claimed that has not been run.

Reproduce with:

```bash
npm run test:core
```

```bash
npm run bench
```

---

## R-001 — Does 4:2:0 chroma subsampling destroy the encoding?

**Question.** Every mainstream delivery codec halves chroma resolution,
averaging colour over 2×2 pixel blocks. Does that make colour-coded cells
unreadable?

**Findings.** No — provided cells are at least 2px and aligned to even pixel
boundaries. Averaging a 2×2 block whose four pixels are identical returns that
same value. Because the smallest cell in any profile is 4px and the payload
grid origin is a whole number of cells from the frame edge, every chroma block
falls entirely inside a single cell.

**Experiment.** `chromaSubsample420()` in
[`prototypes/corruption/simulate.js`](../../prototypes/corruption/simulate.js)
implements full RGB → YCbCr → 4:2:0 → RGB. `R-STD` round-trips byte-exactly
through it. Confirmed independently in a real browser: all four profiles
survive an actual H.264 4:2:0 encode (R-005).

**Conclusion.** Chroma subsampling is effectively lossless for these frames.
The real enemy is DCT quantisation and rescaling, not subsampling.

**Confidence.** High — proved twice, by simulation and by real codec.

**Remaining unknowns.** Behaviour under 4:2:2 or chroma-shifted pipelines that
resample with a filter rather than a box average.

---

## R-002 — Which colour space should classification happen in?

**Question.** RGB, HSV, YCbCr, or something else?

**Findings.** Classification uses a **luma-weighted RGB distance**: plain
squared RGB distance plus a term for the Rec. 601 luma difference, weighted 2×.

The reasoning is that compression preserves luminance far better than
chrominance, so the decision should lean on the channel most likely to have
survived. Converting fully to YCbCr and discarding chroma was considered and
rejected — it would throw away information that is usually intact and would
make the 8- and 16-colour palettes impossible.

Palettes are chosen for separation in **both** axes. `c4` uses luma values
0 / 76 / 178 / 255 whose mid entries are also chroma-opposite, so it degrades
gracefully whichever channel is damaged.

**Confidence.** Medium-high. The approach is validated end-to-end, but no
head-to-head comparison against a pure YCbCr classifier has been run.

---

## R-003 — Error correction: which code, and how much?

**Question.** What repairs the damage a video pipeline causes?

**Findings.** Reed-Solomon over GF(256), interleaved, with erasure support.

- **Symbol-level, not bit-level.** Video damage is bursty — a macroblock, a
  smeared edge. RS costs a handful of symbols for a burst that would cost dozens
  of bits in a bit-level code.
- **Interleaving is essential.** Spreading blocks symbol-wise across the frame
  turns a contiguous burst of `B` bytes into ~`B/blockCount` errors per block.
  Measured: `R-STD` fully recovers from a 300×200 pixel region of every frame
  being replaced with random noise.
- **Erasures roughly double correction power.** RS corrects `floor(parity/2)`
  errors at unknown positions but `parity` erasures at known positions. The
  sampler knows which cells were ambiguous, so damage it can *see* costs half
  as much. Verified at the exact theoretical boundary in
  [`prototypes/rs.test.mjs`](../../prototypes/rs.test.mjs): 32 erasures plus 16
  unknown errors against 64 parity symbols recovers exactly.

**Conclusion.** RS + interleaving + erasure hints, gated by CRC-32.

**Confidence.** High.

---

## R-004 — Measured capacity per profile

Computed from real layouts, 1920×1080 at 30 fps.

| Profile | Cell | Grid | bits/sym | Parity | Bytes/frame | Payload rate |
|---|---|---|---|---|---|---|
| `L-DENSE` | 4 px | 474×264 | 4 | 16 (6%) | 58 525 | 105.3 MB/min |
| `L-SAFE` | 8 px | 234×129 | 3 | 32 (13%) | 9 782 | 17.6 MB/min |
| `R-STD` | 12 px | 154×84 | 2 | 64 (25%) | 2 262 | 4.1 MB/min |
| `R-MAX` | 20 px | 90×48 | 1 | 96 (38%) | 288 | 0.17 MB/min |

A ~620× spread between the extremes. This is the honest cost of robustness and
is why mode choice is presented to the user rather than decided for them.

---

## R-005 — Real browser round-trip (not simulated)

**Question.** The Node suite proves the codec is correct against *simulated*
frames. Does a real browser H.264 encoder preserve those frames?

**Experiment.** The app's built-in self-test: generate random bytes → encode to
a genuine MP4 via WebCodecs → decode that MP4 → compare byte for byte.
Chrome, Windows 11, `avc1.640028`, `bitrateMode: 'quantizer'`, QP 0,
all-intra.

| Profile | Payload | Video | Expansion | Frames | Read confidence | Result |
|---|---|---|---|---|---|---|
| `L-DENSE` | 66 KB | 1.3 MB | 19.8× | 4 | 87.7% | **byte-identical** |
| `L-DENSE` | 524 KB | 9.9 MB | 18.8× | 11 | 64.4% | **byte-identical** |
| `L-SAFE` | 66 KB | 1.4 MB | 22.0× | 9 | 92.6% | **byte-identical** |
| `R-STD` | 66 KB | 7.0 MB | 106.8× | 32 | 95.0% | **byte-identical** |
| `R-MAX` | 66 KB | 5.6 MB | 85.1× | 717 | 100.0% | **byte-identical** |

**Conclusion.** All four profiles survive a real browser video encode exactly.

Two things worth noting:

- `L-DENSE`'s read confidence falls to 64.4% on the larger payload — it is
  working, but with much less margin than the resilient profiles. That margin
  is what disappears first when anything else touches the video.
- Expansion is dominated by all-intra keyframes, not by the codec's payload
  density. `R-MAX` produces a *smaller* file than `R-STD` for the same payload
  despite 22× more frames, because black-and-white 20px cells compress far
  better per frame.

**Confidence.** High for this browser and machine. Results will vary with GPU
and driver, which is exactly why the self-test ships in the product.

---

## R-006 — Robustness against simulated platform damage

Simulated transforms, `R-STD`, 6 KB payload, all verified byte-exact:

| Transform | Result |
|---|---|
| 4:2:0 chroma subsampling | VERIFIED |
| Brightness/contrast (gain 0.65, bias +40) | VERIFIED |
| Warm colour cast (1.15 / 0.95 / 0.80) | VERIFIED |
| Downscale to 50% and back | VERIFIED |
| Decoded directly at 640×360 | VERIFIED |
| Box blur, radius 2 | VERIFIED |
| Additive noise, σ = 22 | VERIFIED |
| 300×200 region destroyed per frame | VERIFIED |
| Duplicated frames (30%) | VERIFIED |
| Fully shuffled frame order | VERIFIED |
| Composite platform re-encode | VERIFIED |

Noise tolerance sweep (σ, additive, no other damage):

| Profile | σ=10 | σ=25 | σ=40 | σ=60 |
|---|---|---|---|---|
| `L-DENSE` | pass | pass | **fail** | **fail** |
| `L-SAFE` | pass | pass | pass | pass |
| `R-STD` | pass | pass | pass | pass |
| `R-MAX` | pass | pass | pass | pass |

Downscale sweep (composite re-encode at varying scale):

| Profile | 1.0 | 0.75 | 0.5 | 0.35 | 0.25 |
|---|---|---|---|---|---|
| `L-DENSE` | fail | fail | fail | fail | fail |
| `L-SAFE` | pass | pass | pass | pass | pass |
| `R-STD` | pass | pass | pass | pass | pass |
| `R-MAX` | pass | pass | pass | pass | pass |

Frame-drop sweep (one contiguous run dropped, payload spanning 12 data frames):

| Profile | Passes | 5% | 10% | 20% | 35% |
|---|---|---|---|---|---|
| `L-DENSE` | 1 | lost 1 frame | lost 1 | lost 2 | lost 4 |
| `L-SAFE` | 1 | lost 1 frame | lost 1 | lost 2 | lost 4 |
| `R-STD` | 1 | lost 1 frame | lost 1 | lost 2 | lost 4 |
| `R-MAX` | 3 | **VERIFIED** | **VERIFIED** | **VERIFIED** | **VERIFIED** |

> **Important caveat on the simulator.** `blockQuantise` pulls each 8×8 block
> toward its mean, and bilinear resampling also preserves local means. The
> decoder samples cell *averages*. The simulator is therefore kind in exactly
> the dimension the decoder depends on, and these results are **optimistic**.
> They are a lower bound on effort required, not a guarantee about any real
> platform. See [KNOWN_ISSUES.md](../09-known-issues/KNOWN_ISSUES.md).

**Two honest conclusions:**

1. Redundancy passes, not parity, are what survive dropped frames. RS operates
   *within* a frame and cannot resurrect one that is gone. Only `R-MAX` has
   `passes > 1`, and only `R-MAX` survives frame loss.
2. Single-pass profiles lose exactly the dropped frames' bytes and **report it**.
   That reporting is the feature.

---

## R-007 — Throughput

Frame generation and sampling, single-threaded, in Node:

| Profile | ms/frame (encode) |
|---|---|
| `L-DENSE` | 21.9 |
| `L-SAFE` | 16.9 |
| `R-STD` | 16.7 |
| `R-MAX` | 14.7 |

In the browser, wall-clock time is dominated by the video encoder rather than
by the codec. `R-MAX` at 66 KB took 11.5 s to encode and 17.9 s to decode —
because it is 717 frames, not because the codec is slow.

**Implication for the roadmap.** Frame generation parallelises cleanly across
workers (frames are independent); the video encoder does not. Any future
performance work should start by measuring which of the two dominates for the
target file size, rather than assuming.

---

## R-008 — Is WebAssembly needed?

**Question.** Should the hot paths move to WASM?

**Findings.** Not yet, and possibly never. At ~15–22 ms per 1920×1080 frame,
frame generation is not the bottleneck in the browser — the video encoder is,
and that is already native hardware-accelerated code.

**Conclusion.** No WASM. Revisit only if profiling shows JS frame work
dominating, and only after trying multiple workers first, since frames are
embarrassingly parallel.

**Confidence.** Medium-high. Measured for ≤512 KB payloads; not yet profiled at
the hundreds-of-megabytes scale.

---

## R-009 — Why are the videos so large, and what actually shrinks them?

**Question.** Output ran ~230× the source. Which lever actually reduces it?

Measured in-browser (Chrome/Windows, `avc1.640028`, all-intra), 32 KB random
payload unless noted. Every run was verified byte-identical on decode.

### Hypothesis 1: more colours, fewer frames — **rejected**

| Profile | Palette | Cell | Frames | Video |
|---|---|---|---|---|
| `R-MAX` | b/w | 20px | 717 | 15.1 MB |
| `R-C4` | 4-colour | 20px | 345 | 36.8 MB |
| `R-C4-16` | 4-colour | 16px | 225 | 35.0 MB |

Halving the frame count made files **2.4× larger**. A black-and-white frame has
*no* chroma content, so both chroma planes compress to nearly nothing; a
4-colour palette fills them with hard edges. Per-frame cost rose ~5×, swamping
the density gain. Re-tested after alignment was fixed: 61,832 bytes/frame for
4-colour against 20,556 for black-and-white. Colour never pays here.

### Hypothesis 2: lower the bitrate target — **rejected**

| Target | Video | Bytes/frame |
|---|---|---|
| 21.8 Mbps | 7.58 MB | 21,062 |
| 8 Mbps | 7.59 MB | 21,084 |
| 3 Mbps | 7.60 MB | 21,107 |
| 1.2 Mbps | 7.19 MB | 19,976 |
| 0.5 Mbps | 6.73 MB | 18,681 |

A 43× reduction in target bought 11%. Forcing an I-frame on high-entropy
content has a hard floor that rate control cannot go below.

### Hypothesis 3: raise the quantiser — **not testable here**

`bitrateMode: 'quantizer'` is **rejected by Chrome on Windows**, so the encoder
had silently been on the bitrate fallback the whole time and every QP value was
ignored. Worth knowing: the `quantizer` path in `mp4Encoder.js` is real but
does not run on this platform.

### What actually worked: macroblock alignment

H.264 codes 16×16 macroblocks. 20px cells put hard edges at arbitrary offsets
inside blocks. Aligning the payload origin to the macroblock grid and using
cells that divide 16:

| Profile | Cell | Frames | Video | Bytes/frame | Encode |
|---|---|---|---|---|---|
| `R-MAX` | 20px | 360 | 7.51 MB | 20,863 | 5.7 s |
| `R-MB16` | 16px | 237 | **4.87 MB** | 20,556 | 3.9 s |
| `R-MB8` | 8px | 51 | **3.07 MB** | 60,145 | 1.9 s |

**35% smaller and 33% faster** for `R-MB16`, with no robustness cost.

The mechanism is counter-intuitive and worth stating plainly: per-frame cost
barely changed (20,556 vs 20,863) *despite carrying 61% more cells*. Alignment
did not make frames cheaper — it made the extra cells nearly free.

### The finding that mattered most: grey, not colour

The colour test above was run with `c4` — black/red/cyan/white, chosen to be
chroma-distinct for robustness. That is the *worst* possible palette for
compression, and testing only it led to the wrong conclusion that "more
symbols per cell makes files bigger".

A four-level **greyscale** palette (`g4`: 0/85/170/255) carries the same two
bits per cell while leaving both chroma planes perfectly flat, exactly as
black-and-white does.

| Profile | Palette | Cell | Frames | Video | Bytes/frame |
|---|---|---|---|---|---|
| `R-MB16` | b/w | 16px | 237 | 4.87 MB | 20,528 |
| `R-G4` | 4 grey | 16px | 117 | **3.79 MB** | 32,406 |
| `R-G4-8` | 4 grey | 8px | 30 | 2.49 MB | 82,987 |
| `R-MB16-C4` | 4 colour | 16px | 117 | 7.23 MB | 61,832 |

Compare the last two rows directly: **same symbol count, same geometry, same
frame count — and the colour version is 1.9x the size.** The entire difference
is chroma.

`R-G4` doubles the payload per frame for only 1.58x the frame cost, so it wins
outright: 22% smaller than `R-MB16` and half the encode time, with no
robustness loss.

### Robustness of the candidates

Equal frame counts, all simulations from R-006:

| Trial | `R-MB16` | `R-G4` | `R-MB8` | `R-G4-8` |
|---|---|---|---|---|
| clean | pass | pass | pass | pass |
| chroma 4:2:0 | pass | pass | pass | pass |
| levels 0.65/+40 | pass | pass | pass | pass |
| blur r2 | pass | pass | pass | pass |
| noise σ22 | pass | pass | pass | pass |
| scale 50% | pass | pass | pass | pass |
| decode @640×360 | pass | pass | **fail** | **fail** |
| 300×200 destroyed | pass | pass | pass | pass |
| platform re-encode | pass | pass | pass | pass |
| 25% frame drop | pass | pass | pass | pass |

`R-G4` matches `R-MB16` case for case — a strict improvement, despite halving
the decision margin between symbol levels (85 apart rather than 255). The
per-frame black and white references absorb that.

The 8px variants lose tolerance to a direct 360p downscale, where cells fall to
2.7px. That is a real trade and so neither is the default.

### Separation vs size: the three-way result

Grey levels are cheap but close together. That raised a fair question: would a
palette chosen for **maximum separation** be safer? The furthest-apart set of
four colours in the RGB cube is a regular tetrahedron — black, magenta, cyan,
yellow — every pair exactly 361 units apart, and each differing from every
other in two of three channels, so no single-channel error can flip a symbol.

Tested against a harsher suite (severe quantisation, gamma curves, limited
range, full chroma loss), 32 KB payload:

| Palette | Min separation | Video | Harsh trials |
|---|---|---|---|
| `g4` — four grey | 147 | **3.78 MB** | 17 / 18 |
| `c4x` — four colour, max separation | 361 | 8.53 MB | 18 / 18 |
| `bw` — black and white | **441** | 4.86 MB | 18 / 18 |

The grey failure is specific and reproducible: **gamma 0.6 followed by noise
σ30**. A non-linear tone curve maps 0/85/170/255 to 0/132/202/255, closing the
top gap to 53, and noise then carries cells across the boundary. Even
quantisation at step 96 does not break it — only the tone curve does.

The decisive point is that **two symbols separate better than four**. With only
two, they occupy opposite corners of the whole colour space at 441 apart —
further than the best four-way arrangement can reach (361), and three times the
grey margin. Black and white also carries no chroma, so it is simultaneously
the most robust palette *and* cheaper than every colour option.

`c4x` is therefore strictly dominated: less margin than black and white, and
1.75x the size. It is kept in `PROFILES` as a tested decode target, not used.

### Adopted: black, white, red, blue

The four-colour palette in use is black / blue / white / red, ordered as a Gray
code (black 00, blue 01, red 11, white 10) so that the pairs closest in
brightness differ by a single bit — the most probable misread therefore costs
one bit rather than two.

| Profile | Palette | Frames | Video | Video length | Encode | Harsh trials |
|---|---|---|---|---|---|---|
| `R-C4RB` | black/blue/white/red | 117 | 7.09 MB | 3.9 s | 2.0 s | 17 / 18 |
| `R-MB16` | black and white | 237 | 4.87 MB | 7.9 s | 3.9 s | 18 / 18 |

Colour costs 46% more bytes, for the reason established above — the chroma
planes stop being flat. In exchange it halves the frame count, which halves
both the video duration and the encode time.

That second column matters more than it first appears: **encode time, not file
size, is what currently limits usable file size** (IMP-013). A 1 MB file needs
~3,400 frames under this palette against ~7,000 under black and white, roughly
1 minute of encoding instead of 1.9.

**The one failure is greyscale conversion.** Blue (luma 29) and red (luma 76)
are only 47 apart in brightness, so discarding chroma entirely collapses them.
Note this is *not* the same as 4:2:0 chroma subsampling, which it passes —
subsampling reduces chroma resolution, it does not remove chroma. Only an
actual desaturation breaks it.

**Conclusion.** Four levers matter, and the bitrate is not among them:
alignment to the codec's transform block, chroma cost, symbol separation, and
symbol ordering. Black and white remains the most robust and most compact
option; the adopted colour palette trades 46% more bytes for half the frames,
half the encode time and half the video length
([ADR-015](../05-decisions/DECISIONS.md#adr-015--macroblock-alignment-and-grey-levels-rather-than-colours)).

**Open improvement.** Reference patches for each symbol level in the frame
border would let the decoder calibrate against measured values rather than
nominal ones. That defeats gamma, limited range and S-curves outright, and
would make the four-grey palette viable — 3.78 MB, smaller than either option
here. Tracked as IMP-015.

**Confidence.** High for this browser and codec. The alignment argument is
structural and should hold for any DCT-based codec with 16×16 blocks; the exact
figures will vary.

---

## Open questions

| Question | Status |
|---|---|
| Does a resilient encode survive a real upload to a real platform? | **Untested.** The single most important open question. |
| Does `passes > 1` help on a platform that drops frames non-contiguously? | Untested |
| Would a soft-decision code beat RS + erasure hints? | Not investigated |
| Is MP4/H.264 the best container, or would VP9/WebM survive more platforms? | Not investigated; VP9 exists as a fallback but is untested end-to-end |
| Does frame interpolation (30→60 fps conversion) break decoding? | Untested; duplicated frames are handled, blended frames are not |
