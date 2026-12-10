// Minimal hash routing with section anchors.
//
// The site has two pages, which does not justify a router dependency — and a
// hash needs no server configuration, which matters for a static app that may
// be hosted anywhere.
//
// The format is `#/[page]/[section]`, with the page omitted for home:
//
//   #/                     home
//   #/how-it-works         home, scrolled to that section
//   #/about                about
//   #/about/contact        about, scrolled to that section
//
// A plain `#section` cannot be used for cross-page links, because a URL has
// only one hash — `#/about#contact` is not a thing. Making the section part of
// the single hash is what lets the footer link into a section of the *other*
// page.

import { useCallback, useEffect, useState } from 'react';

/** Pages that own a URL. Anything else in the first segment is a home section. */
export const ROUTES = ['home', 'about'];

function parse() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  const [first = '', ...rest] = raw.split('/').filter(Boolean);

  if (first === '') return { route: 'home', section: null };
  if (ROUTES.includes(first)) return { route: first, section: rest[0] ?? null };
  // Not a known page, so treat it as a section of the home page. This is what
  // makes `#/how-it-works` work as a readable URL.
  return { route: 'home', section: first };
}

export function useHashRoute() {
  const [state, setState] = useState(parse);

  useEffect(() => {
    const onChange = () => setState(parse());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  // Scrolling happens after the route's content has rendered, otherwise the
  // target element does not exist yet. Runs on every change — including
  // navigating to the same page without a section, which returns to the top.
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const behavior = reduced ? 'auto' : 'smooth';

    if (!state.section) {
      window.scrollTo({ top: 0, behavior });
      return undefined;
    }

    // One frame is enough for React to have committed the new page.
    const id = requestAnimationFrame(() => {
      const target = document.getElementById(state.section);
      if (target) target.scrollIntoView({ behavior, block: 'start' });
      else window.scrollTo({ top: 0, behavior });
    });
    return () => cancelAnimationFrame(id);
  }, [state]);

  const navigate = useCallback((route, section) => {
    const path = route === 'home' ? '' : route;
    window.location.hash = `/${[path, section].filter(Boolean).join('/')}`;
  }, []);

  return { ...state, navigate };
}

/** Builds an href for the hash router. Use everywhere instead of raw strings. */
export function href(route, section) {
  const path = route === 'home' ? '' : route;
  return `#/${[path, section].filter(Boolean).join('/')}`;
}
