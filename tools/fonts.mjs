// Build-time font subsetting.
//
// The full fonts live in fonts-src/ (SIL OFL 1.1, licences alongside). This module scans the
// site's text for the characters it actually uses and cuts each font down to those, so every
// glyph (arrows, ●, ▶, ⌫ ...) comes from the real font and nothing is fetched from elsewhere.
//
//   node tools/fonts.mjs        writes public/fonts/*.woff2 (git-ignored, rebuilt by predev/prebuild)
//
// The unit test (test/fonts.test.mjs) imports the same functions and fails if a used character
// is missing from every subset.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import fontverter from 'fontverter';

/** The faces the stylesheet declares (src/styles/fonts.css refers to these output names). */
export const FACES = [
  { family: 'JetBrains Mono', src: 'JetBrainsMono-VF.ttf', out: 'jetbrains-mono.woff2', style: 'normal', weight: '400 800', axes: { wght: { min: 400, max: 800 } } },
  { family: 'IBM Plex Serif', src: 'IBMPlexSerif-Regular.woff2', out: 'ibm-plex-serif-400.woff2', style: 'normal', weight: '400' },
  { family: 'IBM Plex Serif', src: 'IBMPlexSerif-Medium.woff2', out: 'ibm-plex-serif-500.woff2', style: 'normal', weight: '500' },
  { family: 'IBM Plex Serif', src: 'IBMPlexSerif-Italic.woff2', out: 'ibm-plex-serif-400-italic.woff2', style: 'italic', weight: '400' },
];

/** Printable ASCII is always kept: strings built at runtime (pipe output, counts, copy feedback). */
const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '\u00A0';

/** Characters the later phases need that no file says yet: box drawing and block for the curl and SSH text. */
export const RESERVED = '│█';

/**
 * Characters no font we ship has. Listed on purpose; the test fails if one of them becomes
 * covered (so the list stays true) or if any other used character is uncovered.
 *   U+21B5 ↵ appears in ui.json (the SSH "reconnect" hint); neither JetBrains Mono nor Plex Serif has it.
 */
export const UNCOVERED = ['↵'];

const SCANNED = [
  ['content', /\.json$/],
  ['src', /\.(astro|mjs|js|css)$/],
  ['lib', /\.mjs$/],
];

function walk(dir, test, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, test, out);
    else if (test.test(e.name)) out.push(p);
  }
  return out;
}

/** Line breaks and tabs are layout, not glyphs. Spaces (U+0020, U+00A0) and the other whitespace are glyphs: without them the browser draws spaces in a fallback font. */
export const needsGlyph = (ch) => ch.codePointAt(0) >= 32 && ch !== '\u007f';

/** Every distinct character in the content, templates and lib strings, plus ASCII and RESERVED. Map: char -> files that use it (non-ASCII only). */
export function usedCharacters(root) {
  const where = new Map();
  for (const [dir, test] of SCANNED) {
    for (const file of walk(path.join(root, dir), test)) {
      for (const ch of fs.readFileSync(file, 'utf8')) {
        if (!needsGlyph(ch)) continue;
        if (!where.has(ch)) where.set(ch, new Set());
        where.get(ch).add(path.relative(root, file));
      }
    }
  }
  for (const ch of ASCII + RESERVED) if (!where.has(ch)) where.set(ch, new Set(['(always kept)']));
  return where;
}

/** Subset every face to the used characters. Returns [{ face, data }] with data a woff2 Buffer. */
export async function buildFonts(root) {
  const text = [...usedCharacters(root).keys()].join('');
  const fontDir = path.join(root, 'fonts-src');
  return Promise.all(FACES.map(async (face) => {
    const source = fs.readFileSync(path.join(fontDir, face.src));
    const data = await subsetFont(source, text, { targetFormat: 'woff2', ...(face.axes ? { variationAxes: face.axes } : {}) });
    return { face, data };
  }));
}

/** Code points a font file (woff2 or sfnt bytes) has glyphs for, read from its cmap table. */
export async function coveredCodePoints(bytes) {
  const buf = await fontverter.convert(Buffer.from(bytes), 'sfnt');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tables = dv.getUint16(4);
  let cmap = -1;
  for (let i = 0; i < tables; i++) {
    if (buf.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = dv.getUint32(12 + i * 16 + 8);
  }
  if (cmap < 0) throw new Error('font has no cmap table');
  const set = new Set();
  const subtables = dv.getUint16(cmap + 2);
  for (let i = 0; i < subtables; i++) {
    const o = cmap + dv.getUint32(cmap + 4 + i * 8 + 4);
    const format = dv.getUint16(o);
    if (format === 4) {
      const segs = dv.getUint16(o + 6) / 2;
      const ends = o + 14;
      const starts = ends + segs * 2 + 2;
      const ranges = starts + segs * 4;
      for (let s = 0; s < segs; s++) {
        const end = dv.getUint16(ends + s * 2);
        const start = dv.getUint16(starts + s * 2);
        const offset = dv.getUint16(ranges + s * 2);
        for (let c = start; c <= end && c < 0xffff; c++) {
          if (offset === 0 || dv.getUint16(ranges + s * 2 + offset + (c - start) * 2) !== 0) set.add(c);
        }
      }
    } else if (format === 12) {
      const groups = dv.getUint32(o + 12);
      for (let g = 0; g < groups; g++) {
        const b = o + 16 + g * 12;
        for (let c = dv.getUint32(b); c <= dv.getUint32(b + 4); c++) set.add(c);
      }
    }
  }
  return set;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const out = path.join(root, 'public', 'fonts');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const built = await buildFonts(root);
  for (const { face, data } of built) fs.writeFileSync(path.join(out, face.out), data);
  const kb = (n) => (n / 1024).toFixed(1);
  console.log(`fonts ok: ${built.map(({ face, data }) => `${face.out} ${kb(data.length)}K`).join(', ')}`);
}
