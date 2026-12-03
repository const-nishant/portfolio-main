// Interactions for the whole page. The HTML is complete without this file (every variant is in
// it); this adds the clicks, keys and state. One click listener, one keydown listener, and a
// handful of state variables: the pipe, the selected project, each command's variant, the editor.
import { TRAIN, editor, evaluate, recall, remember, removeAt, runCommand, toggleFilter, undo as undoChain } from '../../lib/index.mjs';
import { builderControls, builderTop, stdoutPanel } from '../render/synopsis.mjs';
import { editor as editorHtml } from '../render/editor.mjs';
import { commandRun } from '../render/commands.mjs';
import { esc } from '../render/html.mjs';
import { $, $$, announce, arrowKeys, choose, copyFrom, forgetCopied, go, paintCopied, reducedMotion, setHTML, toTop } from './dom.mjs';

const data = JSON.parse(document.getElementById('app-data').textContent);
const model = data.model;
const views = data.views;
model.sources = { projects: model.projects, experience: model.experience, stack: model.stack, contact: model.contact };

// ---------- pipe builder (SYNOPSIS) ----------

const pipe = { source: 'projects', chain: [] };

function drawPipe({ focus, say = true } = {}) {
  const { source, chain } = pipe;
  forgetCopied(); // "copied ✓" must not outlive the text it confirmed
  $('#builder-top').innerHTML = builderTop(model, source, chain);
  setHTML($('#builder-ctl'), builderControls(model, source, chain), { focus });
  // The page ships all four sources for readers without JavaScript; from the first click on, one panel.
  $('#stdout').innerHTML = stdoutPanel(model, source, chain);
  paintCopied($('#stdout'));
  if (say) {
    const r = evaluate(model, source, chain);
    announce(r.isWc ? `${r.pipe}: ${r.count}` : `${r.pipe}: ${r.count} rows, exit ${r.exit}`);
  }
}

function loadPipe(source, chain, { scroll = true } = {}) {
  pipe.source = source;
  pipe.chain = chain.slice();
  drawPipe();
  if (scroll) go('synopsis');
}

// ---------- name, description, see also, footer: pick one of several prepared variants ----------

function pickRadio(el, panelSelector, panelKey, key) {
  const group = el.closest('[role="radiogroup"]');
  choose(group, '[role="radio"]', el, 'aria-checked');
  for (const panel of $$(panelSelector)) panel.hidden = panel.getAttribute(panelKey) !== key;
}

// ---------- projects ----------

function selectProject(slug) {
  const tabs = $('.ptabs');
  choose(tabs, '[role="tab"]', $(`[data-act="ptab"][data-slug="${CSS.escape(slug)}"]`, tabs), 'aria-selected');
  for (const panel of $$('.proj')) panel.hidden = panel.id !== `project-${slug}`;
}
const projectIndex = () => model.projects.findIndex((p) => $(`#project-${p.slug}`) && !$(`#project-${p.slug}`).hidden);
const stepProject = (by) => selectProject(model.projects[(projectIndex() + by + model.projects.length) % model.projects.length].slug);

// ---------- commands ----------

function showVariant(name, kind, j) {
  const view = views.find((v) => v.name === name);
  const v = (kind === 'f' ? view.variants : view.examples)[j];
  const panel = $(`.cmdpanel[data-name="${CSS.escape(name)}"]`);
  $('.run', panel).outerHTML = commandRun(v);
  const flags = $('[role="radiogroup"]', panel);
  if (flags) choose(flags, '[role="radio"]', kind === 'f' ? $$('[role="radio"]', flags)[j] : null, 'aria-checked');
  $$('.example', panel).forEach((b, idx) => b.setAttribute('aria-pressed', String(kind === 'x' && idx === j)));
  const copy = $('[data-act="ccopy"]', panel);
  copy.dataset.copy = v.copy;
  copy.dataset.copyKey = 'cmd-copy';
  paintCopied(panel);
  const load = $('[data-act="cload"]', panel);
  if (load) { load.hidden = !v.pipeable; load.dataset.kind = kind; load.dataset.j = j; }
  announce(`${v.run.split('   #')[0]}: ${v.foot}`);
}

function selectCommand(name) {
  const tabs = $('.m-ctabs');
  choose(tabs, '[role="tab"]', $(`[data-act="ctab"][data-name="${CSS.escape(name)}"]`, tabs), 'aria-selected');
  for (const panel of $$('.cmdpanel')) panel.hidden = panel.dataset.name !== name;
  showVariant(name, 'f', 0);
}

// ---------- FILES (the editor) ----------

let ed = editor.initialState(model);
const nvim = $('#nvim');

function drawEditor({ focus, say = false } = {}) {
  const v = editor.view(model, ed);
  setHTML(nvim, editorHtml(model, v), { focus });
  if (say) announce(v.message);
}

const openProjectFile = (index) => { ed = editor.showProjectFile(model, ed, index); drawEditor(); go('files'); };

// Real vim keys while focus is inside the editor: j k dd o u gt ]b. "dd", "gt" and "]b" are
// two-key sequences; a pause of a second forgets the first key.
let pendingKey = '';
let pendingTimer;
const KEY_NAMES = Object.keys(editor.KEYS);

