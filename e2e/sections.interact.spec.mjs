// The prepared-variant sections: NAME, DESCRIPTION, PROJECTS, COMMANDS, SEE ALSO, BUGS and the
// footer. Every control is exercised by click and by keyboard; expected text comes from content/.
import { test, expect } from '@playwright/test';
import { open } from './helpers.mjs';
import { projects, profile, commands, links, shell, ui, usesTag } from './content.mjs';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
});
const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
const inView = async (page, id) => {
  const top = await page.evaluate((i) => document.getElementById(i).getBoundingClientRect().top, id);
  expect(Math.abs(top - 72), `#${id} top`).toBeLessThan(90);
};

// ---------- NAME ----------

const flagLabel = (k) => (k === 'whatis' || k === 'whoami' ? k : `--${k}`);

test('NAME flags: each one shows its command line and answer; whoami is the default', async ({ page }) => {
  const flags = Object.entries(profile.nameFlags);
  await expect(page.getByRole('radio', { name: 'whoami', exact: true })).toHaveAttribute('aria-checked', 'true');
  for (const [key, f] of flags) {
    await page.getByRole('radio', { name: flagLabel(key), exact: true }).click();
    const out = page.locator(`[data-flag-out="${key}"]`);
    await expect(out).toBeVisible();
    await expect(out.locator('.cmdline')).toContainText(f.command);
    await expect(out.locator('.a')).toHaveText(f.output ?? profile.studying.short);
    await expect(page.locator('[data-flag-out]:visible')).toHaveCount(1);
  }
});

test('NAME flags: arrow keys, Home and End move and select; one tab stop', async ({ page }) => {
  const keys = Object.keys(profile.nameFlags);
  const radio = (k) => page.getByRole('radio', { name: flagLabel(k), exact: true });
  await radio('whoami').focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio(keys[2])).toBeFocused();
  await expect(radio(keys[2])).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator(`[data-flag-out="${keys[2]}"]`)).toBeVisible();
  await page.keyboard.press('End');
  await expect(radio(keys.at(-1))).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(radio(keys[0])).toBeFocused();
  await expect(page.locator('[role="radiogroup"][aria-labelledby="ask-label"] [role="radio"][tabindex="0"]')).toHaveCount(1);
});

test('CTAs: pipe, files and projects scroll to their section; "sudo hire nishant" runs in the shell', async ({ page }) => {
  await page.getByRole('link', { name: ui.ctas[0].label }).click();
  await inView(page, ui.ctas[0].target);
  await expect(page.locator(`#${ui.ctas[0].target} h2`)).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('link', { name: ui.ctas[1].label }).click();
  await inView(page, ui.ctas[1].target);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('link', { name: ui.ctas[2].label }).click();
  await inView(page, ui.ctas[2].target);
  await page.evaluate(() => window.scrollTo(0, 0));
  const hire = ui.ctas[3];
  expect(hire.target.startsWith('shell:')).toBe(true);
  await page.getByRole('link', { name: hire.label }).click();
  await inView(page, 'bugs');
  const cmd = hire.target.slice(6);
  await expect(page.locator('[data-hist] div').first()).toHaveText(`${shell.prompt} ${cmd}`);
  await expect(page.locator('[data-hist] div').nth(1)).toHaveText(shell.commands[cmd].lines[0].text);
});

