// Site footer.
//
// Every link goes through `href()` so the hash format lives in exactly one
// place. Section links carry their page with them, which is what makes them
// work from either page rather than only from the one that owns the section.

import { Logo } from './Primitives.jsx';
import { href } from '../../app/useHashRoute.js';
import { CONTACT_EMAIL, contactMailto } from '../../app/site.js';

const COLUMNS = [
  {
    heading: 'Product',
    label: 'Product',
    links: [
      { label: 'Converter', to: href('home') },
      { label: 'How it works', to: href('home', 'how-it-works') },
      { label: 'The encoding', to: href('home', 'palette') },
      { label: 'Specifications', to: href('home', 'specifications') },
      { label: 'Limits', to: href('home', 'limits') },
    ],
  },
  {
    heading: 'Project',
    label: 'Project',
    links: [
      { label: 'About', to: href('about') },
      { label: 'How it is built', to: href('about', 'built') },
      { label: 'FAQ', to: href('about', 'faq') },
      { label: 'Contact', to: href('about', 'contact') },
      // Labelled rather than spelled out: the address is long enough to wrap a
      // footer column. The title reveals it without a click.
      { label: 'Email us', to: contactMailto('File Alchemy'), title: CONTACT_EMAIL },
    ],
  },
];

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <a className="brand" href={href('home')}>
            <Logo />
            <span className="brand__name">File Alchemy</span>
          </a>
          <p className="site-footer__tagline">
            Store any file as a playable video, and get it back byte for byte.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <nav className="site-footer__col" aria-label={col.label} key={col.heading}>
            <h2 className="site-footer__heading">{col.heading}</h2>
            {col.links.map((link) => (
              <a key={link.label} href={link.to} title={link.title}>
                {link.label}
              </a>
            ))}
          </nav>
        ))}

        <div className="site-footer__col">
          <h2 className="site-footer__heading">Privacy</h2>
          <p className="site-footer__note">
            Files never leave your browser. No server, no upload, no analytics — encoding,
            decoding and verification all run locally in a worker.
          </p>
        </div>
      </div>

      <div className="site-footer__bar">
        <p>An experimental data-transmission system. Not affiliated with any video platform.</p>
        <p className="mono">Protocol v2 · Reed-Solomon GF(256) · SHA-256 verified</p>
      </div>
    </footer>
  );
}
