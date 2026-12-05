// WCAG contrast check for the printed-portrait palette. Run: node scripts/check-contrast.js
// Colours are read from the `:root{...}` block of src/index.css (the --c-* tokens), so this
// script never keeps its own palette table. The site has one theme.
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.css'), 'utf8');

const rootBlock = () => {
  const m = /^:root\s*\{/m.exec(css);
  if (!m) throw new Error('index.css: :root block not found');
  const open = css.indexOf('{', m.index);
  const close = css.indexOf('\n}', open);
  return css.slice(open + 1, close);
};

const tokens = {};
rootBlock().split(/[\n;]/).forEach((part) => {
  const m = /^\s*(--c-[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*$/.exec(part.replace(/\/\*.*?\*\//g, ''));
  if (m) tokens[m[1]] = m[2];
});

const hex = (name) => {
  if (!tokens[name]) throw new Error(`index.css :root: ${name} is missing or not a #rrggbb value`);
  return tokens[name];
};
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

let fail = 0;
let count = 0;
const chk = (name, fg, bg, min) => {
  const r = ratio(hex(fg), hex(bg));
  const ok = r >= min;
  count += 1;
  if (!ok) fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(34)} ${hex(fg)} on ${hex(bg)}  ${r.toFixed(2)} (>= ${min})`);
};

// N9 pairs
chk('ink on signal (orange)', '--c-ink', '--c-signal', 4.5);   // 5.59
chk('ink on paper (white)', '--c-ink', '--c-paper', 4.5);
chk('muted on paper (white)', '--c-muted', '--c-paper', 4.5);  // 6.9
chk('on-ink on ink (white on ink)', '--c-on-ink', '--c-ink', 4.5);
// extra surfaces used by the page
chk('ink on tint', '--c-ink', '--c-tint', 4.5);
chk('muted on tint', '--c-muted', '--c-tint', 4.5);
chk('focus ring on paper (non-text)', '--c-focus', '--c-paper', 3);
chk('focus ring on signal (non-text)', '--c-focus', '--c-signal', 3);
chk('rule on paper (non-text)', '--c-rule', '--c-paper', 3);

console.log(`\n${count} checks, ${fail} failures`);
console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