function runEditorKey(name, { viaKeyboard }) {
  ed = editor.KEYS[name](model, ed);
  const onLine = viaKeyboard && document.activeElement && document.activeElement.closest('.nvim-buf');
  drawEditor({ focus: onLine ? '.nvim-buf .cursor' : undefined, say: true });
  if (viaKeyboard && !onLine && document.activeElement === document.body) $('.nvim-buf .cursor')?.focus({ preventScroll: true });
}

function onEditorKeydown(e) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.key.length > 1 && !e.key.startsWith('Arrow')) return;
  const onBuffer = e.target.closest?.('.nvim-buf');
  let key = e.key;
  if (onBuffer && key === 'ArrowDown') key = 'j';
  else if (onBuffer && key === 'ArrowUp') key = 'k';
  else if (key.startsWith('Arrow')) return;
  const seq = pendingKey + key;
  clearTimeout(pendingTimer);
  if (KEY_NAMES.includes(seq)) {
    pendingKey = '';
    e.preventDefault();
    runEditorKey(seq, { viaKeyboard: true });
  } else if (KEY_NAMES.some((k) => k.length > 1 && k.startsWith(seq))) {
    pendingKey = seq;
    pendingTimer = setTimeout(() => { pendingKey = ''; }, 1000);
    e.preventDefault();
  } else {
    pendingKey = '';
    if (KEY_NAMES.includes(key)) { e.preventDefault(); runEditorKey(key, { viaKeyboard: true }); }
  }
}

// ---------- BUGS (the shell) ----------
// Commands come from lib/shell.mjs (visible ones from content/shell.json, hidden ones in code).
// Typed commands and the buttons go through the same runShell().

const shellClass = { outD: 'c-d', accOut: 'c-acc', outT: 'c-t', mut: 'c-d', fg: '' };
const SHELL_LINES = 9;
let history = []; // what is drawn: [{ text, cls, decor }], the last 9 lines
let typed = []; // what was run: for the up / down arrows
let recallAt = 0;
let draft = '';
const shellInput = $('#shell-input');

const print = (lines) => {
  history = history.concat(lines.map((l) => ({ text: l.text, cls: shellClass[l.color] ?? '', decor: Boolean(l.decor) }))).slice(-SHELL_LINES);
  drawShell();
};

function drawShell() {
  $('[data-hist]').innerHTML = history.map((h) => `<div class="${h.cls}"${h.decor ? ' aria-hidden="true"' : ''}>${esc(h.text)}</div>`).join('');
}

// The announcement is the new output only, in the one polite live region (not the whole history again).
const say = (lines) => { const t = lines.filter((l) => !l.decor).map((l) => l.text).join('. '); if (t) announce(t); };

function runShell(raw) {
  const r = runCommand(model, raw, data.build);
  typed = remember(typed, r.command);
  recallAt = typed.length;
  draft = '';
  if (r.effect === 'clear') { history = []; drawShell(); $('.tty1').dataset.exit = '0'; return; } // no prompt line, like a real clear
  print([{ text: `${model.shell.prompt} ${r.command}`, color: 'outD' }]);
  $('.tty1').dataset.exit = String(r.exit);
  if (r.effect === 'train' && !reducedMotion()) { startTrain(); return; } // the picture is the output
  if (r.effect === 'crumble' && !reducedMotion() && !crumbling) { crumble(() => { print(r.lines); say(r.lines); }); return; }
  print(r.lines);
  say(r.lines);
}

// sl: a train crosses the shell output in 3 seconds. It is aria-hidden, ignores the pointer, never takes
// focus, and Esc stops it. (With reduced motion runShell prints the picture instead.)
let train = null;
function startTrain() {
  if (train) return;
  const host = $('.tty1-hist');
  const el = document.createElement('pre');
  el.className = 'train';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = TRAIN.join('\n');
  host.append(el);
  const animation = el.animate([{ transform: `translateX(${host.clientWidth}px)` }, { transform: `translateX(${-el.offsetWidth}px)` }], { duration: 3000, easing: 'linear' });
  const stop = () => { animation.cancel(); el.remove(); document.removeEventListener('keydown', onEsc); train = null; };
  const onEsc = (e) => { if (e.key === 'Escape') stop(); };
  document.addEventListener('keydown', onEsc);
  animation.onfinish = stop;
  train = { stop };
}

// rm -rf /: every section tilts and drops for a second (CSS transforms on body.crumble; nothing leaves the
// DOM or the accessibility tree), snaps back, then the answer is printed.
let crumbling = false;
function crumble(done) {
  crumbling = true;
  document.body.classList.add('crumble');
  setTimeout(() => { document.body.classList.remove('crumble'); crumbling = false; done(); }, 1000);
}

function recallStep(direction) {
  if (recallAt === typed.length) draft = shellInput.value;
  recallAt = recall(typed, recallAt, direction);
  shellInput.value = recallAt === typed.length ? draft : typed[recallAt];
  shellInput.setSelectionRange(shellInput.value.length, shellInput.value.length);
}

