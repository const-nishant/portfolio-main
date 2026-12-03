// Build output the deploy needs, generated from the finished build and the content:
//   dist/_headers              Cloudflare static-asset headers (immutable caching, security headers)
//   build-meta/meta.json       {hire, csp}: what the Worker sets on the responses it returns
//   build-meta/content.json    the validated content, which the Worker turns into the model
//   build-meta/csp.txt, x-hire-me.txt   the same two values as plain text (the e2e server and the runbook use them)
// Nothing here is typed by hand: the address comes from content, the script hashes from dist/*.html.
// Run by `npm run build` (postbuild). One source for the Worker and for _headers: lib/headers.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../lib/content.mjs';
import { buildModel } from '../lib/index.mjs';
import { hireAddress } from '../lib/respond.mjs';
import { headersFile } from '../lib/headers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Bodies of the <script> elements that run: inline, not JSON data blocks, not loaded from a src. */
export function inlineScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, body] = m;
    if (/\bsrc\s*=/i.test(attrs)) continue;
    if (/\btype\s*=\s*["']?(application\/(ld\+)?json|importmap|speculationrules)/i.test(attrs)) continue;
    if (body.trim() === '') continue;
    out.push(body);
  }
  return out;
}

export const sha256 = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;

/**
 * The policy for what the page really loads: its own script file plus the inline scripts (by hash), its own
 * stylesheet and fonts. Styles allow 'unsafe-inline' because the page has style="" attributes (the stack meter,
 * the exit colour) and a <noscript><style>; scripts do not. No connections, frames, forms, plugins or <base>.
 */
export function buildCsp(htmlPages) {
  const hashes = [...new Set(htmlPages.flatMap(inlineScripts).map(sha256))];
  return [
    "default-src 'none'",
    `script-src 'self'${hashes.length ? ` ${hashes.join(' ')}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

function htmlFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...htmlFiles(p));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

export function buildMeta(rootDir = root) {
  const dist = path.join(rootDir, 'dist');
  if (!fs.existsSync(dist)) throw new Error('dist/ does not exist: run the build first');
  const pages = htmlFiles(dist).map((f) => fs.readFileSync(f, 'utf8'));
  if (!pages.length) throw new Error('dist/ has no HTML');
  const content = loadContent(rootDir);
  const hire = hireAddress(buildModel(content));
  const csp = buildCsp(pages);
  return { hire, csp, content, headers: headersFile({ hire, csp }) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { hire, csp, content, headers } = buildMeta();
  const out = path.join(root, 'build-meta');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(root, 'dist', '_headers'), headers);
  fs.writeFileSync(path.join(out, 'meta.json'), `${JSON.stringify({ hire, csp }, null, 2)}\n`);
  fs.writeFileSync(path.join(out, 'content.json'), `${JSON.stringify(content)}\n`);
  fs.writeFileSync(path.join(out, 'csp.txt'), `${csp}\n`);
  fs.writeFileSync(path.join(out, 'x-hire-me.txt'), `${hire}\n`);
  console.log(`build-meta ok: X-Hire-Me from content/contact.json, CSP with ${(csp.match(/sha256-/g) || []).length} inline-script hashes, dist/_headers written`);
}
