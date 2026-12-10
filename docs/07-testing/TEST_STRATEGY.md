# Test Strategy

## The invariant under test

```
decode(encode(file)) === file      // byte for byte
```

Everything else is secondary. A test that does not ultimately protect this
property, or the honesty of the status reported when it cannot be met, is a
lower priority than one that does.

## Where tests live and why

| Suite | Location | Runner | Covers |
|---|---|---|---|
| Codec | `prototypes/*.test.mjs` | `node --test` | Reed-Solomon, round-trips, corruption resilience |
| Benchmarks | `prototypes/bench*.mjs` | `node` | Capacity, robustness sweeps, throughput |
| Real-browser | in-app self-test | manual / browser | Actual WebCodecs round-trip |

```bash
npm run test:core
```

The codec suite runs in **Node, with no browser and no DOM**. That is possible
only because `src/core/**` is framework-free
([ADR-001](../05-decisions/DECISIONS.md#adr-001--core-codec-is-framework-free-and-dom-free)),
and it is the main practical payoff of that rule: the byte-exactness of the
format is verified in about four seconds, without a headless browser anywhere.

`src/core/package.json` carries `{"type": "module"}` so Node treats the core as
ESM. Test files use `.mjs` for the same reason.

## Testing philosophy

### Test the failure path as hard as the success path

Half of the suite asserts that damaged input is *reported* as damaged. It is
easy to write a codec that returns bytes; the difficult and important property
is never returning wrong bytes as though they were right. Tests such as
"damage beyond correction capability never reports VERIFIED" and "losing every
header frame is reported as missing metadata, not success" exist for exactly
this.

### Assert at the theoretical boundary

Reed-Solomon has exact, provable limits: `floor(parity/2)` errors at unknown
positions, `parity` erasures at known positions. Tests assert precisely at those
boundaries — 32 erasures plus 16 unknown errors against 64 parity symbols — so a
subtly wrong implementation that "mostly works" fails immediately rather than
degrading silently in production.

### Deterministic corruption only

Every random source in the test suite is a seeded LCG or xorshift. A robustness
test that passes four times in five is worse than useless: it teaches you to
re-run rather than investigate.

### Simulate, then verify for real

Simulated corruption is cheap and lets a claim be falsified in seconds. But the
simulator is an approximation and is **optimistic** — it preserves local block
means, which is exactly what cell-average sampling depends on. So simulated
results are treated as a lower bound on effort, and the in-app self-test
provides the real-codec check.

This is why the product ships the self-test rather than a claim.

### Do not claim robustness until it has been measured

Every number in [RESEARCH.md](../08-research/RESEARCH.md) was produced by code
in this repository. Where something is untested, RESEARCH says so and
[KNOWN_ISSUES.md](../09-known-issues/KNOWN_ISSUES.md) records it.

## Why the UI has no automated tests yet

Deliberate ordering, per the project's stated priorities: technical feasibility
and correct binary round-trips come before UI polish, and a beautiful frontend
over a broken codec is worthless. The UI was verified manually in a real browser
(landing page, workbench, mode selection, self-test across all four profiles,
error states).

This should change once the codec stabilises. The highest-value UI tests would
be:

1. `RECOVERED_WITH_ERRORS` never renders a primary-styled download button.
2. Stage display never advances past what the worker reported.
3. The direction switch is operable by keyboard alone.

All three protect properties that are easy to break during a redesign.

## Adding a test

- Codec behaviour → `prototypes/roundtrip.test.mjs`
- Error correction → `prototypes/rs.test.mjs`
- Damage tolerance → `prototypes/corruption.test.mjs`, adding transforms to
  `prototypes/corruption/simulate.js`
- New measurement → extend a bench script and record the result in RESEARCH.md

Every new profile must be added to the loop in `roundtrip.test.mjs` that
asserts exact round-trips for all profiles. That loop is written over `PROFILES`
so this happens automatically.
