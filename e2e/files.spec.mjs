// FILES: the editor. Every key works as a button and as a real key while focus is in the editor;
// error and warning states show in the buffer, status line and all three panes.
import { test, expect } from '@playwright/test';
import { open } from './helpers.mjs';
import { projects, ui } from './content.mjs';

const m = ui.filesEditor.messages;
const fields = ui.filesEditor.fields;
const slug = (i = 0) => projects[i].slug;

test.beforeEach(async ({ page }) => { await open(page); });

const status = (page) => page.locator('#nvim .nvim-status');
const msg = (page) => page.locator('#nvim .nvim-msg');
const cursorLine = (page) => page.locator('#nvim .nvim-buf button.cursor');
const bufferText = (page) => page.locator('#nvim .nvim-buf button .txt').allTextContents();
const key = (page, k) => page.locator('#nvim .nvim-keys').getByRole('button', { name: new RegExp(`^${k.replace(/[\]\[]/g, '\\$&')}`) });
const field = (page, f) => page.locator('#nvim .nvim-buf button', { hasText: `"${f}":` });
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

test('opens on project 1, line 3 (name), cli pane, "rendered" message', async ({ page }) => {
  await expect(cursorLine(page)).toContainText('"name"');
  await expect(status(page)).toContainText(`content/projects/${slug()}.json`);
  await expect(status(page)).toContainText('3:1');
  await expect(msg(page)).toHaveText(fill(m.rendered, { slug: slug() }));
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toHaveCount(1);
  await expect(page.locator('#nvim .nvim-tabs [role="tab"][aria-selected="true"]')).toHaveText('cli');
});

// ---------- the buttons ----------

test('j and k buttons move the cursor between fields, never onto a brace', async ({ page }) => {
  await key(page, 'j').click();
  await expect(cursorLine(page)).toContainText('"summary"');
  await expect(status(page)).toContainText('4:1');
  for (let i = 0; i < 6; i++) await key(page, 'j').click();
  await expect(cursorLine(page)).toContainText('"status"');
  for (let i = 0; i < 8; i++) await key(page, 'k').click();
  await expect(cursorLine(page)).toContainText('"id"');
  await expect(page.locator('#nvim .nvim-buf button').first()).not.toHaveClass(/cursor/);
});

test('dd button: the field goes, status line turns ERROR, every pane shows the failure', async ({ page }) => {
  await key(page, 'dd').click();
  await expect(field(page, 'name')).toHaveCount(0);
  await expect(page.locator('#nvim .nvim-status .mode')).toHaveText('ERROR');
  await expect(status(page)).toContainText('✗ 1');
  await expect(status(page)).toContainText('[+]');
  await expect(msg(page)).toHaveText(fill(m.deleteRequired, { slug: slug(), field: 'name' }));
  await expect(page.locator('#nvim .nvim-buf button').first()).toContainText(fill(m.required, { field: 'name' }));
  // cli
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText(`error: content/projects/${slug()}.json: "name" is required`);
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText('exit 1');
  // api
  await key(page, 'gt').click(); // ssh
  await expect(page.locator('#nvim .tty .detail')).toHaveText(`✗ cannot open — "name" is required`);
  await expect(page.locator('#nvim .tty .row.sel')).toContainText('✗');
  await key(page, 'gt').click(); // api
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText('HTTP/1.1 422 Unprocessable Entity');
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText('"name" is required');
});

test('o adds a "draft" field: warning, everything still renders; o again says already added; dd on it clears the warning', async ({ page }) => {
  await key(page, 'o').click();
  await expect(page.locator('#nvim .nvim-status .mode')).toHaveText('NORMAL');
  await expect(page.locator('#nvim .nvim-status .mode')).toHaveClass(/warn/);
  await expect(status(page)).toContainText('! 1');
  await expect(msg(page)).toHaveText(m.unknownField);
  await expect(cursorLine(page)).toContainText('"draft"');
  await expect(field(page, 'draft')).toContainText(m.draftDiag);
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText('exit 0');
  await key(page, 'o').click();
  await expect(msg(page)).toHaveText(m.draftExists);
  await key(page, 'dd').click();
  await expect(msg(page)).toHaveText(m.cleared);
  await expect(field(page, 'draft')).toHaveCount(0);
  await expect(status(page)).toContainText('! 0');
});

test('u undoes one change at a time and then says there is nothing left', async ({ page }) => {
  await key(page, 'dd').click();
  await key(page, 'o').click();
  await key(page, 'u').click();
  await expect(msg(page)).toHaveText(fill(m.undo, { n: 2 }));
  await expect(field(page, 'draft')).toHaveCount(0);
  await key(page, 'u').click();
  await expect(msg(page)).toHaveText(fill(m.undo, { n: 1 }));
  await expect(field(page, 'name')).toHaveCount(1);
  await expect(page.locator('#nvim .nvim-status .mode')).toHaveText('NORMAL');
  await key(page, 'u').click();
  await expect(msg(page)).toHaveText(m.undoNone);
});

