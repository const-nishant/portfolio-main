// Content read straight from disk for expected values (independent of lib/ and the page).
import fs from 'node:fs';
import path from 'node:path';

import { resolveContent } from '../lib/index.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
// Copy that depends on which interfaces are live, resolved the way the page resolves it.
const interfaces = read('content/interfaces.json');
const resolved = (name, data) => resolveContent({ interfaces, [name]: data })[name];

export const projects = fs.readdirSync(path.join(root, 'content/projects')).map((f) => read(`content/projects/${f}`)).sort((a, b) => (a.id < b.id ? -1 : 1));
export const experience = resolved('experience', read('content/experience.json'));
export const contact = resolved('contact', read('content/contact.json'));
export const ui = resolved('ui', read('content/ui.json'));
export const profile = resolved('profile', read('content/profile.json'));
export const commands = resolved('commands', read('content/commands.json'));
export const links = resolved('links', read('content/links.json'));
export const shell = resolved('shell', read('content/shell.json'));
export const stack = resolved('stack', read('content/stack.json'));

export const usesTag = (tag) => projects.filter((p) => p.tags.some((t) => t.toLowerCase() === tag));
