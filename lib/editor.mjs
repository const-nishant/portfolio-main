// The FILES section's editor as a pure state machine, ported from design/Main.dc.html.
// state = { file, edits, cursor, tab, message } and every key is a function
// (model, state) -> state. view() turns a state into everything a renderer shows.
// Pure: runs at build time (default state) and in the browser (every key).
import { apiRequest, projectFilePath } from './files.mjs';

export const TABS = ['cli', 'ssh', 'api'];
export const DEFAULT_CURSOR = 2; // the editor opens on line 3: the "name" field

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));

export function initialState(model, file = 0) {
  return { file, edits: [], cursor: DEFAULT_CURSOR, tab: 'cli', message: null, messageKind: 'ok' };
}

// Buffer rows for a state: "{", one row per field still present, the "draft"
// field if it was added, "}". Rows with a field `f` are the ones the cursor can sit on.
function bufferRows(model, state) {
  const sp = model.projects[state.file];
  const fields = model.ui.filesEditor.fields;
  const deleted = state.edits.filter((e) => e[0] === 'del').map((e) => e[1]);
  const extra = state.edits.some((e) => e[0] === 'add');
  const value = {
    id: JSON.stringify(sp.id),
    name: JSON.stringify(sp.name),
    summary: JSON.stringify(sp.summary),
    stack: '[' + sp.tags.map((t) => JSON.stringify(t)).join(', ') + ']',
    status: JSON.stringify(sp.status),
  };
  const present = fields.filter((f) => !deleted.includes(f));
  const rows = [{ k: '{', f: null }, ...present.map((f) => ({ k: `  "${f}": `, v: value[f], f })), ...(extra ? [{ k: '  "draft": ', v: 'true', f: 'draft' }] : []), { k: '}', f: null }];
  return { rows, deleted, extra, value };
}

// The cursor can only rest on a field row; if it is not on one, it goes to the first.
function clampCursor(rows, cursor) {
  if (rows[cursor] && rows[cursor].f) return cursor;
  const first = rows.findIndex((r) => r.f);
  return first >= 0 ? first : 0;
}

export function view(model, state) {
  const ed = model.ui.filesEditor;
  const sp = model.projects[state.file];
  const { rows, deleted, extra, value } = bufferRows(model, state);
  const bad = deleted.length > 0;
  const warn = extra;
  const cursor = clampCursor(rows, state.cursor);
  const curField = rows[cursor] && rows[cursor].f;
  const errText = bad ? fill(ed.messages.required, { field: deleted[0] }) : '';
  const path = projectFilePath(sp.slug);
  const lastBody = rows.length - 2; // the row before the closing brace
  const buffer = rows.map((r, i) => ({
    n: i + 1,
    k: r.k,
    v: r.v || '',
    comma: r.f && i < lastBody ? ',' : '',
    field: r.f,
    cursor: i === cursor,
    sign: i === 0 && bad ? 'E' : r.f === 'draft' ? 'W' : '',
    note: i === 0 && bad ? errText : r.f === 'draft' ? ed.messages.draftDiag : '',
    noteKind: i === 0 && bad ? 'err' : 'warn',
  }));
  const msg = state.message ?? fill(ed.messages.rendered, { slug: sp.slug });
  const kind = state.message ? state.messageKind : 'ok';

  // Terminal pane: one array of lines, each a list of [text, field|null, tone].
  const cli = bad
    ? { cmd: `nishant projects ${sp.slug}`, lines: [[[`error: ${path}: ${errText}`, null, 'err']], [['exit 1', null, 'dim']]] }
    : {
        cmd: `nishant projects ${sp.slug}`,
        lines: [
          [[sp.id, 'id', 'dim'], ['  ', null, 'dim'], [sp.name, 'name', 'plain'], ['  ', null, 'dim'], [sp.status, 'status', sp.status === 'active' ? 'ok' : 'dim']],
          [['        ', null, 'dim'], [sp.tags.join(' · '), 'stack', 'dim']],
          [['        ', null, 'dim'], [sp.summary, 'summary', 'soft']],
          [['exit 0', null, 'dim']],
        ],
      };
  const api = {
    cmd: apiRequest(model, sp.slug),
    status: bad ? 'HTTP/1.1 422 Unprocessable Entity' : 'HTTP/1.1 200 OK',
    statusKind: bad ? 'err' : 'ok',
    fields: bad ? null : ed.fields.map((f) => [f, value[f]]),
    error: bad ? errText : null,
  };
  const tty = model.projects.map((p, i) => ({ text: `${i === state.file ? '› ' : '  '}${p.id}  ${p.name}${i === state.file && bad ? '  ✗' : ''}`, file: i, selected: i === state.file, bad: i === state.file && bad }));
  const sshDetail = bad
    ? `✗ cannot open — ${errText}`
    : curField && curField !== 'draft'
      ? `${curField}  ${curField === 'stack' ? sp.tags.join(' · ') : sp[curField]}`
      : sp.summary;
  return {
    sp, file: state.file, tab: state.tab, rows, buffer, cursor, curField, bad, warn,
    tree: [
      ...ed.tree.map((n, i) => ({ kind: 'dir', index: i, label: n.label })),
      ...model.projects.map((p, i) => ({ kind: 'file', index: i, label: `${p.slug}.json`, selected: i === state.file })),
      ...ed.renderers.map((r) => ({ kind: 'renderer', name: r, selected: r === state.tab })),
    ],
    cli, api, tty, sshDetail,
    mode: bad ? 'ERROR' : 'NORMAL', modeKind: bad ? 'err' : warn ? 'warn' : 'ok',
    path, modified: state.edits.length > 0,
    diag: `${bad ? '✗ 1' : '✗ 0'}  ${warn ? '! 1' : '! 0'}`, diagKind: bad ? 'err' : warn ? 'warn' : 'dim',
    pos: `${cursor + 1}:1`,
    message: msg, messageKind: kind,
    paneTitle: ed.paneTitles[state.tab],
  };
}

