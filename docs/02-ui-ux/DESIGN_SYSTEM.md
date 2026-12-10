# Design System

Source of truth: [`src/ui/styles/tokens.css`](../../src/ui/styles/tokens.css)
(values) and [`base.css`](../../src/ui/styles/base.css) /
[`app.css`](../../src/ui/styles/app.css) (components).

**Rule: components never invent values.** Every colour, size, duration and
easing comes from a token. If something needs a value that does not exist, add
the token and record why here.

## Visual direction

Near-monochrome, hairline borders, tight type, generous whitespace. The design
should read as an instrument, not a landing page.

The discipline that holds it together: **colour is a signal, not decoration.**
Exactly two things are allowed to be coloured — the current selection (accent)
and whether a file verified (green / amber / red). Everything else is ink on
surface. If everything is emphasised, the one thing that actually matters —
`VERIFIED` or not — stops standing out.

Deliberately absent, because each is a tell of decoration standing in for
design: animated background gradients, gradient-filled text, gradient buttons,
glow effects, decorative iconography, badge clutter, and card grids used to pad
out a page.

## Theming

Three states, not two: explicit **light**, explicit **dark**, and
**follow-system** (the default). System is a real preference, not the absence
of one — collapsing it into a binary silently overrides what someone already
told their OS.

The choice is stored in `localStorage` and applied to `<html data-theme>` by
`initTheme()` *before* React mounts, so there is no flash of the wrong palette.
When set to system the app keeps tracking the OS live, so a machine that
switches to dark at sunset updates the open page.

The dark palette is declared **twice** in `tokens.css` — once under
`prefers-color-scheme` for the automatic case, once under `[data-theme='dark']`
for the explicit one. Plain CSS cannot express "these two selectors share a
body", so they must be kept in sync.

