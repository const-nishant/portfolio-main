// Node-only: reads content/ from disk. Everything else in lib/ is pure and
// also runs in the browser; it receives the object this module returns.
import fs from 'node:fs';
import path from 'node:path';

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`${file}: ${e.message}`); }
};

// content/projects/<slug>.json, one file per project, ordered by id
// (agg/01, agg/02 ...). The filename plays no part in the order.
export function projectFiles(root) {
  const dir = path.join(root, 'content', 'projects');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ file: `content/projects/${f}`, data: readJson(path.join(dir, f)) }))
    .sort((a, b) => String(a.data.id).localeCompare(String(b.data.id), 'en') || a.file.localeCompare(b.file, 'en'));
}

// Every content/<name>.json keyed by name, plus projects as an array.
export function loadContent(root) {
  const dir = path.join(root, 'content');
  const out = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) out[f.replace(/\.json$/, '')] = readJson(path.join(dir, f));
  out.projects = projectFiles(root).map((p) => p.data);
  return out;
}
