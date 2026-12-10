// About + contact.
//
// Written as an honest account of an experimental project rather than as
// company boilerplate. There is no team page, no founding story and no
// customer logos, because there is no company — inventing one would be the
// fastest way to make everything else on the site less believable.

import { CONTACT_EMAIL, contactMailto } from '../../app/site.js';

const FAQ = [
  {
    q: 'Is this actually useful, or is it a toy?',
    a: 'Both, honestly. The engineering is real — byte-exact reconstruction, Reed-Solomon error correction, checksum verification at three levels — and it is verified by an automated test suite on every change. Whether storing files as video is *useful* depends entirely on whether you have somewhere that accepts video and nothing else. It is best described as a working experiment.',
  },
  {
    q: 'Why is the video so much bigger than my file?',
    a: 'Because every frame is a keyframe, the encoding is deliberately redundant, and the whole stream is written three times. Those three choices are what make damaged video recoverable. Compression and recoverability pull in opposite directions, and this project chooses recoverability every time.',
  },
  {
    q: 'Can I upload the video to a social platform and get my file back?',
    a: 'Unverified, so no promises. The encoding survives every kind of damage we can simulate — heavy re-compression, rescaling, colour shifts, blur, noise, destroyed regions and a quarter of the frames going missing — and it survives a real browser H.264 encode. But no upload to an actual platform has been tested end to end, so no claim is made about any specific service.',
  },
  {
    q: 'What happens if the video gets damaged beyond repair?',
    a: 'You are told. Every decode ends in a SHA-256 comparison against the digest recorded at encode time. A partial recovery is labelled as damaged, shows exactly which byte ranges are missing, and its download is deliberately de-emphasised. A corrupted file is never presented as a successful one.',
  },
  {
    q: 'Do my files get uploaded anywhere?',
    a: 'No. There is no server in this application — not a disabled one, not an optional one. Reading, encoding, decoding and verification all happen in a Web Worker inside your browser tab. You can watch the network tab and see nothing leave.',
  },
  {
    q: 'Why does it only work in Chrome, Edge and Opera?',
    a: 'It needs the WebCodecs API to encode and decode video frames, which Safari and Firefox support incompletely. There is no fallback: a WebAssembly encoder would be the only route, and that is a large undertaking that has not been justified yet.',
  },
  {
    q: 'What is the largest file I can convert?',
    a: 'In practice a few megabytes, and the binding constraint is time rather than memory: a 1 MB file makes roughly 3,400 frames and takes about a minute to encode. Faster frame generation is the single biggest improvement outstanding.',
  },
];

const STACK = [
  ['Codec', 'Plain JavaScript, no framework, no DOM. Runs identically in the browser and in Node, which is how byte-exactness is tested without a browser.'],
  ['Error correction', 'Reed-Solomon over GF(256), interleaved, with erasure hints from the pixel sampler — hand-written and verified at its exact theoretical limits.'],
  ['Video', 'WebCodecs for encoding and decoding, mp4-muxer and mp4box.js for the container.'],
  ['Interface', 'React, with all heavy work in a Web Worker so the page never freezes and every job can be cancelled.'],
];

export function AboutPage() {
  return (
    <>
      <section className="page-hero">
        <div className="page-hero__inner">
          <p className="eyebrow">About</p>
          <h1 className="page-hero__title">An experiment in storing data as video.</h1>
          <p className="page-hero__lede">
            File Alchemy started from a simple observation: video is one of the few formats that
            almost everywhere on the internet will accept, store, and hand back to you. If
            arbitrary data could be made to survive that round trip, a video becomes a container
            for anything.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="prose">
          <h2>The hard part</h2>
          <p>
            Getting bytes into pixels is easy. The difficulty is that <em>playable video</em> and{' '}
            <em>unmodified bytes</em> are not the same thing. Platforms transcode, rescale,
            recompress, subsample colour and drop frames. A naïve one-bit-per-pixel scheme is
            destroyed by any one of those.
          </p>
          <p>
            So essentially all of the engineering here is about surviving damage: large cells
            aligned to the codec&rsquo;s own transform blocks, colours chosen and ordered so the
            likeliest misread is the cheapest one, Reed-Solomon parity interleaved across each
            frame, every frame independently decodable, and the whole stream written three times
            so that missing frames are recoverable rather than fatal.
          </p>
          <p>
            Every one of those decisions was measured rather than assumed, and several of the
            measurements overturned what seemed obvious beforehand. Using more colours to carry
            more data per frame, for instance, makes the video <em>larger</em>, not smaller.
          </p>

          <h2>The one rule</h2>
          <p>
            Everything in the project protects a single property:{' '}
            <code>decode(encode(file)) === file</code>, verified byte for byte. A feature that
            risks that is not a feature. If reconstruction cannot be verified, the interface says
            so plainly and does not dress the result up as a success.
          </p>

          <h2>Honest about what is unproven</h2>
          <p>
            Resilience is measured against simulated damage and against a real browser H.264
            encode. It has <strong>not</strong> been validated against an upload to a real video
            platform, and the damage simulator is likely optimistic in exactly the dimension the
            decoder depends on. That is why you will not find a claim on this site that any
            particular service will work — it has not been tested, so it is not asserted.
          </p>
        </div>
      </section>

      <section className="section section--alt" id="built">
        <div className="section__head">
          <p className="eyebrow">Built with</p>
          <h2 className="section__title">How it is put together</h2>
        </div>
        <dl className="stack-list">
          {STACK.map(([term, desc]) => (
            <div className="stack-list__row" key={term}>
              <dt>{term}</dt>
              <dd>{desc}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="section" id="faq">
        <div className="section__head">
          <p className="eyebrow">FAQ</p>
          <h2 className="section__title">Questions worth asking</h2>
        </div>
        <div className="faq">
          {FAQ.map((item) => (
            <details className="faq__item" key={item.q}>
              <summary>
                {item.q}
                <ChevronIcon />
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="section section--alt" id="contact">
        <div className="contact">
          <div>
            <p className="eyebrow">Contact</p>
            <h2 className="section__title">Get in touch</h2>
            <p className="section__lede">
              Bug reports, results from a real platform upload, or questions about the protocol
              are all welcome — the platform results especially, since that is the biggest open
              question in the project.
            </p>
          </div>
          <div className="contact__card">
            <p className="contact__label">Email</p>
            <p className="contact__value">
              {/* A mailto rather than plain text: it is one tap on a phone, and
                  the prefilled subject saves a round trip asking what this is
                  about. */}
              <a href={contactMailto('File Alchemy')}>
                {CONTACT_EMAIL}
              </a>
            </p>
            <p className="contact__note">
              If you are reporting a decode failure, the diagnostics panel under any error message
              contains the detail worth pasting in.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

function ChevronIcon() {
  return (
    <svg className="faq__chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="m4.5 6.25 3.5 3.5 3.5-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
