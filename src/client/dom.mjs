// Small DOM helpers shared by the client modules. No framework: the page is server-rendered,
// the client only swaps state-dependent pieces and toggles what the HTML already contains.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Scroll to a section and move focus to its heading (so keyboard and screen-reader users land there).
export function go(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  const heading = el.querySelector('h2, h1');
  if (heading) heading.focus({ preventScroll: true });
}

export const toTop = () => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });

// One polite live region for the whole page: results are announced as a short sentence,
// not by re-reading a panel that was swapped.
let flip = false;
export function announce(text) {
  const live = document.getElementById('live');
  if (!live) return;
  flip = !flip;
  live.textContent = text + (flip ? '' : ' '); // a changed string is announced even when the words repeat
}

// ---- selection groups: tabs (aria-selected) and radios (aria-checked), one tab stop each ----

// Marks `chosen` as selected in its group and keeps exactly one item in the tab order.
export function choose(group, itemSelector, chosen, attr) {
  const items = $$(itemSelector, group);
  for (const item of items) {
    const on = item === chosen;
    item.setAttribute(attr, String(on));
    item.tabIndex = on ? 0 : -1;
  }
  if (!chosen && items[0]) items[0].tabIndex = 0; // nothing selected: the group is still reachable
}

// Arrow keys, Home and End move focus inside a tablist or radiogroup and activate the target
// (automatic activation, as in the ARIA authoring practices). Both axes work: the commands
// tabs are vertical on desktop and a row on phones.
export function arrowKeys(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target.closest?.('[role="tab"], [role="radio"]');
  if (!target) return;
  const group = target.closest('[role="tablist"], [role="radiogroup"]');
  if (!group) return;
  const items = $$('[role="tab"], [role="radio"]', group).filter((i) => !i.disabled && !i.hidden);
  const at = items.indexOf(target);
  if (at < 0) return;
  let to = null;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') to = items[(at + 1) % items.length];
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') to = items[(at - 1 + items.length) % items.length];
  else if (event.key === 'Home') to = items[0];
  else if (event.key === 'End') to = items[items.length - 1];
  if (!to) return;
  event.preventDefault();
  to.focus();
  to.click();
}

// ---- copy buttons: data-copy="text", data-copy-key="k", label in [data-copy-label] or the button ----

let copiedKey = null;
const labelOf = (el) => el.querySelector('[data-copy-label]') ?? el;

// Shows "copied ✓" on the button whose key was copied last and the original label on the others.
export function paintCopied(root = document) {
  for (const el of $$('[data-copy-key]', root)) {
    const label = labelOf(el);
    if (el.dataset.label === undefined) el.dataset.label = label.textContent;
    label.textContent = el.dataset.copyKey === copiedKey ? 'copied ✓' : el.dataset.label;
  }
}

export const forgetCopied = () => { copiedKey = null; paintCopied(); };

export async function copyFrom(el) {
  const text = el.dataset.copy;
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else legacyCopy(text);
  } catch {
    try { legacyCopy(text); } catch { /* nothing more to try: the label still confirms the click */ }
  }
  copiedKey = el.dataset.copyKey ?? null;
  paintCopied();
  announce('copied');
}

function legacyCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

// ---- re-rendering a container while keeping keyboard focus on "the same" control ----

const SIG = ['act', 'k', 'i', 'j', 'name', 'slug', 'cmd'];
const signature = (el) => SIG.filter((k) => el.dataset[k] !== undefined).map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('');

export function setHTML(container, html, { focus } = {}) {
  const active = document.activeElement;
  const sig = container.contains(active) && active !== container ? signature(active) : '';
  container.innerHTML = html;
  const next = focus ? $(focus, container) : sig ? $(sig, container) : null;
  if (next) next.focus({ preventScroll: true });
  paintCopied(container);
}
