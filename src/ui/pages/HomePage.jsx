// Home: the tool first, then the explanation.
//
// Everything factual on this page is computed from the codec's own constants
// rather than typed in, so the marketing cannot drift away from the software.

import { Converter } from '../components/Converter.jsx';
import { ENCODE_PROFILE_KEY, getProfile, PALETTES } from '../../core/constants.js';
import { computeLayout } from '../../core/frames/layout.js';
import { formatBytes, formatDuration, projectEncode } from '../../app/format.js';

const PROFILE = getProfile(ENCODE_PROFILE_KEY);
const LAYOUT = computeLayout(PROFILE);

const STEPS = [
  {
    n: '01',
    title: 'Your file is split into records',
    body: 'The bytes are cut into fixed-size records. Each one carries its own byte offset — where it belongs in the original file — plus a CRC-32 checksum.',
  },
  {
    n: '02',
    title: 'Error correction is added',
    body: `Reed-Solomon parity is computed over each record and interleaved across the frame, so a burst of damage is spread thin rather than concentrated. ${Math.round((PROFILE.parity / 255) * 100)}% of every frame is parity.`,
  },
  {
    n: '03',
    title: 'Records become coloured cells',
    body: `Each pair of bits becomes one ${PROFILE.cellSize}px cell in one of four colours. A frame holds ${LAYOUT.gridCols}×${LAYOUT.gridRows} cells — ${formatBytes(LAYOUT.dataBytesPerFrame)} of your file.`,
  },
  {
    n: '04',
    title: 'Frames become a video',
    body: 'Every frame is encoded as a keyframe, so each one stands alone. The whole stream is written three times, which is what lets it survive frames going missing.',
  },
  {
    n: '05',
    title: 'Reading it back',
    body: 'The decoder finds the registration ring in each frame, measures it to work out the scale, averages the centre of every cell and matches it to the nearest colour.',
  },
  {
    n: '06',
    title: 'Verified, or clearly not',
    body: 'Reassembled bytes are hashed with SHA-256 and compared to the digest taken before encoding. Anything short of an exact match is reported as damaged, never as success.',
  },
];

const SURVIVES = [
  ['Re-compression', 'Heavy quantisation, right down to visibly blocky output.'],
  ['Rescaling', 'Downscaled to 50%, or decoded directly at 640×360.'],
  ['Colour shifts', 'Brightness, contrast, gamma curves, limited-range conversion.'],
  ['Chroma subsampling', '4:2:0, which every mainstream delivery codec applies.'],
  ['Blur and noise', 'Softening and additive noise up to σ22.'],
  ['Destroyed regions', 'A 300×200 block obliterated in every single frame.'],
  ['Dropped frames', 'A quarter of the video removed in one contiguous run.'],
  ['Reordered frames', 'Frames shuffled arbitrarily, or duplicated.'],
];

