import React, { StrictMode } from 'react';
import fs from 'fs';
import path from 'path';
import { render, act } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import Site, { SiteMarkup } from './Site';

const B2 = path.join(__dirname, '..', '..', 'docs', 'site-build', 'redesign-b2', 'index.html');

const norm = (el) => {
  const clone = el.cloneNode(true);
  clone.querySelectorAll('canvas#gl').forEach((c) => c.remove());
  const walk = (n) => {
    if (n.nodeType === 3) {
      n.nodeValue = n.nodeValue.replace(/\s+/g, ' ');
      return;
    }
    if (n.nodeType === 8) {
      n.parentNode.removeChild(n);
      return;
    }
    if (n.nodeType !== 1) return;
    const attrs = Array.from(n.attributes).map((a) => [a.name, a.value.replace(/\.\/assets\//g, '/img/portrait/').replace(/\s+/g, ' ').trim()]);
    attrs.sort((a, b) => a[0].localeCompare(b[0]));
    attrs.forEach(([k]) => n.removeAttribute(k));
    attrs.forEach(([k, v]) => n.setAttribute(k, v));
    Array.from(n.childNodes).forEach(walk);
  };
  walk(clone);
  // drop whitespace-only text nodes and trim the rest
  const trim = (n) => {
    Array.from(n.childNodes).forEach((c) => {
      if (c.nodeType === 3) {
        const v = c.nodeValue.trim();
        if (!v) n.removeChild(c);
        else c.nodeValue = v;
      } else trim(c);
    });
  };
  trim(clone);
  return clone.outerHTML;
};

const PARTS = ['header.nav', '#top', '.stage-col', '#about', '#skills', '#work', '#projects', '#contact', 'footer.foot'];

const cleanLeftovers = () => {
  expect(window.__poster).toBeUndefined();
  expect(window.__posterUI).toBeUndefined();
  ['has-ink', 'hs-anim', 'is-still', 'is-folded'].forEach((c) => expect(document.documentElement).not.toHaveClass(c));
};

let errorSpy;
beforeEach(() => {
  errorSpy = jest.spyOn(console, 'error');
});
afterEach(() => {
  expect(errorSpy).not.toHaveBeenCalled();
});

describe('markup parity with B2', () => {
  const b2 = new DOMParser().parseFromString(fs.readFileSync(B2, 'utf8'), 'text/html');
  // the grid toggle was removed from the site after the B2 prototype
  b2.querySelectorAll('#grid-btn').forEach((n) => n.remove());
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<SiteMarkup />);

  test.each(PARTS)('%s matches', (sel) => {
    const a = b2.querySelector(sel);
    const b = host.querySelector(sel);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(norm(b)).toBe(norm(a));
  });
});

describe('lifecycle', () => {
  test('StrictMode mount and unmount leave nothing behind', async () => {
    const h1 = () => document.querySelector('h1');
    const { unmount, container } = render(
      <StrictMode>
        <Site />
      </StrictMode>
    );
    const before = container.querySelector('h1').outerHTML;
    expect(document.querySelectorAll('#stage canvas').length).toBeLessThanOrEqual(1);
    expect(window.__posterUI).toBeDefined();
    unmount();
    cleanLeftovers();
    expect(document.querySelector('canvas#gl')).toBeNull();
    expect(h1()).toBeNull();
    expect(before).toContain('Kabilan GR');
  });

  test('h1 restored after unmount of controller (remount is stable)', () => {
    const first = render(<Site />);
    const snap = first.container.querySelector('h1').getAttribute('class');
    first.unmount();
    const second = render(<Site />);
    expect(second.container.querySelector('h1').getAttribute('class')).toBe(snap);
    second.unmount();
    cleanLeftovers();
  });

  test('abort mid-boot leaves no canvas', async () => {
    jest.resetModules();
    const gl = { getExtension: () => null };
    HTMLCanvasElement.prototype.getContext = (type) => (type === 'webgl2' ? gl : null);
    const { unmount, container } = render(<Site />);
    unmount();
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(container.querySelector('canvas')).toBeNull();
    expect(document.querySelector('canvas#gl')).toBeNull();
    cleanLeftovers();
  });
});
