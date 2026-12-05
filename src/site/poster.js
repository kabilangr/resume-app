/* Printed portrait poster: the B2 module (docs/site-build/redesign-b2/index.html) ported to
   startPoster() -> cleanup. three is loaded lazily; every failure is caught and the <picture> fallback stays.
   Only the plumbing differs from B2 (own canvas, AbortController, abort checks, disposal, URL photos). */
import { photos } from '../data/portfolio';
import { VERT, FRAG } from './posterShaders';

const BAND_D = '(min-width: 1024px)';
/* ===== PHOTO BLOCK: sizes and protect boxes, generated from assets/face-box.json (y flipped).
   The texture files are the portfolio.js `photos` URLs (same-origin, so no taint and no crossOrigin). ===== */
const PHOTO = {
  /* real pixel sizes from face-box.json */
  size: { tall: [716, 896], square: [616, 616] },
  /* protect box in photo UV (x0, y0, x1, y1), y up: y0 = 1 - (y + h), y1 = 1 - y */
  protect: { tall: [0.32682, 0.47545, 0.67319, 0.82366], square: [0.2987, 0.39286, 0.7013, 0.89935], wide: [0.41, 0.47067, 0.61667, 0.88667] },
};
/* ===== END PHOTO BLOCK ===== */

function hasGL2() {
  try {
    const g = document.createElement('canvas').getContext('webgl2');
    if (g) { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    return !!g;
  } catch (e) { return false; }
}



/* ---------- springs (one scalar spring, semi-implicit Euler, retarget keeps x and v) ---------- */
class Spring {
  constructor(x, resp = 0.55, zeta = 1) { this.x = x; this.v = 0; this.target = x; this.resp = resp; this.zeta = zeta; this.pend = null; }
  to(t, o = {}) {
    const p = { t, resp: o.resp, zeta: o.zeta, v: o.v };
    if (o.delay) { p.at = performance.now() + o.delay; this.pend = p; } else { this.pend = null; this.apply(p); }
  }
  set(t) { if (!this.pend) this.target = t; }
  apply(p) { this.target = p.t; if (p.resp) this.resp = p.resp; if (p.zeta) this.zeta = p.zeta; if (p.v !== undefined) this.v = p.v; }
  snap(t) { if (this.pend) { this.apply(this.pend); this.pend = null; } if (t !== undefined) this.target = t; this.x = this.target; this.v = 0; }
  step(dt, now) {
    if (this.pend && now >= this.pend.at) { this.apply(this.pend); this.pend = null; }
    if (this.x === this.target && this.v === 0) return;
    const k = Math.pow(2 * Math.PI / this.resp, 2), c = 4 * Math.PI * this.zeta / this.resp;
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      this.v += (k * (this.target - this.x) - c * this.v) * h;
      this.x += this.v * h;
      left -= h;
    }
    if (Math.abs(this.target - this.x) < 1e-5 && Math.abs(this.v) < 1e-4) { this.x = this.target; this.v = 0; }
  }
  get settled() { return !this.pend && this.x === this.target && this.v === 0; }
}


function bezier(x1, y1, x2, y2) {
  return (x) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const cx = 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t - x;
      const dx = 3 * x1 * (1 - t) * (1 - t) + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
      if (Math.abs(cx) < 1e-6 || !dx) break;
      t = Math.max(0, Math.min(1, t - cx / dx));
    }
    return 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t;
  };
}
const easeWipe = bezier(0.2, 0, 0, 1);

