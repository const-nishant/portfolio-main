// The FILES editor state machine: every key, the error and warning states, and what each
// pane shows. Expected values come from content/ read independently (test/helpers.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editor } from '../lib/index.mjs';
import { model, raw } from './helpers.mjs';

const { initialState, view, KEYS, down, up, deleteLine, addField, undo, nextTab, nextFile, openFile, setCursor, setTab, showTreeMessage, showProjectFile } = editor;
const m = raw.ui.filesEditor.messages;
const first = raw.projects[0];
const fields = raw.ui.filesEditor.fields;
const run = (state, ...keys) => keys.reduce((s, k) => KEYS[k](model, s), state);

test('opens on the first project, line 3 (the name field), cli pane, default message', () => {
  const s = initialState(model);
  const v = view(model, s);
  assert.equal(v.file, 0);
  assert.equal(v.cursor, 2);
  assert.equal(v.curField, 'name');
  assert.equal(v.tab, 'cli');
  assert.equal(v.pos, '3:1');
  assert.equal(v.message, m.rendered.replace('{slug}', first.slug));
  assert.equal(v.messageKind, 'ok');
  assert.equal(v.mode, 'NORMAL');
  assert.equal(v.diag, '✗ 0  ! 0');
  assert.equal(v.modified, false);
});

