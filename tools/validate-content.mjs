// Validates content/ against schemas/*.schema.json, then runs the cross-file
// checks a schema cannot express. Exits 1 on any error so that `npm run build`
// (via prebuild) stops before the site is generated.
//   content/<name>.json            <- schemas/<name>.schema.json
//   content/projects/<slug>.json   <- schemas/projects.schema.json (one file each)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { condensedExperience } from '../lib/experience.mjs';
import { projectFiles } from '../lib/content.mjs';
import { pipeText } from '../lib/pipe.mjs';

const BUILT_IN_PROJECT_FILTERS = ['active', 'name', 'head', 'wc'];

export function validateContent(root) {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const errors = [];
  const warnings = [];
  const fail = (msg) => errors.push(msg);

  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const report = (file, validate) => {
    for (const e of validate.errors) fail(`${file}${e.instancePath || ''}: ${e.message}${e.params && e.params.additionalProperty ? ` ("${e.params.additionalProperty}")` : ''}`);
  };
  const names = fs.readdirSync(path.join(root, 'schemas')).filter((f) => f.endsWith('.schema.json')).map((f) => f.replace('.schema.json', ''));
  const data = {};
  for (const name of names) {
    const validate = ajv.compile(read(`schemas/${name}.schema.json`));
    if (name === 'projects') {
      let files;
      try { files = projectFiles(root); } catch (e) { fail(e.message); continue; }
      if (!files.length) fail('content/projects/: no project files (schemas/projects.schema.json exists)');
      for (const f of files) if (!validate(f.data)) report(f.file, validate);
      data.projectFiles = files;
      continue;
    }
    const file = `content/${name}.json`;
    if (!fs.existsSync(path.join(root, file))) { fail(`${file}: missing (schemas/${name}.schema.json exists)`); continue; }
    try { data[name] = read(file); } catch (e) { fail(`${file}: ${e.message}`); continue; }
    if (!validate(data[name])) report(file, validate);
  }
  for (const f of fs.readdirSync(path.join(root, 'content'), { withFileTypes: true })) {
    if (f.isFile() && f.name.endsWith('.json') && !names.includes(f.name.replace('.json', ''))) fail(`content/${f.name}: no schema (add schemas/${f.name.replace('.json', '.schema.json')})`);
    if (f.isFile() && f.name === 'projects.json') fail('content/projects.json: projects are one file each in content/projects/<slug>.json');
    if (f.isDirectory() && f.name !== 'projects') fail(`content/${f.name}/: unexpected directory`);
  }

  if (!errors.length) {
    const { stack, experience, commands, ui } = data;
    const projects = data.projectFiles.map((f) => f.data);

    // filename is the slug; ids and slugs are unique
    for (const f of data.projectFiles) if (path.basename(f.file) !== `${f.data.slug}.json`) fail(`${f.file}: file name must be "${f.data.slug}.json" (the slug)`);
    for (const key of ['id', 'slug']) {
      const seen = new Map();
      for (const f of data.projectFiles) { const v = f.data[key]; if (seen.has(v)) fail(`${f.file}: duplicate ${key} "${v}" (also ${seen.get(v)})`); else seen.set(v, f.file); }
    }

    // every tag needs exactly one layer; there is no default layer
    const layerOf = new Map();
    for (const [layer, techs] of Object.entries(stack.layers)) for (const t of techs) {
      if (layerOf.has(t)) fail(`content/stack.json: tag "${t}" is in both "${layerOf.get(t)}" and "${layer}"`);
      layerOf.set(t, layer);
    }
    const used = new Set();
    for (const f of data.projectFiles) for (const t of f.data.tags) { used.add(t); if (!layerOf.has(t)) fail(`unknown tag "${t}" in ${f.file}: add it to a layer in content/stack.json`); }
    for (const t of layerOf.keys()) if (!used.has(t)) warnings.push(`content/stack.json: tag "${t}" is in layer "${layerOf.get(t)}" but no project uses it`);
    const layerKeys = Object.keys(stack.layers);
    if (JSON.stringify([...layerKeys].sort()) !== JSON.stringify([...stack.layerOrder].sort())) fail(`content/stack.json: layerOrder [${stack.layerOrder}] must list exactly the layers [${layerKeys}]`);

    // every "done" row has an earlier "start" row for the same thing; the derived terminal timeline is not empty
    experience.forEach((e, i) => { if (e.what.endsWith(' · done') && !experience.slice(0, i).some((s) => s.what === e.what.replace(' · done', ' · start') && s.where === e.where)) fail(`content/experience.json[${i}]: "${e.what}" for "${e.where}" has no earlier "· start" row`); });
    if (!condensedExperience(experience).length) fail('content/experience.json: derived terminal timeline is empty');

    // pipe builder: sources, filter keys
    const sources = Object.keys(commands.filterLabels);
    for (const [s, keys] of Object.entries(commands.shownFilters)) for (const k of keys) if (!commands.filterLabels[s]?.[k]) fail(`content/commands.json: shownFilters.${s} lists "${k}" which has no label in filterLabels.${s}`);
    // filters named after a tag must be real tags (a typo would silently match nothing),
    // and every tag must have a filter (otherwise nothing could grep for it)
    const tagKeys = new Set([...layerOf.keys()].map((t) => t.toLowerCase()));
    for (const k of Object.keys(commands.filterLabels.projects || {})) {
      if (BUILT_IN_PROJECT_FILTERS.includes(k)) continue;
      if (!tagKeys.has(k)) fail(`content/commands.json: filterLabels.projects."${k}" is neither a built-in filter nor a known tag`);
    }
    for (const k of tagKeys) if (!(k in (commands.filterLabels.projects || {}))) fail(`content/commands.json: filterLabels.projects has no filter for tag "${k}"`);
    for (const [s, labels] of Object.entries(commands.filterLabels)) for (const [k, label] of Object.entries(labels)) {
      if (k === 'head' && !/ -n \d+$/.test(label)) fail(`content/commands.json: filterLabels.${s}.head "${label}" must end in "-n <number>" (the number is the row limit)`);
    }
    for (const c of commands.commands) for (const v of [...(c.variants || []), ...(c.examples || [])]) {
      if (!sources.includes(v.source)) fail(`content/commands.json: command "${c.name}" uses unknown source "${v.source}"`);
      for (const k of v.chain) if (!commands.filterLabels[v.source]?.[k]) fail(`content/commands.json: command "${c.name}" chains "${k}" which is not a filter of "${v.source}"`);
    }
    for (const s of ui.stats) {
      if (!sources.includes(s.source)) { fail(`content/ui.json: stats uses unknown source "${s.source}"`); continue; }
      const want = pipeText(commands.filterLabels, s.source, ['wc']);
      if (s.pipe !== want) fail(`content/ui.json: stats pipe "${s.pipe}" for source "${s.source}" should be "${want}"`);
    }
  }

  return { errors, warnings, names };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { errors, warnings, names } = validateContent(root);
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (errors.length) {
    console.error(`content validation failed (${errors.length} error${errors.length > 1 ? 's' : ''}):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`content ok: ${names.length} schemas checked (${names.length - 1} files + ${projectFiles(root).length} project files), cross-file checks passed`);
}
