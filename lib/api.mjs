// The JSON the curl interface returns with `Accept: application/json`. Derived from the model, never typed.
// A project is the same record the FILES editor shows (its tags are called "stack" there).
export function projectJson(p) {
  return { id: p.id, slug: p.slug, name: p.name, summary: p.summary, stack: p.tags, status: p.status, label: p.label, period: p.period, role: p.role, built: p.built, decisions: p.decisions, links: p.links };
}

export const projectsJson = (model) => model.projects.map(projectJson);

export const stackJson = (model) => model.stack.map((x) => ({ tech: x.t, layer: x.layer, count: x.n, usedBy: x.by }));

export const contactJson = (model) => model.contact.map((c) => ({ transport: c.k, value: c.v }));

export function indexJson(model) {
  const p = model.profile;
  return {
    name: p.name,
    handle: p.handle,
    title: p.title,
    location: p.location,
    timezone: p.timezone,
    domain: p.domain,
    description: p.terminalDescription,
    projects: projectsJson(model),
    experience: model.condensedExperience,
    stack: stackJson(model),
    contact: contactJson(model),
  };
}
