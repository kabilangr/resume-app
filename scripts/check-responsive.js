// Responsive browser check for the printed-portrait site. Run after `npm run build`:
//   node scripts/check-responsive.js [http://host:port]      (or `npm run test:responsive`)
//
// Zero dependencies. It starts the installed Chrome headless over the DevTools pipe (fds 3 and 4,
// NUL-delimited JSON, Node built-ins only). With no URL it serves build/ itself (SPA fallback);
// with a URL it tests that server. Chrome runs with --disable-3d-apis, so the stage stays on the printed fallback (.fb). One theme (the site has none). Per viewport it asserts:
//   no horizontal overflow (overflow-x guard switched off), every control at least 44x44 (WCAG
//   inline-text exception), the nav row (no burger, links visible, row 2 scrolls below 1024),
//   the h1 line count (1 below 1024, 2 from 1024), .hero-stats (one line 481-1023, hidden at 480
//   and below), .fb visible (headless never goes live), one portrait crop per band (network log),
//   0 console errors, and at 700x900 and 400x800 the stage and bar bottom within the viewport.
//   Reduced motion: 0 running animations. Hover gating: every :hover rule is in (hover: hover).
//
// Options:  --vp=320,375,844x390   only these viewports     --no-shots   skip screenshots
//           CHROME_PATH            override the Chrome binary
//           RESPONSIVE_OUT         screenshot folder (default: <tmpdir>/responsive)
//           RESPONSIVE_BUILD       folder to serve (default: build/)
// Exit code 1 when any check fails.
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BUILD = process.env.RESPONSIVE_BUILD || path.join(ROOT, 'build');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = process.env.RESPONSIVE_OUT || path.join(os.tmpdir(), 'responsive');
const args = process.argv.slice(2);
const argVal = (name) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : null;
};
const SHOTS = !args.includes('--no-shots');
const URL_ARG = args.find((x) => /^https?:\/\//.test(x)) || null;

// ---------------------------------------------------------------- matrix
const PORTRAIT = [320, 360, 375, 390, 414, 640, 768, 900, 1023, 1024, 1280].map((w) => ({ name: String(w), w, h: 800 }));
const FIT = [{ name: '700x900', w: 700, h: 900, fit: true }, { name: '400x800', w: 400, h: 800, fit: true }];
const LANDSCAPE = [
  { name: '844x390', w: 844, h: 390, land: true },
  { name: '667x375', w: 667, h: 375, land: true },
];
let MATRIX = [...PORTRAIT, ...FIT, ...LANDSCAPE];
const only = argVal('vp');
if (only) MATRIX = MATRIX.filter((v) => only.split(',').includes(v.name));
const THEME = 'light'; // single theme: the site has no theme switch

// ---------------------------------------------------------------- results
let total = 0;
let failures = 0;
const perVp = {};
const check = (vp, theme, name, ok, detail) => {
  total += 1;
  if (!ok) failures += 1;
  const key = vp;
  perVp[key] = perVp[key] || { checks: 0, failures: 0 };
  perVp[key].checks += 1;
  if (!ok) perVp[key].failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${String(vp).padEnd(8)} ${String(theme).padEnd(5)} ${name}${detail ? `  ${detail}` : ''}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- static server
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.txt': 'text/plain', '.xml': 'application/xml', '.map': 'application/json', '.woff2': 'font/woff2',
};
function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = path.normalize(path.join(BUILD, urlPath));
    if (!file.startsWith(BUILD)) file = path.join(BUILD, 'index.html');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(BUILD, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---------------------------------------------------------------- CDP over the pipe
class Cdp {
  constructor(child) {
    this.out = child.stdio[3];
    this.inp = child.stdio[4];
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    this.buf = '';
    this.inp.setEncoding('utf8');
    this.inp.on('data', (chunk) => {
      this.buf += chunk;
      let i = this.buf.indexOf('\0');
      while (i >= 0) {
        const raw = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + 1);
        if (raw) this.handle(JSON.parse(raw));
        i = this.buf.indexOf('\0');
      }
    });
  }
  handle(msg) {
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject, timer } = this.pending.get(msg.id);
      clearTimeout(timer);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} ${msg.error.data || ''}`));
      else resolve(msg.result || {});
    } else if (msg.method) {
      this.listeners.slice().forEach((l) => l(msg));
    }
  }
  send(method, params = {}, sessionId) {
    this.id += 1;
    const id = this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 60000);
      this.pending.set(id, { resolve, reject, timer });
      this.out.write(`${JSON.stringify(payload)}\0`);
    });
  }
  waitEvent(method, sessionId, ms = 30000) {
    return new Promise((resolve) => {
      const l = (msg) => {
        if (msg.method === method && msg.sessionId === sessionId) {
          this.listeners = this.listeners.filter((x) => x !== l);
          clearTimeout(timer);
          resolve(true);
        }
      };
      const timer = setTimeout(() => {
        this.listeners = this.listeners.filter((x) => x !== l);
        resolve(false);
      }, ms);
      this.listeners.push(l);
    });
  }
}

// ---------------------------------------------------------------- in-page helpers
const HELPERS = `
window.__t = (function () {
  const SEL = 'a[href], button, [role="button"], input, select, summary, [tabindex="0"]';
  const describe = (el, r) => {
    const label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 28);
    const cls = typeof el.className === 'string' ? el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + '[' + label + '] ' + Math.round(r.width * 10) / 10 + 'x' + Math.round(r.height * 10) / 10;
  };
  const targets = (min) => {
    const bad = [];
    let count = 0;
    document.querySelectorAll(SEL).forEach((el) => {
      if (el.classList.contains('skip')) return;
      if (el.closest('[aria-hidden="true"], [inert]')) return;
      if (!el.getClientRects().length) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') return;
      if (cs.display === 'inline') {
        let block = el.parentElement;
        while (block && getComputedStyle(block).display === 'inline') block = block.parentElement;
        const own = (el.textContent || '').trim();
        const rest = ((block && block.textContent) || '').replace(own, '').trim();
        if (rest.length > 0) return;
      }
      count += 1;
      const r = el.getBoundingClientRect();
      if (r.width < min - 0.5 || r.height < min - 0.5) bad.push(describe(el, r));
    });
    return { count, bad };
  };
  const overflow = (expected) => {
    const w = expected || window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    const offenders = [];
    if (sw > w) {
      document.body.querySelectorAll('*').forEach((el) => {
        if (offenders.length >= 6) return;
        const r = el.getBoundingClientRect();
        if (!(r.right > w + 1 || r.left < -1) || r.width === 0) return;
        let p = el;
        while (p && p !== document.body) {
          const cs = getComputedStyle(p);
          if (cs.position === 'fixed') return;
          if (p !== el && cs.overflowX !== 'visible') return;
          p = p.parentElement;
        }
        offenders.push(describe(el, r) + ' right=' + Math.round(r.right));
      });
    }
    return { sw, w: window.innerWidth, offenders };
  };
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const hoverRules = () => {
    const bad = [];
    let total = 0;
    const gated = (rule) => {
      let p = rule.parentRule;
      while (p) {
        if (p.type === CSSRule.MEDIA_RULE && /hover:\\s*hover/.test(p.media.mediaText)) return true;
        p = p.parentRule;
      }
      return false;
    };
    const walk = (rules) => {
      for (const rule of rules) {
        if (rule.type === CSSRule.STYLE_RULE) {
          if (rule.selectorText && rule.selectorText.includes(':hover')) {
            total += 1;
            if (!gated(rule)) bad.push(rule.selectorText.slice(0, 80));
          }
        } else if (rule.cssRules) walk(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch (e) { continue; }
      walk(rules);
    }
    return { total, bad };
  };
  return { targets, overflow, rect, hoverRules };
})();
`;

// ---------------------------------------------------------------- page driver
async function openPage(cdp, origin, vp, opts = {}) {
  const { reduced = false } = opts;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  const small = vp.w < 1024;
  const dpr = small ? 3 : 1;
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Emulation.setDeviceMetricsOverride', {
    width: vp.w, height: vp.h, deviceScaleFactor: dpr, mobile: small, screenWidth: vp.w, screenHeight: vp.h,
  });
  await s('Emulation.setTouchEmulationEnabled', { enabled: small, maxTouchPoints: 5 });
  await s('Emulation.setFocusEmulationEnabled', { enabled: true });
  await s('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }],
  });
  await s('Network.enable');
  const errors = [];
  const portraits = [];
  cdp.listeners.push((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(`console.error: ${(msg.params.args || []).map((x) => x.value || x.description || '').join(' ').slice(0, 160)}`);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push(`exception: ${((d.exception && d.exception.description) || d.text || '').slice(0, 160)}`);
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      errors.push(`log: ${msg.params.entry.text} ${msg.params.entry.url || ''}`.slice(0, 200));
    } else if (msg.method === 'Network.requestWillBeSent') {
      const m = /portrait-(tall|square|wide)-\d+\.\w+/.exec(msg.params.request.url);
      if (m) portraits.push(m[0]);
    }
  });
  await s('Log.enable');
  const loaded = cdp.waitEvent('Page.loadEventFired', sessionId, 45000);
  await s('Page.navigate', { url: `${origin}/` });
  await loaded;
  const page = {
    s, targetId, dpr, errors, portraits,
    async eval(expression) {
      const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(`eval failed: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
      return r.result.value;
    },
    async key(key, code, vk, shift) {
      const base = { key, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 };
      await s('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    },
    tab(shift) { return page.key('Tab', 'Tab', 9, shift); },
    esc() { return page.key('Escape', 'Escape', 27, false); },
    async close() {
      try { await cdp.send('Target.closeTarget', { targetId }); } catch (e) { /* ignore */ }
    },
  };
  await page.eval(HELPERS);
  await page.eval('Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 6000))]).then(() => true)');
  await sleep(700);
  return page;
}

const SCROLL_THROUGH = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const h = document.documentElement.scrollHeight;
  const step = Math.max(160, window.innerHeight * 0.5);
  for (let y = 0; y < h; y += step) { window.scrollTo({ top: y, behavior: 'instant' }); await wait(120); }
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
  await wait(300);
  window.scrollTo({ top: 0, behavior: 'instant' });
  await wait(900);
  return true;
})()`;

const GUARD_OFF = `(() => { const s = document.createElement('style'); s.id = '__guard'; s.textContent = 'html,body{overflow-x:visible!important}'; document.head.appendChild(s); return true; })()`;
const GUARD_ON = `(() => { const s = document.getElementById('__guard'); if (s) s.remove(); return true; })()`;

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(OUT, { recursive: true });
  const { data } = await page.s('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
  fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(data, 'base64'));
}

// ---------------------------------------------------------------- per viewport
async function runViewport(cdp, origin, vp) {
  const tag = vp.name;
  const theme = THEME;
  const small = vp.w < 1024;
  const page = await openPage(cdp, origin, vp);
  try {
    check(tag, theme, 'env', true, `hover:none=${await page.eval("matchMedia('(hover: none)').matches")} dpr=${page.dpr} innerWidth=${await page.eval('innerWidth')}`);
    await page.eval('window.scrollTo({ top: 0, behavior: "instant" }); true');
    await sleep(300);
    if (argVal('eval')) console.log(`eval ${tag}:`, JSON.stringify(await page.eval(argVal('eval'))));
    // hero crops only (tall/square); the lazy About photo is the wide crop. Read at first paint, before any scrolling.
    const crops = Array.from(new Set(page.portraits.map((n) => /portrait-(\w+)-/.exec(n)[1]).filter((k) => k !== 'wide')));

    // stage + bar fit the viewport (first screen, scrolled to the top)
    if (vp.fit) {
      const st = await page.eval(`(() => ({ stage: window.__t.rect('.stage'), bar: window.__t.rect('.stage-bar'), h: innerHeight, sy: scrollY }))()`);
      check(tag, theme, 'stage + bar bottom within viewport height', !!st.stage && !!st.bar && st.sy === 0 && st.bar.bottom <= st.h + 0.5,
        `stage.bottom=${Math.round(st.stage && st.stage.bottom)} bar.bottom=${Math.round(st.bar && st.bar.bottom)} innerHeight=${st.h}`);
    }

    // h1 line count: one line below 1024, two from 1024
    const lines = await page.eval(`(() => {
      // the name is split into per-letter spans (.l) inside the visible copy; count distinct line tops
      const tops = [];
      document.querySelectorAll('h1 .kin-vis .l').forEach((q) => { const t = q.getBoundingClientRect().top; if (!tops.some((x) => Math.abs(x - t) < 20)) tops.push(t); });
      return tops.length;
    })()`);
    check(tag, theme, `h1 on ${small ? 'one line' : 'two lines'}`, lines === (small ? 1 : 2), `lines=${lines}`);

    // hero stats: hidden at 480 and below, one line at 481-1023
    const hs = await page.eval(`(() => {
      const el = document.querySelector('.hero-stats');
      if (!el) return null;
      const tops = [];
      el.querySelectorAll('.hs').forEach((c) => { const t = c.getBoundingClientRect().top; if (!tops.some((x) => Math.abs(x - t) < 2)) tops.push(t); });
      return { display: getComputedStyle(el).display, rows: tops.length, w: el.getBoundingClientRect().width, sw: el.scrollWidth, cw: el.clientWidth };
    })()`);
    if (vp.w <= 480) check(tag, theme, '.hero-stats hidden', !!hs && hs.display === 'none', JSON.stringify(hs));
    else if (small) check(tag, theme, '.hero-stats on one line', !!hs && hs.display !== 'none' && hs.rows === 1 && hs.sw <= hs.cw + 1, JSON.stringify(hs));

    // fallback board visible (headless never goes live)
    const fb = await page.eval(`(() => {
      const el = document.querySelector('.fb'); if (!el) return null;
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      const img = document.querySelector('.fb-photo');
      return { op: cs.opacity, vis: cs.visibility, w: r.width, h: r.height, img: !!img && img.complete && img.naturalWidth > 0, live: document.getElementById('stage').classList.contains('is-live') };
    })()`);
    check(tag, theme, '.fb visible with a loaded photo', !!fb && fb.op === '1' && fb.vis === 'visible' && fb.w > 0 && fb.h > 0 && fb.img && !fb.live, JSON.stringify(fb));

    // one portrait crop per band, from the network log
    check(tag, theme, `portrait crop: ${small ? 'square' : 'tall'} only`, crops.length === 1 && crops[0] === (small ? 'square' : 'tall'), `crops=${crops.join(',') || 'none'} files=${page.portraits.join(',')}`);

    // nav row: no burger, links visible, row 2 scrolls below 1024
    const nav = await page.eval(`(() => {
      const burger = document.querySelectorAll('.nav__burger, .burger, [aria-haspopup="dialog"], [aria-label*="menu" i], [aria-controls*="menu" i]').length;
      const links = Array.from(document.querySelectorAll('.nav-links a'));
      const shown = links.filter((a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden'; }).length;
      const row = document.querySelector('.nav-links');
      const cs = getComputedStyle(row);
      return { burger, n: links.length, shown, ox: cs.overflowX, sw: row.scrollWidth, cw: row.clientWidth, rowRight: row.getBoundingClientRect().right };
    })()`);
    const navOk = nav.burger === 0 && nav.n >= 4 && nav.shown === nav.n && (small ? /^(auto|scroll)$/.test(nav.ox) && nav.rowRight <= vp.w + 1 : nav.sw <= nav.cw + 1);
    check(tag, theme, `nav row: no burger, ${nav.n} links visible, ${small ? 'row 2 scrolls' : 'row fits'}`, navOk, JSON.stringify(nav));

    // landscape phones: nothing in the hero crosses the nav
    if (vp.land) {
      const L = await page.eval(`(() => ({ nav: window.__t.rect('.nav'), h1: window.__t.rect('h1') }))()`);
      check(tag, theme, 'h1 clears the nav', L.h1.top >= L.nav.bottom - 0.5, `h1.top=${Math.round(L.h1.top)} nav.bottom=${Math.round(L.nav.bottom)}`);
    }

    // sweep the whole page (scroll-driven state), then the layout checks
    await page.eval(SCROLL_THROUGH);
    await page.eval(GUARD_OFF);
    const ov = await page.eval('window.__t.overflow(' + vp.w + ')');
    check(tag, theme, 'no horizontal overflow (guard off)', ov.sw <= vp.w && ov.w === vp.w, `scrollWidth=${ov.sw} innerWidth=${ov.w} expected=${vp.w} ${ov.offenders.join(' | ')}`);
    const ts = await page.eval('window.__t.targets(44)');
    check(tag, theme, 'targets at least 44x44', ts.bad.length === 0, `${ts.count} controls ${ts.bad.join(' | ')}`);
    await page.eval(GUARD_ON);

    // hover gating (CSS is global, one viewport is enough)
    if (vp.w === 1280) {
      const hv = await page.eval('window.__t.hoverRules()');
      check(tag, theme, 'every :hover rule is inside (hover: hover)', hv.total > 0 && hv.bad.length === 0, `${hv.total} hover rules ${hv.bad.slice(0, 6).join(' | ')}`);
    }

    check(tag, theme, '0 console errors', page.errors.length === 0, page.errors.slice(0, 4).join(' | '));
    await shot(page, `${tag}-${theme}`);
  } finally {
    await page.close();
  }
}

async function runReduced(cdp, origin, vp) {
  const tag = `${vp.name}-rm`;
  const theme = THEME;
  const page = await openPage(cdp, origin, vp, { reduced: true });
  try {
    await page.eval(SCROLL_THROUGH);
    await sleep(500);
    const run = await page.eval(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => ((a.effect && a.effect.target && (a.effect.target.className || a.effect.target.tagName)) + ':' + (a.animationName || a.transitionProperty || a.constructor.name)))`);
    check(tag, theme, 'reduced motion: 0 running animations', run.length === 0, run.slice(0, 6).join(' | '));
    await page.eval(GUARD_OFF);
    const ov = await page.eval('window.__t.overflow(' + vp.w + ')');
    check(tag, theme, 'no horizontal overflow (reduced motion)', ov.sw <= vp.w && ov.w === vp.w, `scrollWidth=${ov.sw} innerWidth=${ov.w} ${ov.offenders.join(' | ')}`);
    await page.eval(GUARD_ON);
    check(tag, theme, '0 console errors (reduced motion)', page.errors.length === 0, page.errors.slice(0, 4).join(' | '));
  } finally {
    await page.close();
  }
}

