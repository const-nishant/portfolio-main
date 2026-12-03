// The pipe engine behind "nishant <source> | filter | ...". Ported from the
// script in design/Main.dc.html. Pure: no fs, no DOM, so it runs in the
// browser (pipe builder), at build time, in the curl server and over SSH.
//
// A "model" is what buildModel() in model.mjs returns. Filter *labels* come
// from content/commands.json (filterLabels); filter *behaviour* lives here.

const PROJECT_BUILT_INS = ['active', 'name', 'head', 'wc'];

// Fixed column widths of one stdout row, taken from the design.
const formatters = {
  projects: (p) => `${p.id}  ${p.name.padEnd(17)}${p.status}`,
  experience: (e) => `${e.date.padEnd(9)}${e.what.padEnd(21)}${e.where}`,
  stack: (x) => `${String(x.n).padStart(3)}  ${x.t.padEnd(12)}${x.layer}`,
  contact: (x) => `${x.k.padEnd(10)}${x.v}`,
};

const byName = (a, b) => a.name.localeCompare(b.name, 'en');

// Row limit of a "head -n N" filter. N is read from the label in content, so
// the number lives in one place.
export function headLimit(label) {
  const m = / -n (\d+)$/.exec(label);
  if (!m) throw new Error(`head filter label "${label}" must end in "-n <number>"`);
  return Number(m[1]);
}

// source -> filter key -> (rows, ctx) => rows. ctx = { label, model }.
const behaviour = {
  projects: {
    active: (rows) => rows.filter((p) => p.status === 'active'),
    name: (rows) => rows.slice().sort(byName),
    head: (rows, { label }) => rows.slice(0, headLimit(label)),
    wc: (rows) => rows,
  },
  experience: {
    edu: (rows) => rows.filter((e) => e.what.startsWith('Education')),
    hack: (rows) => rows.filter((e) => e.what.startsWith('Hackathon')),
    intern: (rows) => rows.filter((e) => e.what.startsWith('Internship')),
    rev: (rows) => rows.slice().reverse(),
    head: (rows, { label }) => rows.slice(0, headLimit(label)),
    wc: (rows) => rows,
  },
  stack: {
    layer: (rows, { model }) => rows.slice().sort((a, b) => model.layerOrder.indexOf(a.layer) - model.layerOrder.indexOf(b.layer)),
    fw: (rows) => rows.filter((x) => x.layer === 'framework'),
    infra: (rows) => rows.filter((x) => x.layer === 'infra'),
    head: (rows, { label }) => rows.slice(0, headLimit(label)),
    wc: (rows) => rows,
  },
  contact: {
    web: (rows) => rows.filter((x) => x.web),
    ssh: (rows) => rows.filter((x) => x.k === 'ssh'),
    head: (rows, { label }) => rows.slice(0, headLimit(label)),
    wc: (rows) => rows,
  },
};

// Any other key on "projects" is a tag: "grep redis" keeps projects that use Redis.
const tagGrep = (key) => (rows) => rows.filter((p) => p.tags.some((t) => t.toLowerCase() === key));

export const SOURCES = ['projects', 'experience', 'stack', 'contact'];

export function isFilter(model, source, key) {
  return Object.hasOwn(model.filterLabels[source] || {}, key);
}

// Keys of every filter a source has, in content order (shown or not).
export function filterKeys(model, source) {
  return Object.keys(model.filterLabels[source] || {});
}

// The filters offered as chips under the builder (content: shownFilters).
export function shownFilterKeys(model, source) {
  return model.shownFilters[source] || [];
}

function applyFilter(model, source, key, rows) {
  const label = model.filterLabels[source][key];
  const fn = behaviour[source][key] || (source === 'projects' ? tagGrep(key) : null);
  if (!fn) throw new Error(`no behaviour for filter "${key}" on source "${source}"`);
  return fn(rows, { label, model });
}

// "nishant projects | grep redis | wc -l"
export function pipeText(filterLabels, source, chain) {
  return ['nishant ' + source].concat(chain.map((k) => filterLabels[source][k])).join(' | ');
}

// Drops keys that are not filters of this source (the design does the same
// when the source changes under an existing chain).
export function cleanChain(model, source, chain) {
  return chain.filter((k) => isFilter(model, source, k));
}

// Runs the chain over the source rows.
export function run(model, source, chain) {
  return cleanChain(model, source, chain).reduce((rows, k) => applyFilter(model, source, k, rows), model.sources[source]);
}

export function formatRow(source, row) {
  return formatters[source](row);
}

// Everything a renderer needs about one pipe: rows, exit code, plain lines.
// "wc" turns the output into a count; an empty result (without wc) exits 1.
export function evaluate(model, source, chain) {
  const clean = cleanChain(model, source, chain);
  const rows = run(model, source, clean);
  const isWc = clean.includes('wc');
  const exit = !isWc && rows.length === 0 ? 1 : 0;
  const lines = isWc ? [String(rows.length)] : rows.length ? rows.map((r) => formatRow(source, r)) : ['(no lines)'];
  return { source, chain: clean, pipe: pipeText(model.filterLabels, source, clean), rows, count: rows.length, isWc, exit, isEmpty: !isWc && rows.length === 0, lines };
}

// Tags matched by grep filters in the chain: the web page highlights them in
// the project rows.
export function tagHits(model, chain) {
  return cleanChain(model, 'projects', chain).filter((k) => !PROJECT_BUILT_INS.includes(k));
}

// Chip toggling. A filter already in the chain is removed; a new one is
// appended; "wc" always stays last.
export function toggleFilter(chain, key) {
  if (chain.includes(key)) return chain.filter((k) => k !== key);
  const hadWc = chain.includes('wc');
  const next = chain.filter((k) => k !== 'wc');
  next.push(key);
  if (hadWc && key !== 'wc') next.push('wc');
  return next;
}

export const removeAt = (chain, i) => chain.filter((_, j) => j !== i);
export const undo = (chain) => chain.slice(0, -1);
