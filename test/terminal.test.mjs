import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WIDTH, condensedExperience, contactJson, contactPage, indexJson, manPage, notFoundText, projectJson, projectPage, projectsJson, projectsPage, stackJson, stackPage, toText, methodNotAllowedText } from '../lib/index.mjs';
import { expectedStack, model, planned, raw } from './helpers.mjs';

const pages = () => ({
  man: manPage(model),
  projects: projectsPage(model),
  stack: stackPage(model),
  contact: contactPage(model),
  ...Object.fromEntries(raw.projects.map((p) => [`project ${p.slug}`, projectPage(model, model.projectBySlug[p.slug])])),
});

test('every page fits in 78 columns and has no trailing spaces or tabs', () => {
  for (const [name, lines] of Object.entries(pages())) {
    for (const l of lines) {
      assert.ok(l.t.length <= WIDTH, `${name}: ${JSON.stringify(l.t)} is ${l.t.length} wide`);
      assert.ok(!/\t/.test(l.t), name);
      assert.equal(l.t, l.t.trimEnd(), `${name}: trailing space in ${JSON.stringify(l.t)}`);
    }
  }
});

test('the man page: sections in order, every project and the condensed timeline, no extras', () => {
  const text = toText(manPage(model));
  const heads = manPage(model).filter((l) => l.kind === 'h').map((l) => l.t);
  assert.deepEqual(heads, ['NAME', 'SYNOPSIS', 'DESCRIPTION', 'PROJECTS', 'EXPERIENCE', 'SEE ALSO']);
  for (const p of raw.projects) assert.ok(text.includes(`${p.id}  ${p.name.padEnd(17)}${p.label}`), p.slug);
  for (const e of condensedExperience(raw.experience)) assert.ok(text.includes(`${e.date.padEnd(9)}${e.where}`), e.where);
  assert.ok(!text.includes(' · done'));
  assert.ok(text.includes(raw.profile.terminalDescription.split(' ').slice(0, 6).join(' ')));
  assert.ok(text.includes('Read one:  curl const-nishant.in/projects/<slug>'));
  assert.ok(text.startsWith("NISHANT(1)                    Developer's Manual                    NISHANT(1)\n"));
  assert.ok(text.trimEnd().endsWith('NISHANT(1)') && text.includes('December 2026'));
});

test('projects table: one row per project, the count line is derived', () => {
  const lines = projectsPage(model).map((l) => l.t);
  assert.equal(lines[0], 'ID      NAME             STATUS                    STACK');
  assert.equal(lines.length, raw.projects.length + 3);
  assert.equal(lines.at(-1), `${raw.projects.length} projects · exit 0`);
  for (const [i, p] of raw.projects.entries()) assert.equal(lines[i + 1], `${p.id}  ${p.name.padEnd(17)}${p.label.padEnd(26)}${p.tags.slice(0, 2).join(', ')}`);
});

test('stack table: counts, order and bars come from the projects (same derivation as the web)', () => {
  const want = expectedStack();
  const rows = stackPage(model).map((l) => l.t).slice(1, -2);
  assert.equal(rows.length, want.length);
  for (const [i, x] of want.entries()) {
    assert.ok(rows[i].startsWith(`${x.n}  ${x.t.padEnd(11)} ${'█'.repeat(x.n * 3)}`), rows[i]);
    assert.ok(rows[i].endsWith(raw.projects.filter((p) => p.tags.includes(x.t)).map((p) => p.name).join(', ')), rows[i]);
  }
  assert.equal(stackPage(model).at(-1).t, `${want.length} technologies · derived, never typed by hand · exit 0`);
});

test('stack table: a long "used in" list wraps under its column and stays within 78 columns', () => {
  const crowded = { ...model, stack: [{ t: 'Redis', layer: 'x', n: 2, by: Array.from({ length: 12 }, (_, i) => `Project number ${i}`) }] };
  const lines = stackPage(crowded).map((l) => l.t);
  assert.ok(lines.length > 4);
  for (const l of lines) assert.ok(l.length <= WIDTH, l);
  const col = lines[1].indexOf('Project');
  assert.ok(lines[2].startsWith(' '.repeat(col)) && lines[2].trim().length > 0);
});

test('contact list: every transport with its value, then the derived count', () => {
  const lines = contactPage(model).map((l) => l.t);
  for (const [i, c] of raw.contact.entries()) assert.equal(lines[i], c.k.padEnd(10) + planned(c.v));
  assert.equal(lines.at(-1), `${raw.contact.length} transports · exit 0`);
});

test('error texts: the 404 manual-entry text and the 405 line, 78 columns', () => {
  assert.equal(notFoundText(model, '/x'), 'nishant: no manual entry for /x\n\nTry: curl const-nishant.in/projects');
  assert.equal(notFoundText(model, '/projects/nope'), 'nishant: no manual entry for /projects/nope\n\nTry: curl const-nishant.in/projects');
  assert.equal(methodNotAllowedText(model), '405 method not allowed. This manual is read-only: GET and HEAD only.');
  const long = notFoundText(model, `/${'a'.repeat(200)}`);
  for (const l of long.split('\n')) assert.ok(l.length <= WIDTH, l);
  assert.ok(long.split('\n')[0].endsWith('...'));
  assert.equal(notFoundText(model, `/${'a'.repeat(48)}`).split('\n')[0].length, WIDTH); // exactly fits: not cut
  for (const l of methodNotAllowedText(model).split('\n')) assert.ok(l.length <= WIDTH);
});

test('JSON: projects carry the same fields as the FILES editor (tags are "stack"); lists are derived', () => {
  const j = projectsJson(model);
  assert.equal(j.length, raw.projects.length);
  for (const [i, p] of raw.projects.entries()) {
    assert.deepEqual(j[i], projectJson(model.projectBySlug[p.slug]));
    assert.deepEqual(j[i].stack, p.tags);
    for (const f of raw.ui.filesEditor.fields) assert.ok(f in j[i], f);
  }
  assert.deepEqual(stackJson(model).map((x) => [x.tech, x.count]), expectedStack().map((x) => [x.t, x.n]));
  assert.deepEqual(contactJson(model).map((c) => [c.transport, c.value]), raw.contact.map((c) => [c.k, planned(c.v)]));
  const index = indexJson(model);
  assert.equal(index.domain, raw.profile.domain);
  assert.equal(index.projects.length, raw.projects.length);
  assert.deepEqual(index.experience.map((e) => e.date), condensedExperience(raw.experience).map((e) => e.date));
  assert.doesNotThrow(() => JSON.stringify(index));
});
