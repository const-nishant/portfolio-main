// Small helpers for sentences in content/ that the design sets with inline
// markup (bold, italic, code). The strings stay plain in the JSON; the
// markup is matched here. If a string changes shape and no longer matches,
// it is rendered as plain text.

// "a b c" around the first occurrence of `token` -> [before, token, after], or null.
export function around(text, token) {
  const i = text.indexOf(token);
  return i < 0 ? null : [text.slice(0, i), token, text.slice(i + token.length)];
}

// "nishant source [ | filter ... ] — click ..." -> parts for the SYNOPSIS note.
export function synopsisParts(text) {
  const m = /^(nishant) (source) \[ (\|) (filter) \.\.\. \](.*)$/s.exec(text);
  return m ? { name: m[1], source: m[2], bar: m[3], filter: m[4], rest: m[5] } : null;
}
