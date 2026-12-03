// The plain-text pages for curl (78 columns), after design/Terminal.dc.html. Pure: every word comes
// from the model. Pages are lists of { t, kind } like projectManPage (h = heading, d = dim, '' = body).
import { INDENT, WIDTH, threePart, wrap } from './wrap.mjs';
import { projectManPage } from './man.mjs';

export { projectManPage as projectPage };

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

// A prefix followed by text that wraps under itself: "3  Redis   ███  Offbeat, PersonalAPI, ..."
function hanging(prefix, text, width = WIDTH) {
  const pad = ' '.repeat(prefix.length);
  return wrap(text, pad, width).map((line, i) => (i ? line : prefix + line.slice(pad.length)));
}

export function manPage(model, width = WIDTH) {
  const { man, domain } = model.profile;
  const L = [];
  const heading = (t) => L.push({ t, kind: 'h' });
  const body = (t) => L.push({ t, kind: '' });
  const dim = (t) => L.push({ t, kind: 'd' });
  const gap = () => L.push({ t: '', kind: '' });
  const para = (t) => wrap(t, INDENT, width).forEach(body);
  const readOne = fill(model.ui.terminal.readOne, { path: model.commands.terminalCommands.find((c) => c.key === 'project').path });
  const contactOf = (label) => model.contact.find((c) => c.k === label.replace(/\(\d\)$/, ''));

  dim(threePart(man.title, man.subtitle, man.title, width)); gap();
  heading('NAME'); para(model.profile.manName); gap();
  heading('SYNOPSIS'); for (const l of model.commands.manSynopsis) body(INDENT + l); gap();
  heading('DESCRIPTION'); para(model.profile.terminalDescription); gap();
  heading('PROJECTS');
  for (const p of model.projects) body(`${INDENT}${p.id}  ${p.name.padEnd(17)}${p.label}`);
  body(INDENT + readOne); gap();
  heading('EXPERIENCE');
  for (const e of model.condensedExperience) hanging(INDENT + e.date.padEnd(9), e.where, width).forEach(body);
  gap();
  heading('SEE ALSO');
  for (const s of model.links.seeAlso) body(`${INDENT}${s.label.padEnd(13)}${contactOf(s.label)?.v ?? s.copy}`);
  gap();
  dim(threePart(domain, man.date, man.title, width));
  return L;
}

export function projectsPage(model) {
  const L = [{ t: 'ID'.padEnd(8) + 'NAME'.padEnd(17) + 'STATUS'.padEnd(26) + 'STACK', kind: 'd' }];
  for (const p of model.projects) L.push({ t: `${p.id}  ${p.name.padEnd(17)}${p.label.padEnd(26)}${p.tags.slice(0, 2).join(', ')}`, kind: '' });
  L.push({ t: '', kind: '' }, { t: fill(model.ui.terminal.projectsFoot, { n: model.projects.length }), kind: 'd' });
  return L;
}

export function stackPage(model, width = WIDTH) {
  const widest = Math.max(...model.stack.map((x) => x.n));
  const bar = widest * 3 + 1;
  const L = [{ t: 'N  ' + 'TECH'.padEnd(12) + ' '.repeat(bar) + 'USED IN', kind: 'd' }];
  for (const x of model.stack) {
    const prefix = `${x.n}  ${x.t.padEnd(11)} ${'█'.repeat(x.n * 3).padEnd(bar)}`;
    for (const t of hanging(prefix, x.by.join(', '), width)) L.push({ t, kind: '' });
  }
  L.push({ t: '', kind: '' }, { t: fill(model.ui.terminal.stackFoot, { n: model.stack.length }), kind: 'd' });
  return L;
}

export function contactPage(model) {
  const L = model.contact.map((c) => ({ t: c.k.padEnd(10) + c.v, kind: '' }));
  L.push({ t: '', kind: '' }, { t: fill(model.ui.terminal.contactFoot, { n: model.contact.length }), kind: 'd' });
  return L;
}

// The first line is "nishant: no manual entry for <path>": a path too long for 78 columns is cut with "...".
export function notFoundText(model, path, width = WIDTH) {
  const template = model.ui.terminal.notFound;
  const room = width - fill(template.split('\n')[0], { path: '' }).length;
  const shown = path.length > room ? `${path.slice(0, Math.max(0, room - 3))}...` : path;
  return fill(template, { path: shown, domain: model.profile.domain });
}
export const methodNotAllowedText = (model) => model.ui.terminal.methodNotAllowed;
