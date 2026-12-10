# Accessibility

## Commitments

The primary workflow must be completable using a keyboard alone, with a screen
reader, at 200% zoom, and with animation disabled.

## Implemented

### Keyboard

- **Skip link** is the first item in the tab order, visible on focus.
- **Drop zone** is a real `<button>` wrapping a visually hidden
  `<input type="file">`. Drag-and-drop is an enhancement layered on a control
  that already works by click and by keyboard — drag alone is an accessibility
  dead end.
- **Direction switch** is a `role="radiogroup"` with roving `tabIndex` and
  arrow-key navigation in both axes, matching the expected radiogroup pattern.
- **Focus is moved to `<main>`** when the view changes, so keyboard users are
  not stranded at the top of a page whose content changed underneath them.
  `<main>` carries `tabIndex={-1}` for this.

### Focus visibility

One treatment everywhere: `:focus-visible` gets a two-layer ring (background
colour then accent) so it reads against any surface. Focus outlines are never
removed outright — only replaced.

### Screen readers

- Progress uses `role="progressbar"` with `aria-valuenow/min/max`, omitting
  them entirely when indeterminate rather than reporting a fake value.
- A `.sr-only` `aria-live="polite"` region announces the current stage and
  percentage. Polite, and only on stage change, so it is not flooded per frame.
- Errors use `role="alert"`.
- The logo is `role="img"` with an `aria-label`.
- The drop zone's hint is wired to its button via `aria-describedby`.
- Icons are `aria-hidden`; every icon-only affordance has a text label
  alongside it.

### Reduced motion

`prefers-reduced-motion: reduce` collapses all animation and transition
durations to ~0. This is safe precisely because **every animation in the app is
decorative**. There is one keyframe animation in the app — the indeterminate
progress sweep — and it carries no information that the accompanying text does
not already state, so removing it loses nothing.

Transitions are shortened rather than deleted, so state changes remain legible
as instant changes.

### Touch and pointer

- `(pointer: coarse)` enlarges hit areas regardless of viewport width — a wide
  tablet is still finger-driven.
- Measured at 375px: direction switch 150×40, nav links 59×40, buttons 110×40.
- The theme toggle is 36×36 on coarse pointers, short of the 44px ideal. It is a
  secondary control and the header must hold a brand, three links and three
  options on a 375px screen; 36px is the largest that fits without dropping
  something. Recorded rather than hidden.

### Colour and contrast

- Status is never conveyed by colour alone. Every state has explicit text:
  "Verified", "Recovered with errors", "Checksum: match / no match".
- Ink steps target WCAG AA against their intended surfaces.
- The light palette is rebuilt from white rather than inverted, because inverted
  dark palettes go grey and lose contrast; accent colours are darkened so they
  still pass against light surfaces.

### Zoom and reflow

Type uses `rem` with `clamp()`; spacing is relative. Layout is flex/grid with
`minmax(min(260px, 100%), 1fr)` so grids collapse rather than overflow. Wide
content (byte-range lists, technical detail) scrolls inside its own container.

### Touch

Minimum 44px control height.

## Known gaps

| Gap | Notes |
|---|---|
| No automated a11y tests | Verified manually. Tracked in TEST_CASES UI-5…UI-8. |
| No formal screen-reader pass | Not yet tested with NVDA/JAWS/VoiceOver. |
| Long jobs have no completion announcement | A finished encode is announced only through the stage region; an explicit completion announcement would be better. |

## Rules for new UI

1. If it is interactive, it must be reachable and operable by keyboard.
2. If it conveys state, it must convey that state in text, not only colour.
3. If it animates, the animation must be decorative, so reduced-motion can
   remove it.
4. If it is a custom control, it must implement the matching ARIA pattern in
   full — roles, states **and** keyboard behaviour. A half-implemented pattern
   is worse than a plain button.
