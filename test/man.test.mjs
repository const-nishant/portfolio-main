import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INDENT, WIDTH, manCommand, projectManPage, threePart, toText, wrap } from '../lib/index.mjs';
import { model, raw } from './helpers.mjs';

const words = (s) => s.split(' ').filter(Boolean);

test('wrap: every line fits in 78 columns and starts with the indent', () => {
  const text = 'Rust core (storage, engine, library crates) bound to Android with uniffi, one of several things that make this sentence long enough to wrap more than once.';
  const lines = wrap(text, INDENT);
  assert.ok(lines.length > 1);
  for (const l of lines) { assert.ok(l.length <= WIDTH, l); assert.ok(l.startsWith(INDENT)); }
});

test('wrap: no words lost or reordered, and lines are packed greedily', () => {
  const text = raw.projects.flatMap((p) => p.built).join(' ');
  const lines = wrap(text, INDENT + '  ');
  assert.deepEqual(words(lines.join(' ')), words(text));
  for (let i = 1; i < lines.length; i++) {
    const nextWord = words(lines[i])[0];
    assert.ok((lines[i - 1] + ' ' + nextWord).length > WIDTH, `line ${i} could have taken "${nextWord}"`);
  }
});

test('wrap: boundary at exactly 78 columns, one word longer than the room, empty text', () => {
  const fits = 'a'.repeat(WIDTH - INDENT.length);
  assert.deepEqual(wrap(fits), [INDENT + fits]);
  assert.deepEqual(wrap(fits + ' b'), [INDENT + fits, INDENT + 'b']);
  const long = 'x'.repeat(100);
  assert.deepEqual(wrap(`a ${long} b`), [INDENT + 'a', INDENT + long, INDENT + 'b']);
  assert.deepEqual(wrap(''), []);
  assert.deepEqual(wrap('hello', '', 3), ['hello']);
});

test('threePart is exactly 78 wide and centres the middle', () => {
  const l = threePart('NISHANT(1)', "Developer's Manual", 'NISHANT(1)');
  assert.equal(l.length, WIDTH);
  assert.ok(l.startsWith('NISHANT(1)') && l.endsWith('NISHANT(1)'));
  assert.ok(Math.abs(l.indexOf("Developer's") - (WIDTH - l.indexOf("Developer's") - "Developer's Manual".length)) <= 1);
});

test('man 7 <slug> command string', () => {
  for (const p of raw.projects) assert.equal(manCommand(p.slug), `man 7 ${p.slug}`);
});

for (const project of raw.projects) {
  test(`man page for ${project.slug}: 78 columns, sections in order, content complete`, () => {
    const lines = projectManPage(model, model.projectBySlug[project.slug]);
    const text = toText(lines);
    for (const l of lines) assert.ok(l.t.length <= WIDTH, `${project.slug}: ${l.t}`);
    const page = `${project.slug.toUpperCase()}(7)`;
    assert.equal(lines[0].t.length, WIDTH);
    assert.ok(lines[0].t.startsWith(page) && lines[0].t.endsWith(page) && lines[0].t.includes(raw.profile.man.projectSubtitle));
    const last = lines.at(-1).t;
    assert.equal(last.length, WIDTH);
    assert.ok(last.startsWith(raw.profile.domain) && last.includes(raw.profile.man.date) && last.endsWith(page));
    const heads = lines.filter((l) => l.kind === 'h').map((l) => l.t);
    assert.deepEqual(heads, ['NAME', 'STATUS', 'ROLE', 'WHAT I BUILT', 'DECISIONS', 'STACK', 'LINKS']);
    // nothing from the project is dropped by wrapping
    const flat = text.replace(/•/g, ' ').split(/\s+/).filter(Boolean);
    const body = (s) => words(s);
    for (const s of [`${project.slug} - ${project.summary}`, project.role, ...project.built, ...project.decisions.map((d) => d.value), project.tags.join(' · ')]) {
      const w = body(s);
      const at = flat.join(' ').indexOf(w.join(' '));
      assert.ok(at >= 0, `missing in ${project.slug}: ${s}`);
    }
    for (const l of project.links) assert.ok(text.includes(`${l.label.padEnd(6)}${l.value}`));
    assert.ok(text.includes(`${project.label}  ·  ${project.period}`));
    for (const d of project.decisions) assert.ok(text.includes(d.key.padEnd(10)), d.key);
  });
}
