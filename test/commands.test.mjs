import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, commandViews, evaluate, pipeText, projectFilePath } from '../lib/index.mjs';
import { model, raw } from './helpers.mjs';

const views = commandViews(model);

test('one view per command in content, in content order', () => {
  assert.deepEqual(views.map((v) => v.name), raw.commands.commands.map((c) => c.name));
});

test('every variant and example runs through the pipe engine and prints its own command', () => {
  for (const c of raw.commands.commands.filter((c) => c.name !== 'decisions')) {
    const v = views.find((x) => x.name === c.name);
    assert.equal(v.variants.length, c.variants.length, c.name);
    assert.equal(v.examples.length, c.examples.length, c.name);
    [...c.variants.map((s, i) => [s, v.variants[i], false]), ...c.examples.map((s, i) => [s, v.examples[i], true])].forEach(([spec, view, isExample]) => {
      const result = evaluate(model, spec.source, spec.chain);
      const pipe = pipeText(raw.commands.filterLabels, spec.source, spec.chain);
      assert.deepEqual(view.lines, result.lines);
      assert.equal(view.exit, result.exit);
      assert.equal(view.pipeable, true);
      if (!isExample && spec.label.startsWith('--')) {
        assert.equal(view.run, `nishant ${c.name} ${spec.label}   # same as: ${pipe}`);
        assert.equal(view.copy, `nishant ${c.name} ${spec.label}`);
      } else {
        assert.equal(view.run, pipe);
        assert.equal(view.copy, pipe);
      }
      assert.equal(view.foot, result.isWc ? 'exit 0' : `${result.count} rows · exit ${result.exit}`);
    });
  }
});

test('--stack nestjs lists exactly the NestJS projects', () => {
  const v = views.find((x) => x.name === 'projects').variants.find((x) => x.label === '--stack nestjs');
  const want = raw.projects.filter((p) => p.tags.includes('NestJS')).map((p) => p.id);
  assert.deepEqual(v.lines.map((l) => l.slice(0, 6)), want);
});

test('decisions: one variant per project, in project order, lines from the project', () => {
  const d = views.find((x) => x.name === 'decisions');
  assert.deepEqual(d.variants.map((v) => v.label), raw.projects.map((p) => p.slug));
  assert.deepEqual(d.examples, []);
  d.variants.forEach((v, i) => {
    const p = raw.projects[i];
    assert.equal(v.run, `nishant decisions ${p.slug}`);
    assert.equal(v.pipeable, false);
    assert.equal(v.foot, 'exit 0');
    assert.deepEqual(v.lines, p.decisions.map((x) => `${x.key.padEnd(10)} ${x.value}`));
  });
});

test('FILES copy points at the real files: content/projects/<slug>.json, never data/projects', () => {
  const text = JSON.stringify(raw.ui.filesEditor);
  assert.equal(text.includes('data/projects'), false);
  assert.ok(raw.ui.filesEditor.tree.some((n) => n.label === 'content/projects/'));
  assert.ok(raw.ui.filesEditor.messages.opened.includes('content/projects/{slug}.json'));
  assert.equal(projectFilePath('sonorus'), 'content/projects/sonorus.json');
  assert.equal(text.includes('struct'), false);
  assert.ok(text.includes('hands the same object to every renderer'));
});

test('the FILES api pane shows the real request', () => {
  assert.equal(apiRequest(model, 'sonorus'), "curl -H 'Accept: application/json' const-nishant.in/projects/sonorus");
  for (const p of raw.projects) assert.equal(apiRequest(model, p.slug), `curl -H 'Accept: application/json' ${raw.profile.domain}/projects/${p.slug}`);
});