const say = (state, text, kind, patch = {}) => ({ ...state, ...patch, message: text, messageKind: kind });

// ---- keys (the buttons under the editor, and the real keys when the editor has focus) ----

export function down(model, state) {
  const { rows } = bufferRows(model, state);
  const cur = clampCursor(rows, state.cursor);
  const next = rows.findIndex((r, i) => i > cur && r.f);
  return { ...state, cursor: next < 0 ? cur : next };
}

export function up(model, state) {
  const { rows } = bufferRows(model, state);
  const cur = clampCursor(rows, state.cursor);
  let prev = -1;
  rows.forEach((r, i) => { if (i < cur && r.f) prev = i; });
  return { ...state, cursor: prev < 0 ? cur : prev };
}

export function deleteLine(model, state) {
  const { rows } = bufferRows(model, state);
  const field = rows[clampCursor(rows, state.cursor)].f;
  const ed = model.ui.filesEditor.messages;
  const slug = model.projects[state.file].slug;
  if (!field) return state;
  if (field === 'draft') return say(state, ed.cleared, 'n', { edits: state.edits.filter((e) => e[0] !== 'add') });
  return say(state, fill(ed.deleteRequired, { slug, field }), 'err', { edits: [...state.edits, ['del', field]] });
}

export function addField(model, state) {
  const { rows, extra } = bufferRows(model, state);
  const ed = model.ui.filesEditor.messages;
  if (extra) return say(state, ed.draftExists, 'n');
  return say(state, ed.unknownField, 'warn', { edits: [...state.edits, ['add']], cursor: rows.length - 1 });
}

export function undo(model, state) {
  const ed = model.ui.filesEditor.messages;
  if (!state.edits.length) return say(state, ed.undoNone, 'n');
  return say(state, fill(ed.undo, { n: state.edits.length }), 'n', { edits: state.edits.slice(0, -1) });
}

export const setTab = (model, state, tab) => (TABS.includes(tab) ? { ...state, tab } : state);
export const nextTab = (model, state) => setTab(model, state, TABS[(TABS.indexOf(state.tab) + 1) % TABS.length]);

export function openFile(model, state, index) {
  const slug = model.projects[index].slug;
  return { ...state, file: index, edits: [], cursor: DEFAULT_CURSOR, message: fill(model.ui.filesEditor.messages.opened, { slug }), messageKind: 'ok' };
}
export const nextFile = (model, state) => openFile(model, state, (state.file + 1) % model.projects.length);

export const setCursor = (model, state, index) => {
  const { rows } = bufferRows(model, state);
  return rows[index] ? { ...state, cursor: index } : state;
};

// The two directory rows of the tree print their message in the status line.
export function showTreeMessage(model, state, index) {
  const text = fill(model.ui.filesEditor.tree[index].message, { n: model.projects.length });
  return say(state, text, 'n');
}

// Opening a project's file from the PROJECTS section: that file, no edits, cursor on "name".
export const showProjectFile = (model, state, index) => ({ ...state, file: index, edits: [], cursor: DEFAULT_CURSOR, message: null, messageKind: 'ok' });

// Key name -> handler. "dd" and "gt" are two-key sequences; the page collects them.
export const KEYS = { j: down, k: up, dd: deleteLine, o: addField, u: undo, gt: nextTab, ']b': nextFile };