**One source of truth for the page background.** `base.css` owns it via
`--surface-base`; `index.css` sets no colour at all. An earlier version painted
it in both places and the literal quietly beat the token, which looked exactly
like a broken theme toggle. See
[ADR-017](../05-decisions/DECISIONS.md#adr-017--one-source-of-truth-for-the-page-background).

## Colour

### Surfaces

Five steps, close together. Large jumps in surface brightness read as cheap.
`--surface-subtle` separates alternating page sections from the base;
`--surface-raised` is for cards.

| Token | Use |
|---|---|
| `--surface-base` | Page background |
| `--surface-raised` | Cards, selected switch option |
| `--surface-hover` | Hover states |
| `--surface-subtle` | Alternating sections, hero, header, footer |
| `--surface-sunken` | Inset areas: progress track, segmented controls, code blocks |

### Ink

Four steps: `--ink-primary`, `--ink-secondary`, `--ink-tertiary`,
`--ink-inverse`. More steps encourage muddy hierarchy.

### Brand colour

Two accents, taken from the encoding palette itself: `--brand-blue` and
`--brand-red`. The codec writes black, blue, white and red, so the site's
colour *refers to something* rather than being chosen to look nice.

`--brand-gradient` runs blue → red and appears as a hairline: under the hero,
along the top of each stat card, above the footer. Never as a filled surface —
a gradient large enough to notice is the fastest way to make a page look
generated.

Identity colour is spent on: the logo, section eyebrows, step-number chips,
`.swatch__bits`, the current nav item, footer headings, and the accented word
in the hero headline. That is the whole budget.

**State colour is untouched.** Green / amber / red still mean verified /
damaged / failed, and remain the loudest thing on screen when a decode
finishes. ADR-012 was not loosened — identity was given a budget, and it is
deliberately quieter than status.

### Accent

One colour (`--accent`), used only for: focus rings, the active drop zone, and
the progress fill. It is never used for emphasis or decoration.

Note what the accent is *not* used for: the primary button. That is
white-on-dark (`--ink-primary` background, `--ink-inverse` text), which reads as
unmistakably the primary action without spending the accent colour — leaving
accent free to mean "selected" and nothing else.

### State

`--state-verified`, `--state-partial`, `--state-failed`, each with a matching
`-wash`. Functional only.

## Typography

System stack first (`-apple-system`, `Segoe UI`, Inter, …) — what each OS
renders best, and on Apple platforms it *is* the Apple typeface. No web font is
loaded: no network request, no layout shift.

Scale: `--text-xs` 12px → `--text-display` `clamp(2.25rem, …, 3.5rem)`.

Weights 400 / 500 / 600 only. No 700 — semibold at large sizes reads as more
confident than bold.

Negative tracking on large text only (`--tracking-display: -0.025em`). This is
what makes big type look designed rather than merely enlarged.

Numeric data uses `--font-mono` with `font-variant-numeric: tabular-nums`, so
figures do not jitter as they update during a job.

Prose is width-limited (`max-width` in `ch`) wherever it appears. Full-width
body text is one of the fastest ways to make a page feel unconsidered.

## Spacing, radii, elevation

4px base scale, `--space-1` … `--space-9`. Containers: `--layout-max` 1040px,
`--layout-narrow` 680px, which the whole application uses — it is a focused
single-task tool, not a dashboard.

Radii are small and consistent: 5 / 8 / 12px. Nothing is pill-shaped; large
radii on small controls look toylike.

One shadow (`--shadow-sm`), used only to lift the selected switch option. Depth
in this UI comes from luminance, not blur.

## Motion

| Token | Duration | Use |
|---|---|---|
| `--duration-fast` | 120 ms | Hover, colour changes |
| `--duration-normal` | 200 ms | Progress fill, drop-zone state |

Nothing above 200 ms on an interactive response. In a tool, slower reads as lag
rather than polish.

There is exactly **one** `@keyframes` in the entire app: the indeterminate
progress sweep. It runs only while a job is in a phase with no known total.

All animation is decorative, which is what makes it safe to disable wholesale
under `prefers-reduced-motion`.

## Components

### Button

Three variants: `--primary` (white-on-dark), default (hairline border), and
`--ghost` (borderless, secondary ink). 40px minimum height.

There is no size modifier — one button size, used everywhere. A second size
invites a third.

### Card

`--surface-raised`, hairline border, 12px radius, `--space-5` padding.
`.card__header` places a title and an optional action on one row.

### DataList

The key/value rows used by every result panel. Keys in secondary ink, values in
tabular mono, right-aligned — stacking left-aligned below 640px. One component,
so a value is never formatted two ways in two places.

### Notice

Status message: a 2px left rule plus a coloured title. Replaces the earlier
filled banner deliberately — a full-bleed coloured block for every outcome makes
success and failure equally loud, and inflates the visual weight of routine
results.

`data-status` drives the colour: `VERIFIED`, `RECOVERED_WITH_ERRORS`, `FAILED`,
`ERROR`.

### Direction switch

A real `radiogroup` with roving `tabIndex` and arrow-key navigation. It states
what the tool is about to do, so it is a proper radio group, not two buttons
styled to look like a toggle.

### Header

Sticky, translucent with a backdrop blur, hairline bottom border. Holds brand,
primary navigation and the theme control. 60px tall — `--header-height`, which
`scroll-padding-top` also uses so in-page anchors are not hidden beneath it.

### Theme toggle

Three-option segmented control, implemented as a radiogroup with roving
tabIndex and arrow-key navigation. Icon-only, each with an `sr-only` label; the
system option names the currently resolved theme so the label is never a lie.

### Converter

The tool, presented as one raised card: header strip (direction switch), body
(the active panel), footer strip (the local-processing note). It sits in the
hero, so the product is the first thing on the page rather than something behind
a call to action.

### Steps, swatches, stats

The home-page explanation blocks. All three take their numbers from the codec
constants rather than from copy, so they cannot drift out of step with the
software.

### FAQ

Native `<details>`/`<summary>` with a rotating chevron. No JavaScript, keyboard
accessible for free, and findable by the browser's find-in-page.

### Footer

Four columns — brand, product links, project links, privacy statement — over a
legal bar. The privacy note lives here because it is the claim most easily lost
track of elsewhere.

### Drop zone

A real `<button>` wrapping a visually hidden `<input type="file">`, inside a
container that also accepts drops. Dashed border; on drag it becomes a solid
accent border with accent wash. No icon — the button already says what to do.

## Responsive

Three breakpoints, each earning its place:

| Width | What changes |
|---|---|
| ≤ 900px | Hero stacks; tool moves below the copy |
| ≤ 720px | Nav switches to short labels; padding tightens; footer goes two-column |
| ≤ 480px | Brand wordmark hides; swatches and specs go two-column; footer single column |

Plus a `(pointer: coarse)` query that enlarges hit areas independently of
width, since a tablet can be wide *and* finger-driven.

**No hamburger.** Three links fit as short labels; a menu button for three
links is a tap nobody should have to make. At 480px the wordmark is dropped
instead — it is the cheapest thing to lose, and the logo still marks the link,
which keeps its accessible name from the anchor's `aria-label`.

Verified at 375px: no horizontal overflow at any stage of a conversion, and a
full encode → decode round trip completes byte-identically.

## Iconography

One mark, three renderings, all from the same geometry:

- `Logo` (inline SVG) — inherits `currentColor`, used in header and footer.
- `public/favicon.svg` — a rounded tile so it does not vanish against browser
  chrome at 16px.
- `favicon.ico` (16/32/48), `apple-touch-icon.png`, `icon-192/512.png` —
  generated by `npm run icons` from `prototypes/make-icons.mjs`, which draws
  and encodes PNG/ICO by hand rather than adding an image dependency for six
  rectangles.

The raster versions drop the document outline the SVG has: at 16px a 1.8px
stroke is mud, and the four-cell grid is both the more legible and the more
distinctive half of the mark.

## States

| State | Treatment |
|---|---|
| Empty | Drop zone: one primary action, one line of plain-language hint |
| Loading | Staged progress with real counts and a cancel button |
| Success | Data list, then primary download |
| Partial | Amber `Notice`, damage report with byte ranges, de-emphasised download |
| Error | Red `Notice`, plain-language cause, collapsed technical detail |
| Unsupported | `Notice` naming the requirement and which browsers have it |

All implemented; none is a placeholder.
