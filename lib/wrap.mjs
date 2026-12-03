// Fixed-width text for the curl and SSH renderers.
export const WIDTH = 78;
export const INDENT = ' '.repeat(7);

// Greedy word wrap. Every returned line starts with `indent` and is at most
// `width` characters, except a single word longer than the room, which stays
// whole on its own line. Words are split on single spaces, as in the design,
// so spacing inside the text is preserved.
export function wrap(text, indent = INDENT, width = WIDTH) {
  const out = [];
  let line = '';
  for (const word of String(text).split(' ')) {
    if (line && (indent + line + ' ' + word).length > width) {
      out.push(indent + line);
      line = word;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line) out.push(indent + line);
  return out;
}

// "NISHANT(1)      Developer's Manual      NISHANT(1)": left and right text
// at the edges, the middle text centred, exactly `width` wide when it fits.
export function threePart(left, middle, right, width = WIDTH) {
  const gaps = Math.max(2, width - left.length - middle.length - right.length);
  const before = Math.floor(gaps / 2);
  return left + ' '.repeat(before) + middle + ' '.repeat(gaps - before) + right;
}
