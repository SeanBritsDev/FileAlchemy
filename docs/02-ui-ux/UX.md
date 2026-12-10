# UX Principles

## The product's central UX problem

People are being asked to trust that a video contains their file. That is not
intuitive, and there is no way to check by looking at it. Every UX decision here
follows from that: **the interface's job is to be trustworthy, not merely
attractive.**

## Principles

### 1. Never present a corrupted file as a successful one

The single hard rule. Three statuses exist and are visually and textually
distinct:

- `VERIFIED` — green, "identical to the one that was encoded", primary download
- `RECOVERED_WITH_ERRORS` — amber, "treat it as a salvage attempt, not the
  original file", download labelled **"Download anyway (damaged)"**
- `FAILED` — red, no download, specific reason explained

The de-emphasised damaged download is deliberate friction. It must survive any
future redesign.

### 2. Progress must be real

Stage names map one-to-one onto phases the worker actually reports. Frame counts
are real. The denominator comes from a plan computed before rendering begins.

Where no denominator exists, the bar is explicitly indeterminate rather than
inventing a percentage. A progress display that makes things up teaches people
to distrust the one thing they can see.

### 3. State the direction, always

`FILE → VIDEO` and `VIDEO → FILE` is the top-level idea, expressed as the first
control on the page. Nobody should ever be uncertain which way the tool is
pointing.

### 4. Decide for them, but show the cost

There is no encoding mode to choose. The tool always uses its most recoverable
settings, because choosing wrongly is only discovered later — when a video fails
to decode and the original is gone.

That safety is expensive: the forced profile is ~360x less dense than the
densest one. So before encoding starts, the panel states the projected video
length, frame count and encode time, and warns explicitly above 20,000 frames.

**Removing a decision does not license hiding its consequences.** Estimates are
labelled as estimates (`≈`).

### 5. Explain failures in terms of what happened and what to do

Each failure reason has bespoke copy. `NO_METADATA` does not say "decode
failed"; it says payload frames were recovered but every header frame was lost,
explains what header frames are for, and suggests the uncut original.

Raw stack traces never appear as primary copy. They live in a collapsed
"Technical detail" block, useful for a bug report and invisible otherwise.

### 6. Be honest about what is experimental

FEAT-005 (resilience) is EXPERIMENTAL: it has not been validated against a real
platform upload. The interface therefore makes **no** claim about surviving any
named platform, in either direction.

The alternative — claiming robustness that has not been measured — would be the
one failure mode this product cannot recover from.

### 7. Say where the data goes

The footer states that processing is local, on every screen. The claim is
literally true — no server exists in this codebase — and it must stay that way.
Do not add analytics that transmit file names, sizes or hashes.

## Primary flows

### File → Video

1. Choose or drop a file → name, size and type shown immediately
2. See what it will produce → video length, frame count, estimated encode time,
   plus a warning if the job is a long one
3. Convert → staged progress with real frame counts, cancel available
4. Result → original vs video size, video length, frame count, SHA-256;
   primary Download

### Video → File

1. Choose or drop a video → decoding starts immediately, since there is nothing
   to configure
2. Progress → frames decoded, records recovered
3. Result → status notice, recovered filename and type, coverage percentage,
   checksum verdict, frames used, symbols corrected, read confidence
4. If damaged → expandable list of missing byte ranges

Decoding starts the moment a video is chosen, because there is nothing to
configure. Encoding pauses on a Convert button not to ask a question, but to
show what the job will cost before it begins.

## Deliberate omissions

- **No account, no history, no cloud.** Nothing to store, nothing to leak.
- **No theme toggle.** The OS already knows
  ([ADR-011](../05-decisions/DECISIONS.md#adr-011--theme-follows-the-operating-system-with-no-in-app-toggle)).
- **No settings panel, and no mode selection.** There is one correct answer —
  the most recoverable profile — and asking would only invite a worse one
  ([ADR-013](../05-decisions/DECISIONS.md#adr-013--one-forced-encoding-profile-no-user-choice)).
- **No landing page and no navigation.** A marketing page put a step between the
  user and the tool for no benefit.
- **No frame preview during encoding.** Strong demo value, zero functional
  value; tracked as FEAT-013 rather than built on impulse.