const MAT_M = 0.10;
/* photo UV to mesh-local position */
function pToLocal(c, u, v) {
  const mu = c.inset[0] + u * (c.inset[2] - c.inset[0]), mv = c.inset[1] + v * (c.inset[3] - c.inset[1]);
  return [(mu - 0.5) * c.W, (mv - 0.5) * c.H];
}
function localToP(c, x, y) {
  const mu = x / c.W + 0.5, mv = y / c.H + 0.5;
  return [(mu - c.inset[0]) / (c.inset[2] - c.inset[0]), (mv - c.inset[1]) / (c.inset[3] - c.inset[1])];
}
function sdBoxJS(px, py, b) {
  const dx = Math.max(b[0] - px, px - b[2]), dy = Math.max(b[1] - py, py - b[3]);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
/* signed distance (world) from a photo-UV point to the protect box */
function sdP(c, u, v) {
  const b = c.protect;
  return sdBoxJS(u * c.Pw, v * c.Ph, [b[0] * c.Pw, b[1] * c.Ph, b[2] * c.Pw, b[3] * c.Ph]);
}

async function boot(ctx) {
  const { stage, canvas, fbPhoto, UI, own, later, raf } = ctx;
  const signal = ctx.signal;
  if (!stage || !canvas || !fbPhoto) return;
  if (navigator.connection && navigator.connection.saveData) return;
  if (!hasGL2()) return;
  /* B2 module-level constants, evaluated here so importing this file has no side effects */
  /* Photo geometry (world units, mesh UV with v = 0 at the bottom). uProtect is hard-coded from face-box.json (y flipped). */
  const COARSE_Q = matchMedia('(pointer: coarse)').matches;
  const CROPS = {
    tall: { W: 2.6, H: 3.2, Pw: 2.4, Ph: 3.0, seg: COARSE_Q ? [39, 48] : [52, 64],
      inset: [0.038462, 0.031250, 0.961538, 0.968750], protect: PHOTO.protect.tall, band: [0, 0, 0, 0] },
    square: { W: 3.0, H: 3.0, Pw: 2.8, Ph: 2.8, seg: COARSE_Q ? [45, 45] : [60, 60],
      inset: [0.033333, 0.033333, 0.966667, 0.966667], protect: PHOTO.protect.square, band: [0, 0, 0, 0] },
    contact: { W: 3.0, H: 3.72, Pw: 2.8, Ph: 2.8, seg: COARSE_Q ? [45, 56] : [60, 74],
      inset: [0.033333, 0.220430, 0.966667, 0.973118], protect: PHOTO.protect.square, band: [0.033333, 0.026882, 0.966667, 0.193548] },
  };
  const THREE = await import(/* webpackChunkName: "poster" */ 'three');
  if (ctx.aborted) { disposeAll(ctx); return; }
  const coarse = COARSE_Q;
  const hoverMq = matchMedia('(hover: hover)');
  const bandMq = matchMedia(BAND_D);
  const rmq = matchMedia('(prefers-reduced-motion: reduce)');
  const DPR = () => Math.min(window.devicePixelRatio || 1, 2);

  let renderer;
  try {
    /* MSAA smooths the swaying mat and poster silhouettes (N9-fix1). It only resolves edge pixels: fully covered
       pixels run the shader once at the pixel centre, so the face stays texel-exact. Coarse pointers at DPR 2+ skip it for phone performance. */
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !coarse || DPR() < 2, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  } catch (e) { return; }
  own.renderer = renderer;
  let failed = false;
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    failed = true;
    try { console.warn('poster shader', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(program)); } catch (e) {}
  };
  renderer.setPixelRatio(DPR());
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  own.scene = scene;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const D2R = Math.PI / 180, TAN15 = Math.tan(15 * D2R);
  const INK = '#141414', SIGNAL = '#FF4F00', PAPER = '#FFFFFF';
  const FIELD = { o: SIGNAL, i: INK, w: PAPER };
  const printOn = (f) => (f === 'i' ? PAPER : INK);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const NAME = 'Kabilan GR';
  const ROLE = ((document.querySelector('.hero .role') || {}).textContent || 'Lead Full-Stack Developer at Xpulsar').trim();

  /* ---------- content, read from the page (one source) ---------- */
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const SHORT = { frontend: 'Frontend', backend: 'Backend', mobile: 'Mobile', cloud: 'Cloud', vibe: 'Vibe Coding', agents: 'Agents', iot: 'IoT', process: 'Process' };
  const FLAG_FIELD = ['o', 'i', 'w', 'o', 'i', 'w', 'o', 'i'];
  const FLAGS = $$('.skill-row').map((r, i) => ({ id: r.dataset.flag, short: SHORT[r.dataset.flag] || r.dataset.flag, n: $$('.tags li', r).length, field: FLAG_FIELD[i % 8] }));
  const POSTER_FIELD = { 'work-allocation': 'o', 'quote-commerce': 'w', 'company-website': 'i', 'zoho-apps': 'o', wasfat: 'w', 'sothebys-crm': 'i' };
  const PROJECTS = $$('.project').map((r) => ({
    id: r.dataset.poster, title: r.querySelector('h3').textContent, cats: r.dataset.cats.split(' '),
    catsText: r.querySelector('.cats').textContent, tags: $$('.tags li', r).map((l) => l.textContent), field: POSTER_FIELD[r.dataset.poster] || 'o',
  }));
  const COMPANIES = $$('.entry').reverse().map((li) => ({ id: li.dataset.stop, company: li.dataset.company, dates: li.querySelector('.dates-text').textContent }));
  const TAGLINE = (document.querySelector('.featured .tagline') || {}).textContent || '';
  const TA = 'வணக்கம்';

  /* ---------- print textures (drawn once at boot, once more when fonts settle) ---------- */
  const F_D = '"Big Shoulders Display","Big Shoulders","Arial Narrow",sans-serif';
  const F_B = '"Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const F_T = 'Catamaran,"Noto Sans Tamil","Tamil Sangam MN",sans-serif';
  const font = (w, px, fam) => `${w} ${px}px ${fam}`;
  function fitText(c, text, maxW, maxPx, weight, family) {
    c.font = font(weight, maxPx, family);
    const w = c.measureText(text).width;
    return w > maxW ? Math.floor(maxPx * maxW / w) : maxPx;
  }
  function wrap(c, text, maxW) {
    const out = []; let line = '';
    text.split(' ').forEach((w) => {
      const t = line ? line + ' ' + w : w;
      if (line && c.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
    });
    if (line) out.push(line);
    return out;
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
  }
  const KQ = coarse ? 0.5 : 1;
  function mkCanvas(dw, dh, k) { const c = document.createElement('canvas'); c.width = Math.round(dw * k); c.height = Math.round(dh * k); return c; }

  const cv = {
    flags: mkCanvas(2048, 1024, KQ), posters: mkCanvas(2048, 1366, KQ), valam: mkCanvas(1024, 1344, KQ), ribbon: mkCanvas(4096, 192, KQ),
  };
  function ctxOf(c, dw) { const x = c.getContext('2d'); x.setTransform(c.width / dw, 0, 0, c.width / dw, 0, 0); x.textBaseline = 'alphabetic'; x.textAlign = 'left'; return x; }

  /* ---------- new prints: the about back, the marquee unit and the contact band ---------- */
  function aboutCanvas(sq) {
    const dw = sq ? 1024 : 1040, dh = sq ? 1024 : 1280, k = coarse ? (sq ? 0.75 : 0.64) : 1;
    const c = mkCanvas(dw, dh, k); c._dw = dw; c._dh = dh; c._sq = sq;
    return c;
  }
  function drawAbout(cvs) {
    const W = cvs._dw, H = cvs._dh, sq = cvs._sq, m = 64;
    const c = ctxOf(cvs, W);
    c.fillStyle = SIGNAL; c.fillRect(0, 0, W, H);
    c.fillStyle = INK;
    const t = 'Web, Android, iOS and Desktop since 2020';
    let scale = 1;
    for (let pass = 0; pass < 6; pass++) {
      let size = Math.round((sq ? 120 : 150) * scale), lines;
      for (; size >= 40; size -= 2) { c.font = font(800, size, F_D); lines = wrap(c, t, W - 2 * m); if (lines.length <= 3) break; }
      const lh = size * 0.95;
      const vBig = Math.round((sq ? 96 : 120) * scale), vSmall = Math.round((sq ? 52 : 64) * scale), lab = Math.round(34 * Math.min(1, scale + 0.1));
      const gap = Math.round((sq ? 22 : 34) * scale);
      const titleH = lines.length * lh;
      const factsH = 2 * (vBig + 10 + lab + gap) + (vSmall + 10 + lab);
      const need = m + titleH + 24 + 6 + 36 + factsH + 40 + 34 + m;
      if (need > H && pass < 5) { scale *= 0.92; continue; }
      c.fillStyle = SIGNAL; c.fillRect(0, 0, W, H); c.fillStyle = INK;
      c.font = font(800, size, F_D);
      const cap = size * 0.74;
      lines.forEach((l, i) => c.fillText(l, m, m + cap + i * lh));
      let y = m + titleH + 24;
      c.fillRect(m, y, W - 2 * m, 6);
      y += 6 + 36;
      [['6+', 'Years of experience', vBig], ['5', 'Companies', vBig], ['Web · Android · iOS · Desktop', 'Platforms shipped', vSmall]].forEach(([v, l, s]) => {
        c.font = font(800, s, F_D); c.fillText(v, m, y + s * 0.78);
        y += s + 10;
        c.font = font(600, lab, F_B); c.fillText(l, m, y + lab * 0.8);
        y += lab + gap;
      });
      c.font = font(600, 34, F_B); c.fillText('B.E. 2016 - 2020', m, H - m);
      c.font = font(700, 34, F_T); const tw = c.measureText(TA).width;
      c.textAlign = 'right'; c.fillText(TA, W - m, H - m);
      c.font = font(600, 34, F_B); c.fillText('Hello · ', W - m - tw, H - m); c.textAlign = 'left';
      break;
    }
  }
  const MQ_H = coarse ? 96 : 128;
  const cvMarq = document.createElement('canvas');
  function drawMarq() {
    const unit = NAME + ' — ' + ROLE + ' — ';
    const x = cvMarq.getContext('2d');
    x.font = font(800, Math.round(0.56 * MQ_H), F_D);
    const unitW = Math.ceil(x.measureText(unit).width);
    cvMarq.width = unitW; cvMarq.height = MQ_H;
    const c = cvMarq.getContext('2d');
    c.fillStyle = INK; c.fillRect(0, 0, unitW, MQ_H);
    c.fillStyle = PAPER; c.font = font(800, Math.round(0.56 * MQ_H), F_D); c.textBaseline = 'alphabetic';
    c.fillText(unit, 0, Math.round(0.70 * MQ_H));
  }
  const cvBand = mkCanvas(1536, 340, coarse ? 2 / 3 : 1);
  function drawBand() {
    const c = ctxOf(cvBand, 1536), W = 1536, H = 340, m = 56;
    c.fillStyle = INK; c.fillRect(0, 0, W, H);
    c.fillStyle = PAPER;
    const s = fitText(c, 'Message me on LinkedIn', W - 2 * m, 150, 800, F_D);
    c.font = font(800, s, F_D); c.fillText('Message me on LinkedIn', m, Math.round(0.56 * H));
    c.font = font(600, 44, F_B); c.fillText('linkedin.com/in/kabilan-gr-9749631b5', m, H - 48);
  }
  let cvAbout = aboutCanvas(!bandMq.matches);
  function drawFlags() {
    const c = ctxOf(cv.flags, 2048);
    FLAGS.forEach((f, i) => {
      for (let r = 0; r < 2; r++) {
        const x = i * 256, y = r * 512;
        const pr = r ? PAPER : printOn(f.field);
        c.fillStyle = r ? INK : FIELD[f.field]; c.fillRect(x, y, 256, 512);
        if (!r && f.field === 'w') { c.strokeStyle = INK; c.lineWidth = 4; c.strokeRect(x + 2, y + 2, 252, 508); }
        c.fillStyle = r ? SIGNAL : pr; c.fillRect(x, y, 256, 22);
        c.fillStyle = pr;
        const s = fitText(c, f.short, 440, 180, 800, F_D);
        c.save();
        c.translate(x + 128, y + 244); c.rotate(-Math.PI / 2);
        c.font = font(800, s, F_D); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(f.short, 0, 0);
        c.restore();
        c.font = font(600, 26, F_B); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillText(`${f.n} skills`, x + 128, y + 492);
        c.textAlign = 'left';
      }
    });
  }
  function shape(c, cat, x, y) {
    if (cat === 'Web') { c.beginPath(); c.arc(x + 75, y + 75, 75, 0, Math.PI * 2); c.fill(); }
    else if (cat === 'Mobile') { rrect(c, x + 37.5, y, 75, 150, 14); c.fill(); }
    else if (cat === 'AI') { c.lineWidth = 10; c.beginPath(); c.arc(x + 75, y + 75, 70, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(x + 75, y + 75, 38, 0, Math.PI * 2); c.stroke(); }
    else if (cat === 'CRM') { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) c.fillRect(x + a * 57, y + b * 57, 36, 36); }
  }
  function drawPosters() {
    const c = ctxOf(cv.posters, 2048);
    c.fillStyle = PAPER; c.fillRect(0, 0, 2048, 1366);
    PROJECTS.forEach((p, i) => {
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 683, W = 512, H = 683, m = 32;
      const pr = printOn(p.field);
      c.fillStyle = FIELD[p.field]; c.fillRect(x, y, W, H);
      if (p.field === 'w') { c.strokeStyle = INK; c.lineWidth = 4; c.strokeRect(x + 2, y + 2, W - 4, H - 4); }
      c.fillStyle = pr; c.strokeStyle = pr;
      [x + 20, x + W - 20].forEach((dx) => { c.beginPath(); c.arc(dx, y + 18, 5, 0, Math.PI * 2); c.fill(); });
      c.font = font(600, 24, F_B); c.fillText(p.catsText, x + m, y + m + 30);
      p.cats.forEach((cat, k) => shape(c, cat, x + W - m - 150 - k * 36, y + m + 30 + k * 36));
      const tagsY = y + H - m;
      c.font = font(500, 22, F_B); c.fillText(p.tags.join(' · '), x + m, tagsY);
      let size = 96, lines = [p.title];
      // Shrink until the title fits in 4 lines and no single word overflows the poster width.
      for (; size > 40; size -= 4) {
        c.font = font(800, size, F_D); lines = wrap(c, p.title, 448);
        if (lines.length <= 4 && lines.every((l) => c.measureText(l).width <= 448)) break;
      }
      c.font = font(800, size, F_D);
      const lh = size * 0.95, by = tagsY - 44 - (lines.length - 1) * lh;
      lines.forEach((l, j) => c.fillText(l, x + m, by + j * lh));
    });
  }
  function drawValam() {
    const c = ctxOf(cv.valam, 1024), W = 1024, H = 1344, m = 64;
    c.fillStyle = SIGNAL; c.fillRect(0, 0, W, H);
    c.fillStyle = INK; c.strokeStyle = INK;
    c.font = font(600, 34, F_B); c.fillText('Tamil for "prosperity"', m, m + 34);
    const vs = fitText(c, 'Valam', 896, 420, 900, F_D);
    c.font = font(900, vs, F_D);
    const cap = c.measureText('V').actualBoundingBoxAscent || vs * 0.72;
    const vb = m + 34 + 36 + cap;
    c.fillText('Valam', m, vb);
    const top2 = vb + 70;
    c.font = font(500, 40, F_B);
    const tl = wrap(c, TAGLINE, 560).slice(0, 3);
    tl.forEach((l, i) => c.fillText(l, m, top2 + 40 + i * 54));
    c.font = font(600, 34, F_B);
    wrap(c, 'Mathi, the on-device AI coach', 560).forEach((l, i) => c.fillText(l, m, top2 + 40 + 3 * 54 + 60 + i * 44));
    const px = W - m - 260, py = top2;
    c.lineWidth = 10; rrect(c, px, py, 260, 480, 36); c.stroke();
    const lx = px + 130, ly = py + 250;
    c.beginPath(); c.arc(lx, ly - 30, 34, Math.PI, 0); c.stroke();
    c.fillRect(lx - 52, ly - 32, 104, 84);
    c.fillStyle = SIGNAL; c.beginPath(); c.arc(lx, ly + 4, 10, 0, Math.PI * 2); c.fill(); c.fillRect(lx - 4, ly + 4, 8, 26);
    c.fillStyle = INK; c.fillRect(0, H - 120, W, 120);
    c.fillStyle = PAPER; c.font = font(600, 38, F_B); c.fillText('No backend · No account · No analytics', m, H - 60 + 13);
  }
  const L = 11.7, RH = 0.55, WIN = (4.6 / 2) / L;
  const stopsU = {};
  function drawRibbon() {
    const c = ctxOf(cv.ribbon, 4096), W = 4096, H = 192;
    c.fillStyle = SIGNAL; c.fillRect(0, 0, W, H);
    const blocks = COMPANIES.map((co) => {
      c.font = font(800, 110, F_D); const cw = c.measureText(co.company).width;
      c.font = font(600, 30, F_B); const dw = c.measureText(co.dates).width;
      return Object.assign({ w: Math.max(cw, dw) + 160 }, co);
    });
    const rule = 6;
    const total = blocks.reduce((a, b) => a + b.w, 0) + rule * (blocks.length - 1);
    const s = Math.min(1, (W - 80) / total);
    let x = 40 + ((W - 80) - total * s) / 2;
    const fD = 30 * s, fC = 110 * s;
    const yC = H / 2 + fC * 0.36 + fD * 0.5, yD = yC - fC * 0.74 - 12 * s;
    blocks.forEach((b, i) => {
      const bw = b.w * s;
      if (b.id === 'xpulsar') { c.fillStyle = INK; c.fillRect(x, 0, bw, H); }
      c.fillStyle = b.id === 'xpulsar' ? PAPER : INK;
      c.font = font(600, fD, F_B); c.fillText(b.dates, x + 80 * s, yD);
      c.font = font(800, fC, F_D); c.fillText(b.company, x + 80 * s, yC);
      stopsU[b.id] = clamp((x + bw / 2) / W, WIN, 1 - WIN);
      x += bw;
      if (i < blocks.length - 1) { c.fillStyle = INK; c.fillRect(x, 0, rule * s, H); x += rule * s; }
    });
    c.fillStyle = INK; c.fillRect(0, 0, W, 6); c.fillRect(0, H - 6, W, 6);
  }

  function drawAll() { drawAbout(cvAbout); drawMarq(); drawBand(); drawFlags(); drawPosters(); drawValam(); drawRibbon(); }

  const timeout = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await Promise.race([Promise.all([
      document.fonts.load('900 100px "Big Shoulders Display"'),
      document.fonts.load('800 100px "Big Shoulders Display"'),
      document.fonts.load('600 40px "Schibsted Grotesk"'),
      document.fonts.load('700 40px Catamaran', TA),
    ]), timeout(2500)]);
  } catch (e) {}
  if (ctx.aborted) { disposeAll(ctx); return; }
  try { drawAll(); } catch (e) {}
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = {};
  own.tex = tex;
  function canvasTex(c, mips) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    if (mips) { t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = maxAniso; }
    else { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; }
    return t;
  }
  Object.keys(cv).forEach((k) => { tex[k] = canvasTex(cv[k], true); });
  tex.about = canvasTex(cvAbout, true);
  tex.marq = canvasTex(cvMarq, true); tex.marq.wrapS = THREE.RepeatWrapping;
  tex.band = canvasTex(cvBand, true);

  /* ---------- photo textures: the fallback <img> bytes, pre-resized to the rest rect in device px ---------- */
  function photoTex(c) {
    const t = new THREE.Texture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false; /* uploaded upright; the shader samples 1 - v */
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 1;
    t.needsUpdate = true;
    return t;
  }
  async function decoded(img) {
    if (!img.complete || !img.naturalWidth) await new Promise((res, rej) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', rej, { once: true }); });
    try { await img.decode(); } catch (e) {}
    return img;
  }
  function clean(c) { try { c.getContext('2d').getImageData(0, 0, 1, 1); return true; } catch (e) { return false; } }
  async function resizeTo(img, w, h) {
    /* The texture matches the painted device-px rect. The CSS caps the photo at one file px per CSS px;
       on DPR 2 screens both the <img> and this canvas resample the file with the same 'high' filter. */
    w = Math.max(2, Math.min(w, 4096)); h = Math.max(2, Math.min(h, 4096));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    /* drawImage at 'high' is the same resampler the browser uses to paint the fallback <img> (measured: identical at DPR 2) */
    let ok = false;
    try { x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); ok = true; } catch (e) {}
    if (!ok) {
      const bm = await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
      x.drawImage(bm, 0, 0); if (bm.close) bm.close();
    }
    return c;
  }
  /* Texture source: the same file the <picture> shows (portfolio.js `photos`), WebP unless the fallback
     <img> picked a non-WebP source. Same-origin, so it never taints the canvas; no crossOrigin attribute. */
  const urlImgs = {};
  function photoUrl(kind) {
    const cur = fbPhoto.currentSrc || '';
    return cur && !/\.webp($|[?#])/i.test(cur) ? photos[kind].jpg : photos[kind].webp;
  }
  function urlImage(kind) {
    const src = photoUrl(kind);
    if (!urlImgs[src]) {
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
      urlImgs[src] = im;
    }
    return urlImgs[src];
  }
  async function photoCanvas(kind, w, h) {
    const c = await resizeTo(await decoded(urlImage(kind)), w, h);
    if (!clean(c)) throw new Error('tainted');
    return c;
  }

  /* ---------- materials ---------- */
  const SPRINGS = [];
  const spring = (x, resp, zeta) => { const s = new Spring(x, resp, zeta); SPRINGS.push(s); return s; };
  const shared = {
    uTime: { value: 0 }, uGrid: { value: 0 },
    uLightDir: { value: new THREE.Vector3(-0.35, 0.55, 0.76).normalize() },
    uInk: { value: new THREE.Color(INK) },
  };
  function clothMat(w, h, sx, sy, o) {
    const dm = Math.min(w, h) / 3;
    const u = {
      uTime: shared.uTime, uGrid: shared.uGrid, uLightDir: shared.uLightDir, uInk: shared.uInk,
      uSize: { value: new THREE.Vector2(w, h) }, uSeg: { value: new THREE.Vector2(sx, sy) },
      uWind: { value: 0 }, uGust: { value: 0 }, uSeed: { value: o.seed || 0 }, uPin: { value: 1 },
      uDent: { value: new THREE.Vector3() }, uDentDepth: { value: o.depth || 0.22 * dm }, uDentR2: { value: o.r2 || 0.09 * dm * dm },
      uRip: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
      uRoll: { value: 0 }, uRollDir: { value: 1 }, uCurl: { value: 0 },
      uMapA: { value: o.map }, uMapB: { value: o.mapB || o.map },
      uCellA: { value: o.cell ? o.cell.clone() : new THREE.Vector4(0, 0, 1, 1) },
      uCellB: { value: o.cell ? o.cell.clone() : new THREE.Vector4(0, 0, 1, 1) },
    };
    if (o.ribbon) Object.assign(u, { uScroll: { value: 0.5 }, uLen: { value: L }, uH: { value: RH } });
    const defines = o.ribbon ? { RIBBON: '' } : o.photo ? { PHOTO: '' } : {};
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines });
  }
  const ORANGE_L = new THREE.Vector3(1.0, 0.0782, 0.0), INK_L = new THREE.Vector3(0.00699, 0.00699, 0.00699);
  function photoMat(c, o) {
    const m = clothMat(c.W, c.H, c.seg[0], c.seg[1], Object.assign({ photo: true, depth: 0.22, r2: 0.09 }, o));
    Object.assign(m.uniforms, {
      uPhoto: { value: null }, uInset: { value: new THREE.Vector4() }, uPhotoSize: { value: new THREE.Vector2() },
      uProtect: { value: new THREE.Vector4() }, uGrow: { value: 0 }, uPull: { value: new THREE.Vector4() },
      uLens: { value: new THREE.Vector4() }, uLensBox: { value: 0 }, uPlate: { value: 0 },
      uDot: { value: 0.04 }, uPx: { value: 0.005 },
      uMarq: { value: tex.marq }, uMarqOff: { value: 0 }, uMarqRep: { value: 1 }, uBandIn: { value: -1 },
      uBandTex: { value: tex.band }, uBand: { value: new THREE.Vector4() },
      uOrangeL: { value: ORANGE_L }, uInkL: { value: INK_L }, uMat: { value: MAT_M },
    });
    setCrop(m, c);
    return m;
  }
  function setCrop(m, c) {
    const u = m.uniforms;
    u.uSize.value.set(c.W, c.H); u.uSeg.value.set(c.seg[0], c.seg[1]);
    u.uInset.value.fromArray(c.inset); u.uPhotoSize.value.set(c.Pw, c.Ph); u.uProtect.value.fromArray(c.protect);
    u.uGrow.value = 2 * Math.hypot(c.W / c.seg[0], c.H / c.seg[1]);
    u.uBand.value.fromArray(c.band);
  }
  const CLOTHS = [];
  function cloth(kind, id, mesh, mat, extra) {
    const c = Object.assign({
      kind, id, mesh, u: mat.uniforms,
      dx: spring(0, 0.08, 1), dy: spring(0, 0.08, 1), da: spring(0, 0.35, 0.45),
      wind: spring(0, 1.2, 1), roll: spring(0, 0.6, 1), pin: spring(1, 0.15, 1),
    }, extra || {});
    mesh.userData.cloth = c;
    CLOTHS.push(c);
    return c;
  }
  const inkBasic = new THREE.MeshBasicMaterial({ color: INK });
  const inkLine = new THREE.LineBasicMaterial({ color: INK });

  /* ---------- photo posters (hero and contact): rigid rigs, never rolled ---------- */
  function rigParts(rig, c, old) {
    if (old) { old.forEach((o) => { rig.remove(o); o.geometry.dispose(); }); }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, c.W + 0.3, 12), inkBasic);
    rod.rotation.z = Math.PI / 2; rod.position.y = c.H / 2 + 0.03;
    const y0 = c.H / 2 + 0.03, hw = (c.W + 0.3) / 2;
    const cords = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-hw, y0, 0), new THREE.Vector3(0, c.H / 2 + 0.48, 0), new THREE.Vector3(0, c.H / 2 + 0.48, 0), new THREE.Vector3(hw, y0, 0)]), inkLine);
    rig.add(rod); rig.add(cords);
    return [rod, cords];
  }
  function makeRig(kind, c, map) {
    const rig = new THREE.Group(); scene.add(rig);
    const mat = photoMat(c, { map: map, mapB: tex.about });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(c.W, c.H, c.seg[0], c.seg[1]), mat);
    rig.add(mesh);
    const R = cloth(kind, kind, mesh, mat, {
      rig, mat, crop: c, parts: rigParts(rig, c), photo: true,
      y: spring(5.4, 0.55, 1), rotY: spring(0, 0.7, 1), rotZ: spring(0, 0.4, 1), tug: spring(0, 0.5, 0.5),
      tiltX: spring(0, 0.5, 1), tiltY: spring(0, 0.5, 1), pullX: spring(0, 0.5, 0.45), pullY: spring(0, 0.5, 0.45),
      lensU: spring(0.5, 0.12, 1), lensV: spring(0.5, 0.12, 1), lensR: spring(0, 0.25, 0.8),
      plate: spring(0, 0.4, 1), flipFrom: 0, dropAt: 0, windBase: 0.4, grab: null,
      photoCanvas: null, photoSrc: '', fit: null, tex: null,
    });
    R.rotY.flipFrom = 0;
    return R;
  }
  const heroCrop = () => (bandMq.matches ? CROPS.tall : CROPS.square);
  const H = makeRig('hero', heroCrop(), null);
  const C = makeRig('contact', CROPS.contact, null);
  C.mat.uniforms.uBandIn.value = -1;
  H.mat.uniforms.uBandIn.value = 0;
  const PHOTOS = [H, C];

  /* ---------- flags ---------- */
  const flagsRig = new THREE.Group(); scene.add(flagsRig);
  const FS = coarse ? [8, 16] : [12, 24];
  const inset = 1.5 / 2048, insetY = 1.5 / 1024;
  const flagCell = (i, sel) => new THREE.Vector4(i * 256 / 2048 + inset, 1 - ((sel ? 1 : 0) + 1) * 0.5 + insetY, 256 / 2048 - 2 * inset, 0.5 - 2 * insetY);
  const flagGeo = new THREE.PlaneGeometry(0.62, 1.2, FS[0], FS[1]);
  const flags = FLAGS.map((f, i) => {
    const mat = clothMat(0.62, 1.2, FS[0], FS[1], { map: tex.flags, seed: i * 1.7, cell: flagCell(i, false) });
    const mesh = new THREE.Mesh(flagGeo, mat);
    flagsRig.add(mesh);
    const c = cloth('flag', f.id, mesh, mat, { i, lift: spring(0, 0.35, 0.8), z: spring(0, 0.35, 0.8), sel: false, x: 0, top: 0 });
    c.roll.snap(1);
    return c;
  });
  const flagsY = spring(4.2, 0.55, 1);
  const stringGeo = new THREE.BufferGeometry();
  stringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 16 * 2 * 3), 3));
  const strings = new THREE.LineSegments(stringGeo, inkLine);
  strings.frustumCulled = false;
  flagsRig.add(strings);
  let oneRow = false, selFlag = null;
  function layoutFlags() {
    const xs = [-1.23, -0.41, 0.41, 1.23];
    flags.forEach((f, i) => {
      if (oneRow) { f.x = -2.87 + i * 0.82; f.top = 0.6; } else { f.x = xs[i % 4]; f.top = i < 4 ? 1.55 : -0.05; }
    });
    const pos = stringGeo.attributes.position.array;
    const rowsDef = oneRow ? [[0.6, -2.87, 2.87]] : [[1.55, -1.23, 1.23], [-0.05, -1.23, 1.23]];
    let k = 0;
    rowsDef.forEach(([top, a, b]) => {
      const x0 = a - 0.43, x1 = b + 0.43;
      for (let s = 0; s < 16; s++) {
        for (let j = 0; j < 2; j++) {
          const t = (s + j) / 16;
          pos[k++] = x0 + (x1 - x0) * t; pos[k++] = top + 0.01 - 4 * 0.06 * t * (1 - t); pos[k++] = -0.005;
        }
      }
    });
    stringGeo.setDrawRange(0, rowsDef.length * 32);
    stringGeo.attributes.position.needsUpdate = true;
  }
  layoutFlags();

  /* ---------- ribbon ---------- */
  const ribbonRig = new THREE.Group(); scene.add(ribbonRig);
  const RS = coarse ? [192, 4] : [320, 4];
  const ribbonMat = clothMat(L, RH, RS[0], RS[1], { map: tex.ribbon, ribbon: true, depth: 0.09, r2: 0.03 });
  const ribbonMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, RS[0], RS[1]), ribbonMat);
  ribbonMesh.frustumCulled = false;
  ribbonRig.add(ribbonMesh);
  const ribbonProxy = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.4), new THREE.MeshBasicMaterial());
  ribbonProxy.visible = false;
  ribbonRig.add(ribbonProxy);
  const ribbon = cloth('ribbon', 'ribbon', ribbonMesh, ribbonMat);
  ribbonProxy.userData.cloth = ribbon;
  const ribbonY = spring(-3.2, 0.55, 1);
  const scroll = spring(0.5, 0.6, 1);
  ribbonRig.position.y = -3.2;

  /* ---------- posters ---------- */
  const postersRig = new THREE.Group(); scene.add(postersRig);
  const PS = coarse ? [12, 16] : [16, 22], VS = coarse ? [16, 24] : [24, 32];
  const POS = { valam: [-1.02, 0.66], 'work-allocation': [0.51, 1.32], 'quote-commerce': [1.53, 1.32], 'company-website': [0.51, 0], 'zoho-apps': [1.53, 0], wasfat: [-1.53, -1.32], 'sothebys-crm': [-0.51, -1.32] };
  const pInX = 1.5 / 2048, pInY = 1.5 / 1366;
  const posterCell = (i) => new THREE.Vector4((i % 4) * 0.25 + pInX, 1 - (Math.floor(i / 4) + 1) * 0.5 + pInY, 0.25 - 2 * pInX, 0.5 - 2 * pInY);
  const posterGeo = new THREE.PlaneGeometry(0.9, 1.2, PS[0], PS[1]);
  const posters = [];
  {
    const mat = clothMat(1.92, 2.52, VS[0], VS[1], { map: tex.valam });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 2.52, VS[0], VS[1]), mat);
    postersRig.add(mesh);
    posters.push(cloth('poster', 'valam', mesh, mat, { i: 0, cats: [], cx: POS.valam[0], cy: POS.valam[1], h: 2.52 }));
  }
  PROJECTS.forEach((p, i) => {
    const mat = clothMat(0.9, 1.2, PS[0], PS[1], { map: tex.posters, seed: (i + 1) * 1.7, cell: posterCell(i) });
    const mesh = new THREE.Mesh(posterGeo, mat);
    postersRig.add(mesh);
    const P = POS[p.id] || [0, 0];
    posters.push(cloth('poster', p.id, mesh, mat, { i: i + 1, cats: p.cats, cx: P[0], cy: P[1], h: 1.2 }));
  });
  posters.forEach((p) => {
    p.y = spring(p.cy + 4.6, 0.55, 1); p.rotZ = spring(0, 0.5, 1); p.z = spring(0, 0.35, 0.8);
    p.status = 'away'; p.dropped = false;
  });
  const byId = {};
  posters.forEach((p) => { byId[p.id] = p; });


  /* ---------- camera ---------- */
  const camX = spring(0, 0.7, 1), camY = spring(0, 0.7, 1), camD = spring(10, 0.7, 1);
  const yaw = spring(0, 0.4, 1), pitch = spring(0, 0.4, 1);
  const gridS = spring(0, 0.3, 1);
  const FILTER_NAME = { web: 'Web', mobile: 'Mobile', ai: 'AI', crm: 'CRM' };
  let heroFit = null, contactFit = null;
  function boxFor(name) {
    const [b, sub] = name.split(':');
    if (b === 'skills') return oneRow ? [6.6, 1.7, 0, 0, 1.06] : [3.6, 3.3, 0, 0.15, 1.06];
    if (b === 'work') return [4.8, 1.9, 0, 0, 1.06];
    if (b === 'projects' && sub === 'valam') return [2.3, 2.9, -1.02, 0.66, 1.06];
    return [4.3, 4.1, 0, 0, 1.06];
  }
  function camTargets() {
    const b = base();
    const fit = (b === 'hero' || b === 'about') ? heroFit : b === 'contact' ? contactFit : null;
    if (fit) { camX.set(fit.tx); camY.set(fit.ty); camD.set(fit.dist); return; }
    const [w, h, x, y, f] = boxFor(stateName);
    const vfov = 30 * D2R, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    camX.set(x); camY.set(y);
    camD.set(f * Math.max((h / 2) / Math.tan(vfov / 2), (w / 2) / Math.tan(hfov / 2)));
  }
  /* Hero and about: the mesh photo rect projects onto the fallback img's painted device-pixel rect. */
  let SW = 0, SH = 0;
  function fitHero() {
    const S = canvas.getBoundingClientRect(), F = fbPhoto.getBoundingClientRect(), d = DPR();
    if (!F.width || !SW) return null;
    const l = Math.round((F.left - S.left) * d), r = Math.round((F.right - S.left) * d);
    const t = Math.round((F.top - S.top) * d), bm = Math.round((F.bottom - S.top) * d);
    const c = H.crop, Wd = r - l, Hd = bm - t;
    const k = (Wd / d) / c.Pw;
    const cx = (l + r) / 2 / d, cy = (t + bm) / 2 / d;
    return { k, Wd, Hd, dist: (SH / k) / 2 / TAN15, tx: (SW / 2 - cx) / k, ty: (cy - SH / 2) / k, sy: (Hd / d / k) / c.Ph };
  }
  /* Contact: v1 box fit on 3.4 x 4.57 at (0, 0.225), then snapped so the photo starts on whole device px. */
  function fitContact() {
    if (!SW) return null;
    const d = DPR(), c = CROPS.contact, vfov = 30 * D2R, hfov = 2 * Math.atan(Math.tan(vfov / 2) * (SW / SH));
    const dist0 = 1.06 * Math.max((4.57 / 2) / Math.tan(vfov / 2), (3.4 / 2) / Math.tan(hfov / 2));
    const k0 = SH / (2 * dist0 * TAN15);
    /* never wider than the square file in device px (no upscaling of the face) */
    const Wd = Math.min(Math.round(c.Pw * k0 * d), PHOTO.size.square[0]), k = Wd / d / c.Pw;
    const pcy = ((c.inset[1] + c.inset[3]) / 2 - 0.5) * c.H;
    const cx0 = SW / 2, cy0 = SH / 2 + (0.225 - pcy) * k;
    const left = Math.round((cx0 - Wd / d / 2) * d) / d, top = Math.round((cy0 - Wd / d / 2) * d) / d;
    const cx = left + Wd / d / 2, cy = top + Wd / d / 2;
    return { k, Wd, Hd: Wd, dist: SH / (2 * k * TAN15), tx: (SW / 2 - cx) / k, ty: pcy + (cy - SH / 2) / k, sy: 1 };
  }
  function applyFitUniforms(R, fit) {
    if (!fit) return;
    const u = R.mat.uniforms;
    u.uPx.value = 1 / fit.k;
    u.uDot.value = (coarse ? 6 : 7) / fit.k;
    if (R === H) {
      R.mesh.scale.y = fit.sy;
      const c = R.crop, texH = cvMarq.height, unitW = cvMarq.width;
      u.uMarqRep.value = (c.Pw / (0.16 * c.Ph)) * (texH / unitW);
    }
  }

  /* ---------- runtime ---------- */
  let stateName = stage.getAttribute('data-board-state') || 'hero';
  let motion = (UI() && UI().mode()) || (document.documentElement.classList.contains('is-still') ? 'still' : 'full');
  const still = () => motion === 'still';
  let clock = 0, live = false, logged = false, loopOn = false, onScreen = true, dirtyWhileAsleep = false;
  let pendingSize = true, lastT = 0, intro = null, auto = null, awaitSettle = null;
  let pointer = null, hoverHit = null, drag = null, touchHit = null, hiPoster = null;
  let scrollPreview = null, scrollBeforePreview = null;
  let frozen = false, frozenClock = 0, forced = {}, plateOn = false, bandWipe = null, mqRun = false;
  let ptrSpeed = 0, lastMove = null;
  const gust = spring(0, 0.8, 1), mqV = spring(40, 0.6, 1);
  const htmlPreviews = new Map();
  const base = () => stateName.split(':')[0];
  const ARRIVE = 180;

  const stopU = (id) => (stopsU[id] !== undefined ? stopsU[id] : 0.5);
  function nearestStop(u) {
    let best = null, bd = Infinity;
    COMPANIES.forEach((c) => { const d = Math.abs(stopU(c.id) - u); if (d < bd) { bd = d; best = c.id; } });
    return best;
  }
  function cancelAuto() { if (auto) { auto = null; const u = UI(); if (u) u.autoLink(null); } }

  function rehang(p, delay) {
    p.y.snap(p.cy + 4.6); p.pin.snap(1); p.rotZ.snap(0); p.dropped = false;
    p.y.to(p.cy, { delay, zeta: 0.75, resp: 0.5 });
    p.status = 'hung';
  }
  function dropPoster(p, delay, idx) {
    p.pin.to(0, { delay, resp: 0.15 });
    p.y.to(-4.4, { delay, zeta: 1, resp: 0.5, v: -2 });
    p.rotZ.to(idx % 2 === 0 ? 0.28 : -0.28, { delay, zeta: 1, resp: 0.5 });
    p.dropped = true; p.status = 'dropped';
  }
  function awayPoster(p, delay) {
    if (p.status === 'hung') { p.y.to(p.cy + 4.6, { delay, zeta: 1, resp: 0.55 }); p.rotZ.to(0); }
    else { p.y.snap(p.cy + 4.6); p.rotZ.snap(0); p.pin.snap(1); p.dropped = false; }
    p.status = 'away';
  }


  /* ---------- photo rig moves (all rigid) ---------- */
  const isAway = (R) => R.y.target > 0.5 || R.y.x > 0.5;
  function dropIn(R, rotY) {
    R.rotY.snap(rotY); R.flipFrom = rotY;
    R.y.snap(5.4); R.rotZ.snap(0);
    R.y.to(0, { delay: ARRIVE, zeta: 0.72, resp: 0.6 });
    R.dropAt = performance.now() + ARRIVE;
    R.rig.visible = true;
  }
  function leave(R) {
    if (R.y.target >= 5.4) return;
    R.y.to(5.4, { zeta: 1, resp: 0.55 });
    R.rotZ.to(0.06, { zeta: 1, resp: 0.4 });
    R.dropAt = 0;
  }
  function applyState(name, prev) {
    const [b, sub] = name.split(':');
    // hero poster: front in hero, back in about, away elsewhere
    if (b === 'hero' || b === 'about') {
      const back = b === 'about';
      if (isAway(H)) dropIn(H, back ? Math.PI : 0);
      else {
        const front = Math.cos(H.rotY.target) >= 0;
        if (back === front) { H.flipFrom = H.rotY.x; H.rotY.to(H.rotY.target + (back ? Math.PI : -Math.PI), { zeta: 1, resp: 0.7 }); }
        H.y.to(0, { zeta: 1, resp: 0.55 });
      }
      H.windBase = back ? 0.3 : 0.4;
    } else leave(H);
    if (b === 'contact') { if (isAway(C)) dropIn(C, 0); C.windBase = 0.5; }
    else leave(C);
    // flags
    if (b === 'skills') {
      const away = flagsY.target > 0.5 || flagsY.x > 0.5;
      flagsY.to(0, { delay: away ? ARRIVE : 0 });
      flags.forEach((f, i) => f.roll.to(0, { delay: (away ? ARRIVE : 0) + 60 * i }));
      selFlag = sub || null;
    } else {
      flags.forEach((f) => f.roll.to(1));
      flagsY.to(4.2, { delay: 200 });
      selFlag = null;
    }
    flags.forEach((f) => {
      const sel = f.id === selFlag;
      if (sel !== f.sel) { f.sel = sel; f.u.uCellA.value.copy(flagCell(f.i, sel)); f.u.uCellB.value.copy(flagCell(f.i, sel)); }
    });
    // ribbon
    if (b === 'work') {
      const away = ribbonY.target < -0.5 || ribbonY.x < -0.5;
      ribbonY.to(0, { delay: away ? ARRIVE : 0 });
      cancelAuto();
      if (sub) scroll.to(stopU(sub), { zeta: 1, resp: 0.6 });
      else if (away) {
        if (still()) scroll.snap(stopU('xpulsar'));
        else { scroll.snap(stopU('softsuave')); auto = { t0: performance.now() + 400 + ARRIVE, from: stopU('softsuave'), to: stopU('xpulsar'), last: null }; }
      }
    } else {
      ribbonY.to(-3.2);
      cancelAuto();
    }
    // posters
    if (b === 'projects') {
      const f = sub === 'valam' ? ((UI() && UI().filter()) || 'all') : (sub || 'all');
      const arriving = !posters.some((p) => p.status === 'hung');
      let k = 0;
      posters.forEach((p, i) => {
        const match = p.id === 'valam' || f === 'all' || p.cats.indexOf(FILTER_NAME[f]) >= 0;
        if (match) { if (p.status !== 'hung') rehang(p, (arriving ? ARRIVE : 0) + 40 * k); k++; }
        else if (p.status === 'hung') dropPoster(p, 40 * i, i);
      });
      if (sub === 'valam') pushRipple(byId.valam, 0, 0, 0.06);
    } else {
      let k = 0;
      for (let i = posters.length - 1; i >= 0; i--) { const p = posters[i]; const was = p.status === 'hung'; awayPoster(p, was ? 30 * k : 0); if (was) k++; }
    }
  }


  function snapAll() { camTargets(); SPRINGS.forEach((s) => s.snap()); PHOTOS.forEach((R) => { R.flipFrom = R.rotY.x; R.dropAt = 0; R.rotZ.snap(0); }); }

  /* ---------- ripples ---------- */
  function pushRipple(cl, x, y, amp) {
    if (!cl || still() || !live) return;
    const arr = cl.u.uRip.value;
    let slot = arr.findIndex((v) => v.w === 0);
    if (slot < 0) { slot = 0; let old = Infinity; arr.forEach((v, i) => { if (v.z < old) { old = v.z; slot = i; } }); }
    arr[slot].set(x, y, clock, amp);
    kick();
  }
  function clearRipples() { CLOTHS.forEach((c) => c.u.uRip.value.forEach((v) => v.set(0, 0, 0, 0))); }
  const shown = (R) => R.rig.visible && R.y.target < 0.5;
  const facing = (R) => (Math.cos(R.rotY.x) >= 0 ? 1 : -1);
  function photoRipple(R, u, v, amp) { const [x, y] = pToLocal(R.crop, u, v); pushRipple(R, x, y, amp); }
  function visiblePhoto() { const b = base(); return b === 'contact' ? C : (b === 'hero' || b === 'about') ? H : null; }
  function rippleCentre(hi) {
    const b = base();
    if (b === 'hero' || b === 'about' || b === 'contact') { const R = visiblePhoto(); if (R && shown(R)) photoRipple(R, 0.5, 0.5, 0.10); }
    else if (b === 'skills') { const list = selFlag ? flags.filter((f) => f.id === selFlag) : flags; list.forEach((f) => pushRipple(f, 0, 0, 0.06)); }
    else if (b === 'work') pushRipple(ribbon, scroll.x * L, 0, 0.10);
    else if (b === 'projects') { const p = byId[hi || hiPoster || 'valam'] || byId.valam; if (p.status === 'hung') pushRipple(p, 0, 0, 0.06); }
  }

  /* ---------- intro (after the cross-fade) ---------- */
  function startIntro() {
    const now = performance.now();
    intro = { t0: now, gustOff: false, rippled: false };
    bandWipe = { t0: now };
    H.tug.x = 0; H.tug.v = -0.6; H.tug.target = 0;
    H.wind.snap(0); H.wind.to(0.4, { resp: 1.2 });
    gust.to(0.9);
  }
  function endIntro() {
    if (bandWipe || (live && H.mat.uniforms.uBandIn.value < 1)) { bandWipe = null; H.mat.uniforms.uBandIn.value = 1; mqRun = true; }
    if (!intro) return;
    intro = null;
    H.tug.snap(0);
    H.wind.snap(still() ? 0 : H.windBase);
    gust.snap(0);
  }

  /* ---------- per frame ---------- */
  const v3 = new THREE.Vector3();
  function previewSet() {
    const set = new Set();
    htmlPreviews.forEach((ids) => ids.forEach((id) => set.add(id)));
    return set;
  }
  const photoState = () => { const b = base(); return b === 'hero' || b === 'about' || b === 'contact'; };
  function update(dt, now) {
    const st = still() || frozen;
    if (!st) clock += dt;
    shared.uTime.value = frozen ? frozenClock : still() ? 0 : clock;
    const pv = previewSet();
    const ptrOk = !frozen && !st && pointer && pointer.inside && pointer.type === 'mouse' && hoverMq.matches;

    camTargets();
    PHOTOS.forEach((R) => R.wind.set(st ? 0 : R.windBase));
    flags.forEach((f) => {
      const on = pv.has('flag:' + f.id) || (hoverHit && hoverHit.cloth === f);
      f.lift.set((f.sel ? 0.14 : 0) + (on ? 0.08 : 0));
      f.z.set(f.sel ? 0.12 : (selFlag ? -0.15 : 0));
      f.wind.set((f.sel ? 1.8 : selFlag ? 0.7 : 1) * (on ? 1.6 : 1));
    });
    ribbon.wind.set(1);
    posters.forEach((p) => {
      const on = pv.has('poster:' + p.id) || hiPoster === p.id;
      p.z.set(on ? 0.12 : 0);
      p.previewDent = on;
      p.wind.set(p.dropped ? 1.6 : p.id === 'valam' ? 0 : 0.5);
    });
    let stopPv = null;
    pv.forEach((id) => { if (id.indexOf('stop:') === 0) stopPv = id.slice(5); });
    if (stopPv !== scrollPreview) {
      if (stopPv) { cancelAuto(); if (scrollPreview === null) scrollBeforePreview = scroll.target; scroll.to(stopU(stopPv), { zeta: 1, resp: 0.5 }); }
      else if (base() === 'work') {
        const sub = stateName.split(':')[1];
        scroll.to(sub ? stopU(sub) : (scrollBeforePreview !== null ? scrollBeforePreview : scroll.x), { zeta: 1, resp: 0.5 });
      }
      scrollPreview = stopPv;
    }
    // camera parallax off in the photo states; the rig tilts instead
    const tiltOn = ptrOk && !drag && photoState();
    if (ptrOk && !drag && !photoState()) { yaw.set(-pointer.nx * 3 * D2R); pitch.set(pointer.ny * 2 * D2R); }
    else { yaw.set(0); pitch.set(0); }
    PHOTOS.forEach((R) => {
      const on = tiltOn && visiblePhoto() === R;
      R.tiltY.set(on ? 0.035 * pointer.nx : 0); R.tiltX.set(on ? -0.035 * pointer.ny : 0);
    });
    // dents
    CLOTHS.forEach((c) => {
      let a = 0, x = c.dx.target, y = c.dy.target;
      const h = frozen ? null : (touchHit && touchHit.cloth === c) ? touchHit : (hoverHit && hoverHit.cloth === c ? hoverHit : null);
      if (h) { a = 1; x = h.x; y = h.y; }
      else if (c.previewDent) { a = 0.6; x = 0; y = 0; }
      c.dx.set(x); c.dy.set(y); c.da.set(a);
    });
    gridS.set(gridOn && !frozen ? 1 : 0);
    // print lens
    ptrSpeed *= Math.exp(-dt / 0.15);
    PHOTOS.forEach((R) => {
      let tgt = 0, fast = false;
      R.plate.set(plateOn && !frozen ? 1 : 0);
      if (ptrOk && !drag && hoverHit && hoverHit.cloth === R && facing(R) > 0 && R.fit) {
        const [pu, pv2] = localToP(R.crop, hoverHit.x, hoverHit.y);
        const inP = pu >= 0 && pu <= 1 && pv2 >= 0 && pv2 <= 1;
        if (inP) {
          if (R.lensR.x < 0.5) { R.lensU.snap(pu); R.lensV.snap(pv2); } else { R.lensU.set(pu); R.lensV.set(pv2); }
          if (sdP(R.crop, pu, pv2) >= 0.08) { tgt = 70 + Math.min(60, 0.06 * ptrSpeed); /* radius: 140px across at rest (AC-N9-22), up to 260px */ fast = true; }
        }
      }
      if (fast) { R.lensR.zeta = 0.8; R.lensR.resp = 0.25; } else { R.lensR.zeta = 1; R.lensR.resp = 0.18; }
      R.lensR.set(tgt);
    });

    // intro
    if (intro) {
      const e = now - intro.t0;
      if (e > 500 && !intro.gustOff) { intro.gustOff = true; gust.to(0); }
      if (e > 1100 && !intro.rippled) { intro.rippled = true; photoRipple(H, 0.08, 0.10, 0.10); }
      if (e > 2600) intro = null;
    }
    if (bandWipe) {
      const k = clamp((now - bandWipe.t0) / 700, 0, 1);
      H.mat.uniforms.uBandIn.value = easeWipe(k);
      if (k >= 1) { bandWipe = null; mqRun = true; }
    }

    // integrate
    if (st) SPRINGS.forEach((s) => s.snap()); else SPRINGS.forEach((s) => s.step(dt, now));
    if (drag && drag.horiz && drag.mode === 'ribbon') { scroll.x = scroll.target = drag.cur; scroll.v = 0; }
    if (drag && drag.mode === 'pull' && drag.R) { const R = drag.R; R.pullX.x = R.pullX.target = drag.px; R.pullY.x = R.pullY.target = drag.py; R.pullX.v = R.pullY.v = 0; }
    if (auto && !st) {
      const e = (now - auto.t0) / 6000;
      if (e >= 0) {
        const k = Math.min(1, e), ease = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        scroll.snap(auto.from + (auto.to - auto.from) * ease);
        const n = nearestStop(scroll.x);
        if (n !== auto.last) { auto.last = n; const u = UI(); if (u) u.autoLink(n); }
        if (k >= 1) cancelAuto();
      }
    }
    if (awaitSettle && scroll.settled) { const id = awaitSettle; awaitSettle = null; const u = UI(); if (u) u.settleStop(id); }

    // photo rigs
    PHOTOS.forEach((R) => {
      if (R.dropAt && now >= R.dropAt) {
        R.dropAt = 0;
        if (!st) { R.rotZ.x = 0.09; R.rotZ.v = 0; R.rotZ.to(0, { zeta: 0.55, resp: 0.9 }); }
      }
      if (R.y.x > 5.3 && R.y.target > 5 && R.rotZ.target !== 0) R.rotZ.snap(0);
      if (R.rotY.settled) R.flipFrom = R.rotY.x;
      const prog = clamp(Math.abs(R.rotY.x - R.flipFrom) / Math.PI, 0, 1);
      R.flipMid = prog > 0.2 && prog < 0.8;
      R.rig.position.set(0, R.y.x + R.tug.x, 0.35 * Math.sin(Math.PI * prog));
      R.rig.rotation.set(R.tiltX.x, R.rotY.x + R.tiltY.x, clamp(R.rotZ.x, -0.1, 0.1));
      R.rig.visible = !(R.y.x > 5.3 && R.y.settled);
      const u = R.mat.uniforms;
      u.uGust.value = gust.x;
      u.uPull.value.z = R.pullX.x; u.uPull.value.w = R.pullY.x;
      const k = R.fit ? R.fit.k : 100, rPx = Math.max(0, R.lensR.x);
      const lw = rPx > 0.5 ? 1 : 0;
      u.uLens.value.set(R.lensU.x, R.lensV.x, rPx / k, lw);
      u.uLensBox.value = lw ? clamp(1 - (sdP(R.crop, R.lensU.x, R.lensV.x) - rPx / k) / (4 / k), 0, 1) : 0;
      u.uPlate.value = clamp(R.plate.x, 0, 1);
      u.uRoll.value = 0; u.uCurl.value = 0;
    });
    // poster marquee
    if (mqRun && !st && base() === 'hero' && H.fit) {
      const c = H.crop, bandPx = 0.16 * c.Ph * H.fit.k, unitPx = cvMarq.width * bandPx / cvMarq.height;
      const u = H.mat.uniforms;
      u.uMarqOff.value = (u.uMarqOff.value + dt * mqV.x / unitPx) % 1;
      if (u.uMarqOff.value < 0) u.uMarqOff.value += 1;
    }
    // flags
    flagsRig.position.y = flagsY.x;
    flags.forEach((f) => {
      f.mesh.position.set(f.x, f.top - 0.6 + f.lift.x, f.z.x);
      f.u.uGust.value = gust.x;
    });
    flagsRig.visible = flagsY.x < 4.2 - 1e-3;
    // ribbon
    ribbonRig.position.y = ribbonY.x;
    ribbonMat.uniforms.uScroll.value = scroll.x;
    ribbonRig.visible = ribbonY.x > -3.2 + 1e-3;
    // posters
    let anyPoster = false;
    posters.forEach((p) => {
      p.mesh.position.set(p.cx, p.y.x, p.z.x);
      p.mesh.rotation.z = p.rotZ.x;
      p.mesh.visible = p.y.x < p.cy + 4.6 - 1e-3 && p.y.x > -3.9;
      if (p.mesh.visible) anyPoster = true;
    });
    postersRig.visible = anyPoster;
    shared.uGrid.value = gridS.x;
    CLOTHS.forEach((c) => {
      c.u.uWind.value = Math.max(0, c.wind.x);
      if (!c.photo) c.u.uRoll.value = clamp(c.roll.x, 0, 1);
      c.u.uPin.value = clamp(c.pin.x, 0, 1);
      c.u.uDent.value.set(c.dx.x, c.dy.x, c.da.x);
      c.u.uRip.value.forEach((v) => { if (v.w > 0 && (st || clock - v.z > 2.4)) v.w = 0; });
    });
    // camera
    const d = camD.x;
    camera.position.set(camX.x + d * Math.sin(yaw.x) * Math.cos(pitch.x), camY.x + d * Math.sin(pitch.x), d * Math.cos(yaw.x) * Math.cos(pitch.x));
    camera.lookAt(camX.x, camY.x, 0);
  }

  /* ---------- picking ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickables() {
    const list = [];
    PHOTOS.forEach((R) => { if (R.rig.visible && !R.flipMid) list.push(R.mesh); });
    if (flagsRig.visible) flags.forEach((f) => list.push(f.mesh));
    if (ribbonRig.visible) list.push(ribbonProxy);
    posters.forEach((p) => { if (p.mesh.visible) list.push(p.mesh); });
    return list;
  }
  function hitAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    scene.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickables(), false);
    for (const h of hits) {
      const c = h.object.userData.cloth;
      if (!c) continue;
      const lp = h.object.worldToLocal(v3.copy(h.point));
      if (c.kind === 'ribbon') return { cloth: c, x: scroll.x * L + lp.x, y: clamp(lp.y, -RH / 2, RH / 2) };
      if (!c.photo) {
        const Hh = c.u.uSize.value.y, sL = (1 - clamp(c.roll.x, 0, 1)) * Hh;
        if (lp.y < Hh / 2 - sL) continue;
      }
      return { cloth: c, x: lp.x, y: lp.y };
    }
    return null;
  }
  function doHover() {
    let next = null;
    if (pointer && pointer.inside && !drag && pointer.type !== 'touch' && hoverMq.matches) next = hitAt(pointer.x, pointer.y);
    const prevC = hoverHit ? hoverHit.cloth : null, nextC = next ? next.cloth : null;
    hoverHit = next;
    if (prevC !== nextC) {
      const u = UI();
      if (u) u.link(nextC && (nextC.kind === 'flag' ? 'flag:' + nextC.id : nextC.kind === 'poster' ? 'poster:' + nextC.id : null));
    }
    canvas.style.cursor = drag && (drag.horiz || drag.pulling) ? 'grabbing' : (nextC && (nextC.kind === 'flag' || nextC.kind === 'poster') ? 'pointer' : 'grab');
  }

  /* ---------- size, fit and photo textures ---------- */
  let texBusy = null, texTimer = 0, lastBand = bandMq.matches;
  function refit() {
    heroFit = fitHero(); contactFit = fitContact();
    H.fit = heroFit; C.fit = contactFit;
    applyFitUniforms(H, heroFit); applyFitUniforms(C, contactFit);
  }
  function applySize() {
    if (!pendingSize) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    pendingSize = false;
    SW = w; SH = h;
    renderer.setPixelRatio(DPR());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const one = camera.aspect >= 1.8;
    if (one !== oneRow) { oneRow = one; layoutFlags(); }
    refit();
    camTargets(); camX.snap(); camY.snap(); camD.snap();
    scheduleTex();
  }
  function needTex(R) {
    if (!R.fit || !R.photoCanvas) return !!R.fit;
    const c = R.photoCanvas;
    return Math.abs(c.width - R.fit.Wd) / R.fit.Wd > 0.02 || Math.abs(c.height - R.fit.Hd) / R.fit.Hd > 0.02;
  }
  function scheduleTex() {
    clearTimeout(texTimer);
    texTimer = later(() => { if (needTex(H) || needTex(C)) buildPhotos().then(() => kick()).catch(() => {}); }, 250);
  }
  function setPhoto(R, c, src) {
    const old = R.tex;
    R.photoCanvas = c; R.photoSrc = src;
    R.tex = photoTex(c);
    R.mat.uniforms.uPhoto.value = R.tex;
    renderer.initTexture(R.tex);
    if (old) old.dispose();
    tex['photo' + (R === H ? 'Hero' : 'Contact')] = R.tex;
  }
  /* photoSrc() reports the absolute URL of the file whose bytes the texture uses (equals .fb-photo currentSrc) */
  const fileUrl = (kind) => new URL(photoUrl(kind), document.baseURI).href;
  async function buildHero() {
    if (!H.fit) return;
    const kind = H.crop === CROPS.tall ? 'tall' : 'square';
    const c = await photoCanvas(kind, H.fit.Wd, H.fit.Hd);
    if (ctx.aborted) return;
    setPhoto(H, c, fileUrl(kind));
  }
  async function buildContact() {
    if (!C.fit) return;
    const c = await photoCanvas('square', C.fit.Wd, C.fit.Hd);
    if (ctx.aborted) return;
    setPhoto(C, c, fileUrl('square'));
  }
  function buildPhotos() {
    if (texBusy) return texBusy.then(() => buildPhotos());
    texBusy = (async () => { await buildHero(); await buildContact(); })().finally(() => { texBusy = null; });
    return texBusy;
  }
  /* Band swap: the <picture> swaps its source; then the mesh, texture, uProtect and the back print follow. */
  async function bandSwap() {
    const want = bandMq.matches;
    if (want === lastBand) return;
    lastBand = want;
    const expect = want ? 'portrait-tall' : 'portrait-square';
    if ((fbPhoto.currentSrc || '').indexOf(expect) < 0 || !fbPhoto.complete) {
      await Promise.race([new Promise((r) => fbPhoto.addEventListener('load', r, { once: true, signal })), timeout(4000)]);
    }
    if (ctx.aborted) return;
    if (bandMq.matches !== want) return;
    const c = want ? CROPS.tall : CROPS.square;
    const newCanvas = aboutCanvas(!want);
    try { drawAbout(newCanvas); } catch (e) {}
    pendingSize = true; applySize();
    H.crop = c;
    heroFit = fitHero(); H.fit = heroFit;
    const pc = await photoCanvas(want ? 'tall' : 'square', heroFit.Wd, heroFit.Hd);
    if (ctx.aborted) return;
    const oldGeo = H.mesh.geometry;
    H.mesh.geometry = new THREE.PlaneGeometry(c.W, c.H, c.seg[0], c.seg[1]);
    oldGeo.dispose();
    setCrop(H.mat, c);
    H.parts = rigParts(H.rig, c, H.parts);
    const oldAbout = tex.about;
    cvAbout = newCanvas; tex.about = canvasTex(cvAbout, true);
    H.mat.uniforms.uMapB.value = tex.about; C.mat.uniforms.uMapB.value = tex.about;
    renderer.initTexture(tex.about); oldAbout.dispose();
    setPhoto(H, pc, fileUrl(want ? 'tall' : 'square'));
    refit();
    camTargets(); camX.snap(); camY.snap(); camD.snap();
    kick();
  }
  function pxPerUnit() {
    const vfov = 30 * D2R;
    const visH = 2 * camD.x * Math.tan(vfov / 2);
    return stage.clientHeight / visH;
  }
  function texMB() {
    let b = 0;
    Object.keys(tex).forEach((k) => {
      const t = tex[k], im = t.image;
      if (!im || !im.width) return;
      b += im.width * im.height * 4 * (t.generateMipmaps ? 1.33 : 1);
    });
    return Math.round(b / 1048576 * 10) / 10;
  }

  /* ---------- render loop ---------- */
  function goLive() {
    live = true;
    stage.classList.add('is-live');
    const u = UI(); if (u) u.onLive(true);
  }
  function goDark() {
    live = false;
    stage.classList.remove('is-live');
    const u = UI(); if (u) u.onLive(false);
  }
  function afterFade() {
    later(() => {
      if (!live) return;
      const fullIntro = !still() && !rmq.matches && base() === 'hero' && onScreen && !frozen;
      if (fullIntro) startIntro();
      else { H.mat.uniforms.uBandIn.value = 1; mqRun = true; H.wind.snap(still() ? 0 : H.windBase); }
      kick();
    }, 400);
  }
  function applyForces() {
    const f = forced;
    if (!Object.keys(f).some((k) => f[k])) return;
    if (f.wind) shared.uTime.value = 1.3;
    if (f.grid) shared.uGrid.value = 1;
    PHOTOS.forEach((R) => {
      const u = R.mat.uniforms, c = R.crop;
      const pcu = (c.protect[0] + c.protect[2]) / 2, pcv = (c.protect[1] + c.protect[3]) / 2;
      const [cx, cy] = pToLocal(c, pcu, pcv);
      const k = R.fit ? R.fit.k : 100;
      if (f.wind) u.uWind.value = 2;
      if (f.gust) u.uGust.value = 1;
      if (f.dent) u.uDent.value.set(cx, cy, 1);
      if (f.ripple) [0.2, 0.5, 0.8, 1.1].forEach((a, i) => u.uRip.value[i].set(cx, cy, shared.uTime.value - a, 0.1));
      if (f.pull) u.uPull.value.set(cx, cy, 0.18, -0.18);
      if (f.lens) { u.uLens.value.set(pcu, pcv, 260 / k, 1); u.uLensBox.value = 1; }
      if (f.lensEdge) {
        const lu = c.protect[2] + 0.06 / c.Pw, Rw = 260 / k;
        u.uLens.value.set(lu, pcv, Rw, 1);
        u.uLensBox.value = clamp(1 - (sdP(c, lu, pcv) - Rw) / (4 / k), 0, 1);
      }
      if (f.plate) u.uPlate.value = 1;
      if (f.marquee && R === H) { u.uMarqOff.value = 0.37; u.uBandIn.value = 1; }
      if (f.tilt) { R.rig.rotation.y += 0.035; R.rig.rotation.x -= 0.035; }
    });
  }
  function renderFrame(now) {
    if (failed || ctx.aborted) return;
    try {
      const dt = lastT ? Math.min(1 / 30, Math.max(0, (now - lastT) / 1000)) : 1 / 60;
      lastT = now;
      applySize();
      update(frozen ? 0 : dt, now);
      applyForces();
      renderer.render(scene, camera);
      if (failed) throw new Error('shader');
      if (!logged) { logged = true; console.info('poster', renderer.info.render.triangles, renderer.info.render.calls, texMB()); }
      if (live && !frozen) doHover();
      if (!live) { goLive(); afterFade(); }
    } catch (err) {
      failed = true;
      try { renderer.setAnimationLoop(null); } catch (e) {}
      goDark();
      console.warn('poster stopped', err && err.message);
    }
  }
  let rafPending = false;
  function requestRender() {
    if (loopOn || rafPending || failed || ctx.aborted) return;
    rafPending = true;
    raf((now) => { rafPending = false; renderFrame(now); });
  }
  const folded = () => { const u = UI(); return !!(u && u.folded()); };
  const canRun = () => onScreen && !document.hidden && !folded();
  function wake() {
    if (failed || ctx.aborted) return;
    if (frozen) { sleep(); requestRender(); return; }
    if (!canRun()) { sleep(); return; }
    if (dirtyWhileAsleep) { dirtyWhileAsleep = false; snapAll(); }
    if (still()) { sleep(); requestRender(); return; }
    if (!loopOn) { loopOn = true; lastT = 0; renderer.setAnimationLoop(renderFrame); }
  }
  function sleep() { if (loopOn) { loopOn = false; renderer.setAnimationLoop(null); } }
  function kick() { if (still() || frozen) requestRender(); else wake(); }

  /* ---------- events from the page ---------- */
  let gridOn = false, swapT1 = 0, swapT2 = 0;
  function onState(name, prev, source) {
    if (name === stateName) return;
    const old = stateName;
    stateName = name;
    if (source !== 'init') endIntro();
    hiPoster = (UI() && UI().highlighted()) || null;
    applyState(name, old);
    if (!canRun()) { dirtyWhileAsleep = true; return; }
    if (still() && live) {
      clearTimeout(swapT1); clearTimeout(swapT2);
      canvas.classList.remove('swap-in'); canvas.classList.add('swap-out');
      swapT1 = later(() => {
        snapAll();
        canvas.classList.remove('swap-out'); canvas.classList.add('swap-in');
        requestRender();
        swapT2 = later(() => canvas.classList.remove('swap-in'), 120);
      }, 60);
    } else { if (still()) snapAll(); kick(); }
  }
  document.addEventListener('posterstate', (e) => { const d = e.detail || {}; onState(d.name, d.prev, d.source); }, { signal });
  document.addEventListener('posterpreview', (e) => {
    const d = e.detail || {};
    if (d.ids && d.ids.length) htmlPreviews.set(d.key, d.ids); else htmlPreviews.delete(d.key);
    kick();
  }, { signal });
  document.addEventListener('posterhighlight', (e) => { hiPoster = (e.detail && e.detail.id) || null; kick(); }, { signal });
  document.addEventListener('posteruser', () => { endIntro(); cancelAuto(); }, { signal });
  document.addEventListener('posterhome', () => { if (base() === 'work') { scroll.to(stopU('xpulsar'), { zeta: 1, resp: 0.6 }); kick(); } }, { signal });
  document.addEventListener('posterripple', (e) => {
    if (!live) return;
    const d = e.detail || {}, w = d.where;
    endIntro();
    const R = visiblePhoto();
    if (w === 'left' || w === 'right') {
      if (R && shown(R)) {
        const side = (w === 'left' ? 0 : 1);
        photoRipple(R, facing(R) > 0 ? side : 1 - side, 0.5, 0.10);
      }
    } else if (w === 'valam') { const p = byId.valam; if (p.status === 'hung') pushRipple(p, 0, 0, 0.06); }
    else if (w === 'band') { if (base() === 'contact' && shown(C)) pushRipple(C, 0, ((C.crop.band[1] + C.crop.band[3]) / 2 - 0.5) * C.crop.H, 0.10); }
    else if (w === 'hero-bottom') { if (base() === 'hero' && shown(H)) photoRipple(H, 0.5, 0.02, 0.10); }
    else rippleCentre(d.hi);
  }, { signal });
  document.addEventListener('postermotion', (e) => {
    motion = (e.detail && e.detail.mode) || 'full';
    if (still()) { endIntro(); cancelAuto(); clearRipples(); snapAll(); }
    kick();
  }, { signal });
  document.addEventListener('postergrid', (e) => { gridOn = !!(e.detail && e.detail.on); kick(); }, { signal });
  document.addEventListener('posterplate', (e) => { plateOn = !!(e.detail && e.detail.on); kick(); }, { signal });
  document.addEventListener('posterfold', (e) => {
    if (e.detail && e.detail.folded) { sleep(); return; }
    pendingSize = true; snapAll(); wake(); requestRender();
  }, { signal });
  window.addEventListener('wheel', (e) => {
    if (!live || still() || base() !== 'hero') return;
    endIntro();
    mqV.x += clamp(e.deltaY * 6, -900, 900);
    kick();
  }, { passive: true, signal });

  /* ---------- pointer ---------- */
  function setPointer(e, inside) {
    const r = stage.getBoundingClientRect();
    const now = performance.now();
    if (lastMove && e.pointerType === 'mouse') {
      const dtm = (now - lastMove.t) / 1000;
      if (dtm > 0.004) { const sp = Math.hypot(e.clientX - lastMove.x, e.clientY - lastMove.y) / dtm; ptrSpeed = Math.max(ptrSpeed * 0.6, sp); lastMove = { x: e.clientX, y: e.clientY, t: now }; }
    } else lastMove = { x: e.clientX, y: e.clientY, t: now };
    pointer = { x: e.clientX, y: e.clientY, type: e.pointerType, inside,
      nx: clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1), ny: clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1) };
  }
  const rubber = (over) => (over * 0.1 * 0.55) / (0.1 + 0.55 * Math.abs(over));
  function rubberScroll(raw) {
    const lo = stopU(COMPANIES[0].id), hi = stopU(COMPANIES[COMPANIES.length - 1].id);
    if (raw < lo) return lo - rubber(lo - raw);
    if (raw > hi) return hi + rubber(raw - hi);
    return raw;
  }
  /* rubberband(over, d = 0.18, c = 0.55): 1:1 up to d, then resisting */
  function band18(o) {
    const a = Math.abs(o), d = 0.18, c = 0.55;
    if (a <= d) return o;
    return Math.sign(o) * (d + (1 - 1 / ((a - d) * c / d + 1)) * d);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!live || frozen) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    endIntro(); cancelAuto();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    const b = base();
    const hit = hitAt(e.clientX, e.clientY);
    const R = hit && hit.cloth.photo ? hit.cloth : null;
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, t0: performance.now(), moved: false, horiz: false, type: e.pointerType,
      mode: b === 'work' ? 'ribbon' : R ? 'pull' : (photoState() || b === 'skills') ? 'gust' : null,
      raw: scroll.x, cur: scroll.x, samples: [], R, px: 0, py: 0, pulling: false };
    if (R) { R.mat.uniforms.uPull.value.x = hit.x; R.mat.uniforms.uPull.value.y = hit.y; R.pullX.snap(0); R.pullY.snap(0); }
    awaitSettle = null;
    if (e.pointerType !== 'mouse') { setPointer(e, true); touchHit = hitAt(e.clientX, e.clientY); }
    kick();
  }, { signal });
  canvas.addEventListener('pointermove', (e) => {
    setPointer(e, true);
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x;
      drag.x = e.clientX;
      const tx = e.clientX - drag.x0, ty = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(tx, ty) >= 6) drag.moved = true;
      if (!drag.horiz && Math.abs(tx) >= 10 && Math.abs(tx) > Math.abs(ty)) drag.horiz = true;
      const now = performance.now();
      if (drag.mode === 'pull' && drag.R && drag.R.fit) {
        const ok = drag.type === 'mouse' ? drag.moved : drag.horiz;
        if (ok) {
          drag.pulling = true;
          const k = drag.R.fit.k, sgn = facing(drag.R);
          drag.px = band18(sgn * tx / k);
          drag.py = drag.type === 'mouse' ? band18(-ty / k) : 0;
          drag.samples.push({ t: now, x: e.clientX, y: e.clientY });
          if (drag.samples.length > 5) drag.samples.shift();
          const s = drag.samples, span = s.length > 1 ? s[s.length - 1].t - s[0].t : 0;
          if (span > 0 && !still()) {
            const vx = (s[s.length - 1].x - s[0].x) / span * 1000;
            gust.to(clamp(vx / 1500, -1, 1), { resp: 0.8 });
            if (drag.R === H && base() === 'hero') mqV.x += clamp(vx * 0.05, -60, 60);
          }
        }
      } else if (drag.horiz) {
        if (drag.mode === 'ribbon') {
          drag.raw -= dx / (pxPerUnit() * L);
          drag.cur = rubberScroll(drag.raw);
          drag.samples.push({ t: now, v: drag.cur });
        } else if (drag.mode === 'gust') {
          drag.samples.push({ t: now, v: e.clientX });
          if (drag.samples.length > 4) drag.samples.shift();
          const s = drag.samples, span = s.length > 1 ? s[s.length - 1].t - s[0].t : 0;
          if (span > 0 && !still()) gust.to(clamp(((s[s.length - 1].v - s[0].v) / span * 1000) / 1500, -1, 1), { resp: 0.8 });
        }
        if (drag.samples.length > 4) drag.samples.shift();
      }
      if (drag.type !== 'mouse') { const h = hitAt(e.clientX, e.clientY); if (h) touchHit = h; }
    }
    kick();
  }, { signal });
  function releaseRibbon(d) {
    const s = d.samples;
    const cur = d.cur;
    let v = 0;
    if (s.length >= 2 && performance.now() - s[s.length - 1].t < 100) {
      const span = s[s.length - 1].t - s[0].t;
      if (span > 0) v = (s[s.length - 1].v - s[0].v) / span * 1000;
    }
    if (still()) {
      const id = nearestStop(cur);
      scroll.snap(stopU(id));
      awaitSettle = id;
    } else {
      const proj = cur + (v / 1000) * 0.998 / (1 - 0.998);
      const id = nearestStop(proj);
      scroll.x = cur; scroll.v = 0;
      scroll.to(stopU(id), { zeta: 0.85, resp: 0.45, v });
      awaitSettle = id;
    }
  }
  function releasePull(d) {
    const R = d.R;
    if (!R) return;
    if (still()) { R.pullX.snap(0); R.pullY.snap(0); return; }
    let vx = 0, vy = 0;
    const s = d.samples;
    if (s.length >= 2 && performance.now() - s[s.length - 1].t < 100 && R.fit) {
      const span = (s[s.length - 1].t - s[0].t) / 1000;
      if (span > 0) { vx = facing(R) * (s[s.length - 1].x - s[0].x) / span / R.fit.k; vy = -(s[s.length - 1].y - s[0].y) / span / R.fit.k; }
    }
    R.pullX.x = d.px; R.pullY.x = d.py;
    R.pullX.to(0, { zeta: 0.45, resp: 0.5, v: clamp(vx, -6, 6) });
    R.pullY.to(0, { zeta: 0.45, resp: 0.5, v: d.type === 'mouse' ? clamp(vy, -6, 6) : 0 });
  }
  function tap(cx, cy) {
    const h = hitAt(cx, cy);
    if (!h) return;
    const c = h.cloth;
    pushRipple(c, h.x, h.y, c.photo || c.kind === 'ribbon' ? 0.10 : 0.06);
    const u = UI();
    if (!u) return;
    if (c.kind === 'flag') u.pick('flag:' + c.id);
    else if (c.kind === 'poster') u.pick('poster:' + c.id);
    else if (c === C && u.contactTap) {
      const mu = h.x / C.crop.W + 0.5, mv = h.y / C.crop.H + 0.5, b = C.crop.band;
      if (mu >= b[0] && mu <= b[2] && mv >= b[1] && mv <= b[3]) u.contactTap();
    }
  }
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    try { canvas.releasePointerCapture(d.id); } catch (err) {}
    if (!cancelled && !d.moved && performance.now() - d.t0 < 500) tap(e.clientX, e.clientY);
    if (d.horiz && d.mode === 'ribbon') releaseRibbon(d);
    if (d.mode === 'pull') releasePull(d);
    if (d.mode === 'gust' || d.mode === 'pull') gust.to(0, { resp: 0.8 });
    touchHit = null;
    if (e.pointerType !== 'mouse') pointer = null;
    canvas.style.cursor = 'grab';
    kick();
  }
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); }, { signal });
  canvas.addEventListener('pointerup', (e) => endDrag(e, false), { signal });
  canvas.addEventListener('pointercancel', (e) => endDrag(e, true), { signal });
  canvas.addEventListener('pointerleave', () => {
    if (drag) return;
    pointer = null;
    if (hoverHit) { hoverHit = null; const u = UI(); if (u) u.link(null); }
    kick();
  }, { signal });

  /* ---------- observers ---------- */
  own.ro = new ResizeObserver(() => { pendingSize = true; kick(); });
  own.ro.observe(stage);
  own.io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { onScreen = en.isIntersecting; });
    if (onScreen) wake(); else sleep();
  });
  own.io.observe(stage);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sleep(); else wake(); }, { signal });
  canvas.addEventListener('webglcontextlost', () => { sleep(); goDark(); }, { signal });
  canvas.addEventListener('webglcontextrestored', () => { pendingSize = true; wake(); }, { signal });
  const onBand = () => { bandSwap().catch((err) => { console.warn('poster band swap', err && err.message); }); };
  if (bandMq.addEventListener) bandMq.addEventListener('change', onBand, { signal });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (ctx.aborted) return;
      try {
        drawAll();
        Object.keys(tex).forEach((k) => { if (!/^photo/.test(k)) tex[k].needsUpdate = true; });
        applyFitUniforms(H, H.fit);
      } catch (e) {}
      kick();
    }).catch(() => {});
  }

  /* ---------- projections for the test hook ---------- */
  function projRect(R, corners) {
    scene.updateMatrixWorld();
    const r = canvas.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    corners.forEach(([x, y]) => {
      v3.set(x, y, 0); R.mesh.localToWorld(v3); v3.project(camera);
      const sx = r.left + (v3.x + 1) / 2 * r.width, sy = r.top + (1 - v3.y) / 2 * r.height;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    });
    return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
  }
  const rigOf = (w) => (w === 'contact' ? C : H);
  const box4 = (c, b) => [pToLocal(c, b[0], b[1]), pToLocal(c, b[2], b[1]), pToLocal(c, b[0], b[3]), pToLocal(c, b[2], b[3])];
  function renderNow() { return new Promise((res) => raf((now) => { renderFrame(now); res(); })); }

  /* ---------- warm up, then the first frame (the fallback pose) ---------- */
  Object.keys(tex).forEach((k) => renderer.initTexture(tex[k]));
  applyState(stateName, stateName);
  snapAll();
  PHOTOS.forEach((R) => R.wind.snap(0));
  applySize();
  clearTimeout(texTimer);
  await buildPhotos();
  if (ctx.aborted) { disposeAll(ctx); return; }
  try { renderer.compile(scene, camera); } catch (e) {}
  if (failed) return;
  ctx.api = window.__poster = {
    renderer, textures: tex, scene, camera, heroPoster: H.mesh, contactPoster: C.mesh,
    get state() { return stateName; },
    rest() {
      frozen = true; sleep(); endIntro(); clearRipples();
      hoverHit = null; touchHit = null; pointer = null; drag = null;
      gust.snap(0);
      PHOTOS.forEach((R) => { R.tiltX.snap(0); R.tiltY.snap(0); R.pullX.snap(0); R.pullY.snap(0); R.lensR.snap(0); R.plate.snap(0); R.tug.snap(0); });
      CLOTHS.forEach((c) => { c.da.snap(0); });
      yaw.snap(0); pitch.snap(0); gridS.snap(0);
      snapAll();
      frozenClock = clock;
      return renderNow();
    },
    resume() { frozen = false; forced = {}; kick(); },
    photoRect(w) { const R = rigOf(w); return projRect(R, box4(R.crop, [0, 0, 1, 1])); },
    protectRect(w) { const R = rigOf(w); return projRect(R, box4(R.crop, R.crop.protect)); },
    photoCanvas(w) { return rigOf(w).photoCanvas; },
    photoSrc(w) { return rigOf(w).photoSrc; },
    showFallback(on) { stage.classList.toggle('show-fb', !!on); },
    force(e, on) {
      if (e === null || e === undefined) forced = {}; else forced[e] = on !== false;
      return renderNow();
    },
    fits() { return { hero: heroFit, contact: contactFit }; },
  };
  wake();
  if (!loopOn) requestRender();
}

