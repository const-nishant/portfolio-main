// SYNOPSIS: the pipe builder controls and the stdout panel as HTML strings.
// Used by src/components/Synopsis.astro at build time and by src/client/app.mjs after every click,
// so the markup the page ships and the markup a click produces are the same code.
import { SOURCES, evaluate, shownFilterKeys, tagHits } from '../../lib/index.mjs';
import { attrs, esc } from './html.mjs';

const statusClass = (status) => (status === 'active' ? 'c-acc' : status.startsWith('[') ? 'c-d' : 'c-t');

// The "$ nishant | projects | grep redis ×" line.
export function builderTop(model, source, chain) {
  const segs = chain.map((k, i) => {
    const label = model.filterLabels[source][k];
    return `<span class="bar">|</span><button type="button" class="xchip" data-act="drop" data-i="${i}" aria-label="remove ${esc(label)}">${esc(label)} <span class="x">×</span></button>`;
  }).join('');
  return `<span class="acc">$</span><span class="chip">nishant</span><span class="bar">|</span><span class="chip">${esc(source)}</span>${segs}<span class="cur"></span>`;
}

// Source radios, filter chips and the undo / clear / copy buttons.
export function builderControls(model, source, chain) {
  const radios = SOURCES.map((s) => `<button${attrs({ type: 'button', role: 'radio', class: 'pill pill--lg', 'aria-checked': String(s === source), tabindex: s === source ? 0 : -1, 'data-act': 'source', 'data-k': s })}>${esc(s)}</button>`).join('');
  const filters = shownFilterKeys(model, source).map((k) => {
    const on = chain.includes(k);
    return `<button${attrs({ type: 'button', class: 'filter', 'aria-pressed': String(on), 'data-act': 'filter', 'data-k': k })}>${on ? '✓ ' : '+ '}${esc(model.filterLabels[source][k])}</button>`;
  }).join('');
  return `<div class="grp" role="radiogroup" aria-labelledby="src-label"><span id="src-label">source</span>${radios}</div>`
    + `<div class="grp"><span>| filter</span>${filters}</div>`
    + `<div class="grp grp--end">`
    + `<button type="button" class="btn-quiet" data-act="undo">⌫ undo</button>`
    + `<button type="button" class="btn-quiet" data-act="clear">clear</button>`
    + `<button type="button" class="btn-quiet" data-act="copy-pipe" data-copy-key="pipe" data-copy="${esc(evaluate(model, source, chain).pipe)}" data-copy-label>copy pipe</button>`
    + `</div>`;
}

function rows(model, result) {
  const hits = result.source === 'projects' ? tagHits(model, result.chain) : [];
  if (result.source === 'projects') {
    return result.rows.map((p) => `<a class="m-prow" href="#projects" data-act="open-project" data-slug="${esc(p.slug)}">`
      + `<span class="id">${esc(p.id)}</span><span class="nm">${esc(p.name)}</span>`
      + `<span><span class="sum">${esc(p.summary)}</span><br />${p.tags.map((t, i) => `<span class="tag${hits.includes(t.toLowerCase()) ? ' hit' : ''}">${esc(t)}</span><span class="sep">${i < p.tags.length - 1 ? ' · ' : ''}</span>`).join('')}</span>`
      + `<span class="${statusClass(p.status)}">${esc(p.status)}</span><span class="open">open ↓</span></a>`).join('');
  }
  if (result.source === 'experience') {
    return result.rows.map((e) => `<div class="m-erow"><span class="d">${esc(e.date)}</span><span class="w">${esc(e.what)}</span><span class="at">${esc(e.where)}</span></div>`).join('');
  }
  if (result.source === 'stack') {
    const maxN = Math.max(...model.stack.map((x) => x.n));
    return result.rows.map((x) => `<a class="m-srow" href="#synopsis" data-act="grep-tag" data-k="${esc(x.t.toLowerCase())}">`
      + `<span class="n">${x.n}</span><span class="t">${esc(x.t)}</span><span class="layer">${esc(x.layer)}</span>`
      + `<span class="meter"><span style="width:${Math.round((x.n / maxN) * 100)}%"></span></span>`
      + `<span class="by">${esc(x.by.join(' · '))}</span><span class="hint">grep in projects</span></a>`).join('');
  }
  return result.rows.map((k) => `<div class="m-crow"><span class="k">${esc(k.k)}</span><span class="${k.web ? 'c-t' : 'c-acc'}">${esc(k.v)}</span>`
    + `<button type="button" class="copy-out" data-needs-js data-copy="${esc(k.v)}" data-copy-key="contact-${esc(k.k)}" data-copy-label>copy</button></div>`).join('');
}

// The stdout panel for one pipe: header line, then rows / the wc count / the empty message.
export function stdoutPanel(model, source, chain) {
  const r = evaluate(model, source, chain);
  const body = r.isWc
    ? `<div class="wc-n">${r.count}</div><div class="wc-note">${esc(model.ui.pipe.wcNote)}</div>`
    : r.isEmpty ? `<div class="empty">${esc(model.ui.pipe.empty)}</div>` : rows(model, r);
  const exitColor = r.exit ? 'var(--red)' : 'var(--acc-out)';
  return `<div class="out"><div class="out-head"><span>stdout · <b>${esc(r.pipe)}</b></span><span>${r.count} rows · exit <span style="color:${exitColor}">${r.exit}</span></span></div>`
    + `<div class="out-body">${body}</div></div>`;
}
