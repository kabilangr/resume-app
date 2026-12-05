import React from 'react';
import { act, render } from '@testing-library/react';
import { ThemeProvider } from '../hooks/useTheme';
import { ContactBot } from './ContactBot';

// jsdom has no WebGL: the Three.js scene is replaced by a stub that reports its first frame.
jest.mock('./RobotScene', () => {
  const { useEffect } = jest.requireActual('react');
  return function FakeRobot({ onReady, inView, reduced }) {
    useEffect(() => {
      if (onReady) onReady();
    }, [onReady]);
    return <canvas data-testid="robot" data-in-view={String(inView)} data-reduced={String(reduced)} />;
  };
});

const REDUCED = '(prefers-reduced-motion: reduce)';

const renderBot = () =>
  render(
    <ThemeProvider>
      <ContactBot />
    </ThemeProvider>
  );

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

let getContext;
beforeEach(() => {
  window.WebGLRenderingContext = function WebGLRenderingContext() {};
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = () => ({});
});

afterEach(() => {
  delete window.WebGLRenderingContext;
  HTMLCanvasElement.prototype.getContext = getContext;
  delete navigator.connection;
});

describe('contact robot (WebGL)', () => {
  test('always shows the static logo head in a fixed box, decorative', () => {
    delete window.WebGLRenderingContext;
    const { container } = renderBot();
    const wrap = container.querySelector('.contact__bot-wrap');
    expect(wrap).toHaveAttribute('aria-hidden', 'true');
    expect(wrap.querySelector('.contact__bot svg.contact__bot-mark')).toBeInTheDocument();
    expect(wrap.querySelector('.contact__bot-scene')).toBeNull();
  });

  test('mounts the 3D head only once the panel is near the viewport, then marks it ready', async () => {
    const { container, findByTestId } = renderBot();
    expect(container.querySelector('.contact__bot-scene')).toBeNull();
    act(() => global.__fireIntersection(true));
    await flush();
    const robot = await findByTestId('robot');
    expect(robot).toHaveAttribute('data-in-view', 'true');
    expect(container.querySelector('.contact__bot')).toHaveClass('is-ready');
  });

  test('works on touch screens too (renders on demand, no idle cost)', async () => {
    global.__setMatchMedia({ '(hover: hover)': false, '(hover: hover) and (pointer: fine)': false, '(hover: none)': true });
    const { findByTestId } = renderBot();
    act(() => global.__fireIntersection(true));
    await flush();
    expect(await findByTestId('robot')).toBeInTheDocument();
  });

  test('passes reduced motion through and words the hint for it', async () => {
    global.__setMatchMedia({ [REDUCED]: true });
    const { container, findByTestId } = renderBot();
    act(() => global.__fireIntersection(true));
    await flush();
    expect(await findByTestId('robot')).toHaveAttribute('data-reduced', 'true');
    expect(container.querySelector('.contact__bot-hint')).toHaveTextContent('drag to turn me');
  });

  test('stays 2D with Save-Data on', async () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    const { container } = renderBot();
    act(() => global.__fireIntersection(true));
    await flush();
    expect(container.querySelector('.contact__bot-scene')).toBeNull();
  });
});
