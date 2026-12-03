// Which answer a request gets: the curl text, the JSON, the teapot, a redirect, or "let the static site
// handle it". Pure (no Node, no Workers APIs): the Worker wraps it in a Response and adds the headers.
//
//   curl / wget User-Agent  -> the plain-text manual
//   Accept: application/json (and not text/html) -> JSON
//   /coffee -> 418 for everyone
//   anyone else (browsers)  -> the page; the text routes redirect to the matching section;
//                              on plain HTTP they are redirected to HTTPS first
//   only GET and HEAD
import { contactJson, contactPage, indexJson, manPage, methodNotAllowedText, notFoundText, projectJson, projectPage, projectsJson, projectsPage, stackJson, stackPage, toText } from './index.mjs';
import { teapotJson, teapotText, TEAPOT_REASON, TEAPOT_STATUS } from './easter.mjs';
import { VARY } from './headers.mjs';

/** User-Agents served the text manual. The same pattern the routing table in docs/deploy.md describes. */
export const CLI_AGENT = /^(curl|wget)\//i;
export const REASONS = { 200: 'OK', 301: 'Moved Permanently', 302: 'Found', 400: 'Bad Request', 404: 'Not Found', 405: 'Method Not Allowed', 418: TEAPOT_REASON };

// Browsers that land on a text route are sent to the matching part of the page.
const PAGE_ANCHOR = { '/projects': '/#projects', '/stack': '/#synopsis', '/contact': '/#see-also' };

/**
 * The paths the Worker must run for (wrangler.jsonc assets.run_worker_first): the ones whose answer depends on
 * User-Agent or Accept, or that the Worker owns. Everything else (hashed assets, fonts, images) is served by
 * the platform without invoking the Worker.
 */
export const WORKER_PATHS = ['/', '/projects', '/projects/*', '/stack', '/contact', '/coffee'];

/** The address people can write to, from content/contact.json; there is no X-Hire-Me value without it. */
export function hireAddress(model) {
  const mail = model.contact.find((c) => c.k === 'mail');
  if (!mail?.v) throw new Error('content/contact.json has no "mail" entry, so there is no X-Hire-Me value');
  return mail.v;
}

/** Which representation the client asked for. JSON only when Accept names it and does not also ask for HTML. */
export function negotiate(accept = '') {
  const types = String(accept ?? '').split(',').map((part) => {
    const [type, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return { type: type.trim(), q: q ? Number(q.slice(2)) : 1 };
  }).filter((t) => t.type && t.q > 0);
  const has = (t) => types.some((x) => x.type === t);
  return { json: has('application/json') && !has('text/html'), html: has('text/html') };
}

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

/**
 * @param {object} model   buildModel(content)
 * @param {{method:string, url:string, userAgent?:string, accept?:string}} req   url is the full URL (scheme included)
 * @returns {{asset:true} | {status:number, headers:Record<string,string>, body:string, secure:boolean}}
 */
export function respond(model, { method, url, userAgent = '', accept = '' }) {
  const secure = url.startsWith('https:');
  const want = negotiate(accept);
  const cli = CLI_AGENT.test(userAgent);
  const answer = (status, body, type, headers = {}) => ({ status, secure, body: body.endsWith('\n') ? body : `${body}\n`, headers: { 'content-type': type, vary: VARY, ...headers } });
  const text = (status, body, headers) => answer(status, body, 'text/plain; charset=utf-8', headers);
  const json = (status, value, headers) => answer(status, JSON.stringify(value), 'application/json; charset=utf-8', headers);
  const fail = (status, message, headers) => (want.json ? json(status, { status, error: REASONS[status] }, headers) : text(status, message, headers));

  if (method !== 'GET' && method !== 'HEAD') return fail(405, methodNotAllowedText(model), { allow: 'GET, HEAD' });

  let parsed;
  let pathname;
  try {
    parsed = new URL(url);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return fail(400, '400 Bad Request');
  }
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
  const r = route(pathname);

  // A browser on plain HTTP goes to HTTPS (curl, wget and JSON clients are answered where they are:
  // `curl const-nishant.in` has no scheme, so it starts on http://).
  if (!secure && !cli && !want.json) {
    parsed.protocol = 'https:';
    return text(301, `moved to ${parsed.href}`, { location: parsed.href });
  }

  if (r?.name === 'teapot') return want.json ? json(TEAPOT_STATUS, teapotJson()) : text(TEAPOT_STATUS, teapotText());
  if (!r || (r.name === 'project' && !model.projectBySlug[r.slug])) return fail(404, notFoundText(model, pathname));

  if (!cli && !want.json) {
    if (r.name === 'index') return { asset: true, secure };
    const anchor = PAGE_ANCHOR[pathname] ?? '/#projects';
    return text(302, `see ${anchor}`, { location: anchor });
  }
  const anchor = PAGE_ANCHOR[pathname] ?? (r.name === 'project' ? '/#projects' : null);
  if (want.html && anchor) return text(302, `see ${anchor}`, { location: anchor });

  if (want.json) {
    return json(200, {
      index: () => indexJson(model),
      projects: () => projectsJson(model),
      stack: () => stackJson(model),
      contact: () => contactJson(model),
      project: () => projectJson(model.projectBySlug[r.slug]),
    }[r.name]());
  }
  return text(200, toText({
    index: () => manPage(model),
    projects: () => projectsPage(model),
    stack: () => stackPage(model),
    contact: () => contactPage(model),
    project: () => projectPage(model, model.projectBySlug[r.slug]),
  }[r.name]()));
}
