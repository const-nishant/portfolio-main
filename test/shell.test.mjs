import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCommand, recall, remember, TRAIN, SL_HINT } from '../lib/index.mjs';
import { model, raw } from './helpers.mjs';

const build = { hash: 'abc1234', date: '2026-01-02' };
const run = (cmd) => runCommand(model, cmd, build);
const text = (r) => r.lines.map((l) => l.text);

test('the five visible commands print what content/shell.json says, exit 0 (rm: exit 1)', () => {
  for (const [cmd, entry] of Object.entries(raw.shell.commands)) {
    const r = run(cmd);
    assert.equal(r.command, cmd);
    if (cmd === 'ls ~/projects') assert.deepEqual(text(r), [raw.projects.map((p) => p.slug).join('  ')]);
    else assert.deepEqual(text(r), entry.lines.map((l) => l.text));
    assert.equal(r.exit, cmd === 'rm -rf /' ? 1 : 0, cmd);
  }
});

test('clear empties the history like the button: no output, no prompt line, exit 0', () => {
  const r = run('clear');
  assert.deepEqual(r, { command: 'clear', lines: [], exit: 0, effect: 'clear' });
  assert.deepEqual(run('  clear '), r);
});

test('rm -rf / prints the permission-denied line and asks for the crumble', () => {
  const r = run('rm -rf /');
  assert.deepEqual(text(r), ["rm: cannot remove '/': permission denied (nice try)"]);
  assert.equal(r.effect, 'crumble');
});

test('help lists the five visible commands and clear, nothing hidden', () => {
  const r = run('help');
  assert.deepEqual(text(r), [...Object.keys(raw.shell.commands), 'clear']);
  assert.equal(text(r).length, 6);
  for (const hidden of ['sl', 'nishant --version', 'help']) assert.ok(!text(r).includes(hidden), hidden);
  assert.equal(r.exit, 0);
});

test('unknown commands: "<cmd>: command not found", exit 127; only the first word is named', () => {
  for (const [typed, named] of [['foo', 'foo'], ['ls -la', 'ls'], ['SL', 'SL'], ['nishant', 'nishant'], ['rm -rf', 'rm']]) {
    const r = run(typed);
    assert.deepEqual(text(r), [`${named}: command not found`], typed);
    assert.equal(r.exit, 127, typed);
  }
});

test('input is trimmed and whitespace collapsed; an empty line prints nothing and exits 0', () => {
  assert.deepEqual(text(run('   whoami  ')), text(run('whoami')));
  assert.deepEqual(text(run('sudo   hire   nishant')), text(run('sudo hire nishant')));
  assert.deepEqual(run('   '), { command: '', lines: [], exit: 0, effect: null });
});

test('nishant --version prints the injected hash and date, never a stored one', () => {
  assert.deepEqual(text(run('nishant --version')), ['nishant(1) abc1234 · built 2026-01-02']);
  const other = runCommand(model, 'nishant --version', { hash: 'ffff000', date: '2030-05-06' });
  assert.deepEqual(text(other), ['nishant(1) ffff000 · built 2030-05-06']);
});

test('sl: a picture made of plain ASCII for reduced motion, then the hint; effect train', () => {
  const r = run('sl');
  assert.equal(r.effect, 'train');
  assert.equal(r.exit, 0);
  assert.equal(r.lines.at(-1).text, SL_HINT);
  assert.equal(SL_HINT, 'sl: did you mean ls?');
  assert.deepEqual(r.lines.slice(0, -1).map((l) => l.text), TRAIN);
  assert.ok(r.lines.slice(0, -1).every((l) => l.decor === true));
  for (const line of TRAIN) assert.match(line, /^[\x20-\x7e]+$/);
  assert.ok(TRAIN.length <= 7); // the shell keeps 9 lines: prompt + picture + hint must fit
});

test('hidden commands appear in no content file', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = readdirSync(new URL('../content/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.json'));
  for (const f of files) {
    const body = readFileSync(new URL(`../content/${f}`, import.meta.url), 'utf8');
    assert.ok(!body.includes('--version'), f);
    assert.ok(!body.includes('did you mean'), f);
    assert.ok(!/"sl"/.test(body), f);
  }
});

test('history: newest last, no empties, no immediate repeats; up / down stay inside it', () => {
  let h = [];
  for (const c of ['a', '', 'a', 'b', 'b', 'a']) h = remember(h, c);
  assert.deepEqual(h, ['a', 'b', 'a']);
  assert.equal(recall(h, 3, -1), 2);
  assert.equal(recall(h, 0, -1), 0);
  assert.equal(recall(h, 3, +1), 3);
  assert.equal(recall(h, 1, +1), 2);
});