test('CONTENTS and header links scroll to the section and focus its heading', async ({ page }) => {
  for (const t of ui.toc) {
    await page.locator('.toc a', { hasText: t.title }).click();
    await inView(page, t.id);
    if (t.id !== 'name') await expect(page.locator(`#${t.id} h2`)).toBeFocused();
  }
  await page.locator('.hdr-home').click();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

// ---------- DESCRIPTION ----------

test('DESCRIPTION: the three variants show their command line and paragraphs', async ({ page }) => {
  for (const [key, v] of Object.entries(profile.about)) {
    await page.getByRole('radio', { name: v.command, exact: true }).click();
    const out = page.locator(`[data-about-out="${key}"]`);
    await expect(out).toBeVisible();
    await expect(out.locator('.cmdline')).toContainText(v.command);
    await expect(out.locator('.desc p')).toHaveText(v.paragraphs.map((p) => p.text));
    await expect(page.locator('[data-about-out]:visible')).toHaveCount(1);
  }
});

test('DESCRIPTION: arrow keys cycle the variants', async ({ page }) => {
  const entries = Object.entries(profile.about);
  const radio = (i) => page.getByRole('radio', { name: entries[i][1].command, exact: true });
  await radio(1).focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio(2)).toBeFocused();
  await expect(page.locator(`[data-about-out="${entries[2][0]}"]`)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(radio(0)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(radio(2)).toBeFocused();
});

// ---------- PROJECTS ----------

test('PROJECTS tabs: each shows its project; one visible panel; one tab stop', async ({ page }) => {
  for (const p of projects) {
    await page.locator(`#ptab-${p.slug}`).click();
    await expect(page.locator(`#project-${p.slug}`)).toBeVisible();
    await expect(page.locator('.proj:visible')).toHaveCount(1);
    await expect(page.locator(`#project-${p.slug} h3`)).toHaveText(p.name);
    await expect(page.locator(`#ptab-${p.slug}`)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.ptabs [role="tab"][tabindex="0"]')).toHaveCount(1);
  }
});

test('PROJECTS tabs: arrow keys, Home and End select and focus; they wrap', async ({ page }) => {
  const tab = (i) => page.locator(`#ptab-${projects[i].slug}`);
  await tab(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab(1)).toBeFocused();
  await expect(page.locator(`#project-${projects[1].slug}`)).toBeVisible();
  await page.keyboard.press('End');
  await expect(tab(projects.length - 1)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab(0)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(projects.length - 1)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tab(0)).toBeFocused();
  await expect(page.locator(`#project-${projects[0].slug}`)).toBeVisible();
});

test('PROJECTS prev / next wrap around', async ({ page }) => {
  const visible = () => page.locator('.proj:visible h3').textContent();
  await page.locator('.proj:visible').getByRole('button', { name: '← prev' }).click();
  expect(await visible()).toBe(projects.at(-1).name);
  await page.locator('.proj:visible').getByRole('button', { name: 'next →' }).click();
  expect(await visible()).toBe(projects[0].name);
  await page.locator('.proj:visible').getByRole('button', { name: 'next →' }).click();
  expect(await visible()).toBe(projects[1].name);
});

test('PROJECTS stack tags load a grep for that tag in SYNOPSIS', async ({ page }) => {
  await page.locator('.proj:visible .tagbtn', { hasText: 'Redis' }).click();
  expect(await page.locator('#stdout .out-head b:visible').textContent()).toBe('nishant projects | grep redis');
  await expect(page.locator('#stdout .m-prow .nm')).toHaveText(usesTag('redis').map((p) => p.name));
  await inView(page, 'synopsis');
});

test('PROJECTS links: URLs open in a new tab with only the URL underlined on hover; non-URL values (private) are plain text; "$ man 7" copies', async ({ page }) => {
  const url = projects.find((q) => /^github\.com\//.test(q.links[0].value));
  await page.locator(`#ptab-${url.slug}`).click();
  const open = page.locator(`#project-${url.slug} a.m-link`).first();
  await expect(open).toHaveAttribute('href', `https://${url.links[0].value}`);
  await expect(open).toHaveAttribute('target', '_blank');
  await expect(open).toHaveAttribute('rel', /noopener/);
  await expect(open.locator('.u')).toHaveCSS('text-decoration-line', 'none');
  await open.hover();
  await expect(open.locator('.u')).toHaveCSS('text-decoration-line', 'underline'); // only the URL text
  await expect(open).toHaveCSS('text-decoration-line', 'none');
  await expect(open.locator('.k')).toHaveCSS('text-decoration-line', 'none');
  await expect(open.locator('.s')).toHaveCSS('text-decoration-line', 'none');
  const p = projects.find((q) => !/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(q.links[0].value));
  await page.locator(`#ptab-${p.slug}`).click();
  const plain = page.locator(`#project-${p.slug} .m-link--plain`).first();
  await expect(plain).toHaveText(`${p.links[0].label} ${p.links[0].value}`); // no copy label, nothing to click
  await expect(page.locator(`#project-${p.slug} button.m-link`)).toHaveCount(0);
  const man = page.locator(`#project-${p.slug} [data-copy-key="pman-${p.slug}"]`);
  await expect(man).toHaveText(`$ man 7 ${p.slug}`);
  await man.click();
  expect(await clip(page)).toBe(`man 7 ${p.slug}`);
  await expect(man).toHaveText('copied ✓');
});

// ---------- COMMANDS ----------

const views = commands.commands;

test('COMMANDS tabs: each command shows its description and first variant; arrow keys move between them', async ({ page }) => {
  for (const c of views) {
    await page.locator(`#ctab-${c.name}`).click();
    await expect(page.locator(`#cmd-${c.name}`)).toBeVisible();
    await expect(page.locator('.cmdpanel:visible')).toHaveCount(1);
    await expect(page.locator(`#cmd-${c.name} .d`)).toHaveText(c.description);
  }
  await page.locator(`#ctab-${views[0].name}`).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(`#ctab-${views[1].name}`)).toBeFocused();
  await expect(page.locator(`#cmd-${views[1].name}`)).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.locator(`#ctab-${views.at(-1).name}`)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(`#ctab-${views[0].name}`)).toBeFocused();
  await expect(page.locator('.m-ctabs [role="tab"][tabindex="0"]')).toHaveCount(1);
});

test('COMMANDS flags change the command line and output; the radio group keeps one tab stop', async ({ page }) => {
  const projectsCmd = views.find((c) => c.name === 'projects');
  const panel = page.locator('#cmd-projects');
  await page.locator('#ctab-projects').click();
  const second = projectsCmd.variants[1];
  await panel.getByRole('radio', { name: second.label, exact: true }).click();
  await expect(panel.locator('.run .dim').first()).toContainText(`nishant projects ${second.label}`);
  await expect(panel.locator('.run > div')).toHaveCount(2 + usesTag('nestjs').length); // command, rows, footer
  await expect(panel.locator('.run > div').last()).toHaveText(`${usesTag('nestjs').length} rows · exit 0`);
  await expect(panel.locator('[role="radiogroup"] [role="radio"][tabindex="0"]')).toHaveCount(1);
});

test('COMMANDS examples run through the same engine and replace the flag selection', async ({ page }) => {
  const panel = page.locator('#cmd-projects');
  await page.locator('#ctab-projects').click();
  const ex = panel.locator('.example', { hasText: 'redis | wc -l' });
  await ex.click();
  await expect(ex).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);
  await expect(panel.locator('.run > div')).toHaveText(['$ nishant projects | grep redis | wc -l', String(usesTag('redis').length), 'exit 0']);
  await expect(panel.locator('[role="radiogroup"] [role="radio"][tabindex="0"]')).toHaveCount(1); // still reachable by Tab
  await panel.getByRole('radio').first().click();
  await expect(ex).toHaveAttribute('aria-pressed', 'false');
});

test('COMMANDS: "load in the pipe builder" loads that pipe and scrolls to SYNOPSIS; copy copies the command', async ({ page }) => {
  const panel = page.locator('#cmd-projects');
  await page.locator('#ctab-projects').click();
  await panel.locator('.example', { hasText: 'grep fastapi' }).click();
  await panel.getByRole('button', { name: 'copy', exact: true }).click();
  expect(await clip(page)).toBe('nishant projects | grep fastapi');
  await panel.getByRole('button', { name: /load in the pipe builder/ }).click();
  expect(await page.locator('#stdout .out-head b:visible').textContent()).toBe('nishant projects | grep fastapi');
  await inView(page, 'synopsis');
});

test('COMMANDS: a flag-style variant loads the pipe it stands for; decisions has no load button', async ({ page }) => {
  const panel = page.locator('#cmd-projects');
  await page.locator('#ctab-projects').click();
  await panel.getByRole('radio', { name: '--status active', exact: true }).click();
  await panel.getByRole('button', { name: /load in the pipe builder/ }).click();
  expect(await page.locator('#stdout .out-head b:visible').textContent()).toBe('nishant projects | grep status=active');
  await page.locator('#ctab-decisions').click();
  await expect(page.locator('#cmd-decisions').getByRole('button', { name: /load in the pipe builder/ })).toHaveCount(0);
  await page.locator('#cmd-decisions').getByRole('radio', { name: projects[1].slug, exact: true }).click();
  await expect(page.locator('#cmd-decisions .run > div').nth(1)).toContainText(projects[1].decisions[0].value);
});

test('COMMANDS: switching tabs resets to that command\'s first variant', async ({ page }) => {
  await page.locator('#ctab-projects').click();
  await page.locator('#cmd-projects').getByRole('radio', { name: '--stack nestjs', exact: true }).click();
  await page.locator('#ctab-stack').click();
  await page.locator('#ctab-projects').click();
  await expect(page.locator('#cmd-projects').getByRole('radio', { name: 'nishant projects', exact: true })).toHaveAttribute('aria-checked', 'true');
});

// ---------- SEE ALSO ----------

test('SEE ALSO: each link shows its command and note; only linkable ones have "open"', async ({ page }) => {
  for (const [i, l] of links.seeAlso.entries()) {
    await page.getByRole('radio', { name: l.label, exact: true }).click();
    const out = page.locator(`[data-link-out="${i}"]`);
    await expect(out).toBeVisible();
    await expect(out.locator('.c')).toContainText(l.command);
    await expect(out.locator('.n')).toHaveText(l.note);
    await expect(out.locator('a.open')).toHaveCount(l.href ? 1 : 0);
    if (l.href) await expect(out.locator('a.open')).toHaveAttribute('href', l.href);
    await expect(page.locator('[data-link-out]:visible')).toHaveCount(1);
  }
});

test('SEE ALSO: copy copies the value and the label resets when another link is picked', async ({ page }) => {
  const first = links.seeAlso[0];
  await page.locator('[data-link-out="0"]').getByRole('button', { name: 'copy' }).click();
  expect(await clip(page)).toBe(first.copy);
  await expect(page.locator('[data-link-out="0"] [data-copy]')).toHaveText('copied ✓');
  await page.getByRole('radio', { name: links.seeAlso[1].label, exact: true }).click();
  await page.getByRole('radio', { name: first.label, exact: true }).click();
  await expect(page.locator('[data-link-out="0"] [data-copy]')).toHaveText('copy');
});

test('SEE ALSO: arrow keys move through the links', async ({ page }) => {
  const radio = (i) => page.getByRole('radio', { name: links.seeAlso[i].label, exact: true });
  await radio(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(radio(links.seeAlso.length - 1)).toBeFocused();
  await expect(page.locator(`[data-link-out="${links.seeAlso.length - 1}"]`)).toBeVisible();
});

// ---------- BUGS (the shell) ----------

test('BUGS: each command prints its prompt line and output; ls ~/projects is built from the slugs', async ({ page }) => {
  const hist = page.locator('[data-hist] div');
  for (const [cmd, entry] of Object.entries(shell.commands)) {
    await page.locator('.tty1-btns').getByRole('button', { name: cmd, exact: true }).click();
    const n = await hist.count();
    await expect(hist.nth(n - entry.lines.length - 1)).toHaveText(`${shell.prompt} ${cmd}`);
    const last = await hist.nth(n - 1).textContent();
    expect(last).toBe(cmd === 'ls ~/projects' ? projects.map((p) => p.slug).join('  ') : entry.lines.at(-1).text);
  }
});

test('BUGS: only the last 9 lines are kept; clear empties the history', async ({ page }) => {
  const hist = page.locator('[data-hist] div');
  for (let i = 0; i < 6; i++) await page.locator('.tty1-btns').getByRole('button', { name: 'whoami', exact: true }).click(); // 2 lines each
  await expect(hist).toHaveCount(9);
  await expect(hist.last()).toHaveText(shell.commands.whoami.lines[0].text);
  await page.locator('.tty1-top').getByRole('button', { name: 'clear' }).click();
  await expect(hist).toHaveCount(0);
});

// ---------- footer ----------

test('footer "read this page in": terminal and ssh show their command and copy it; web hides the box', async ({ page }) => {
  const radio = (m) => page.locator('.ftr-mode').getByRole('radio', { name: new RegExp(`^${m}`) });
  await expect(page.locator('[data-mode-box]:visible')).toHaveCount(0);
  for (const m of ['terminal', 'ssh']) {
    await radio(m).click();
    const box = page.locator(`[data-mode-box="${m}"]`);
    await expect(box).toBeVisible();
    await expect(box).toContainText(commands.modes[m].command);
    await expect(box).toContainText(commands.modes[m].note);
    await box.getByRole('button', { name: 'copy' }).click();
    expect(await clip(page)).toBe(commands.modes[m].command);
    await expect(box.getByRole('button')).toHaveText('copied ✓');
  }
  await radio('web').click();
  await expect(page.locator('[data-mode-box]:visible')).toHaveCount(0);
});

test('footer radios: arrow keys; "exit · back to top" scrolls to the top', async ({ page }) => {
  await page.locator('.ftr').scrollIntoViewIfNeeded();
  const radios = page.locator('.ftr-mode [role="radio"]');
  await radios.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(1)).toBeFocused();
  await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-mode-box="terminal"]')).toBeVisible();
  await page.locator('.exit').click();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
