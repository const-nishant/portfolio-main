// Terminal and SSH show a shorter timeline than the web page. It is derived
// from content/experience.json, never stored separately:
//   - "... · done" rows are dropped (the matching "... · start" row stays)
//   - the " · start" suffix is removed from the remaining rows
// Order and text are otherwise unchanged.
export function condensedExperience(entries) {
  return entries
    .filter((e) => !e.what.endsWith(' · done'))
    .map((e) => ({ ...e, what: e.what.replace(/ · start$/, '') }));
}