test('buffer rows: braces and one row per field, commas on all but the last field', () => {
  const v = view(model, initialState(model));
  assert.deepEqual(v.buffer.map((r) => r.k + r.v + r.comma), [
    '{',
    `  "id": ${JSON.stringify(first.id)},`,
    `  "name": ${JSON.stringify(first.name)},`,
    `  "summary": ${JSON.stringify(first.summary)},`,
    `  "stack": [${first.tags.map((t) => JSON.stringify(t)).join(', ')}],`,
    `  "status": ${JSON.stringify(first.status)}`,
    '}',
  ]);
  assert.deepEqual(v.buffer.map((r) => r.n), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(v.buffer.filter((r) => r.cursor).length, 1);
});

test('j and k move between field rows and stop at the ends (never onto a brace)', () => {
  let s = initialState(model);
  s = run(s, 'j');
  assert.equal(view(model, s).curField, 'summary');
  s = run(s, 'j', 'j', 'j', 'j', 'j');
  assert.equal(view(model, s).curField, fields.at(-1), 'stops on the last field');
  assert.equal(view(model, s).cursor, 5);
  s = run(s, 'k', 'k', 'k', 'k', 'k', 'k', 'k');
  assert.equal(view(model, s).curField, fields[0], 'stops on the first field');
  assert.equal(view(model, s).cursor, 1);
});

test('dd on a field removes it: error state across buffer, status line, cli, api, ssh and tty', () => {
  const s = run(initialState(model), 'dd'); // cursor on "name"
  const v = view(model, s);
  const slug = first.slug;
  assert.equal(v.bad, true);
  assert.equal(v.mode, 'ERROR');
  assert.equal(v.modeKind, 'err');
  assert.equal(v.diag, '✗ 1  ! 0');
  assert.equal(v.modified, true);
  assert.equal(v.message, m.deleteRequired.replace('{slug}', slug).replace('{field}', 'name'));
  assert.equal(v.messageKind, 'err');
  assert.equal(v.buffer.length, 6);
  assert.ok(!v.buffer.some((r) => r.k.includes('"name"')));
  assert.equal(v.buffer[0].sign, 'E');
  assert.equal(v.buffer[0].note, m.required.replace('{field}', 'name'));
  assert.deepEqual(v.cli.lines.map((l) => l.map((p) => p[0]).join('')), [`error: content/projects/${slug}.json: "name" is required`, 'exit 1']);
  assert.equal(v.api.status, 'HTTP/1.1 422 Unprocessable Entity');
  assert.equal(v.api.error, '"name" is required');
  assert.equal(v.api.fields, null);
  assert.equal(v.sshDetail, '✗ cannot open — "name" is required');
  assert.ok(v.tty[0].text.endsWith('  ✗') && v.tty[0].bad);
  assert.equal(v.tty[1].bad, false);
});

test('after dd the cursor sits on a field row again', () => {
  const v = view(model, run(initialState(model), 'dd'));
  assert.ok(v.curField, 'on a field');
  assert.ok(v.buffer[v.cursor].field);
});

test('o adds a "draft" field: warning state, cursor on it, everything still renders', () => {
  const s = run(initialState(model), 'o');
  const v = view(model, s);
  assert.equal(v.warn, true);
  assert.equal(v.bad, false);
  assert.equal(v.modeKind, 'warn');
  assert.equal(v.diag, '✗ 0  ! 1');
  assert.equal(v.message, m.unknownField);
  assert.equal(v.messageKind, 'warn');
  assert.equal(v.curField, 'draft');
  assert.equal(v.buffer.at(-2).k + v.buffer.at(-2).v, '  "draft": true');
  assert.equal(v.buffer.at(-2).sign, 'W');
  assert.equal(v.buffer.at(-2).note, m.draftDiag);
  assert.equal(v.cli.lines.at(-1)[0][0], 'exit 0');
  assert.equal(v.api.status, 'HTTP/1.1 200 OK');
});

test('o twice says "already added" and changes nothing else', () => {
  const once = run(initialState(model), 'o');
  const twice = run(once, 'o');
  assert.equal(view(model, twice).message, m.draftExists);
  assert.equal(view(model, twice).messageKind, 'n');
  assert.deepEqual(twice.edits, once.edits);
});

test('dd on the draft field removes it again, with the "warning cleared" message', () => {
  const s = run(initialState(model), 'o', 'dd');
  const v = view(model, s);
  assert.equal(v.warn, false);
  assert.equal(v.bad, false);
  assert.equal(v.message, m.cleared);
  assert.equal(v.buffer.length, 7);
});

test('u undoes the last change and counts; at the start it says so', () => {
  let s = run(initialState(model), 'dd', 'o');
  s = run(s, 'u');
  assert.equal(view(model, s).message, m.undo.replace('{n}', '2'));
  assert.equal(view(model, s).warn, false);
  assert.equal(view(model, s).bad, true);
  s = run(s, 'u');
  assert.equal(view(model, s).message, m.undo.replace('{n}', '1'));
  assert.equal(view(model, s).bad, false);
  s = run(s, 'u');
  assert.equal(view(model, s).message, m.undoNone);
});

test('deleting a second field keeps the first error in the message; all fields can go', () => {
  let s = initialState(model);
  for (let i = 0; i < fields.length; i++) s = run(s, 'dd');
  const v = view(model, s);
  assert.equal(v.buffer.length, 2);
  assert.equal(v.bad, true);
  assert.equal(v.api.error, m.required.replace('{field}', 'name'), 'the first deleted field is the one reported');
  assert.equal(run(s, 'dd'), s, 'nothing left to delete: dd is a no-op');
  assert.equal(run(s, 'j').cursor, view(model, s).cursor);
});

test('gt cycles cli -> ssh -> api -> cli; setTab ignores unknown tabs', () => {
  let s = initialState(model);
  const seen = [];
  for (let i = 0; i < 4; i++) { s = run(s, 'gt'); seen.push(s.tab); }
  assert.deepEqual(seen, ['ssh', 'api', 'cli', 'ssh']);
  assert.equal(setTab(model, s, 'web').tab, 'ssh');
  assert.equal(setTab(model, s, 'api').tab, 'api');
});

test(']b opens the next file, wraps at the end, and resets edits and cursor', () => {
  let s = run(initialState(model), 'dd', 'j');
  s = run(s, ']b');
  const v = view(model, s);
  assert.equal(v.file, 1);
  assert.equal(v.sp.slug, raw.projects[1].slug);
  assert.deepEqual(s.edits, []);
  assert.equal(v.cursor, 2);
  assert.equal(v.message, m.opened.replace('{slug}', raw.projects[1].slug));
  for (let i = 1; i < raw.projects.length; i++) s = run(s, ']b');
  assert.equal(view(model, s).file, 0, 'wrapped to the first file');
});

test('tab is kept when a file opens; the tree rows: dirs, one file row per project, renderers', () => {
  const s = openFile(model, setTab(model, initialState(model), 'api'), 3);
  assert.equal(s.tab, 'api');
  const v = view(model, s);
  assert.deepEqual(v.tree.filter((n) => n.kind === 'dir').map((n) => n.label), raw.ui.filesEditor.tree.map((n) => n.label));
  assert.deepEqual(v.tree.filter((n) => n.kind === 'file').map((n) => n.label), raw.projects.map((p) => `${p.slug}.json`));
  assert.equal(v.tree.filter((n) => n.kind === 'file' && n.selected).length, 1);
  assert.equal(v.tree.find((n) => n.kind === 'file' && n.selected).label, `${raw.projects[3].slug}.json`);
  assert.deepEqual(v.tree.filter((n) => n.kind === 'renderer').map((n) => [n.name, n.selected]), [['cli', false], ['ssh', false], ['api', true]]);
});

test('tree directory rows print their message; {n} is the number of project files', () => {
  const s = showTreeMessage(model, initialState(model), 1);
  assert.equal(view(model, s).message, `${raw.projects.length} files · one per project`);
  assert.equal(view(model, showTreeMessage(model, initialState(model), 0)).message, raw.ui.filesEditor.tree[0].message);
});

test('clicking a buffer line moves the cursor to it; out-of-range is ignored', () => {
  const s = setCursor(model, initialState(model), 4);
  assert.equal(view(model, s).curField, 'stack');
  assert.equal(setCursor(model, s, 99), s);
});

test('showProjectFile (the PROJECTS "open its JSON in FILES" button) shows the default message, not "opened"', () => {
  const s = showProjectFile(model, run(initialState(model), 'dd'), 2);
  const v = view(model, s);
  assert.equal(v.file, 2);
  assert.equal(v.bad, false);
  assert.equal(v.message, m.rendered.replace('{slug}', raw.projects[2].slug));
});

test('cli pane for a healthy file is the project line, its stack and summary', () => {
  const v = view(model, initialState(model));
  assert.equal(v.cli.cmd, `nishant projects ${first.slug}`);
  assert.deepEqual(v.cli.lines.map((l) => l.map((p) => p[0]).join('')), [
    `${first.id}  ${first.name}  ${first.status}`,
    `        ${first.tags.join(' · ')}`,
    `        ${first.summary}`,
    'exit 0',
  ]);
  // the field under the cursor is the one that carries the highlight
  assert.deepEqual(v.cli.lines.flat().filter((p) => p[1] === v.curField).map((p) => p[0]), [first.name]);
});

test('api pane lists every field with its JSON value; ssh detail follows the cursor', () => {
  let s = setTab(model, initialState(model), 'api');
  const v = view(model, s);
  assert.deepEqual(v.api.fields.map((f) => f[0]), fields);
  assert.equal(v.api.fields.find((f) => f[0] === 'stack')[1], `[${first.tags.map((t) => JSON.stringify(t)).join(', ')}]`);
  assert.equal(v.api.cmd, `curl -H 'Accept: application/json' const-nishant.in/projects/${first.slug}`);
  s = run(s, 'j'); // summary
  assert.equal(view(model, s).sshDetail, `summary  ${first.summary}`);
  s = run(s, 'j'); // stack
  assert.equal(view(model, s).sshDetail, `stack  ${first.tags.join(' · ')}`);
});

test('status line: path, position and modified flag follow the state', () => {
  let s = initialState(model);
  assert.equal(view(model, s).path, `content/projects/${first.slug}.json`);
  s = run(s, 'j');
  assert.equal(view(model, s).pos, '4:1');
  s = run(s, 'o');
  assert.equal(view(model, s).modified, true);
  assert.equal(view(model, run(s, 'u')).modified, false);
});

test('every key from content is implemented, and nothing else', () => {
  assert.deepEqual(Object.keys(KEYS), raw.ui.filesEditor.keys.map((k) => k.key));
});

test('keys never mutate the state they are given', () => {
  const s = Object.freeze({ ...initialState(model), edits: Object.freeze([]) });
  for (const key of Object.keys(KEYS)) assert.doesNotThrow(() => KEYS[key](model, s), key);
  assert.deepEqual(s.edits, []);
  assert.equal(down(model, s).cursor >= 0 && up(model, s).cursor >= 0 && deleteLine(model, s) !== s && addField(model, s) !== s && undo(model, s) !== s && nextTab(model, s) !== s && nextFile(model, s) !== s, true);
});