/* Frees everything boot() created so far. Idempotent; safe at any point of the async boot. */
function disposeAll(ctx) {
  const own = ctx.own;
  ctx.timers.forEach((id) => clearTimeout(id)); ctx.timers.clear();
  ctx.rafs.forEach((id) => cancelAnimationFrame(id)); ctx.rafs.clear();
  if (own.ro) own.ro.disconnect();
  if (own.io) own.io.disconnect();
  own.ro = null; own.io = null;
  const renderer = own.renderer;
  if (renderer) { try { renderer.setAnimationLoop(null); } catch (e) {} }
  const geos = new Set(), mats = new Set(), texs = new Set();
  if (own.scene) {
    own.scene.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) [].concat(o.material).forEach((m) => mats.add(m));
    });
  }
  mats.forEach((m) => {
    if (m.uniforms) Object.keys(m.uniforms).forEach((k) => { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) texs.add(v); });
    if (m.map) texs.add(m.map);
  });
  if (own.tex) Object.keys(own.tex).forEach((k) => { if (own.tex[k]) texs.add(own.tex[k]); });
  texs.forEach((t) => { try { t.dispose(); } catch (e) {} });
  mats.forEach((m) => { try { m.dispose(); } catch (e) {} });
  geos.forEach((g) => { try { g.dispose(); } catch (e) {} });
  if (renderer) {
    try { renderer.dispose(); } catch (e) {}
    try { renderer.forceContextLoss(); } catch (e) {}
  }
  own.renderer = null; own.scene = null; own.tex = null;
}

