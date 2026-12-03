import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { buildInfo } from '../tools/build-info.mjs';
import { root } from './helpers.mjs';

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

test('reads the short hash and the commit date from git (HEAD)', () => {
  const info = buildInfo();
  assert.equal(info.hash, git('log', '-1', '--format=%h'));
  assert.equal(info.date, git('log', '-1', '--format=%cs'));
  assert.match(info.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('fails instead of inventing a value when git is not available', () => {
  assert.throws(() => buildInfo(() => { throw new Error('git: command not found'); }), /build-info: cannot read the commit from git/);
});

test('fails on output that is not a hash and a date', () => {
  assert.throws(() => buildInfo(() => 'not a hash\nyesterday\n'), /unexpected git output/);
  assert.throws(() => buildInfo(() => ''), /unexpected git output/);
});
