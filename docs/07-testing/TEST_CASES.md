# Test Cases

Current coverage. `✔` = implemented and passing. `○` = not yet covered.

Run: `npm run test:core`

## Reed-Solomon — `prototypes/rs.test.mjs`

| # | Case | Status |
|---|---|---|
| RS-1 | Encoding is systematic (data prefix preserved) | ✔ |
| RS-2 | Clean block decodes with zero corrections | ✔ |
| RS-3 | Corrects 1…`floor(parity/2)` errors at unknown positions | ✔ |
| RS-4 | Corrects up to `parity` erasures at known positions | ✔ |
| RS-5 | Mixed: 32 erasures + 16 errors against 64 parity | ✔ |
| RS-6 | Beyond capability: never returns wrong data as correct | ✔ |
| RS-7 | Interleaved round-trip survives a contiguous burst at capability | ✔ |
| RS-8 | Interleaved decode flags failure when damage exceeds capability | ✔ |

## Round-trip — `prototypes/roundtrip.test.mjs`

| # | Case | Status |
|---|---|---|
| RT-1 | Exact round-trip of random binary, **each of the four profiles** | ✔ |
| RT-2 | Metadata (name, MIME, size) survives | ✔ |
| RT-3 | Profile auto-detected without being told | ✔ |
| RT-4 | Empty file (0 bytes) | ✔ |
| RT-5 | Single-byte file | ✔ |
| RT-6 | All-zero and all-ones payloads | ✔ |
| RT-7 | Frames in fully shuffled order | ✔ |
| RT-8 | Non-File-Alchemy video reported `FAILED`/`NO_STREAM`, bytes `null` | ✔ |
| RT-9 | All header frames lost → `FAILED`/`NO_METADATA`, not success | ✔ |
| RT-10 | Plan's frame count matches what is actually rendered | ✔ |
| RT-11 | Encoding cancels with `EncodeError('CANCELLED')` | ✔ |
| RT-12 | Filename with path separators is sanitised | ○ |
| RT-13 | Hostile metadata (oversized `size`, bad hash format) rejected | ○ |
| RT-14 | Two streams spliced into one video do not cross-contaminate | ○ |
| RT-15 | File larger than 4 GiB (`dataOffset` overflow) | ○ (blocked by IMP-002) |

## Corruption resilience — `prototypes/corruption.test.mjs`

All against `R-STD` with a 6 KB payload unless noted.

| # | Case | Status |
|---|---|---|
| CR-1 | 4:2:0 chroma subsampling | ✔ |
| CR-2 | Brightness/contrast shift (gain 0.65, bias +40) | ✔ |
| CR-3 | Warm colour cast | ✔ |
| CR-4 | Downscale to 50% and back | ✔ |
| CR-5 | Decoded directly at 640×360 | ✔ |
| CR-6 | Box blur radius 2 | ✔ |
| CR-7 | Additive noise σ = 22 | ✔ |
| CR-8 | 300×200 region destroyed in every frame | ✔ |
| CR-9 | 30% duplicated frames | ✔ |
| CR-10 | Fully shuffled frames | ✔ |
| CR-11 | Composite platform re-encode | ✔ |
| CR-12 | `R-MAX`: composite re-encode **plus** 25% contiguous frame drop | ✔ |
| CR-13 | Single-pass profile loses data to drops and reports it | ✔ |
| CR-14 | Damage beyond capability never reports `VERIFIED` | ✔ |
| CR-15 | Frame interpolation (blended frames) | ○ (see K-4) |
| CR-16 | Cropped video (ring partially removed) | ○ (see L-3) |
| CR-17 | Rotated video | ○ (see L-3) |

## Real-browser — in-app self-test

Manual, per RESEARCH R-005. Chrome / Windows 11 / `avc1.640028` / QP 0.

| # | Case | Status |
|---|---|---|
| BR-1 | `L-DENSE`, 66 KB — byte-identical | ✔ |
| BR-2 | `L-DENSE`, 524 KB — byte-identical | ✔ |
| BR-3 | `L-SAFE`, 66 KB — byte-identical | ✔ |
| BR-4 | `R-STD`, 66 KB — byte-identical | ✔ |
| BR-5 | `R-MAX`, 66 KB — byte-identical | ✔ |
| BR-6 | End-to-end through the UI: 9 KB file → 1.06 MB MP4 → decode `VERIFIED`, byte-identical, filename and MIME preserved (`R-STD`) | ✔ |
| BR-7 | VP9 fallback path | ○ (see K-5, IMP-007) |
| BR-8 | Real platform upload round-trip | ○ (see K-1, IMP-004) |

## UI

| # | Case | Status |
|---|---|---|
| UI-0 | **Full user path**: file → video → decode → byte-identical download | ✔ manual |
| UI-1 | Landing renders; workbench opens | ✔ manual |
| UI-2 | Direction switch toggles panels | ✔ manual |
| UI-3 | Profile picker shows real per-file projections | ✔ manual |
| UI-4 | Self-test reports results and errors legibly | ✔ manual |
| UI-5 | `RECOVERED_WITH_ERRORS` never gets a primary download button | ○ automated |
| UI-6 | Stage display never runs ahead of the worker | ○ automated |
| UI-7 | Direction switch operable by keyboard alone | ○ automated |
| UI-8 | Reduced-motion preference disables the indeterminate progress sweep | ○ automated |
