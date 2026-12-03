// WCAG contrast of the colour pairs the stylesheet actually uses, computed from
// src/styles/tokens.css. Text needs 4.5:1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { root } from './helpers.mjs';

const css = fs.readFileSync(`${root}/src/styles/tokens.css`, 'utf8');
const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
const dark = vars(css.slice(css.indexOf(':root {'), css.indexOf(":root[data-theme='light']")));
const lightBlock = css.slice(css.indexOf(":root[data-theme='light']"), css.indexOf('@media (prefers-color-scheme: light)'));
const noJsLight = css.slice(css.indexOf(':root:not([data-theme])'));
const light = { ...dark, ...vars(lightBlock) };
const lightNoJs = { ...dark, ...vars(noJsLight) };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, where it is used]
const pairs = [
  ['fg', 'bg', 'body text'], ['mut', 'bg', 'muted text'], ['mut', 'raised', 'muted text on cards'],
  ['acc', 'bg', 'accent text / links'], ['acc', 'raised', 'accent on cards'], ['acc', 'tint', 'selected filter chip'],
  ['bg', 'fg', 'selected pill / tab'], ['on-acc', 'acc', 'primary button'], ['bg', 'acc', 'accent surface'],
  ['fg', 'tint', 'text on tint'],
  ['out-t', 'out', 'stdout text'], ['out-b', 'out', 'stdout secondary'], ['out-d', 'out', 'stdout dim'],
  ['acc-out', 'out', 'stdout accent'], ['red', 'out', 'stdout error'], ['amber', 'out', 'stdout warning'],
  ['acc-out', 'tint-out', 'editor selection'], ['out-t', 'tint-out', 'editor cursor line'], ['out-b', 'tint-out', 'editor secondary on selection'],
];
const extra = [['#0b0b0c', 'acc-out', 'editor mode label (NORMAL)'], ['#0b0b0c', 'red', 'editor mode label (ERROR)'], ['#0b0b0c', 'amber', 'editor mode label (warning)'], ['#0b0b0c', 'mark', 'highlighted tag in stdout']];
extra.push(['red', 'tint-out', 'error text on the cursor line'], ['amber', 'tint-out', 'warning text on the cursor line']);

for (const [name, theme] of [['dark', dark], ['light', light], ['light (no-JS media query)', lightNoJs]]) {
  for (const [f, b, use] of [...pairs, ...extra]) {
    test(`contrast ${name}: ${f} on ${b} (${use}) >= 4.5`, () => {
      const fg = f.startsWith('#') ? f : theme[f];
      const bg = b.startsWith('#') ? b : theme[b];
      assert.ok(fg && bg, `token missing: ${f} / ${b}`);
      const r = ratio(fg, bg);
      assert.ok(r >= 4.5, `${fg} on ${bg} = ${r.toFixed(2)}:1`);
    });
  }
}

test('the no-JS light block defines the same tokens as the data-theme light block', () => {
  const a = vars(lightBlock);
  const b = vars(noJsLight);
  assert.deepEqual(Object.entries(b).sort(), Object.entries(a).sort());
});
