// BUGS: the typed shell and its hidden commands (nishant --version, sl, rm -rf /).
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { open } from './helpers.mjs';
import { shell, projects } from './content.mjs';

const MESSAGE = "rm: cannot remove '/': permission denied (nice try)";
const input = (page) => page.locator('#shell-input');
const hist = (page) => page.locator('[data-hist] div');
const type = async (page, cmd) => { await input(page).fill(cmd); await input(page).press('Enter'); };
const git = (fmt) => execFileSync('git', ['log', '-1', `--format=${fmt}`], { encoding: 'utf8' }).trim();

test.beforeEach(async ({ page }) => { await open(page); });

// ---------- A: the command line ----------

test('the prompt has a labelled input and the five buttons are still there', async ({ page }) => {
  await expect(page.getByLabel('shell command')).toHaveCount(1);
  await expect(page.locator('.tty1 .prompt')).toContainText(shell.prompt.slice(0, shell.prompt.indexOf(':')));
  await expect(page.locator('.tty1-btns button')).toHaveText(Object.keys(shell.commands));
  await expect(input(page)).toHaveAttribute('autocomplete', 'off');
});

test('keyboard only: Tab reaches the input; Enter runs the command; the field empties and keeps focus', async ({ page }) => {
  await page.locator('.tty1-btns button').last().focus();
  await page.keyboard.press('Shift+Tab'); // back through the history, the clear button is before it
  await input(page).focus();
  await expect(input(page)).toBeFocused();
  await page.keyboard.type('whoami');
  await page.keyboard.press('Enter');
  await expect(hist(page)).toHaveText([`${shell.prompt} whoami`, shell.commands.whoami.lines[0].text]);
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
});

test('the focus ring on the input is visible', async ({ page }) => {
  await input(page).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(input(page)).toHaveCSS('outline-style', 'solid');
  await expect(input(page)).toHaveCSS('outline-width', '2px');
});

test('typed commands: the five visible ones work, ls ~/projects is derived from the slugs, whitespace is forgiven', async ({ page }) => {
  await type(page, '  ls   ~/projects ');
  await expect(hist(page).last()).toHaveText(projects.map((p) => p.slug).join('  '));
  await type(page, 'sudo hire nishant');
  await expect(hist(page).last()).toHaveText(shell.commands['sudo hire nishant'].lines.at(-1).text);
  await type(page, 'exit');
  await expect(hist(page).last()).toHaveText(shell.commands.exit.lines[0].text);
  await expect(page.locator('.tty1')).toHaveAttribute('data-exit', '0');
});

test('help lists the five visible commands and clear, none of the hidden ones', async ({ page }) => {
  await type(page, 'help');
  await expect(hist(page)).toHaveText([`${shell.prompt} help`, ...Object.keys(shell.commands), 'clear']);
  const text = await page.locator('.tty1-hist').innerText();
  for (const hidden of ['sl', '--version']) expect(text.split('\n').filter((l) => l.trim() === hidden || l.includes(`nishant ${hidden}`))).toEqual([]);
});

test('unknown commands print "<cmd>: command not found" and exit 127', async ({ page }) => {
  await type(page, 'frobnicate --now');
  await expect(hist(page)).toHaveText([`${shell.prompt} frobnicate --now`, 'frobnicate: command not found']);
  await expect(page.locator('.tty1')).toHaveAttribute('data-exit', '127');
  await type(page, 'SL');
  await expect(hist(page).last()).toHaveText('SL: command not found'); // case matters
});

test('typed clear works like the button: the history empties, nothing is printed, the field keeps focus and history recall', async ({ page }) => {
  await type(page, 'whoami');
  await type(page, 'ls ~/projects');
  await expect(hist(page)).toHaveCount(4);
  await type(page, 'clear');
  await expect(hist(page)).toHaveCount(0);
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('');
  await input(page).press('ArrowUp');
  await expect(input(page)).toHaveValue('clear');
  await type(page, 'whoami'); // and the shell goes on working
  await expect(hist(page)).toHaveText([`${shell.prompt} whoami`, shell.commands.whoami.lines[0].text]);
});

test('an empty line only prints a new prompt line', async ({ page }) => {
  await type(page, '');
  await expect(hist(page)).toHaveText([`${shell.prompt} `.trimEnd()]);
});

