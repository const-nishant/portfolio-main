// FILES: the whole editor widget as an HTML string, a pure function of the editor state
// (lib/editor.mjs view()). src/components/Files.astro calls it for the default state; the
// browser calls it after every key or click. Three renderer panes are always present, only
// the current one is visible, so the page reads the same without JavaScript.
import { esc, attrs } from './html.mjs';

const tone = { dim: 'dim', ok: 'ok', soft: 'c-b', err: 'c-red', plain: '' };
const kindClass = { ok: 'ok', n: 'n', warn: 'warn', err: 'err', dim: 'dim' };

function cliLine(parts, curField) {
  return `<div class="ln">${parts.map(([text, field, t]) => `<span class="${field && field === curField ? 'hl' : tone[t]}">${esc(text)}</span>`).join('')}</div>`;
}

function buffer(v) {
  return v.buffer.map((r, i) => {
    const note = r.note ? `<span class="note ${r.noteKind}">${esc('   ■ ' + r.note)}</span>` : '';
    return `<button${attrs({ type: 'button', class: r.cursor ? 'cursor' : false, tabindex: r.cursor ? 0 : -1, 'data-act': 'line', 'data-i': i })}>`
      + `<span class="sign ${r.sign === 'E' ? 'err' : 'warn'}">${r.sign}</span><span class="num">${r.n}</span>`
      + `<span class="txt"><span class="dim">${esc(r.k)}</span>${r.v ? `<span class="${r.field === 'draft' ? 'warn' : 'val'}">${esc(r.v)}</span>` : ''}${r.comma ? `<span class="dim">,</span>` : ''}${note}</span></button>`;
  }).join('');
}

function tree(v) {
  return v.tree.map((n) => {
    if (n.kind === 'dir') return `<button type="button" class="dir" aria-pressed="false" data-act="dir" data-i="${n.index}">${esc('  ' + n.label)}</button>`;
    if (n.kind === 'file') return `<button type="button" aria-pressed="${n.selected}" data-act="file" data-i="${n.index}">${esc('    ' + (n.selected ? '● ' : '  ') + n.label)}</button>`;
    return `<button type="button" class="rend" aria-pressed="${n.selected}" data-act="tab" data-k="${esc(n.name)}">${esc('  ' + n.name + '/')}</button>`;
  }).join('');
}

function panes(v, model) {
  const titles = model.ui.filesEditor.paneTitles;
  const cli = `<div data-reveal${v.tab === 'cli' ? '' : ' hidden'}><div class="title">${esc(titles.cli)}</div>`
    + `<div class="ln dim"><span class="ok">$</span> ${esc(v.cli.cmd)}</div>${v.cli.lines.map((l) => cliLine(l, v.curField)).join('')}</div>`;
  const rows = v.tty.map((r) => `<a${attrs({ href: '#files', class: `row${r.selected ? ' sel' : ''}${r.bad ? ' bad' : ''}`, 'data-act': 'tty', 'data-i': r.file })}>${esc(r.text)}</a>`).join('');
  const ssh = `<div data-reveal${v.tab === 'ssh' ? '' : ' hidden'}><div class="title">${esc(titles.ssh)}</div>`
    + `<div class="tty"><div class="cap">03 / PROJECTS</div>${rows}<div class="detail">${esc(v.sshDetail)}</div></div></div>`;
  const apiBody = v.api.fields
    ? v.api.fields.map(([f, val]) => `<div class="ln"><span class="dim">${esc(`  ${f}: `)}</span><span class="${f === v.curField ? 'hl' : ''}">${esc(val)}</span></div>`).join('')
    : `<div class="ln"><span class="dim">  error: </span><span class="c-red">${esc(`"${v.api.error}"`)}</span></div>`;
  const api = `<div data-reveal${v.tab === 'api' ? '' : ' hidden'}><div class="title">${esc(titles.api)}</div>`
    + `<div class="ln dim"><span class="ok">$</span> ${esc(v.api.cmd)}</div>`
    + `<div class="ln ${v.api.statusKind === 'err' ? 'c-red' : 'ok'}">${esc(v.api.status)}</div>`
    + `<div class="ln dim">content-type: application/json</div><div class="ln dim">{</div>${apiBody}<div class="ln dim">}</div></div>`;
  return cli + ssh + api;
}

// Inner HTML of <div class="out nvim">.
export function editor(model, v) {
  const ed = model.ui.filesEditor;
  const tabs = ed.renderers.map((r) => `<button${attrs({ type: 'button', role: 'tab', 'aria-selected': String(r === v.tab), tabindex: r === v.tab ? 0 : -1, 'aria-controls': 'nvim-panes', 'data-act': 'tab', 'data-k': r })}>${esc(r)}</button>`).join('');
  const keys = ed.keys.map((k) => `<button type="button" data-act="key" data-k="${esc(k.key)}"><b>${esc(k.key)}</b><span>${esc(k.description)}</span></button>`).join('');
  return `<div class="nvim-top"><span>NVIM · nishant/</span><div class="nvim-tabs" role="tablist" aria-label="Renderer" data-needs-js>${tabs}</div></div>`
    + `<div class="nvim-main"><div class="nvim-tree" data-needs-js>${tree(v)}</div>`
    + `<div class="nvim-buf" role="group" aria-label="${esc(v.path)}">${buffer(v)}</div>`
    + `<div class="nvim-pane" id="nvim-panes">${panes(v, model)}</div></div>`
    + `<div class="nvim-status"><span class="mode ${v.modeKind}">${v.mode}</span><span>${esc(v.path)}</span>${v.modified ? '<span class="mod">[+]</span>' : ''}<span class="diag ${v.diagKind}">${esc(v.diag)}</span><span class="pos">json · utf-8 · ${esc(v.pos)}</span></div>`
    + `<div class="nvim-msg ${kindClass[v.messageKind] ?? 'n'}">${esc(v.message)}</div>`
    + `<div class="nvim-keys" data-needs-js>${keys}</div>`;
}
