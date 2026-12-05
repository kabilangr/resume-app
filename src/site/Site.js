import React, { useEffect } from 'react';
import { HASH_ALIASES } from '../utils/Constants';
import Nav from './Nav';
import Hero from './Hero';
import Stage from './Stage';
import About from './About';
import Skills from './Skills';
import Work from './Work';
import Projects from './Projects';
import Contact from './Contact';
import Footer from './Footer';
import GridUI from './GridUI';
import { startPosterUI } from './posterUI';
import { startPoster } from './poster';

// Static markup: memoised so route/popstate re-renders never touch the DOM
// that posterUI.js and poster.js drive imperatively.
export const SiteMarkup = React.memo(function SiteMarkup() {
  return (
    <>
      <Nav />
      <main id="main" className="layout" tabIndex={-1}>
        <Hero />
        <Stage />
        <About />
        <Skills />
        <Work />
        <Projects />
        <Contact />
      </main>
      <Footer />
      <GridUI />
    </>
  );
});

export default function Site() {
  useEffect(() => {
    const loc = window.location;
    let id = '';
    try {
      id = decodeURIComponent((loc.hash || '').slice(1));
    } catch (e) {
      id = (loc.hash || '').slice(1);
    }
    if (id && Object.prototype.hasOwnProperty.call(HASH_ALIASES, id)) {
      id = HASH_ALIASES[id];
      window.history.replaceState(window.history.state, '', loc.pathname + loc.search + '#' + id);
    }

    const a = startPosterUI();
    const b = startPoster();

    let timer = 0;
    if (id) {
      timer = window.setTimeout(() => {
        const el = document.getElementById(id);
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView();
      }, 0);
    }

    return () => {
      window.clearTimeout(timer);
      if (typeof b === 'function') b();
      if (typeof a === 'function') a();
    };
  }, []);

  return <SiteMarkup />;
}
