// Man-page text for the curl and SSH interfaces. Pages are lists of
// { t, kind } lines so a renderer can colour them:
//   h = section heading, d = dim (header, footer), '' = body.
// Layout follows the project branch of design/Terminal.dc.html.
import { INDENT, WIDTH, threePart, wrap } from './wrap.mjs';

// What the "$ man 7 <slug>" button copies.
export const manCommand = (slug) => `man 7 ${slug}`;

export const toText = (lines) => lines.map((l) => l.t).join('\n');

export function projectManPage(model, project, width = WIDTH) {
  const { man, domain } = model.profile;
  const page = `${project.slug.toUpperCase()}(7)`;
  const L = [];
  const heading = (t) => L.push({ t, kind: 'h' });
  const body = (t) => L.push({ t, kind: '' });
  const dim = (t) => L.push({ t, kind: 'd' });
  const gap = () => L.push({ t: '', kind: '' });
  const para = (t) => wrap(t, INDENT, width).forEach(body);

  dim(threePart(page, man.projectSubtitle, page, width)); gap();
  heading('NAME'); para(`${project.slug} - ${project.summary}`); gap();
  heading('STATUS'); body(`${INDENT}${project.label}  ·  ${project.period}`); gap();
  heading('ROLE'); para(project.role); gap();
  heading('WHAT I BUILT');
  for (const b of project.built) wrap(b, INDENT + '  ', width).forEach((ln, i) => body(i ? ln : `${INDENT}• ${ln.trim()}`));
  gap();
  heading('DECISIONS');
  for (const d of project.decisions) wrap(d.value, INDENT + ' '.repeat(10), width).forEach((ln, i) => body(i ? ln : `${INDENT}${d.key.padEnd(10)}${ln.trim()}`));
  gap();
  heading('STACK'); para(project.tags.join(' · ')); gap();
  heading('LINKS'); for (const l of project.links) body(`${INDENT}${l.label.padEnd(6)}${l.value}`);
  gap();
  dim(threePart(domain, man.date, page, width));
  return L;
}
