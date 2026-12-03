// SYNOPSIS: the pipe builder and its stdout panel (source radios, filter chips, chain chips,
// undo / clear / copy, wc, empty result, and the rows that jump to other sections).
import { test, expect } from '@playwright/test';
import { open } from './helpers.mjs';
import { projects, experience, contact, ui, usesTag } from './content.mjs';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
});

const pipeText = (page) => page.locator('#stdout .out-head b:visible').textContent();
const counts = (page) => page.locator('#stdout .out-head:visible > span').nth(1).textContent();
const chips = (page) => page.locator('#builder-top .chip').allTextContents();
const filter = (page, label) => page.locator('#builder-ctl .filter', { hasText: label });

test('starts as "nishant | projects" with every project in stdout, exit 0', async ({ page }) => {
  expect(await chips(page)).toEqual(['nishant', 'projects']);
  expect(await pipeText(page)).toBe('nishant projects');
  expect(await counts(page)).toBe(`${projects.length} rows · exit 0`);
  await expect(page.locator('#stdout .m-prow .nm')).toHaveText(projects.map((p) => p.name));
});

test('source radios: each source shows its own rows and clears the chain', async ({ page }) => {
  const expected = { projects: projects.length, experience: experience.length, stack: new Set(projects.flatMap((p) => p.tags)).size, contact: contact.length };
  await filter(page, 'grep redis').click();
  for (const [source, n] of Object.entries(expected)) {
    await page.getByRole('radio', { name: source, exact: true }).click();
    expect(await chips(page)).toEqual(['nishant', source]);
    expect(await pipeText(page)).toBe(`nishant ${source}`);
    expect(await counts(page)).toBe(`${n} rows · exit 0`);
    await expect(page.locator('#builder-top .xchip')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: source, exact: true })).toHaveAttribute('aria-checked', 'true');
  }
});

test('experience, stack and contact rows show the data', async ({ page }) => {
  await page.getByRole('radio', { name: 'experience', exact: true }).click();
  await expect(page.locator('#stdout .m-erow .d')).toHaveText(experience.map((e) => e.date));
  await page.getByRole('radio', { name: 'stack', exact: true }).click();
  const first = await page.locator('#stdout .m-srow').first().innerText();
  expect(first).toContain('grep in projects');
  await page.getByRole('radio', { name: 'contact', exact: true }).click();
  await expect(page.locator('#stdout .m-crow .k')).toHaveText(contact.map((c) => c.k));
  await expect(page.locator('#stdout .m-crow .copy-out')).toHaveCount(contact.length);
});

test('a filter chip toggles: chain chip appears, rows narrow, tags are highlighted', async ({ page }) => {
  const redis = usesTag('redis');
  const chip = filter(page, 'grep redis');
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toHaveText(/^✓ grep redis$/);
  expect(await pipeText(page)).toBe('nishant projects | grep redis');
  expect(await counts(page)).toBe(`${redis.length} rows · exit 0`);
  await expect(page.locator('#stdout .m-prow .nm')).toHaveText(redis.map((p) => p.name));
  await expect(page.locator('#builder-top .xchip')).toHaveCount(1);
  await expect(page.locator('#builder-top .xchip')).toHaveAttribute('aria-label', 'remove grep redis');
  const hits = await page.locator('#stdout .tag.hit').allTextContents();
  expect(hits.length).toBe(redis.length);
  expect(new Set(hits)).toEqual(new Set(['Redis']));
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#builder-top .xchip')).toHaveCount(0);
  expect(await counts(page)).toBe(`${projects.length} rows · exit 0`);
});

test('chaining: filters apply in order and wc always stays last', async ({ page }) => {
  await filter(page, 'wc -l').click();
  await filter(page, 'grep redis').click();
  expect(await pipeText(page)).toBe('nishant projects | grep redis | wc -l');
  await expect(page.locator('#stdout .wc-n')).toHaveText(String(usesTag('redis').length));
  await expect(page.locator('#stdout .wc-note')).toHaveText(ui.pipe.wcNote);
  expect(await counts(page)).toBe(`${usesTag('redis').length} rows · exit 0`);
  await filter(page, 'wc -l').click();
  expect(await pipeText(page)).toBe('nishant projects | grep redis');
});

test('an empty result prints the note and exits 1', async ({ page }) => {
  await filter(page, 'grep fastapi').click();
  await filter(page, 'grep status=active').click();
  const want = projects.filter((p) => p.tags.some((t) => t.toLowerCase() === 'fastapi') && p.status === 'active');
  expect(want.length).toBe(0); // the scenario this test relies on
  await expect(page.locator('#stdout .empty')).toHaveText(ui.pipe.empty);
  expect(await counts(page)).toBe('0 rows · exit 1');
  await expect(page.locator('#stdout .out-head span span')).toHaveCSS('color', 'rgb(255, 107, 107)');
});

test('clicking a chain chip removes just that filter; undo drops the last; clear drops all', async ({ page }) => {
  await filter(page, 'grep redis').click();
  await filter(page, 'grep status=active').click();
  await filter(page, 'sort --by name').click();
  expect(await pipeText(page)).toBe('nishant projects | grep redis | grep status=active | sort --by name');
  await page.getByRole('button', { name: 'remove grep redis' }).click();
  expect(await pipeText(page)).toBe('nishant projects | grep status=active | sort --by name');
  await page.getByRole('button', { name: '⌫ undo' }).click();
  expect(await pipeText(page)).toBe('nishant projects | grep status=active');
  await page.locator('#builder-ctl').getByRole('button', { name: 'clear' }).click();
  expect(await pipeText(page)).toBe('nishant projects');
  await page.getByRole('button', { name: '⌫ undo' }).click(); // nothing to undo: stays valid
  expect(await pipeText(page)).toBe('nishant projects');
});

