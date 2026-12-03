import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, filterKeys, isFilter, pipeText, removeAt, run, shownFilterKeys, SOURCES, tagHits, toggleFilter, undo } from '../lib/index.mjs';
import { collator, expectedStack, model, raw } from './helpers.mjs';

const labels = raw.commands.filterLabels;
const limit = (source) => Number(/ -n (\d+)$/.exec(labels[source].head)[1]);
const startsWith = (prefix) => (e) => e.what.startsWith(prefix);
const stack = expectedStack();
const layerIndex = (x) => raw.stack.layerOrder.indexOf(x.layer);

// Expected output of each single filter, derived from the raw files.
// Every filter key in content/commands.json must have an entry here.
const expected = {
  projects: {
    active: () => raw.projects.filter((p) => p.status === 'active'),
    name: () => raw.projects.slice().sort((a, b) => collator.compare(a.name, b.name)),
    head: () => raw.projects.slice(0, limit('projects')),
    wc: () => raw.projects,
    ...Object.fromEntries(Object.keys(labels.projects).filter((k) => !['active', 'name', 'head', 'wc'].includes(k)).map((k) => [k, () => raw.projects.filter((p) => p.tags.some((t) => t.toLowerCase() === k))])),
  },
  experience: {
    edu: () => raw.experience.filter(startsWith('Education')),
    hack: () => raw.experience.filter(startsWith('Hackathon')),
    intern: () => raw.experience.filter(startsWith('Internship')),
    rev: () => raw.experience.slice().reverse(),
    head: () => raw.experience.slice(0, limit('experience')),
    wc: () => raw.experience,
  },
  stack: {
    layer: () => stack.slice().sort((a, b) => layerIndex(a) - layerIndex(b)),
    fw: () => stack.filter((x) => x.layer === 'framework'),
    infra: () => stack.filter((x) => x.layer === 'infra'),
    head: () => stack.slice(0, limit('stack')),
    wc: () => stack,
  },
  contact: {
    web: () => raw.contact.filter((x) => x.web),
    ssh: () => raw.contact.filter((x) => x.k === 'ssh'),
    head: () => raw.contact.slice(0, limit('contact')),
    wc: () => raw.contact,
  },
};

// A row's identity, whatever the source.
const key = {
  projects: (r) => r.slug,
  experience: (r) => `${r.date}|${r.what}|${r.where}`,
  stack: (r) => r.t,
  contact: (r) => r.k,
};
const keys = (source, rows) => rows.map(key[source]);

test('the four sources are exactly the ones content defines filters for', () => {
  assert.deepEqual([...SOURCES].sort(), Object.keys(labels).sort());
  assert.deepEqual(Object.keys(expected).sort(), Object.keys(labels).sort());
});

for (const source of SOURCES) {
  test(`every filter on ${source}: expectations cover exactly the filters in content`, () => {
    assert.deepEqual(Object.keys(expected[source]).sort(), filterKeys(model, source).sort());
  });

  for (const k of Object.keys(labels[source])) {
    test(`${source} | ${labels[source][k]}`, () => {
      const want = expected[source][k]();
      const got = evaluate(model, source, [k]);
      assert.deepEqual(keys(source, got.rows), keys(source, want));
      assert.equal(got.count, want.length);
      assert.equal(got.pipe, `nishant ${source} | ${labels[source][k]}`);
      assert.equal(got.isWc, k === 'wc');
      if (k === 'wc') {
        assert.deepEqual(got.lines, [String(want.length)]);
        assert.equal(got.exit, 0);
      } else if (want.length) {
        assert.equal(got.lines.length, want.length);
        assert.equal(got.exit, 0);
      } else {
        assert.deepEqual(got.lines, ['(no lines)']);
        assert.equal(got.exit, 1);
      }
    });
  }
}

test('no filter changes the content it reads from', () => {
  const before = JSON.stringify(model.sources);
  for (const source of SOURCES) for (const k of filterKeys(model, source)) run(model, source, [k]);
  assert.equal(JSON.stringify(model.sources), before);
});

test('an empty chain returns every row, exit 0', () => {
  for (const source of SOURCES) {
    const r = evaluate(model, source, []);
    assert.equal(r.count, model.sources[source].length);
    assert.equal(r.exit, 0);
    assert.equal(r.pipe, `nishant ${source}`);
  }
});

