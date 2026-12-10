# Roadmap

Product milestones, not a task dump. Detailed work items live in
[IMPROVEMENTS.md](../06-improvements/IMPROVEMENTS.md) and
[FEATURES.md](../04-features/FEATURES.md).

---

## NOW

**Goal: make the safety decision affordable.**

| Item | Why it is now |
|---|---|
| [IMP-013](../06-improvements/IMPROVEMENTS.md#imp-013--make-encoding-fast-enough-for-the-forced-profile) — encode speed | Forcing the most recoverable profile made encode time the file-size ceiling: about 3 minutes for 1 MB. The safety call is right; its cost is now the thing limiting the tool. |
| [IMP-004](../06-improvements/IMPROVEMENTS.md#imp-004--validate-against-real-platform-re-encoding) — validate against real platform re-encoding | Still the most important unknown, and now also the input that would justify relaxing cell size or pass count — which feeds directly into IMP-013. |
| [IMP-007](../06-improvements/IMPROVEMENTS.md#imp-007--test-the-vp9-encoder-fallback-end-to-end) — test the VP9 fallback | Untested fallback code runs precisely where nothing else works. |

## NEXT

**Goal: handle files people actually have.**

| Item | Notes |
|---|---|
| [IMP-003](../06-improvements/IMPROVEMENTS.md#imp-003--streaming-file-reads-instead-of-one-arraybuffer) — streaming file reads | The real ceiling on file size is browser memory, not the protocol. Needs incremental SHA-256. |
| Pre-flight size guidance | Warn before starting a job that will exhaust memory or produce a 40-minute video, rather than failing opaquely. |
| [IMP-002](../06-improvements/IMPROVEMENTS.md#imp-002--support-files-larger-than-4-gb) — files above 4 GiB | Protocol change; do it together with IMP-006 so there is one version bump, not two. |
| [IMP-006](../06-improvements/IMPROVEMENTS.md#imp-006--protocol-versioning-and-forward-compatibility) — protocol version story | At minimum, a distinct "made by a newer version" error. |
| [IMP-001](../06-improvements/IMPROVEMENTS.md#imp-001--migrate-from-create-react-app-to-vite) — migrate to Vite | Cheap now that the core is framework-free; only gets more annoying to defer. |
| UI regression tests | The three in [TEST_STRATEGY](../07-testing/TEST_STRATEGY.md#why-the-ui-has-no-automated-tests-yet) that protect properties a redesign could silently break. |

## LATER

| Item | Notes |
|---|---|
| Profile tuning from real-platform data | Depends entirely on IMP-004's results. Do not tune against the simulator. |
| [FEAT-016](../04-features/FEATURES.md#planned) — WebM/VP9 output | Some platforms may treat VP9 differently. Depends on IMP-007. |
| [FEAT-013](../04-features/FEATURES.md#planned) — frame preview during encoding | Strong demo value, zero functional value. Explicitly deferred so it does not jump the queue. |
| [FEAT-014](../04-features/FEATURES.md#planned) — multi-file / folder encoding | Needs an archive step and therefore a dependency. |
| Screen-reader pass | NVDA / VoiceOver, per [ACCESSIBILITY.md](../02-ui-ux/ACCESSIBILITY.md#known-gaps). |

## EXPERIMENTAL

Ideas worth an experiment in `prototypes/` before they are allowed near the app.

| Idea | Question it would answer |
|---|---|
| Fountain / rateless codes across frames | Could they beat redundancy passes for frame loss, at lower size cost? |
| Soft-decision decoding | The sampler already produces per-cell confidence. Could a soft code use it better than RS erasure hints? |
| Cropping and rotation tolerance | Corner finder patterns instead of a plain ring would allow it — at real cost in capacity and complexity. Only worth it if real platforms crop. |
| Temporal redundancy within a pass | Spread each record's parity across neighbouring frames, so frame loss is survivable without tripling length. |
| Per-profile keyframe intervals | [IMP-009](../06-improvements/IMPROVEMENTS.md#imp-009--reduce-output-size-for-controlled-modes). Would contradict ADR-007 and must be per-profile, never global. |

---

## Out of scope

Recorded so they are not rediscovered as ideas:

- **Compression.** File Alchemy inflates files. That is the trade.
- **Steganography.** The frames look exactly like what they are.
- **A server.** [ADR-009](../05-decisions/DECISIONS.md#adr-009--entirely-client-side-processing).
  The privacy claim is architectural, not a policy.
- **Guaranteed recovery from arbitrary transformations.** Cannot be promised
  honestly. What *is* promised is that failure is reported as failure.