test('gt cycles the panes cli -> ssh -> api -> cli; the renderer tabs and the tree rows do the same', async ({ page }) => {
  const pane = (t) => expect(page.locator('#nvim .nvim-tabs [role="tab"][aria-selected="true"]')).toHaveText(t);
  await key(page, 'gt').click(); await pane('ssh');
  await expect(page.locator('#nvim .tty')).toBeVisible();
  await key(page, 'gt').click(); await pane('api');
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText(`curl -H 'Accept: application/json' const-nishant.in/projects/${slug()}`);
  await key(page, 'gt').click(); await pane('cli');
  await page.locator('#nvim .nvim-tabs').getByRole('tab', { name: 'api' }).click(); await pane('api');
  await page.locator('#nvim .nvim-tree').getByRole('button', { name: 'ssh/' }).click(); await pane('ssh');
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toHaveCount(1);
});

test(']b opens the next file and wraps; edits reset; the pane stays', async ({ page }) => {
  await key(page, 'dd').click();
  await key(page, 'gt').click();
  await key(page, ']b').click();
  await expect(status(page)).toContainText(`content/projects/${slug(1)}.json`);
  await expect(page.locator('#nvim .nvim-status .mode')).toHaveText('NORMAL');
  await expect(msg(page)).toHaveText(fill(m.opened, { slug: slug(1) }));
  await expect(page.locator('#nvim .nvim-tabs [role="tab"][aria-selected="true"]')).toHaveText('ssh');
  for (let i = 1; i < projects.length; i++) await key(page, ']b').click();
  await expect(status(page)).toContainText(`content/projects/${slug(0)}.json`);
});

test('the tree: files open (marker moves), directories print their message; the ssh rows open files too', async ({ page }) => {
  const tree = page.locator('#nvim .nvim-tree');
  await tree.getByRole('button', { name: `${slug(3)}.json` }).click();
  await expect(status(page)).toContainText(`content/projects/${slug(3)}.json`);
  await expect(tree.locator('button[aria-pressed="true"]', { hasText: '●' })).toHaveText(new RegExp(`● ${slug(3)}\\.json`));
  await expect(tree.locator('button', { hasText: '●' })).toHaveCount(1);
  await tree.getByRole('button', { name: 'content/projects/' }).click();
  await expect(msg(page)).toHaveText(fill(ui.filesEditor.tree[1].message, { n: projects.length }));
  await tree.getByRole('button', { name: 'core/' }).click();
  await expect(msg(page)).toHaveText(ui.filesEditor.tree[0].message);
  await page.locator('#nvim .nvim-tabs').getByRole('tab', { name: 'ssh' }).click();
  await page.locator('#nvim .tty .row', { hasText: projects[5].name }).click();
  await expect(status(page)).toContainText(`content/projects/${slug(5)}.json`);
  await expect(page.locator('#nvim .tty .row.sel')).toContainText(projects[5].name);
});

test('clicking a buffer line moves the cursor and the cli pane highlights that field', async ({ page }) => {
  await field(page, 'stack').click();
  await expect(cursorLine(page)).toContainText('"stack"');
  await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible .hl')).toHaveText(projects[0].tags.join(' · '));
});

test('every field has a value in the api pane and the ssh detail follows the cursor', async ({ page }) => {
  await page.locator('#nvim .nvim-tabs').getByRole('tab', { name: 'api' }).click();
  for (const f of fields) await expect(page.locator('#nvim .nvim-pane [data-reveal]:visible')).toContainText(`${f}: `);
  await page.locator('#nvim .nvim-tabs').getByRole('tab', { name: 'ssh' }).click();
  await field(page, 'summary').click();
  await expect(page.locator('#nvim .tty .detail')).toHaveText(`summary  ${projects[0].summary}`);
});

test('PROJECTS "open its JSON in FILES" opens that file, clears edits, and scrolls to FILES', async ({ page }) => {
  await key(page, 'dd').click();
  const p = projects[4];
  await page.locator(`#ptab-${p.slug}`).click();
  await page.locator(`#project-${p.slug}`).getByRole('button', { name: /open its JSON in FILES/ }).click();
  await expect(status(page)).toContainText(`content/projects/${p.slug}.json`);
  await expect(page.locator('#nvim .nvim-status .mode')).toHaveText('NORMAL');
  await expect(msg(page)).toHaveText(fill(m.rendered, { slug: p.slug }));
  await expect(page.locator('#files h2')).toBeFocused();
});

// ---------- the real keys ----------

const focusBuffer = (page) => cursorLine(page).focus();

