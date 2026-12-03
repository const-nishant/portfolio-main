// Build-time version stamp: the short hash and date of the commit being built, read from git.
// Never a typed-in value: if git can't answer, the build stops instead of printing a made-up one.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** @param {(args: string[]) => string} run  how to run git (injected in tests) */
export function buildInfo(run = git) {
  let out;
  try { out = run(['log', '-1', '--format=%h%n%cs']); }
  catch (e) { throw new Error(`build-info: cannot read the commit from git (${String(e.message).split('\n')[0]}). The version line is never invented, so the build stops.`); }
  const [hash, date] = String(out).trim().split('\n');
  if (!/^[0-9a-f]{7,40}$/.test(hash ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
    throw new Error(`build-info: unexpected git output ${JSON.stringify(out)}`);
  }
  return { hash, date };
}
