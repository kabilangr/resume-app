import React, { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { ThemeProvider } from '../hooks/useTheme';
import { HeroLights } from './HeroLights';

// jsdom has no WebGL, so the Three.js scene is replaced by a stub that reports its first frame.
jest.mock('./FairyLightsScene', () => {
  const { useEffect } = jest.requireActual('react');
  return function FakeScene({ onReady, active }) {
    useEffect(() => {
      if (onReady) onReady();
    }, [onReady]);
    return <canvas data-testid="scene" data-active={String(active)} />;
  };
});

const DESKTOP = '(hover: hover) and (pointer: fine) and (min-width: 768px)';
const REDUCED = '(prefers-reduced-motion: reduce)';

function Hero() {
  const ref = useRef(null);
  return (
    <section id="hero" ref={ref}>
      <HeroLights heroRef={ref} />
    </section>
  );
}

const renderHero = () =>
  render(
    <ThemeProvider>
      <Hero />
    </ThemeProvider>
  );

// Runs the load + idle wait and lets the lazy chunk resolve.
const settle = async () => {
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
  await act(async () => {
    await Promise.resolve();
    jest.runOnlyPendingTimers();
  });
};

let getContext;
beforeEach(() => {
  jest.useFakeTimers();
  window.WebGLRenderingContext = function WebGLRenderingContext() {};
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = () => ({});
  delete window.requestIdleCallback;
});

afterEach(() => {
  jest.useRealTimers();
  delete window.WebGLRenderingContext;
  HTMLCanvasElement.prototype.getContext = getContext;
});

describe('hero fairy lights (WebGL)', () => {
  test('mounts on a desktop pointer with WebGL, then marks the hero so the CSS bokeh steps aside', async () => {
    global.__setMatchMedia({ [DESKTOP]: true });
    const { findByTestId } = renderHero();
    await settle();
    expect(await findByTestId('scene')).toBeInTheDocument();
    const hero = document.getElementById('hero');
    expect(hero).toHaveClass('hero--lights');
    expect(hero.querySelector('.hero__lights')).toHaveAttribute('aria-hidden', 'true');
  });

  test('pauses rendering while the hero is off-screen', async () => {
    global.__setMatchMedia({ [DESKTOP]: true });
    const { findByTestId } = renderHero();
    await settle();
    const scene = await findByTestId('scene');
    expect(scene).toHaveAttribute('data-active', 'true');
    act(() => global.__fireIntersection(false));
    expect(scene).toHaveAttribute('data-active', 'false');
    act(() => global.__fireIntersection(true));
    expect(scene).toHaveAttribute('data-active', 'true');
  });

  test('stays off with reduced motion', async () => {
    global.__setMatchMedia({ [DESKTOP]: true, [REDUCED]: true });
    renderHero();
    await settle();
    expect(document.querySelector('.hero__lights')).toBeNull();
    expect(document.getElementById('hero')).not.toHaveClass('hero--lights');
  });

  test('stays off on touch and phone layouts (mobile animation budget)', async () => {
    global.__setMatchMedia({ [DESKTOP]: false });
    renderHero();
    await settle();
    expect(document.querySelector('.hero__lights')).toBeNull();
  });

  test('stays off without WebGL', async () => {
    global.__setMatchMedia({ [DESKTOP]: true });
    delete window.WebGLRenderingContext;
    renderHero();
    await settle();
    expect(document.querySelector('.hero__lights')).toBeNull();
  });
});
