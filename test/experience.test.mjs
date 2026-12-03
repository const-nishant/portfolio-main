import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { condensedExperience } from '../lib/experience.mjs';

const experience = JSON.parse(fs.readFileSync(new URL('../content/experience.json', import.meta.url), 'utf8'));

test('condensed timeline drops "· done" rows and the " · start" suffix', () => {
  const out = condensedExperience(experience);
  assert.equal(out.length, experience.filter((e) => !e.what.endsWith(' · done')).length);
  assert.ok(out.every((e) => !e.what.endsWith(' · done') && !e.what.endsWith(' · start')));
});

test('condensed timeline keeps order and does not mutate the input', () => {
  const before = JSON.stringify(experience);
  const out = condensedExperience(experience);
  assert.equal(JSON.stringify(experience), before);
  const dates = out.map((e) => e.date);
  assert.deepEqual(dates, [...dates].sort());
});
