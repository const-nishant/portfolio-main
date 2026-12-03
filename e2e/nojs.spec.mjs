import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Expected text comes from the content files, not from the page code.
const root = path.resolve(import.meta.dirname, '..');
const projects = fs.readdirSync(path.join(root, 'content/projects')).map((f) => JSON.parse(fs.readFileSync(path.join(root, 'content/projects', f), 'utf8')));
const profile = JSON.parse(fs.readFileSync(path.join(root, 'content/profile.json'), 'utf8'));
const experience = JSON.parse(fs.readFileSync(path.join(root, 'content/experience.json'), 'utf8'));
const contact = JSON.parse(fs.readFileSync(path.join(root, 'content/contact.json'), 'utf8'));

test.use({ javaScriptEnabled: false });

test('without JavaScript every project, the timeline, the contacts and all descriptions are readable', async ({ page }) => {
  await page.goto('/');
  const text = await page.locator('body').innerText();
  for (const p of projects) {
    expect(text, p.slug).toContain(p.name);
    for (const b of p.built) expect(text, `${p.slug}: ${b}`).toContain(b);
    for (const d of p.decisions) expect(text).toContain(d.value);
  }
  for (const e of experience) expect(text).toContain(e.where);
  for (const c of contact) expect(text).toContain(c.v);
  for (const v of Object.values(profile.about)) for (const para of v.paragraphs) expect(text).toContain(para.text);
  for (const f of Object.values(profile.nameFlags)) if (f.output) expect(text).toContain(f.output);
});

test('without JavaScript, controls that need it are hidden and nothing is announced twice', async ({ page }) => {
  await page.goto('/');
  const visibleNeedsJs = await page.locator('[data-needs-js]').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).length);
  expect(visibleNeedsJs).toBe(0);
  await expect(page.locator('[role=tablist]:visible')).toHaveCount(0);
});

test('without JavaScript, the section links still jump', async ({ page }) => {
  await page.goto('/');
  await page.locator('.toc a', { hasText: 'FILES' }).click();
  expect(page.url()).toContain('#files');
});
