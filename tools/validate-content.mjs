// Validates content/*.json against schemas/*.schema.json, then runs the
// cross-file checks a schema cannot express. Exits 1 on any error so that
// `npm run build` (via prebuild) stops before the site is generated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { condensedExperience } from '../lib/experience.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);

const ajv = new Ajv2020({ allErrors: true, strict: true });
const names = fs.readdirSync(path.join(root, 'schemas')).filter((f) => f.endsWith('.schema.json')).map((f) => f.replace('.schema.json', ''));
const data = {};
for (const name of names) {
  const file = `content/${name}.json`;
  if (!fs.existsSync(path.join(root, file))) { fail(`${file}: missing (schemas/${name}.schema.json exists)`); continue; }
  data[name] = read(file);
  const validate = ajv.compile(read(`schemas/${name}.schema.json`));
  if (!validate(data[name])) for (const e of validate.errors) fail(`${file}${e.instancePath || ''}: ${e.message}${e.params && e.params.additionalProperty ? ` ("${e.params.additionalProperty}")` : ''}`);
}
for (const f of fs.readdirSync(path.join(root, 'content')).filter((f) => f.endsWith('.json'))) {
  if (!names.includes(f.replace('.json', ''))) fail(`content/${f}: no schema (add schemas/${f.replace('.json', '.schema.json')})`);
}

if (!errors.length) {
  const { projects, stack, experience, commands, ui } = data;

  // unique ids and slugs
  for (const key of ['id', 'slug']) {
    const seen = new Map();
    for (const p of projects) { if (seen.has(p[key])) fail(`content/projects.json: duplicate ${key} "${p[key]}" in projects "${seen.get(p[key])}" and "${p.slug}"`); seen.set(p[key], p.slug); }
  }

  // every tag needs exactly one layer; there is no default layer
  const layerOf = new Map();
  for (const [layer, techs] of Object.entries(stack.layers)) for (const t of techs) {
    if (layerOf.has(t)) fail(`content/stack.json: tag "${t}" is in both "${layerOf.get(t)}" and "${layer}"`);
    layerOf.set(t, layer);
  }
  const used = new Set();
  for (const p of projects) for (const t of p.tags) { used.add(t); if (!layerOf.has(t)) fail(`unknown tag "${t}" in project "${p.slug}": add it to a layer in content/stack.json`); }
  for (const t of layerOf.keys()) if (!used.has(t)) warnings.push(`content/stack.json: tag "${t}" is in layer "${layerOf.get(t)}" but no project uses it`);
  const layerKeys = Object.keys(stack.layers);
  if (JSON.stringify([...layerKeys].sort()) !== JSON.stringify([...stack.layerOrder].sort())) fail(`content/stack.json: layerOrder [${stack.layerOrder}] must list exactly the layers [${layerKeys}]`);

  // every "done" row has an earlier "start" row for the same thing; the derived terminal timeline is not empty
  experience.forEach((e, i) => { if (e.what.endsWith(' · done') && !experience.slice(0, i).some((s) => s.what === e.what.replace(' · done', ' · start') && s.where === e.where)) fail(`content/experience.json[${i}]: "${e.what}" for "${e.where}" has no earlier "· start" row`); });
  if (!condensedExperience(experience).length) fail('content/experience.json: derived terminal timeline is empty');

  // pipe builder: sources, filter keys
  const sources = Object.keys(commands.filterLabels);
  for (const [s, keys] of Object.entries(commands.shownFilters)) for (const k of keys) if (!commands.filterLabels[s]?.[k]) fail(`content/commands.json: shownFilters.${s} lists "${k}" which has no label in filterLabels.${s}`);
  // filters named after a tag must be real tags: a typo here would silently match nothing
  for (const k of Object.keys(commands.filterLabels.projects || {})) {
    if (['active', 'name', 'head', 'wc'].includes(k)) continue;
    if (![...layerOf.keys()].some((t) => t.toLowerCase() === k)) fail(`content/commands.json: filterLabels.projects."${k}" is neither a built-in filter nor a known tag`);
  }
  for (const c of commands.commands) for (const v of [...(c.variants || []), ...(c.examples || [])]) {
    if (!sources.includes(v.source)) fail(`content/commands.json: command "${c.name}" uses unknown source "${v.source}"`);
    for (const k of v.chain) if (!commands.filterLabels[v.source]?.[k]) fail(`content/commands.json: command "${c.name}" chains "${k}" which is not a filter of "${v.source}"`);
  }
  for (const s of ui.stats) if (!sources.includes(s.source)) fail(`content/ui.json: stats uses unknown source "${s.source}"`);
}

for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  console.error(`content validation failed (${errors.length} error${errors.length > 1 ? 's' : ''}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`content ok: ${names.length} files validated against schemas, cross-file checks passed`);
