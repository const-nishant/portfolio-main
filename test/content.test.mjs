import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadContent, projectFiles } from '../lib/content.mjs';
import { deriveStack } from '../lib/index.mjs';
import { validateContent } from '../tools/validate-content.mjs';
import { collator, expectedStack, model, raw, readTemp, root, tempRoot, writeTemp } from './helpers.mjs';

test('the real content validates with no errors', () => {
  const { errors } = validateContent(root);
  assert.deepEqual(errors, []);
});

test('projects are one file per project, named by slug, and there is no content/projects.json', () => {
  const files = fs.readdirSync(path.join(root, 'content', 'projects')).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, raw.projects.length);
  for (const p of raw.projects) assert.ok(files.includes(`${p.slug}.json`), p.slug);
  assert.equal(fs.existsSync(path.join(root, 'content', 'projects.json')), false);
});

test('loadContent returns projects ordered by id', () => {
  const ids = loadContent(root).projects.map((p) => p.id);
  assert.deepEqual(ids, ids.slice().sort());
  assert.equal(ids.length, raw.projects.length);
  assert.deepEqual(model.projects.map((p) => p.id), ids);
});

test('project order follows the id, not the file name', () => {
  const dir = tempRoot();
  const a = readTemp(dir, 'content/projects/formata.json');
  const b = readTemp(dir, 'content/projects/sonorus.json');
  [a.id, b.id] = [b.id, a.id];
  writeTemp(dir, 'content/projects/formata.json', a);
  writeTemp(dir, 'content/projects/sonorus.json', b);
  const order = projectFiles(dir).map((f) => f.data.slug);
  assert.equal(order.indexOf('sonorus') < order.indexOf('formata'), true);
  assert.deepEqual(projectFiles(dir).map((f) => f.data.id), projectFiles(dir).map((f) => f.data.id).slice().sort());
});

test('stack: one row per tag used, counts and project lists derived from the projects', () => {
  const want = expectedStack();
  assert.deepEqual(model.stack.map((x) => [x.t, x.n, x.layer]), want.map((x) => [x.t, x.n, x.layer]));
  for (const row of model.stack) {
    const by = raw.projects.filter((p) => p.tags.includes(row.t)).map((p) => p.name);
    assert.deepEqual(row.by, by);
    assert.equal(row.n, by.length);
    assert.deepEqual(model.techToProjects[row.t], by);
  }
});

test('stack sort order: most used first, ties by name', () => {
  for (let i = 1; i < model.stack.length; i++) {
    const a = model.stack[i - 1];
    const b = model.stack[i];
    assert.ok(a.n > b.n || (a.n === b.n && collator.compare(a.t, b.t) < 0), `${a.t} before ${b.t}`);
  }
});

test('stack: every tag has a layer, there is no default layer', () => {
  assert.throws(() => deriveStack([{ name: 'X', tags: ['Nope'] }], raw.stack), /no layer/);
});

test('the stored "ls ~/projects" output still equals the derived one (the page derives it)', () => {
  const stored = model.shell.commands['ls ~/projects'].lines[0].text;
  assert.equal(stored, raw.projects.map((p) => p.slug).join('  '));
});

test('condensed experience is derived, not stored', () => {
  assert.equal(model.condensedExperience.length, raw.experience.filter((e) => !e.what.endsWith(' · done')).length);
  assert.ok(model.condensedExperience.every((e) => !/ · (start|done)$/.test(e.what)));
  assert.equal(model.experience.length, raw.experience.length);
});

test('page copy: the validator is not described as Go, and "one JSON file each" stays', () => {
  const text = fs.readdirSync(path.join(root, 'content'), { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(root, 'content', f), 'utf8')).join('\n');
  assert.equal(/go validator/i.test(text), false);
  assert.ok(raw.ui.filesEditor.tree.some((n) => n.label === 'core/  validator'));
  assert.ok(raw.ui.stats.some((s) => s.label === 'projects, one JSON file each'));
});

// ---- the validator rejects what it should ----

const mutate = (fn) => {
  const dir = tempRoot();
  fn(dir);
  return validateContent(dir).errors.join('\n');
};

test('validator: untouched copy of content passes', () => {
  assert.deepEqual(validateContent(tempRoot()).errors, []);
});

test('validator: file name must be the slug', () => {
  const errs = mutate((d) => fs.renameSync(path.join(d, 'content/projects/formata.json'), path.join(d, 'content/projects/other.json')));
  assert.match(errs, /file name must be "formata.json"/);
});

test('validator: duplicate id and duplicate slug', () => {
  assert.match(mutate((d) => { const p = readTemp(d, 'content/projects/formata.json'); p.id = 'agg/01'; writeTemp(d, 'content/projects/formata.json', p); }), /duplicate id "agg\/01"/);
  assert.match(mutate((d) => { const p = readTemp(d, 'content/projects/formata.json'); p.slug = 'sonorus'; writeTemp(d, 'content/projects/formata.json', p); }), /duplicate slug "sonorus"/);
});

test('validator: schema violations name the file and the field', () => {
  assert.match(mutate((d) => { const p = readTemp(d, 'content/projects/formata.json'); delete p.summary; writeTemp(d, 'content/projects/formata.json', p); }), /content\/projects\/formata.json.*summary/);
  assert.match(mutate((d) => { const p = readTemp(d, 'content/projects/formata.json'); p.extra = 1; writeTemp(d, 'content/projects/formata.json', p); }), /extra/);
});

test('validator: unknown tag, and a tag without a grep filter', () => {
  assert.match(mutate((d) => { const p = readTemp(d, 'content/projects/formata.json'); p.tags.push('Zig'); writeTemp(d, 'content/projects/formata.json', p); }), /unknown tag "Zig"/);
  assert.match(mutate((d) => { const c = readTemp(d, 'content/commands.json'); delete c.filterLabels.projects.redis; writeTemp(d, 'content/commands.json', c); }), /no filter for tag "redis"/);
});

test('validator: stale single-file projects.json, head label without a number, wrong stat pipe', () => {
  assert.match(mutate((d) => writeTemp(d, 'content/projects.json', [])), /projects.json/);
  assert.match(mutate((d) => { const c = readTemp(d, 'content/commands.json'); c.filterLabels.stack.head = 'head'; writeTemp(d, 'content/commands.json', c); }), /-n <number>/);
  assert.match(mutate((d) => { const u = readTemp(d, 'content/ui.json'); u.stats[0].pipe = 'nishant projects | wc'; writeTemp(d, 'content/ui.json', u); }), /stats pipe/);
});

test('validator: a broken JSON file is reported, not thrown', () => {
  const errs = mutate((d) => fs.writeFileSync(path.join(d, 'content/stack.json'), '{ nope'));
  assert.match(errs, /content\/stack.json/);
});