$('[data-shell-form]').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = shellInput.value;
  shellInput.value = '';
  runShell(raw);
});
shellInput.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); recallStep(e.key === 'ArrowUp' ? -1 : 1); }
});
$('.tty1').addEventListener('click', (e) => { // a click on the output puts the caret in the prompt
  if (!e.target.closest('button, a, input, label') && !String(getSelection())) shellInput.focus({ preventScroll: true });
});

// ---------- clicks ----------

const actions = {
  // pipe builder
  source: (el) => { pipe.source = el.dataset.k; pipe.chain = []; drawPipe(); },
  filter: (el) => { pipe.chain = toggleFilter(pipe.chain, el.dataset.k); drawPipe(); },
  drop: (el) => {
    const key = pipe.chain[Number(el.dataset.i)];
    pipe.chain = removeAt(pipe.chain, Number(el.dataset.i));
    drawPipe({ focus: `[data-act="filter"][data-k="${CSS.escape(key)}"], [data-act="undo"]` });
  },
  undo: () => { pipe.chain = undoChain(pipe.chain); drawPipe(); },
  clear: () => { pipe.chain = []; drawPipe(); },
  'open-project': (el, e) => { e.preventDefault(); selectProject(el.dataset.slug); go('projects'); },
  'grep-tag': (el, e) => {
    e.preventDefault();
    const fromProject = Boolean(el.closest('#projects'));
    loadPipe('projects', [el.dataset.k], { scroll: fromProject });
  },
  // name, description, see also, footer
  flag: (el) => pickRadio(el, '[data-flag-out]', 'data-flag-out', el.dataset.k),
  about: (el) => pickRadio(el, '[data-about-out]', 'data-about-out', el.dataset.k),
  link: (el) => { pickRadio(el, '[data-link-out]', 'data-link-out', el.dataset.i); forgetCopied(); },
  mode: (el) => {
    choose(el.closest('[role="radiogroup"]'), '[role="radio"]', el, 'aria-checked');
    for (const box of $$('[data-mode-box]')) box.hidden = box.dataset.modeBox !== el.dataset.k;
    forgetCopied();
  },
  // projects
  ptab: (el) => selectProject(el.dataset.slug),
  prev: () => stepProject(-1),
  next: () => stepProject(1),
  trace: (el) => openProjectFile(model.projects.findIndex((p) => p.slug === el.dataset.slug)),
  // commands
  ctab: (el) => selectCommand(el.dataset.name),
  cflag: (el) => showVariant(el.closest('.cmdpanel').dataset.name, 'f', Number(el.dataset.j)),
  cex: (el) => showVariant(el.closest('.cmdpanel').dataset.name, 'x', Number(el.dataset.j)),
  cload: (el) => {
    const view = views.find((v) => v.name === el.closest('.cmdpanel').dataset.name);
    const v = (el.dataset.kind === 'x' ? view.examples : view.variants)[Number(el.dataset.j || 0)];
    loadPipe(v.source, v.chain);
  },
  // FILES
  key: (el) => runEditorKey(el.dataset.k, { viaKeyboard: false }),
  line: (el) => { ed = editor.setCursor(model, ed, Number(el.dataset.i)); drawEditor(); },
  tab: (el) => { ed = editor.setTab(model, ed, el.dataset.k); drawEditor(); },
  file: (el) => { ed = editor.openFile(model, ed, Number(el.dataset.i)); drawEditor({ say: true }); },
  dir: (el) => { ed = editor.showTreeMessage(model, ed, Number(el.dataset.i)); drawEditor({ say: true }); },
  tty: (el, e) => { e.preventDefault(); ed = editor.openFile(model, ed, Number(el.dataset.i)); drawEditor({ say: true }); },
  // BUGS
  shell: (el) => runShell(el.dataset.cmd),
  'shell-clear': () => { history = []; drawShell(); },
};

function onClick(e) {
  const target = e.target.closest?.('a, button, [data-act]');
  if (!target) return;

  const copy = e.target.closest('[data-copy]');
  if (copy) copyFrom(copy);

  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) { actions[el.dataset.act](el, e); return; }

  // Header and CTA links, contents lists, stat cards, "exit"
  const link = e.target.closest('a[href^="#"]');
  if (!link) return;
  const stat = link.closest('.stat[data-source]');
  if (stat) { e.preventDefault(); loadPipe(stat.dataset.source, ['wc']); return; }
  const cta = link.closest('.cta[data-target]');
  if (cta && cta.dataset.target.startsWith('shell:')) {
    e.preventDefault();
    runShell(cta.dataset.target.slice('shell:'.length));
    go('bugs');
    return;
  }
  const id = link.getAttribute('href').slice(1);
  if (id === 'top') { e.preventDefault(); toTop(); return; }
  if (document.getElementById(id)) { e.preventDefault(); go(id); }
}

document.addEventListener('click', onClick);
document.addEventListener('keydown', (e) => {
  arrowKeys(e);
  if (!e.defaultPrevented && nvim.contains(e.target)) onEditorKeydown(e);
});
paintCopied();
document.documentElement.setAttribute('data-js', '');