test('arrow up / down recall the commands run (typed or clicked), and the half-typed line comes back', async ({ page }) => {
  await type(page, 'whoami');
  await page.locator('.tty1-btns').getByRole('button', { name: 'ls ~/projects' }).click();
  await input(page).focus();
  await page.keyboard.type('hel');
  await page.keyboard.press('ArrowUp');
  await expect(input(page)).toHaveValue('ls ~/projects');
  await page.keyboard.press('ArrowUp');
  await expect(input(page)).toHaveValue('whoami');
  await page.keyboard.press('ArrowUp'); // stays on the oldest
  await expect(input(page)).toHaveValue('whoami');
  await page.keyboard.press('ArrowDown');
  await expect(input(page)).toHaveValue('ls ~/projects');
  await page.keyboard.press('ArrowDown');
  await expect(input(page)).toHaveValue('hel');
  await page.keyboard.press('ArrowDown');
  await expect(input(page)).toHaveValue('hel');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter'); // recalled commands run
  await expect(hist(page).last()).toHaveText(shell.commands['ls ~/projects'] ? projects.map((p) => p.slug).join('  ') : '');
});

test('only the new output is announced, politely', async ({ page }) => {
  await type(page, 'whoami');
  await expect(page.locator('#live')).toHaveText(shell.commands.whoami.lines[0].text);
  await expect(page.locator('#live')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('.tty1-hist [aria-live]')).toHaveCount(0);
});

test('clicking the output puts the caret in the prompt; the clear button still empties the history', async ({ page }) => {
  await type(page, 'whoami');
  await page.locator('[data-hist] div').first().click();
  await expect(input(page)).toBeFocused();
  await page.locator('.tty1-top').getByRole('button', { name: 'clear' }).click();
  await expect(hist(page)).toHaveCount(0);
});

test('before the script runs, the input is hidden and the prompt keeps its cursor block (no JS)', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#shell-input')).toBeHidden();
  await expect(page.locator('.tty1 .prompt .cur')).toBeVisible();
  await context.close();
});

// ---------- B: nishant --version ----------

test('nishant --version prints the hash and date of the built commit, read from git', async ({ page }) => {
  await type(page, 'nishant --version');
  await expect(hist(page).last()).toHaveText(`nishant(1) ${git('%h')} · built ${git('%cs')}`);
  await expect(hist(page).last()).toHaveText(/^nishant\(1\) [0-9a-f]{7,} · built \d{4}-\d{2}-\d{2}$/);
});

// ---------- secrecy ----------

test('the hidden commands are in no page text, CONTENTS entry or help output', async ({ page }) => {
  const html = await page.content();
  for (const word of ['did you mean', 'nishant --version', 'locomotive', 'sl:']) expect(html, word).not.toContain(word);
  const visible = await page.locator('body').innerText();
  for (const word of ['did you mean', '--version']) expect(visible, word).not.toContain(word);
  expect(await page.locator('.toc').innerText()).not.toMatch(/\bsl\b|version/i);
  expect(await page.locator('.tty1-btns').innerText()).not.toMatch(/\bsl\b|version|help/i);
});

// ---------- C: sl ----------