async function main() {
  if (!URL_ARG && !fs.existsSync(path.join(BUILD, 'index.html'))) {
    console.error('build/index.html is missing. Run: npm run build');
    process.exit(2);
  }
  if (!fs.existsSync(CHROME)) {
    console.error(`Chrome not found at ${CHROME}. Set CHROME_PATH.`);
    process.exit(2);
  }
  const server = URL_ARG ? null : await startServer();
  const origin = URL_ARG ? URL_ARG.replace(/\/+$/, '') : `http://127.0.0.1:${server.address().port}`;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'resp-chrome-'));
  const child = spawn(CHROME, [
    '--headless=new', '--disable-3d-apis', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    `--user-data-dir=${profileDir}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const cleanup = () => {
    try { child.kill('SIGKILL'); } catch (e) { /* ignore */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  };
  process.on('exit', cleanup);
  process.on('SIGINT', () => process.exit(130));
  process.on('SIGTERM', () => process.exit(143));
  const cdp = new Cdp(child);

  const guarded = async (vp, fn) => {
    try {
      await fn();
    } catch (e) {
      check(vp, THEME, 'harness error', false, e.message);
    }
  };

  console.log(`Chrome: ${CHROME}\nTesting ${origin}\nScreenshots: ${SHOTS ? OUT : 'off'}`);
  for (const vp of MATRIX) await guarded(vp.name, () => runViewport(cdp, origin, vp));
  for (const vp of MATRIX.filter((v) => v.w === 375 || v.w === 1280)) await guarded(`${vp.name}-rm`, () => runReduced(cdp, origin, vp));

  console.log('\nPer viewport:');
  Object.keys(perVp).forEach((k) => console.log(`  ${k.padEnd(8)} ${String(perVp[k].checks).padStart(3)} checks, ${perVp[k].failures} failures`));
  console.log(`\n${total} checks, ${failures} failures`);
  console.log(failures ? `${failures} FAILED` : '0 failures');
  if (server) server.close();
  cleanup();
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
