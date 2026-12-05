import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, act, within, cleanup } from '@testing-library/react';
import App from './App';
import { photos } from './data/portfolio';

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

const renderAt = (url) => {
  window.history.pushState({}, '', url);
  return render(<App />);
};

let errorSpy;
beforeEach(() => {
  errorSpy = jest.spyOn(console, 'error');
});
afterEach(() => {
  expect(errorSpy).not.toHaveBeenCalled();
  cleanup();
  window.history.pushState({}, '', '/');
});

describe('structure', () => {
  test('one h1, sections in order, landmarks, skip link and 5 nav links', () => {
    renderAt('/');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Kabilan GR' })).toBeInTheDocument();
    const ids = Array.from(document.querySelectorAll('main > section, main section[data-section]')).map((s) => s.id);
    const all = Array.from(document.querySelectorAll('[data-section]')).map((s) => s.id);
    expect(all).toEqual(['top', 'about', 'skills', 'work', 'projects', 'contact']);
    expect(ids.length).toBeGreaterThan(0);
    expect(document.querySelector('header')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(document.querySelector('footer')).toBeInTheDocument();
    expect(screen.getAllByRole('navigation').length).toBeGreaterThan(0);
    const skip = document.querySelector('a[href="#main"]');
    expect(skip).toBeInTheDocument();
    const links = document.querySelectorAll('header a[data-target]:not(.brand)');
    expect(links).toHaveLength(5);
    expect(Array.from(links).map((a) => a.getAttribute('data-target'))).toEqual(['about', 'skills', 'work', 'projects', 'contact']);
  });

  test('every img has alt text', () => {
    renderAt('/');
    const imgs = Array.from(document.querySelectorAll('img'));
    expect(imgs.length).toBeGreaterThan(0);
    imgs.forEach((img) => expect(img.hasAttribute('alt')).toBe(true));
    expect(document.querySelector('img.fb-photo').getAttribute('alt')).toBe(photos.heroAlt);
  });

  test('fallback state: stage not live, .fb present, caption set', () => {
    renderAt('/');
    const stage = document.getElementById('stage');
    expect(stage).not.toHaveClass('is-live');
    expect(stage.querySelector('.fb')).toBeInTheDocument();
    expect(document.getElementById('stage-caption')).toHaveTextContent('Portrait of Kabilan GR on a hanging poster.');
  });

  test('picture sources and sizes', () => {
    renderAt('/');
    const sources = Array.from(document.querySelectorAll('#stage picture source'));
    expect(sources).toHaveLength(3);
    expect(sources[0].getAttribute('media')).toBe('(min-width: 1024px)');
    expect(sources[0].getAttribute('type')).toBe('image/webp');
    expect(sources[0].getAttribute('srcset')).toContain('portrait-tall-1200.webp');
    expect(sources[0].getAttribute('width')).toBe('716');
    expect(sources[0].getAttribute('height')).toBe('896');
    expect(sources[1].getAttribute('srcset')).toContain('portrait-tall-1200.jpg');
    expect(sources[2].getAttribute('srcset')).toContain('portrait-square-1000.webp');
    const img = document.querySelector('picture img');
    expect(img.getAttribute('src')).toContain('portrait-square-1000.jpg');
    expect(img.getAttribute('width')).toBe('616');
    expect(img.getAttribute('height')).toBe('616');
  });
});

describe('controller', () => {
  test('Web filter shows 5 of 6 projects', () => {
    renderAt('/');
    const web = document.querySelector('.filter[data-filter="Web"]');
    fireEvent.click(web);
    expect(web).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('count')).toHaveTextContent('Showing 5 of 6 projects');
    const hidden = Array.from(document.querySelectorAll('.project[data-poster]')).filter(
      (p) => p.hidden || p.hasAttribute('hidden') || p.getAttribute('aria-hidden') === 'true' || p.classList.contains('is-hidden')
    );
    expect(hidden).toHaveLength(1);
  });

  test('skills group button toggles aria-pressed', () => {
    renderAt('/');
    const btn = document.querySelector('.group-btn[data-flag]');
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'false');
  });

  test('copy shows Copied and the status text', async () => {
    renderAt('/');
    const btn = document.querySelector('.copy[data-what="GitHub"]');
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(btn).toHaveTextContent('Copied');
    expect(document.getElementById('copy-status')).toHaveTextContent('GitHub address copied.');
  });

  test('Pause toggles the label and ks-b2-motion', () => {
    renderAt('/');
    const pause = document.getElementById('pause');
    expect(pause).toHaveTextContent('Pause motion');
    fireEvent.click(pause);
    expect(pause).toHaveTextContent('Play motion');
    expect(window.localStorage.getItem('ks-b2-motion')).toBe('paused');
    expect(document.documentElement).toHaveClass('is-still');
    fireEvent.click(pause);
    expect(pause).toHaveTextContent('Pause motion');
    expect(window.localStorage.getItem('ks-b2-motion')).toBeNull();
  });
});

describe('privacy', () => {
  test('no tel:, mailto:, email, Facebook or Instagram; social links are safe', () => {
    renderAt('/');
    expect(document.querySelector('a[href^="tel:"], a[href^="mailto:"]')).toBeNull();
    const text = document.body.textContent;
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(document.body.innerHTML).not.toMatch(/facebook|instagram/i);
    const ext = Array.from(document.querySelectorAll('a[href^="http"]'));
    const li = ext.find((a) => a.href.includes('linkedin.com'));
    const gh = ext.find((a) => a.href.includes('github.com'));
    expect(li).toBeTruthy();
    expect(gh).toBeTruthy();
    ext.forEach((a) => {
      if (a.getAttribute('target') === '_blank') expect(a.getAttribute('rel')).toMatch(/noopener/);
    });
  });
});

describe('public/index.html', () => {
  test('OG image, JSON-LD, B2 fonts, no theme', () => {
    expect(html).toContain('https://www.kabilan.me/og-kabilan-gr.jpg');
    expect(html).not.toContain('cafe');
    expect(html).toContain('og:image:width" content="1200"');
    expect(html).toContain('og:image:height" content="630"');
    expect(fs.existsSync(path.join(__dirname, '..', 'public', 'og-kabilan-gr.jpg'))).toBe(true);
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(m).toBeTruthy();
    const ld = JSON.parse(m[1]);
    expect(JSON.stringify(ld)).toContain('og-kabilan-gr.jpg');
    expect(html).toContain('Big+Shoulders+Display');
    expect(html).toContain('Schibsted+Grotesk');
    expect(html).not.toContain('Fraunces');
    expect(html).not.toContain('data-theme');
  });
});

describe('routes', () => {
  test('legacy /workExperience redirects to the site with #work', () => {
    renderAt('/workExperience');
    expect(window.location.pathname).toBe('/');
    expect(window.location.hash).toBe('#work');
    expect(document.getElementById('work')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Kabilan GR' })).toBeInTheDocument();
  });

  test('unknown route renders the site', () => {
    renderAt('/nope/nothing');
    expect(window.location.pathname).toBe('/');
    expect(within(document.body).getByRole('main')).toBeInTheDocument();
    expect(document.getElementById('top')).toBeInTheDocument();
  });
});
