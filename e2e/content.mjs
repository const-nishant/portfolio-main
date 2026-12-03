// Content read straight from disk for expected values (independent of lib/ and the page).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

export const projects = fs.readdirSync(path.join(root, 'content/projects')).map((f) => read(`content/projects/${f}`)).sort((a, b) => (a.id < b.id ? -1 : 1));
export const experience = read('content/experience.json');
export const contact = read('content/contact.json');
export const ui = read('content/ui.json');
export const profile = read('content/profile.json');
export const commands = read('content/commands.json');
export const links = read('content/links.json');
export const shell = read('content/shell.json');
export const stack = read('content/stack.json');

export const usesTag = (tag) => projects.filter((p) => p.tags.some((t) => t.toLowerCase() === tag));
