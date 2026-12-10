# UI Structure

Component inventory and layout. For visual language see
[DESIGN_SYSTEM.md](DESIGN_SYSTEM.md); for reasoning see [UX.md](UX.md).

## Screen map

Two pages, routed through the URL hash. No router dependency: two pages do not
justify one, and a hash needs no server configuration for a static host.

```
App (src/App.js)
├── .skip-link                     first in tab order
├── Header                         brand · nav · theme toggle (sticky)
├── main#main [tabIndex=-1]
│   ├── HomePage                   route: home
│   │   ├── hero + Converter       the tool, above the fold
│   │   ├── #how-it-works          six numbered steps
│   │   ├── #palette               the four symbols, with luma values
│   │   ├── #specifications        stat grid + 1 MB projection
│   │   └── #limits                what it survives / what it does not
│   └── AboutPage                  route: about
│       ├── page hero + prose
│       ├── how it is built
│       ├── #faq
│       └── #contact
└── Footer                         four columns + legal bar
```

Every figure on the home page is computed from the codec constants at render
time — grid size, bytes per frame, parity percentage, projected frames for
1 MB. Hand-written numbers drift away from the software; these cannot.

## Component inventory

| Component | File | Responsibility |
|---|---|---|
| `App` | `src/App.js` | Shell, routing, theme wiring, document title |
| `Header` | `src/ui/components/Header.jsx` | Brand, primary nav, theme control |
| `Footer` | `src/ui/components/Footer.jsx` | Site links and the privacy statement |
| `ThemeToggle` | `src/ui/components/ThemeToggle.jsx` | Light / dark / system radiogroup |
| `Converter` | `src/ui/components/Converter.jsx` | Direction switch + active panel |
| `HomePage` | `src/ui/pages/HomePage.jsx` | Tool, explanation, specs, limits |
| `AboutPage` | `src/ui/pages/AboutPage.jsx` | Project background, FAQ, contact |
| `EncodePanel` | `src/ui/components/EncodePanel.jsx` | File → Video |
| `DecodePanel` | `src/ui/components/DecodePanel.jsx` | Video → File |
| `DropZone` | `src/ui/components/DropZone.jsx` | Accessible file input + drop target |
| `Progress` | `src/ui/components/Progress.jsx` | Bar + stage list |
| `Logo`, `DataList`, `Notice` | `src/ui/components/Primitives.jsx` | Shared pieces |

## Supporting modules

| Module | Responsibility |
|---|---|
| `src/app/useCodecJob.js` | Worker lifecycle, job state machine, stale-message rejection |
| `src/app/stages.js` | Stage definitions and `stageState()` |
| `src/app/format.js` | All value formatting — bytes, durations, percentages, hashes |
| `src/app/useTheme.js` | Theme preference, persistence, and live OS tracking |
| `src/app/useHashRoute.js` | Hash routing, section anchors, scroll behaviour |

Formatting lives in one module so the same value is never formatted two
different ways in two different places.

## Routing

Format: `#/[page]/[section]`, with the page omitted for home.

```
#/                    home
#/how-it-works        home, scrolled to that section
#/about               about
#/about/contact       about, scrolled to that section
```

A plain `#section` cannot serve cross-page links, because a URL has only one
hash — `#/about#contact` is not a valid thing. Carrying the section inside the
single hash is what lets the footer link into a section of the *other* page,
which is exactly what was broken before.

Build hrefs with `href(route, section)` from `useHashRoute.js`. Never hand-write
the hash format: it lives in one place so it can be changed in one place.

## Job state machine

`useCodecJob` exposes `{ state, run, cancel, reset }` with phases:

```
idle ──run()──► running ──┬──► done       (result)
                          ├──► error      (error)
                          └──► cancelled
```

Two details that matter:

- Each job gets an incrementing id, and messages from a superseded job are
  dropped. Without this, a cancelled encode's late progress messages overwrite
  a newly started job's state.
- `reset()` bumps the id for the same reason, and the worker is terminated on
  unmount — a leaked worker holding a half-encoded video keeps hundreds of
  megabytes alive.

## Object URL lifecycle

Both result panels create an object URL for download inside an effect and
revoke it in the cleanup. One per encode adds up quickly; this is a real leak
if forgotten.

## Responsive behaviour

The workspace is constrained to `--layout-narrow` (680px) — a focused
single-task tool, not a dashboard.

Below 640px: reduced vertical rhythm, the direction switch goes full width with
equal-flex options, and `DataList` rows stack with left-aligned values. The
primary workflow is fully usable on a phone; the constraint is device memory,
not layout.

## Where UI must not go

The UI must not contain codec logic. It reads results and formats them; it does
not interpret bytes, classify pixels, or decide what "verified" means. That
decision belongs to the decoder, which returns a status the UI renders.

Concretely: `src/ui/**` and `src/app/**` may import from `src/core/constants.js`
and `src/core/frames/layout.js` for display purposes (profile lists, capacity
figures), and must not import the encoder, decoder or ECC modules directly —
those are the worker's business.