test('projects | grep redis | wc -l counts the projects that use Redis', () => {
  const want = raw.projects.filter((p) => p.tags.some((t) => t === 'Redis')).length;
  const r = evaluate(model, 'projects', ['redis', 'wc']);
  assert.deepEqual(r.lines, [String(want)]);
  assert.equal(r.pipe, 'nishant projects | grep redis | wc -l');
  assert.equal(r.exit, 0);
});

test('filters chain left to right (fastapi, then redis is an intersection)', () => {
  const want = raw.projects.filter((p) => p.tags.includes('FastAPI') && p.tags.includes('Redis'));
  assert.deepEqual(keys('projects', evaluate(model, 'projects', ['fastapi', 'redis']).rows), keys('projects', want));
});

test('sort then head takes the first rows of the sorted list', () => {
  const sorted = raw.projects.slice().sort((a, b) => collator.compare(a.name, b.name)).slice(0, limit('projects'));
  assert.deepEqual(keys('projects', evaluate(model, 'projects', ['name', 'head']).rows), keys('projects', sorted));
});

test('an empty pipe exits 1 and prints "(no lines)"; with wc -l it counts 0 and exits 0', () => {
  // Find two tags that no project shares, from the data.
  const tags = [...new Set(raw.projects.flatMap((p) => p.tags))];
  let pair = null;
  for (const a of tags) for (const b of tags) if (!pair && a < b && !raw.projects.some((p) => p.tags.includes(a) && p.tags.includes(b))) pair = [a, b];
  assert.ok(pair, 'content has no two tags without a shared project');
  const chain = pair.map((t) => t.toLowerCase());
  const r = evaluate(model, 'projects', chain);
  assert.equal(r.count, 0);
  assert.equal(r.exit, 1);
  assert.equal(r.isEmpty, true);
  assert.deepEqual(r.lines, ['(no lines)']);
  const wc = evaluate(model, 'projects', [...chain, 'wc']);
  assert.deepEqual(wc.lines, ['0']);
  assert.equal(wc.exit, 0);
  assert.equal(wc.isEmpty, false);
});

test('other sources exit 1 when empty too (hackathons, then internships)', () => {
  const want = raw.experience.filter(startsWith('Hackathon')).filter(startsWith('Internship'));
  assert.equal(want.length, 0);
  const r = evaluate(model, 'experience', ['hack', 'intern']);
  assert.equal(r.exit, 1);
});

test('keys that are not filters of the source are dropped, not applied', () => {
  assert.equal(isFilter(model, 'contact', 'redis'), false);
  assert.deepEqual(evaluate(model, 'contact', ['redis', 'web']).chain, ['web']);
  assert.equal(evaluate(model, 'contact', ['redis']).count, raw.contact.length);
});

test('stats: each number is the length of the full source, and the pipe text matches content', () => {
  const n = { projects: raw.projects.length, stack: stack.length, experience: raw.experience.length, contact: raw.contact.length };
  for (const s of raw.ui.stats) {
    assert.equal(model.sources[s.source].length, n[s.source]);
    assert.equal(s.pipe, pipeText(labels, s.source, ['wc']));
    assert.deepEqual(evaluate(model, s.source, ['wc']).lines, [String(n[s.source])]);
  }
});

test('toggleFilter adds, removes and keeps wc last', () => {
  assert.deepEqual(toggleFilter([], 'redis'), ['redis']);
  assert.deepEqual(toggleFilter(['redis'], 'redis'), []);
  assert.deepEqual(toggleFilter(['redis', 'wc'], 'active'), ['redis', 'active', 'wc']);
  assert.deepEqual(toggleFilter(['redis'], 'wc'), ['redis', 'wc']);
  assert.deepEqual(toggleFilter(['redis', 'wc'], 'wc'), ['redis']);
});

test('removeAt and undo', () => {
  assert.deepEqual(removeAt(['a', 'b', 'c'], 1), ['a', 'c']);
  assert.deepEqual(undo(['a', 'b']), ['a']);
  assert.deepEqual(undo([]), []);
});

test('tagHits lists only the tag greps in the chain', () => {
  assert.deepEqual(tagHits(model, ['fastapi', 'active', 'redis', 'name', 'head', 'wc']), ['fastapi', 'redis']);
});

test('shown filters are all real filters', () => {
  for (const source of SOURCES) for (const k of shownFilterKeys(model, source)) assert.ok(isFilter(model, source, k), `${source}.${k}`);
});
