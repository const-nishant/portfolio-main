// Every character the site uses must have a glyph in a shipped font subset, so nothing falls
// back to a system font. The test builds the real subsets (same code as `npm run fonts`) and
// reads their cmap tables back.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { FACES, RESERVED, UNCOVERED, buildFonts, coveredCodePoints, fontCss, hashedName, usedCharacters } from '../tools/fonts.mjs';
import { root } from './helpers.mjs';

const cp = (ch) => ch.codePointAt(0);
const label = (ch) => `U+${cp(ch).toString(16).toUpperCase().padStart(4, '0')} ${ch}`;

let used;
const covered = {}; // family -> Set of code points (union over its faces)
const subsetBytes = {};

before(async () => {
  used = usedCharacters(root);
  for (const { face, data } of await buildFonts(root)) {
    subsetBytes[face.out] = data.length;
    const cps = await coveredCodePoints(data);
    covered[face.family] = new Set([...(covered[face.family] ?? []), ...cps]);
  }
});

const hasGlyph = (ch) => Object.values(covered).some((set) => set.has(cp(ch)));

test('every character used in content/, src/ and lib/ is covered by a font subset', () => {
  const missing = [...used.entries()]
    .filter(([ch]) => !hasGlyph(ch) && !UNCOVERED.includes(ch))
    .map(([ch, files]) => `${label(ch)} (in ${[...files].slice(0, 3).join(', ')})`);
  assert.deepEqual(missing, [], 'not in JetBrains Mono or IBM Plex Serif: add the glyph, change the text, or list it in UNCOVERED with a reason');
});

test('spaces are in both families (otherwise spaces are drawn in a fallback font and line heights change)', () => {
  for (const family of Object.keys(covered)) {
    assert.ok(covered[family].has(0x20), `${family} subset has no U+0020`);
    assert.ok(covered[family].has(0xa0), `${family} subset has no U+00A0`);
  }
});

test('nothing is allowed to fall back to a system font: the UNCOVERED list is empty', () => {
  assert.deepEqual(UNCOVERED, []);
  assert.equal(used.has('\u21B5'), false, 'U+21B5 has no glyph in either font; use U+23CE');
});

test('the UNCOVERED list is exact: each entry is really used and really missing from every font', () => {
  for (const ch of UNCOVERED) {
    assert.ok(used.has(ch), `${label(ch)} is listed as uncovered but no file uses it any more`);
    assert.equal(hasGlyph(ch), false, `${label(ch)} is now covered by a font; remove it from UNCOVERED`);
  }
});

test('the arrows, marks and shapes the design uses are in the JetBrains Mono subset', () => {
  for (const ch of '→←↑↓↗✓●▶⌫│█✗·—⏎') assert.ok(covered['JetBrains Mono'].has(cp(ch)), label(ch));
});

test('arrows and the dash set used in running text are in the IBM Plex Serif subset', () => {
  for (const ch of '→←↑↓—·') assert.ok(covered['IBM Plex Serif'].has(cp(ch)), label(ch));
});

test('reserved characters for the curl and SSH text are covered by the mono font', () => {
  for (const ch of RESERVED) assert.ok(covered['JetBrains Mono'].has(cp(ch)), label(ch));
});

test('subsets are small: only used characters are kept (well under the full fonts)', () => {
  for (const face of FACES) assert.ok(subsetBytes[face.out] < 60 * 1024, `${face.out} is ${subsetBytes[face.out]} bytes`);
  const kept = covered['IBM Plex Serif'];
  assert.ok(kept.size < used.size + 20, `Plex subset has ${kept.size} code points for ${used.size} used characters`);
});

test('the generated stylesheet declares exactly the faces that are built, under their content-hashed file names', async () => {
  const built = await buildFonts(root);
  const css = fontCss(built);
  for (const { face, data } of built) {
    const name = hashedName(face, data);
    assert.match(name, /^[a-z0-9-]+\.[0-9a-f]{10}\.woff2$/);
    assert.ok(css.includes(`url('/fonts/${name}')`), `${name} is not referenced`);
    assert.ok(css.includes(`font-weight: ${face.weight};`), `${face.out}: weight ${face.weight}`);
  }
  assert.equal((css.match(/@font-face/g) ?? []).length, FACES.length);
  assert.equal(/unicode-range/.test(css), false);
});

test('file names are a function of the bytes: same subset, same name; a different subset, a different name', async () => {
  const [a, b] = [await buildFonts(root), await buildFonts(root)];
  assert.deepEqual(a.map((x) => hashedName(x.face, x.data)), b.map((x) => hashedName(x.face, x.data)));
  const face = FACES[0];
  assert.notEqual(hashedName(face, Buffer.from('a')), hashedName(face, Buffer.from('b')));
});
