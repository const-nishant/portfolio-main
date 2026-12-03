// The curl / JSON interface: plain `node:http`, no dependencies. Caddy (Phase 5) sends curl, wget and
// `Accept: application/json` requests here; everything else is served as static files.
// Routes: /  /projects  /projects/<slug>  /stack  /contact   (GET and HEAD only)
import http from 'node:http';
import { contactJson, contactPage, indexJson, manPage, methodNotAllowedText, notFoundText, projectJson, projectPage, projectsJson, projectsPage, stackJson, stackPage, toText, unknownProjectText } from '../lib/index.mjs';
import { teapotJson, teapotText, TEAPOT_REASON, TEAPOT_STATUS } from './easter.mjs';

// Browsers that land on a text route are sent to the matching part of the page.
const PAGE_ANCHOR = { '/projects': '/#projects', '/stack': '/#synopsis', '/contact': '/#see-also' };

/** The address people can write to, from content/contact.json; the server refuses to start without it. */
export function hireAddress(model) {
  const mail = model.contact.find((c) => c.k === 'mail');
  if (!mail?.v) throw new Error('content/contact.json has no "mail" entry, so there is no X-Hire-Me value');
  return mail.v;
}

/** Which representation the client asked for. JSON only when Accept names it and does not also ask for HTML. */
export function negotiate(accept = '') {
  const types = String(accept).split(',').map((part) => {
    const [type, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return { type: type.trim(), q: q ? Number(q.slice(2)) : 1 };
  }).filter((t) => t.type && t.q > 0);
  const has = (t) => types.some((x) => x.type === t);
  return { json: has('application/json') && !has('text/html'), html: has('text/html') };
}

export function createHandler(model) {
  const hire = hireAddress(model);

  function route(pathname) {
    if (pathname === '/') return { name: 'index' };
    if (pathname === '/projects') return { name: 'projects' };
    if (pathname === '/stack') return { name: 'stack' };
    if (pathname === '/contact') return { name: 'contact' };
    const m = /^\/projects\/([^/]+)$/.exec(pathname);
    if (m) return { name: 'project', slug: m[1] };
    if (pathname === '/coffee') return { name: 'teapot' };
    return null;
  }

  return function handler(req, res) {
    const send = (status, body, type, extra = {}, reason) => {
      const buf = Buffer.from(body, 'utf8');
      res.writeHead(status, reason ?? http.STATUS_CODES[status], {
        'content-type': type,
        'content-length': buf.length,
        vary: 'User-Agent, Accept',
        'x-content-type-options': 'nosniff',
        'X-Hire-Me': hire,
        ...extra,
      });
      res.end(req.method === 'HEAD' ? undefined : buf);
    };
    const text = (status, body, extra, reason) => send(status, body.endsWith('\n') ? body : `${body}\n`, 'text/plain; charset=utf-8', extra, reason);
    const json = (status, value, extra, reason) => send(status, `${JSON.stringify(value)}\n`, 'application/json; charset=utf-8', extra, reason);
    const want = negotiate(req.headers.accept);
    const fail = (status, message, extra) => (want.json ? json(status, { status, error: http.STATUS_CODES[status] }, extra) : text(status, message, extra));

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return fail(405, methodNotAllowedText(model, req.method), { allow: 'GET, HEAD' });
    }
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return fail(400, '400 Bad Request');
    }
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
    const r = route(pathname);

    if (r?.name === 'teapot') {
      // The same answer for everyone, browsers included: no redirect.
      return want.json ? json(TEAPOT_STATUS, teapotJson(), {}, TEAPOT_REASON) : text(TEAPOT_STATUS, teapotText(), {}, TEAPOT_REASON);
    }
    if (!r) return fail(404, notFoundText(model, pathname));

    if (r.name === 'project' && !model.projectBySlug[r.slug]) return fail(404, unknownProjectText(model, r.slug));

    const anchor = PAGE_ANCHOR[pathname] ?? (r.name === 'project' ? '/#projects' : null);
    if (want.html && anchor) return text(302, `see ${anchor}`, { location: anchor });

    if (want.json) {
      const value = {
        index: () => indexJson(model),
        projects: () => projectsJson(model),
        stack: () => stackJson(model),
        contact: () => contactJson(model),
        project: () => projectJson(model.projectBySlug[r.slug]),
      }[r.name]();
      return json(200, value);
    }
    const page = {
      index: () => manPage(model),
      projects: () => projectsPage(model),
      stack: () => stackPage(model),
      contact: () => contactPage(model),
      project: () => projectPage(model, model.projectBySlug[r.slug]),
    }[r.name]();
    return text(200, toText(page));
  };
}

export function createServer(model) {
  return http.createServer(createHandler(model));
}
