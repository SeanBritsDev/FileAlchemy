# Coding Standards

## General

- **Clear over clever.** This codebase contains a Reed-Solomon decoder. There is
  enough irreducible difficulty already; do not add discretionary difficulty.
- **Small functions with explicit names.** `detectRing`, `sampleFrame`,
  `protectRecord`, `recoverRecord` — each does one nameable thing.
- **No magic numbers.** Every tunable lives in `src/core/constants.js` or is
  derived in `layout.js`. If a number appears inline, it needs a named constant
  or a comment explaining why it is a literal.
- **Validate external input.** Anything from a file, a video or a `postMessage`
  is untrusted until range-checked.
- **Deterministic algorithms.** The codec has no randomness except the stream
  id. Tests use seeded PRNGs so a failure is always reproducible.
- **Clean up resources.** Workers terminated on unmount, object URLs revoked,
  `VideoFrame`s closed in `finally`, encoders and decoders closed on the error
  path.
- **Optimise only after measuring.** See
  [IMP-005](../06-improvements/IMPROVEMENTS.md#imp-005--parallel-frame-generation-across-workers),
  which is explicitly blocked on a profile.

## Comments

**Comments explain *why*, not *what*.** The code already says what it does.

Good — from `reedSolomon.js`:

```js
// RS can "correct" past its capability into a different valid codeword, so a
// clean syndrome here is necessary but not sufficient; callers still verify
// the recovered record with CRC-32.
```

Bad:

```js
// Loop over the blocks
for (let b = 0; b < blockCount; b++) {
```

Every non-obvious algorithmic decision in `src/core` carries a comment
explaining the reasoning or the failure mode it prevents. When a decision is
large enough to matter architecturally, the comment points at the ADR instead of
restating it.

Comments recording a **trap** are especially valuable — the mp4box extraction
ordering note in `mp4Decoder.js` exists because that bug produced a perfectly
parsed file with zero samples and no error, and would otherwise be rediscovered
the hard way.

## Naming

- Modules: `camelCase.js`; React components: `PascalCase.jsx`
- Constants: `SCREAMING_SNAKE_CASE`
- Booleans read as predicates: `isEncodingSupported`, `hashMatch`
- Error codes are stable `SCREAMING_SNAKE_CASE` strings, mapped to user-facing
  copy in exactly one place (`toUserError` in the worker)

## JSDoc

Every exported function in `src/core` and `src/video` has JSDoc with parameter
and return types. There is no TypeScript build, so JSDoc is what gives editors
type information — and it is the contract for a module that is meant to be
replaceable.

Document sharp edges at the call site. `encodeFrames` yields a reused buffer;
that is stated in its JSDoc *and* in a comment, because a caller who misses it
gets silent corruption.

## Error handling

- Throw typed errors with stable `code` fields: `EncodeError`,
  `VideoEncodeError`, `VideoDecodeError`.
- Map codes to user-facing copy in one place. Never render a raw message as
  primary UI text.
- Never expose stack traces as primary copy; they belong in a collapsed
  technical-detail block.
- Distinguish "this frame told us nothing" from "an error occurred".
  `parseRecord` returns `null` for a failed CRC, because most frames of a
  damaged video fail there and it is not exceptional.

## React

- Components render and format. They do not contain codec logic.
- Formatting goes through `src/app/format.js`, never inline.
- Effects that create resources return a cleanup that releases them.
- `useCallback` where a function is passed to a child or used in a dependency
  array; not reflexively everywhere.
- No state management library. The app has two views and one job state machine;
  anything more would be ceremony.

## CSS

- **Tokens only.** No literal colours, sizes, durations or easings in component
  CSS. If a value is missing, add the token and document it in DESIGN_SYSTEM.md.
- BEM-ish naming: `.card`, `.card__header`, `.card--flush`.
- Styles live in `src/ui/styles/`, not in component files. The exception is
  one-off layout overrides via the `style` prop, which should be rare and
  structural (`marginTop`, `maxWidth`), never visual.

## Binary code specifically

- Document the wire format in the module that implements it, and keep
  [DATA_FORMAT.md](../01-architecture/DATA_FORMAT.md) in step.
- State endianness explicitly. All multi-byte protocol integers are big-endian.
- Bounds-check every index derived from parsed data.
- When implementing a published algorithm, follow the standard formulation and
  say which one. `reedSolomon.js` follows the widely cross-checked `reedsolo`
  formulation, written out longhand rather than compressed, because a subtle
  indexing error there produces plausible-looking but wrong bytes.

## Before committing

1. `npm run test:core` passes
2. `npm run build` compiles with no ESLint errors
3. Documentation updated per the
   [task completion protocol](CONVENTIONS.md#task-completion-protocol)
