// "planned" copy is data-driven: content/interfaces.json says which interfaces are live, and every
// string that depends on it resolves in buildModel(). Both states are tested, and the mixed ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, contactPage, liveFlags, liveState, manPage, resolveContent, resolveText, toText } from '../lib/index.mjs';
import { loadContent } from '../lib/content.mjs';
import { root } from './helpers.mjs';

const withFlags = (terminal, ssh) => {
  const content = structuredClone(loadContent(root));
  content.interfaces.terminal.live = terminal;
  content.interfaces.ssh.live = ssh;
  return buildModel(content);
};
const row = (m, k) => m.contact.find((c) => c.k === k);
const seeAlso = (m, label) => m.links.seeAlso.find((l) => l.label === label);

test('committed content: terminal is live (flipped at go-live, 2026-12-03); ssh stays planned (Phase 6 is blocked until there is a VM)', () => {
  const { interfaces } = loadContent(root);
  assert.deepEqual(liveFlags(interfaces), { terminal: true, ssh: false });
});

test('nothing live: the planned wording everywhere', () => {
  const m = withFlags(false, false);
  assert.deepEqual(m.modes.map((x) => [x.key, x.tag]), [['web', ''], ['terminal', ' · planned'], ['ssh', ' · planned']]);
  assert.equal(m.commands.modes.terminal.note, '[planned] Same data, plain-text renderer.');
  assert.equal(m.commands.modes.ssh.note, '[planned] Same data, TUI renderer.');
  assert.equal(m.commands.modes.terminal.command, 'curl const-nishant.in');
  assert.equal(row(m, 'ssh').v, 'ssh const-nishant.in  [planned]');
  assert.equal(seeAlso(m, 'ssh(1)').note, '[planned] This whole portfolio, in your terminal.');
  assert.ok(m.ui.stats.find((s) => s.source === 'contact').label.includes('(ssh is planned)'));
  assert.ok(m.profile.about.default.paragraphs.at(-1).text.endsWith('Terminal and SSH versions that run the same commands are planned.'));
  assert.ok(toText(contactPage(m)).includes('ssh       ssh const-nishant.in  [planned]'));
});

test('terminal live, ssh not: footer says "terminal" with the approved note; ssh keeps its planned wording', () => {
  const m = withFlags(true, false);
  assert.deepEqual(m.modes.map((x) => [x.key, x.live, x.tag]), [['web', true, ''], ['terminal', true, ''], ['ssh', false, ' · planned']]);
  assert.equal(m.commands.modes.terminal.note, 'Same manual, plain text. Works in any terminal.');
  assert.equal(m.commands.modes.terminal.command, 'curl const-nishant.in');
  assert.equal(m.commands.modes.ssh.note, '[planned] Same data, TUI renderer.');
  assert.equal(row(m, 'ssh').v, 'ssh const-nishant.in  [planned]'); // contact keeps it until ssh is live
  assert.equal(seeAlso(m, 'ssh(1)').note, '[planned] This whole portfolio, in your terminal.');
  assert.ok(toText(manPage(m)).includes('ssh(1)       ssh const-nishant.in  [planned]')); // SEE ALSO too
  assert.ok(m.ui.stats.find((s) => s.source === 'contact').label.includes('(ssh is planned)'));
  assert.ok(m.profile.about.default.paragraphs.at(-1).text.includes('A terminal version that runs the same commands is live; an SSH version is planned.'));
});

test('both live: no "planned" anywhere in the resolved content', () => {
  const m = withFlags(true, true);
  assert.deepEqual(m.modes.map((x) => x.tag), ['', '', '']);
  assert.equal(row(m, 'ssh').v, 'ssh const-nishant.in');
  assert.equal(seeAlso(m, 'ssh(1)').note, 'This whole portfolio, in your terminal.');
  assert.equal(m.commands.modes.ssh.note, 'Same data, TUI renderer.');
  const text = JSON.stringify({ profile: m.profile, links: m.links, commands: m.commands, ui: m.ui, contact: m.contact }).toLowerCase();
  assert.ok(!text.includes('planned'), 'a "planned" is left: ' + text.match(/.{40}planned.{20}/)?.[0]);
});

test('ssh live, terminal not (the odd order still resolves)', () => {
  const m = withFlags(false, true);
  assert.equal(row(m, 'ssh').v, 'ssh const-nishant.in');
  assert.equal(m.commands.modes.terminal.note, '[planned] Same data, plain-text renderer.');
  assert.deepEqual(m.modes.map((x) => x.tag), ['', ' · planned', '']);
  assert.ok(m.profile.about.default.paragraphs.at(-1).text.includes('An SSH version that runs the same commands is live; a terminal version is planned.'));
});

test('resolveText and liveState', () => {
  assert.equal(resolveText('plain', { terminal: false, ssh: false }), 'plain');
  assert.equal(resolveText({ ifLive: 'ssh', live: 'L', planned: 'P' }, { terminal: true, ssh: false }), 'P');
  assert.equal(resolveText({ ifLive: 'ssh', live: 'L', planned: 'P' }, { terminal: false, ssh: true }), 'L');
  const by = { byLive: { none: 'n', terminal: 't', ssh: 's', both: 'b' } };
  assert.deepEqual([[false, false], [true, false], [false, true], [true, true]].map(([terminal, ssh]) => resolveText(by, { terminal, ssh })), ['n', 't', 's', 'b']);
  assert.equal(liveState({ terminal: true, ssh: true }), 'both');
});

test('resolveContent leaves no variant object behind and does not touch the input', () => {
  const content = structuredClone(loadContent(root));
  const before = JSON.stringify(content);
  const out = resolveContent(content);
  assert.equal(JSON.stringify(content), before);
  assert.ok(!/"(ifLive|byLive)"/.test(JSON.stringify(out)));
  assert.deepEqual(out.interfaces, content.interfaces);
});
