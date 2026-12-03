// Test helpers. `raw` reads content/ straight from disk, independently of
// lib/, so that expected values come from the data and not from the code
// under test. `model` is what the code under test builds from the same data.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../lib/content.mjs';
import { buildModel } from '../lib/index.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

const projectDir = path.join(root, 'content', 'projects');
export const raw = {
  projects: fs.readdirSync(projectDir).filter((f) => f.endsWith('.json')).map((f) => json(`content/projects/${f}`)).sort((a, b) => (a.id < b.id ? -1 : 1)),
  stack: json('content/stack.json'),
  experience: json('content/experience.json'),
  contact: json('content/contact.json'),
  commands: json('content/commands.json'),
  ui: json('content/ui.json'),
  profile: json('content/profile.json'),
  shell: json('content/shell.json'),
};

export const model = buildModel(loadContent(root));

// Text in the "not live yet" wording: a content string may be a { ifLive, live, planned } variant.
export const planned = (v) => (typeof v === 'string' ? v : v.planned);

// Same collation the code is specified to use.
export const collator = new Intl.Collator('en');

// Independent derivation of the stack table, straight from the raw files.
export function expectedStack() {
  const layerOf = {};
  for (const [layer, techs] of Object.entries(raw.stack.layers)) for (const t of techs) layerOf[t] = layer;
  const counts = new Map();
  for (const p of raw.projects) for (const t of p.tags) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts].map(([t, n]) => ({ t, n, layer: layerOf[t] })).sort((a, b) => b.n - a.n || collator.compare(a.t, b.t));
}

// A throw-away copy of content/ and schemas/ for mutation tests.
export function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-test-'));
  fs.cpSync(path.join(root, 'content'), path.join(dir, 'content'), { recursive: true });
  fs.cpSync(path.join(root, 'schemas'), path.join(dir, 'schemas'), { recursive: true });
  return dir;
}

export const readTemp = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
export const writeTemp = (dir, rel, data) => fs.writeFileSync(path.join(dir, rel), JSON.stringify(data, null, 2) + '\n');
