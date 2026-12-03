// Builds the one model every interface reads. Input is the raw content from
// content.mjs (loadContent) or the same object shipped to the browser.
// Everything derived (stack counts, tech -> projects, condensed timeline,
// stats) is computed here and nowhere else.
import { condensedExperience } from './experience.mjs';
import { liveFlags, resolveContent } from './interfaces.mjs';

const compare = (a, b) => a.localeCompare(b, 'en');

// One row per technology used by at least one project, most used first, then
// by name. `by` lists project names in project order.
export function deriveStack(projects, stack) {
  const layerOf = new Map();
  for (const [layer, techs] of Object.entries(stack.layers)) for (const t of techs) layerOf.set(t, layer);
  const tags = [...new Set(projects.flatMap((p) => p.tags))];
  return tags
    .map((t) => {
      if (!layerOf.has(t)) throw new Error(`tag "${t}" has no layer in content/stack.json`);
      const by = projects.filter((p) => p.tags.includes(t)).map((p) => p.name);
      return { t, layer: layerOf.get(t), n: by.length, by };
    })
    .sort((a, b) => b.n - a.n || compare(a.t, b.t));
}

export function buildModel(rawContent) {
  const content = resolveContent(rawContent);
  const live = liveFlags(content.interfaces);
  const projects = content.projects.slice().sort((a, b) => compare(a.id, b.id));
  const stack = deriveStack(projects, content.stack);
  const sources = { projects, experience: content.experience, stack, contact: content.contact };
  return {
    interfaces: live,
    // The footer's "read this page in" choices: web is always there; the others say "planned" until live.
    modes: Object.keys(content.commands.modes).map((key) => ({ key, live: key === 'web' || live[key], tag: key === 'web' || live[key] ? '' : content.interfaces.plannedTag })),
    profile: content.profile,
    ui: content.ui,
    links: content.links,
    shell: content.shell,
    commands: content.commands,
    filterLabels: content.commands.filterLabels,
    shownFilters: content.commands.shownFilters,
    layerOrder: content.stack.layerOrder,
    projects,
    stack,
    experience: content.experience,
    // Terminal and SSH show this shorter timeline; the web page shows all rows.
    condensedExperience: condensedExperience(content.experience),
    contact: content.contact,
    sources,
    techToProjects: Object.fromEntries(stack.map((x) => [x.t, x.by])),
    projectBySlug: Object.fromEntries(projects.map((p) => [p.slug, p])),
  };
}

// The four stat cards: the number is the length of the full source.
export function stats(model) {
  return model.ui.stats.map((s) => ({ ...s, n: model.sources[s.source].length, chain: ['wc'] }));
}
