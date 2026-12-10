# Conventions

## Development workflow

For every task:

1. Read [AI_CONTEXT.md](../AI_CONTEXT.md).
2. Read the relevant documentation for the area you are touching.
3. Read the existing implementation.
4. Check whether the task already exists in
   [FEATURES.md](../04-features/FEATURES.md) or
   [IMPROVEMENTS.md](../06-improvements/IMPROVEMENTS.md). Extend the existing
   entry rather than creating a duplicate.
5. Check [DECISIONS.md](../05-decisions/DECISIONS.md) for ADRs that constrain
   the task.
6. Implement the smallest coherent change.
7. Test it.
8. Update documentation.
9. Update feature/improvement status.
10. Add a changelog entry if the change is user-visible or architectural.
11. Update AI_CONTEXT if the project state changed materially.

Documentation is part of the implementation, not an optional follow-up.

## Task completion protocol

When finishing a meaningful task, run this checklist:

| Question | If yes |
|---|---|
| Did architecture change? | Update `01-architecture/` |
| Did UI or UX change? | Update `02-ui-ux/` |
| Did a feature change state? | Update FEATURES.md |
| Did an improvement complete? | Move it to Completed with a note on what was done |
| Was a significant decision made? | Add an ADR |
| Was a bug or limitation found? | Add to KNOWN_ISSUES.md |
| Should a test exist for this? | Add it, and record it in TEST_CASES.md |
| Did a measurement get taken? | Record it in RESEARCH.md |
| Did priorities shift? | Update ROADMAP.md |
| Did project state change materially? | Update AI_CONTEXT.md |

## Priority order for deciding what to do next

```
Explicit user request
  ↓
Existing architecture (ADRs)
  ↓
Current feature priority
  ↓
Known bugs
  ↓
READY improvements
  ↓
Roadmap
  ↓
New ideas
```

An idea never overrides an explicit requirement.

## Implementation priority for the project as a whole

```
1. Technical feasibility        7. Compression resilience
2. Correct binary round-trip    8. Performance
3. Robust encoding protocol     9. Testing
4. Error correction            10. UI polish
5. Video generation            11. Advanced animation
6. Video decoding
```

A beautiful frontend over a codec that cannot reliably reconstruct files is
worthless.

## Avoiding documentation rot

Documentation must describe the system that exists.

- Compare a document against the code before editing it.
- Delete outdated instructions rather than layering corrections on top.
- Mark completed items completed; do not leave them as aspirations.
- Do not record assumptions as facts. If something is untested, say so, and add
  it to KNOWN_ISSUES.
- When documentation and code disagree, investigate and resolve. Do not assume
  the document is right.

Every measured number in these docs came from a script in `prototypes/`. If you
change something that would move those numbers, re-run the benchmarks and update
RESEARCH.md, rather than leaving stale figures in place.

## Never fake functionality

If a capability is experimental, mark it experimental in the docs, say so in the
UI, and document its limitations. Do not build polish around something that does
not work.

FEAT-005 is the working example: resilience is real and measured against
simulation and a real codec, but has never faced a real platform upload — so it
is EXPERIMENTAL everywhere, and the landing page says so in plain words.

## Adding a profile

Profiles are the codec's main tuning surface. To add one:

1. Add it to `PROFILES` in `src/core/constants.js`.
2. `npm run test:core` — the round-trip suite loops over `PROFILES`, so the new
   profile is covered automatically.
3. `npm run bench` and record results in RESEARCH.md.
4. Update the profile table in
   [DATA_FORMAT.md](../01-architecture/DATA_FORMAT.md).
5. Run the in-app self-test against a real browser encode.

Remember that the decoder brute-forces every profile until a CRC matches, so
adding one slightly increases decode cost for the leading frames — and a profile
present on one side but not the other silently breaks decoding.

## Changelog

Record user-visible and architecture-level changes. Do not record typos or
trivial refactors.

## Prototypes

Difficult or uncertain areas get an experiment in `prototypes/` before they are
forced into the production app. Consolidate or delete experiments once their
question is answered — a stale prototype is a trap for the next reader.
