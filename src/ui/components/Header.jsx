// Site header: brand, primary navigation, theme control.
//
// The nav collapses to icon-free short labels on small screens rather than
// hiding behind a hamburger — three items fit, and a menu button for three
// links is a tap nobody should have to make.

import { Logo } from './Primitives.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { href } from '../../app/useHashRoute.js';

const NAV = [
  { label: 'Converter', short: 'Convert', to: href('home'), route: 'home', section: null },
  { label: 'How it works', short: 'How', to: href('home', 'how-it-works'), route: 'home', section: 'how-it-works' },
  { label: 'About', short: 'About', to: href('about'), route: 'about', section: null },
];

export function Header({ route, section, theme, resolvedTheme, onThemeChange }) {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <a className="brand" href={href('home')} aria-label="File Alchemy, home">
          <Logo />
          <span className="brand__name">File Alchemy</span>
        </a>

        <nav className="site-nav" aria-label="Primary">
          {NAV.map((item) => {
            // A section link is only "current" when that section is the one
            // being viewed; the bare page link is current when no section is.
            const isCurrent =
              route === item.route &&
              (item.section ? section === item.section : section === null);
            return (
              <a
                key={item.label}
                className="site-nav__link"
                href={item.to}
                aria-current={isCurrent ? 'page' : undefined}
              >
                <span className="site-nav__full">{item.label}</span>
                <span className="site-nav__short">{item.short}</span>
              </a>
            );
          })}
        </nav>

        <ThemeToggle value={theme} resolved={resolvedTheme} onChange={onThemeChange} />
      </div>
    </header>
  );
}
