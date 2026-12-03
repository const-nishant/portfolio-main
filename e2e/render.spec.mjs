// The rendered page shows what the data layer says, with the spacing the design's
// monospace panels depend on (Astro's HTML compression once collapsed spaces).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { open } from './helpers.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const projects = fs.readdirSync(path.join(root, 'content/projects')).map((f) => read(`content/projects/${f}`)).sort((a, b) => (a.id < b.id ? -1 : 1));
const sp = projects[0];

test('FILES cli pane keeps its column spacing and indentation', async ({ page }) => {
  await open(page);
  const lines = (await page.locator('#files .nvim-pane > div').first().locator('.ln').allTextContents());
  expect(lines[1]).toBe(`${sp.id}  ${sp.name}  ${sp.status}`);
  expect(lines[2]).toBe(`        ${sp.tags.join(' · ')}`);
  expect(lines[3]).toBe(`        ${sp.summary}`);
});

test('FILES file tree and ssh rows keep their marker prefixes', async ({ page }) => {
  await open(page);
  const tree = await page.locator('#files .nvim-tree button').allTextContents();
  expect(tree).toContain(`    ● ${sp.slug}.json`);
  expect(tree).toContain(`      ${projects[1].slug}.json`);
  expect(tree).toContain('  content/projects/');
  const ssh = await page.locator('#files .tty .row').evaluateAll((els) => els.map((e) => e.textContent));
  expect(ssh[0]).toBe(`› ${sp.id}  ${sp.name}`);
  expect(ssh[1]).toBe(`  ${projects[1].id}  ${projects[1].name}`);
});

test('FILES api pane shows the real request and the real path', async ({ page }) => {
  await open(page);
  await expect(page.locator('#files')).toContainText(`curl -H 'Accept: application/json' const-nishant.in/projects/${sp.slug}`);
  await expect(page.locator('#files .nvim-status')).toContainText(`content/projects/${sp.slug}.json`);
  await expect(page.locator('#files')).not.toContainText('data/projects');
});

test('stdout rows: project, experience and stack rows show exactly the data', async ({ page }) => {
  await open(page);
  const rows = await page.locator('#synopsis .m-prow').evaluateAll((els) => els.map((e) => e.children[0].textContent + '|' + e.children[1].textContent + '|' + e.children[3].textContent));
  expect(rows).toEqual(projects.map((p) => `${p.id}|${p.name}|${p.status}`));
  const exp = read('content/experience.json');
  const dates = await page.locator('#synopsis .m-erow .d').evaluateAll((els) => els.map((e) => e.textContent));
  expect(dates).toEqual(exp.map((e) => e.date));
});

test('decisions render as "key value" like the design, without padding', async ({ page }) => {
  await open(page);
  const first = await page.locator('#project-' + sp.slug + ' .dec > div').allInnerTexts();
  expect(first).toEqual(sp.decisions.map((d) => `${d.key} ${d.value}`));
});

test('the ask-the-binary default answer and the stats come from content', async ({ page }) => {
  await open(page);
  const profile = read('content/profile.json');
  await expect(page.locator('[data-flag-out="whoami"] .a')).toHaveText(profile.nameFlags.whoami.output);
  const nums = await page.locator('.stat .n').allTextContents();
  const tags = new Set(projects.flatMap((p) => p.tags));
  expect(nums).toEqual([projects.length, tags.size, read('content/experience.json').length, read('content/contact.json').length].map(String));
});
