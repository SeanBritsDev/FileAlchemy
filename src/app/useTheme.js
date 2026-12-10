// Theme preference: light, dark, or follow the operating system.
//
// "System" is a real third state, not the absence of a choice. It is the
// default, and it keeps tracking the OS if that changes while the page is
// open — someone whose machine switches to dark at sunset should see the page
// follow, without having to reload.
//
// The choice is applied by setting `data-theme` on <html>; CSS does the rest
// (see tokens.css). Nothing here knows any colours.

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'file-alchemy:theme';
export const THEMES = ['light', 'dark', 'system'];

function readStored() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return THEMES.includes(value) ? value : 'system';
  } catch {
    // Private browsing and some embedded webviews throw on localStorage.
    return 'system';
  }
}

function apply(theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

export function useTheme() {
  const [theme, setThemeState] = useState(readStored);

  // Resolved theme is what the user actually sees, which for 'system' depends
  // on the OS. Components need it to label the toggle honestly.
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return undefined;
    const onChange = (e) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    apply(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Preference simply will not persist; the session still works.
    }
  }, [theme]);

  const setTheme = useCallback((next) => {
    if (THEMES.includes(next)) setThemeState(next);
  }, []);

  return {
    theme,
    setTheme,
    resolved: theme === 'system' ? (systemDark ? 'dark' : 'light') : theme,
  };
}

/**
 * Applies the stored theme before React mounts, so there is no flash of the
 * wrong palette on load. Called from index.js.
 */
export function initTheme() {
  apply(readStored());
}
