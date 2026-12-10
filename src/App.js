// App shell: header, routed page, footer.

import { useEffect } from 'react';

import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/app.css';
import './ui/styles/brand.css';

import { Header } from './ui/components/Header.jsx';
import { Footer } from './ui/components/Footer.jsx';
import { HomePage } from './ui/pages/HomePage.jsx';
import { AboutPage } from './ui/pages/AboutPage.jsx';
import { useTheme } from './app/useTheme.js';
import { useHashRoute } from './app/useHashRoute.js';

const TITLES = {
  home: 'File Alchemy — Store any file as a video',
  about: 'About — File Alchemy',
};

export default function App() {
  const { theme, setTheme, resolved } = useTheme();
  const { route, section } = useHashRoute();

  // The document title is the only thing outside React's tree that has to
  // follow the route; without it, browser history entries are indistinguishable.
  useEffect(() => {
    document.title = TITLES[route] ?? TITLES.home;
  }, [route]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <div className="shell">
        <Header route={route} section={section} theme={theme} resolvedTheme={resolved} onThemeChange={setTheme} />

        <main className="main" id="main" tabIndex={-1}>
          {route === 'about' ? <AboutPage /> : <HomePage />}
        </main>

        <Footer />
      </div>
    </>
  );
}
