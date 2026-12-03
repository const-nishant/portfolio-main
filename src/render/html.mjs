// String templates shared by the Astro pages (build time) and the browser (after a click).
// Everything dynamic goes through esc(); templates never build HTML from unescaped data.
export const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Attribute helper: attrs({ 'aria-pressed': true, hidden: false, id: 'x' }) -> ' aria-pressed="true" id="x"'
// false/undefined/null drop the attribute; true on a boolean attribute (hidden, disabled) writes it bare.
const BARE = new Set(['hidden', 'disabled']);
export const attrs = (obj) => Object.entries(obj)
  .filter(([, v]) => v !== false && v !== undefined && v !== null)
  .map(([k, v]) => (BARE.has(k) ? (v ? ` ${k}` : '') : ` ${k}="${esc(v)}"`))
  .join('');