export function HomePage() {
  const oneMb = projectEncode(LAYOUT, PROFILE, 1_000_000);
  const palette = PALETTES[PROFILE.palette];

  return (
    <>
      <section className="hero">
        <div className="hero__inner">
          <div className="hero__copy">
            <p className="eyebrow">File → Video → File</p>
            <h1 className="hero__title">
              Any file, stored as a <span className="accent">video</span>.
            </h1>
            <p className="hero__lede">
              File Alchemy writes your file&rsquo;s raw bytes into the pixels of a playable video,
              then reads them back out and checks the result against a SHA-256 taken before
              encoding. You always know whether you got the original back.
            </p>
          </div>

          <div className="hero__tool">
            <Converter />
          </div>
        </div>
      </section>

      <section className="section" id="how-it-works">
        <div className="section__head">
          <p className="eyebrow">How it works</p>
          <h2 className="section__title">Six steps, no magic</h2>
          <p className="section__lede">
            The file is not described by the video. The file <em>is</em> the video — every byte
            lives in the pixels.
          </p>
        </div>

        <ol className="steps">
          {STEPS.map((step) => (
            <li className="step" key={step.n}>
              <span className="step__n" aria-hidden="true">
                {step.n}
              </span>
              <div>
                <h3 className="step__title">{step.title}</h3>
                <p className="step__body">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="section section--alt" id="palette">
        <div className="section__head">
          <p className="eyebrow">The encoding</p>
          <h2 className="section__title">Four colours, two bits each</h2>
          <p className="section__lede">
            Colours are ordered so the two closest in brightness differ by a single bit. The most
            likely misread therefore costs one bit rather than two — meaningfully cheaper for the
            error correction to repair.
          </p>
        </div>

        <div className="swatches">
          {palette.colors.map((rgb, i) => {
            const luma = Math.round(0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]);
            const names = ['Black', 'Blue', 'White', 'Red'];
            return (
              <div className="swatch" key={names[i]}>
                <div
                  className="swatch__chip"
                  style={{ background: `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})` }}
                  aria-hidden="true"
                />
                <p className="swatch__bits mono">{i.toString(2).padStart(2, '0')}</p>
                <p className="swatch__name">{names[i]}</p>
                <p className="swatch__meta mono">luma {luma}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section" id="specifications">
        <div className="section__head">
          <p className="eyebrow">Specifications</p>
          <h2 className="section__title">What it actually produces</h2>
        </div>

        <div className="spec-grid">
          <Stat label="Frame" value={`${PROFILE.width}×${PROFILE.height}`} note={`${PROFILE.frameRate} fps, every frame a keyframe`} />
          <Stat label="Cell size" value={`${PROFILE.cellSize} px`} note="One H.264 macroblock" />
          <Stat label="Grid" value={`${LAYOUT.gridCols} × ${LAYOUT.gridRows}`} note={`${(LAYOUT.cellCount).toLocaleString()} cells per frame`} />
          <Stat label="Payload" value={formatBytes(LAYOUT.dataBytesPerFrame)} note="Per frame, after parity and headers" />
          <Stat label="Parity" value={`${Math.round((PROFILE.parity / 255) * 100)}%`} note="Reed-Solomon over GF(256)" />
          <Stat label="Redundancy" value={`${PROFILE.passes}×`} note="Whole stream repeated" />
        </div>

        <div className="callout">
          <h3 className="callout__title">A 1 MB file, end to end</h3>
          <div className="callout__stats">
            <span>
              <strong>{oneMb.totalFrames.toLocaleString()}</strong> frames
            </span>
            <span>
              <strong>{formatDuration(oneMb.videoSeconds)}</strong> of video
            </span>
            <span>
              <strong>≈{formatDuration(oneMb.encodeSeconds)}</strong> to encode
            </span>
          </div>
          <p className="callout__note">
            File Alchemy does not compress — it inflates, deliberately, in exchange for
            recoverability. Encode time, not memory, is the practical ceiling on file size today.
          </p>
        </div>
      </section>

      <section className="section section--alt" id="limits">
        <div className="section__head">
          <p className="eyebrow">Robustness</p>
          <h2 className="section__title">What it survives</h2>
          <p className="section__lede">
            Each of these is a test in the repository, run against simulated damage. Every one
            recovers the original file byte for byte.
          </p>
        </div>

        <ul className="checks">
          {SURVIVES.map(([title, body]) => (
            <li className="check" key={title}>
              <CheckIcon />
              <div>
                <h3 className="check__title">{title}</h3>
                <p className="check__body">{body}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="callout callout--warn">
          <h3 className="callout__title">And what it does not</h3>
          <ul className="callout__list">
            <li>
              <strong>Greyscale conversion.</strong> Blue and red sit close together in
              brightness, so removing colour entirely collapses them. Chroma subsampling is fine;
              actual desaturation is not.
            </li>
            <li>
              <strong>Rotation, cropping or a photo of a screen.</strong> The decoder needs the
              registration ring intact and square-on.
            </li>
            <li>
              <strong>Real platform uploads — untested.</strong> Everything above is measured
              against simulated damage and a real browser H.264 encode. No upload to an actual
              video platform has been verified, so no such claim is made.
            </li>
          </ul>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="stat">
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
      <p className="stat__note">{note}</p>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg className="check__icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="m3.5 8.5 3 3 6-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