test.describe('sl with motion', () => {
  test.beforeEach(async ({ page }) => { await open(page, { reducedMotion: false }); });

  test('a train crosses the shell box in about 3 seconds, ignores the pointer, never takes focus, and does not block typing', async ({ page }) => {
    await input(page).focus();
    await type(page, 'sl');
    const train = page.locator('.tty1-hist .train');
    await expect(train).toBeVisible();
    await expect(train).toHaveAttribute('aria-hidden', 'true');
    await expect(train).toHaveCSS('pointer-events', 'none');
    expect(await train.evaluate((el) => el.getAnimations().map((a) => a.effect.getTiming().duration))).toEqual([3000]);
    await expect(input(page)).toBeFocused();
    await page.keyboard.type('who'); // input is not blocked while it runs
    await expect(input(page)).toHaveValue('who');
    const first = await train.evaluate((el) => el.getBoundingClientRect().left);
    await page.waitForTimeout(700);
    const later = await train.evaluate((el) => el.getBoundingClientRect().left);
    expect(later).toBeLessThan(first - 50); // it moves left
    await expect(input(page)).toBeFocused();
    await expect(train).toHaveCount(0, { timeout: 4500 }); // gone by itself
    await expect(hist(page)).toHaveText([`${shell.prompt} sl`]); // the animation is the output
  });

  test('Esc stops it at once', async ({ page }) => {
    await type(page, 'sl');
    await expect(page.locator('.train')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.train')).toHaveCount(0, { timeout: 500 }); // well before the 3 s are up
    await type(page, 'sl'); // and it can run again
    await expect(page.locator('.train')).toBeVisible();
  });

  test('a second sl while one runs does not stack trains', async ({ page }) => {
    await type(page, 'sl');
    await type(page, 'sl');
    await expect(page.locator('.train')).toHaveCount(1);
  });
});

test('sl with reduced motion: a static train and "sl: did you mean ls?", no animation', async ({ page }) => {
  await type(page, 'sl');
  await expect(page.locator('.train')).toHaveCount(0);
  await expect(hist(page).last()).toHaveText('sl: did you mean ls?');
  expect(await hist(page).count()).toBeGreaterThanOrEqual(5);
  await expect(page.locator('[data-hist] div[aria-hidden="true"]', { hasText: '(o)' }).first()).toBeVisible();
  await expect(page.locator('[data-hist] div[aria-hidden="true"]')).toHaveCount(7); // all of the picture, none of the hint
  await expect(page.locator('#live')).toHaveText('sl: did you mean ls?'); // the picture is not read out
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.tty1')).length)).toBe(0);
});

// ---------- D: rm -rf / ----------

const sections = ['name', 'synopsis', 'description', 'projects', 'commands', 'files', 'see-also', 'bugs'];

for (const way of ['typed', 'button']) {
  test(`rm -rf / (${way}) with motion: sections crumble for about a second, nothing leaves the DOM or the accessibility tree, then the message`, async ({ page }) => {
    await open(page, { reducedMotion: false });
    const before = await page.evaluate(() => ({ ids: [...document.querySelectorAll('section[id]')].map((s) => s.id), nodes: [...document.querySelectorAll('*')].filter((n) => !n.closest('.tty1-hist')).length, headings: document.querySelectorAll('h1,h2,h3').length }));
    expect(before.ids).toEqual(sections);
    if (way === 'typed') await type(page, 'rm -rf /');
    else await page.locator('.tty1-btns').getByRole('button', { name: 'rm -rf /' }).click();
    await expect(page.locator('body')).toHaveClass(/crumble/);
    await expect(hist(page)).toHaveText([`${shell.prompt} rm -rf /`]); // the answer waits for the animation
    await page.waitForTimeout(450);
    const mid = await page.evaluate(() => ({
      transforms: [...document.querySelectorAll('section[id], .ftr')].map((s) => getComputedStyle(s).transform),
      hidden: [...document.querySelectorAll('section[id]')].filter((s) => s.hidden || s.getAttribute('aria-hidden') === 'true' || getComputedStyle(s).display === 'none' || getComputedStyle(s).visibility === 'hidden').length,
      nodes: [...document.querySelectorAll('*')].filter((n) => !n.closest('.tty1-hist')).length,
      headings: document.querySelectorAll('h1,h2,h3').length,
    }));
    expect(mid.transforms.every((t) => t !== 'none')).toBe(true);
    expect(mid.hidden).toBe(0);
    expect(mid.nodes).toBe(before.nodes);
    expect(mid.headings).toBe(before.headings);
    await expect(page.locator('body')).not.toHaveClass(/crumble/, { timeout: 1500 }); // snaps back
    await expect(hist(page).last()).toHaveText(MESSAGE);
    const after = await page.evaluate(() => [...document.querySelectorAll('section[id], .ftr')].map((s) => getComputedStyle(s).transform));
    expect(after.every((t) => t === 'none')).toBe(true);
    await expect(page.locator('#live')).toHaveText(MESSAGE);
    await expect(page.locator('#live')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('.tty1')).toHaveAttribute('data-exit', '1');
    await expect(page.getByRole('heading', { name: 'BUGS' })).toBeVisible();
  });
}

test('rm -rf / with reduced motion: no animation at all, just the message', async ({ page }) => {
  await page.evaluate(() => {
    window.__crumbled = false;
    new MutationObserver(() => { if (document.body.classList.contains('crumble')) window.__crumbled = true; }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  });
  await type(page, 'rm -rf /');
  await expect(hist(page).last()).toHaveText(MESSAGE); // immediately, not after a second
  expect(await page.evaluate(() => window.__crumbled)).toBe(false);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(page.locator('#live')).toHaveText(MESSAGE);
});

test('the crumble does not take focus away from the prompt, and the field keeps working', async ({ page }) => {
  await open(page, { reducedMotion: false });
  await input(page).focus();
  await type(page, 'rm -rf /');
  await page.keyboard.type('who');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('who');
});