test('sort --by name and head -n 2 follow the engine', async ({ page }) => {
  await filter(page, 'sort --by name').click();
  const sorted = projects.map((p) => p.name).sort((a, b) => a.localeCompare(b, 'en'));
  await expect(page.locator('#stdout .m-prow .nm')).toHaveText(sorted);
  await filter(page, 'head -n 2').click();
  await expect(page.locator('#stdout .m-prow .nm')).toHaveText(sorted.slice(0, 2));
});

test('copy pipe puts the pipe text on the clipboard; the label says so until the pipe changes', async ({ page }) => {
  await filter(page, 'grep redis').click();
  const button = page.getByRole('button', { name: /copy pipe|copied/ });
  await button.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('nishant projects | grep redis');
  await expect(button).toHaveText('copied ✓');
  await filter(page, 'wc -l').click(); // the pipe changed, so "copied ✓" no longer describes it
  await expect(page.locator('#builder-ctl [data-act="copy-pipe"]')).toHaveText('copy pipe');
});

test('a project row opens that project in PROJECTS and moves focus to the section', async ({ page }) => {
  const target = projects[3];
  await page.locator('#stdout .m-prow', { hasText: target.name }).click();
  await expect(page.locator(`#project-${target.slug}`)).toBeVisible();
  await expect(page.locator(`#ptab-${target.slug}`)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#projects h2')).toBeFocused();
  const top = await page.evaluate(() => document.getElementById('projects').getBoundingClientRect().top);
  expect(Math.abs(top - 72)).toBeLessThan(80);
});

test('a stack row switches to projects with that tag as the filter', async ({ page }) => {
  await page.getByRole('radio', { name: 'stack', exact: true }).click();
  const row = page.locator('#stdout .m-srow', { has: page.locator('.t', { hasText: /^Redis$/ }) });
  await row.click();
  expect(await pipeText(page)).toBe('nishant projects | grep redis');
  await expect(page.locator('#stdout .m-prow .nm')).toHaveText(usesTag('redis').map((p) => p.name));
});

test('contact rows copy their value', async ({ page }) => {
  await page.getByRole('radio', { name: 'contact', exact: true }).click();
  const row = page.locator('#stdout .m-crow').filter({ hasText: 'mail' }).first();
  await row.locator('.copy-out').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(contact.find((c) => c.k === 'mail').v);
  await expect(row.locator('.copy-out')).toHaveText('copied ✓');
});

test('stat cards load "<source> | wc -l" and scroll to SYNOPSIS', async ({ page }) => {
  for (const s of ui.stats) {
    await page.locator(`.stat[data-source="${s.source}"]`).click();
    expect(await pipeText(page)).toBe(s.pipe);
    await expect(page.locator('#stdout .wc-n')).toHaveText(String({ projects: projects.length, stack: new Set(projects.flatMap((p) => p.tags)).size, experience: experience.length, contact: contact.length }[s.source]));
    await expect(page.locator('#synopsis h2')).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
  }
});

test('source radios: arrow keys, Home and End move focus and select; one tab stop', async ({ page }) => {
  const sources = ['projects', 'experience', 'stack', 'contact'];
  const radio = (s) => page.getByRole('radio', { name: s, exact: true });
  await expect(page.locator('#builder-ctl [role="radio"][tabindex="0"]')).toHaveCount(1);
  await radio('projects').focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio('experience')).toBeFocused();
  await expect(radio('experience')).toHaveAttribute('aria-checked', 'true');
  expect(await pipeText(page)).toBe('nishant experience');
  await page.keyboard.press('ArrowDown');
  await expect(radio('stack')).toBeFocused();
  await page.keyboard.press('End');
  await expect(radio('contact')).toBeFocused();
  await page.keyboard.press('ArrowRight'); // wraps
  await expect(radio('projects')).toBeFocused();
  await page.keyboard.press('ArrowLeft'); // wraps back
  await expect(radio('contact')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(radio('projects')).toBeFocused();
  await expect(page.locator('#builder-ctl [role="radio"][tabindex="0"]')).toHaveCount(1);
  expect(sources.length).toBe(4);
});

test('keyboard only: Tab to a filter chip and press Enter and Space; focus stays on it after the redraw', async ({ page }) => {
  const chip = filter(page, 'grep nestjs');
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toBeFocused();
  await page.keyboard.press('Space');
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(chip).toBeFocused();
});

test('removing the focused chain chip moves focus to its filter chip (focus is never dropped)', async ({ page }) => {
  await filter(page, 'grep redis').click();
  await page.locator('#builder-top .xchip').focus();
  await page.keyboard.press('Enter');
  await expect(filter(page, 'grep redis')).toBeFocused();
});

test('the result is announced in the polite live region', async ({ page }) => {
  await filter(page, 'grep redis').click();
  await expect(page.locator('#live')).toContainText(`nishant projects | grep redis: ${usesTag('redis').length} rows, exit 0`);
});
