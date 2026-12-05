import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import { useTheme } from '../hooks/useTheme';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { hasWebGL, saveData } from '../utils/webgl';

// Three.js and R3F live in their own chunk, fetched only after the page has loaded and gone idle,
// so the hero image stays the LCP element and the only preload.
const FairyLightsScene = lazy(() => import(/* webpackChunkName: "fairy-lights" */ './FairyLightsScene'));

// Desktop pointers only: phones and tablets keep the CSS bokeh (mobile animation budget).
const DESKTOP = '(hover: hover) and (pointer: fine) and (min-width: 768px)';

const matches = (q) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches;

// A failed chunk load or a shader error leaves the CSS fallback in place instead of breaking the hero.
class SceneBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    if (this.props.onError) this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// Waits for load + idle, then mounts the scene. Toggles `hero--lights` on the hero so CSS can
// swap the bokeh and dot grid for the 3D lights, and pauses rendering while the hero is off-screen.
export function HeroLights({ heroRef }) {
  const { theme } = useTheme();
  const reduced = usePrefersReducedMotion();
  const [eligible, setEligible] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    if (reduced || saveData() || !matches(DESKTOP) || !hasWebGL()) return undefined;
    let idle;
    const start = () => {
      const ric = window.requestIdleCallback || ((cb) => window.setTimeout(cb, 200));
      idle = ric(() => setEligible(true), { timeout: 2500 });
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    // Pointer type can change (a laptop docked to a touch screen); re-check on change.
    const mql = window.matchMedia(DESKTOP);
    const onChange = () => { if (!mql.matches) setEligible(false); };
    if (mql.addEventListener) mql.addEventListener('change', onChange);
    return () => {
      window.removeEventListener('load', start);
      if (idle && window.cancelIdleCallback) window.cancelIdleCallback(idle);
      if (mql.removeEventListener) mql.removeEventListener('change', onChange);
    };
  }, [reduced]);

  useEffect(() => {
    const el = heroRef.current;
    if (!eligible || !el || typeof window.IntersectionObserver !== 'function') return undefined;
    const io = new window.IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) setInView(e.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [eligible, heroRef]);

  const on = eligible && !failed && !reduced;
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return undefined;
    el.classList.toggle('hero--lights', on && ready);
    return () => el.classList.remove('hero--lights');
  }, [on, ready, heroRef]);

  if (!on) return null;
  return (
    <div className={`hero__lights${ready ? ' is-ready' : ''}`} aria-hidden="true">
      <SceneBoundary onError={() => setFailed(true)}>
        <Suspense fallback={null}>
          <FairyLightsScene theme={theme} active={inView} onReady={() => setReady(true)} onLost={() => setFailed(true)} />
        </Suspense>
      </SceneBoundary>
    </div>
  );
}

export default HeroLights;