/* Starts the poster on the current page and returns its cleanup. The poster owns its <canvas id="gl">
   (inserted in #stage right after .fb), so every start gets a fresh WebGL context (StrictMode, remounts). */
export function startPoster() {
  const stage = document.getElementById('stage');
  const fb = stage && stage.querySelector('.fb');
  const fbPhoto = document.querySelector('.fb-photo');
  if (!stage || !fb || !fbPhoto) return () => {};
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  canvas.setAttribute('aria-hidden', 'true');
  fb.parentNode.insertBefore(canvas, fb.nextSibling);

  const ac = new AbortController();
  const ctx = {
    stage, canvas, fbPhoto, UI: () => window.__posterUI || null,
    signal: ac.signal, aborted: false, api: null,
    own: { renderer: null, scene: null, tex: null, ro: null, io: null },
    timers: new Set(), rafs: new Set(),
  };
  /* setTimeout / requestAnimationFrame that cleanup can cancel; callbacks never run after abort */
  ctx.later = (fn, ms) => {
    const id = setTimeout(() => { ctx.timers.delete(id); if (!ctx.aborted) fn(); }, ms);
    ctx.timers.add(id);
    return id;
  };
  ctx.raf = (fn) => {
    const id = requestAnimationFrame((now) => { ctx.rafs.delete(id); if (!ctx.aborted) fn(now); });
    ctx.rafs.add(id);
    return id;
  };

  boot(ctx).catch(() => {
    if (ctx.aborted) return;
    try { stage.classList.remove('is-live'); const u = window.__posterUI; if (u) u.onLive(false); } catch (e) {}
  });

  return function cleanup() {
    if (ctx.aborted) return;
    ctx.aborted = true;
    const wasLive = stage.classList.contains('is-live');
    ac.abort();
    disposeAll(ctx);
    canvas.remove();
    stage.classList.remove('is-live', 'show-fb');
    /* the UI controller's own cleanup does not reset the live UI (tools, caption): do it while it still exists */
    if (wasLive) { try { const u = ctx.UI(); if (u) u.onLive(false); } catch (e) {} }
    if (ctx.api && window.__poster === ctx.api) delete window.__poster;
    ctx.api = null;
  };
}