test('real keys: j k move; Arrow Down / Up do the same inside the buffer', async ({ page }) => {
  await focusBuffer(page);
  await page.keyboard.press('j');
  await expect(cursorLine(page)).toContainText('"summary"');
  await expect(cursorLine(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(cursorLine(page)).toContainText('"stack"');
  await page.keyboard.press('k');
  await page.keyboard.press('ArrowUp');
  await expect(cursorLine(page)).toContainText('"name"');
  await expect(cursorLine(page)).toBeFocused();
});

test('real keys: dd (two presses), o, u', async ({ page }) => {
  await focusBuffer(page);
  await page.keyboard.press('d');
  await expect(field(page, 'name')).toHaveCount(1); // one "d" does nothing yet
  await page.keyboard.press('d');
  await expect(field(page, 'name')).toHaveCount(0);
  await expect(msg(page)).toHaveText(fill(m.deleteRequired, { slug: slug(), field: 'name' }));
  await expect(cursorLine(page)).toBeFocused();
  await page.keyboard.press('u');
  await expect(field(page, 'name')).toHaveCount(1);
  await page.keyboard.press('o');
  await expect(field(page, 'draft')).toHaveCount(1);
  await expect(cursorLine(page)).toContainText('"draft"');
});

test('real keys: gt and ]b are two-key sequences', async ({ page }) => {
  await focusBuffer(page);
  await page.keyboard.press('g');
  await expect(page.locator('#nvim .nvim-tabs [aria-selected="true"]')).toHaveText('cli');
  await page.keyboard.press('t');
  await expect(page.locator('#nvim .nvim-tabs [aria-selected="true"]')).toHaveText('ssh');
  await page.keyboard.press(']');
  await page.keyboard.press('b');
  await expect(status(page)).toContainText(`content/projects/${slug(1)}.json`);
});

test('real keys: a broken sequence does not fire, and a pause forgets the first key', async ({ page }) => {
  await focusBuffer(page);
  await page.keyboard.press('d');
  await page.keyboard.press('x'); // not a command: the pending d is dropped
  await expect(field(page, 'name')).toHaveCount(1);
  await page.keyboard.press('d'); // a new first d
  await page.waitForTimeout(1200); // ... forgotten after a second
  await page.keyboard.press('d'); // so this is a first d again, not the second
  await expect(field(page, 'name')).toHaveCount(1);
  await page.keyboard.press('d'); // now it is dd
  await expect(field(page, 'name')).toHaveCount(0);
});

test('real keys work from the key buttons and the tree too (focus anywhere inside the editor), but not outside it', async ({ page }) => {
  await key(page, 'j').focus();
  await page.keyboard.press('j');
  await expect(cursorLine(page)).toContainText('"summary"');
  await page.locator('#nvim .nvim-tree').getByRole('button', { name: `${slug(1)}.json` }).focus();
  await page.keyboard.press('k');
  await expect(cursorLine(page)).toContainText('"name"');
  await page.locator('#synopsis #builder-ctl .filter').first().focus(); // outside the editor
  await page.keyboard.press('j');
  await page.keyboard.press('d');
  await page.keyboard.press('d');
  await expect(cursorLine(page)).toContainText('"name"');
  await expect(field(page, 'name')).toHaveCount(1);
});

test('keys with modifiers are left alone (Ctrl+D, Ctrl+J, Cmd+K)', async ({ page }) => {
  await focusBuffer(page);
  await page.keyboard.press('Control+d');
  await page.keyboard.press('Control+d');
  await page.keyboard.press('Control+j');
  await page.keyboard.press('Meta+k');
  await expect(field(page, 'name')).toHaveCount(1);
  await expect(cursorLine(page)).toContainText('"name"');
});

test('renderer tabs: arrow keys, Home and End select the pane and keep focus', async ({ page }) => {
  const tab = (n) => page.locator('#nvim .nvim-tabs').getByRole('tab', { name: n });
  await tab('cli').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('ssh')).toBeFocused();
  await expect(tab('ssh')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#nvim .tty')).toBeVisible();
  await page.keyboard.press('End');
  await expect(tab('api')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab('cli')).toBeFocused();
  await expect(page.locator('#nvim .nvim-tabs [role="tab"][tabindex="0"]')).toHaveCount(1);
});

test('the status message is announced', async ({ page }) => {
  await key(page, 'dd').click();
  await expect(page.locator('#live')).toContainText(fill(m.deleteRequired, { slug: slug(), field: 'name' }));
});

test('focus stays on the key button after it redraws the editor', async ({ page }) => {
  await key(page, 'o').click();
  await expect(key(page, 'o')).toBeFocused();
  await key(page, 'u').focus();
  await page.keyboard.press('Enter');
  await expect(key(page, 'u')).toBeFocused();
});
