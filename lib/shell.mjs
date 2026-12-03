// The BUGS shell: what each typed (or clicked) command prints. Pure; the browser draws the result.
// The five commands in content/shell.json are the visible ones. The hidden ones live here, in code,
// so they are in no content file, no page text, no CONTENTS entry and not in `help`.

/** My own steam locomotive, facing left, drawn for a 3-second trip across the shell box. ASCII only. */
export const TRAIN = [
  '      ~  ~   ',
  '    ~  ~     ',
  '  ___   ____    ',
  ' |___|_|____|_______________ ',
  ' |  O  | []  []  []  []  [] |',
  ' |_____|_____________________|',
  '  (o)(o)(o)    (o)(o)(o)(o)  ',
];

export const SL_HINT = 'sl: did you mean ls?';

const CRUMBLE = 'rm -rf /';
const norm = (raw) => String(raw).trim().replace(/\s+/g, ' ');

/**
 * @param model  the model (needs shell.commands and projects)
 * @param raw    what was typed or clicked
 * @param build  { hash, date } from tools/build-info.mjs, injected at build time
 * @returns { command, lines: [{text, color, decor?}], exit, effect: null | 'crumble' | 'train' | 'clear' }
 *   effect 'train': `lines` is the static picture for reduced motion; the animated version prints nothing.
 *   effect 'crumble': the browser waits for the animation, then prints `lines`.
 */
export function runCommand(model, raw, build) {
  const command = norm(raw);
  const known = model.shell.commands;
  if (command === '') return { command, lines: [], exit: 0, effect: null };

  if (Object.hasOwn(known, command)) {
    const entry = known[command];
    const lines = command === 'ls ~/projects'
      ? [{ text: model.projects.map((p) => p.slug).join('  '), color: entry.lines[0].color }]
      : entry.lines.map((l) => ({ ...l }));
    return command === CRUMBLE
      ? { command, lines, exit: 1, effect: 'crumble' }
      : { command, lines, exit: 0, effect: null };
  }
  if (command === 'help') {
    return { command, lines: [...Object.keys(known), 'clear'].map((text) => ({ text, color: 'outT' })), exit: 0, effect: null };
  }
  if (command === 'clear') return { command, lines: [], exit: 0, effect: 'clear' }; // like the button: empties the history
  if (command === 'nishant --version') {
    return { command, lines: [{ text: `nishant(1) ${build.hash} · built ${build.date}`, color: 'outT' }], exit: 0, effect: null };
  }
  if (command === 'sl') {
    return {
      command,
      lines: [...TRAIN.map((text) => ({ text, color: 'accOut', decor: true })), { text: SL_HINT, color: 'outD' }],
      exit: 0,
      effect: 'train',
    };
  }
  return { command, lines: [{ text: `${command.split(' ')[0]}: command not found`, color: 'outD' }], exit: 127, effect: null };
}

/** Command history for the up / down arrows: newest last, no empty entries, no repeat of the last one. */
export const remember = (history, command) => (command === '' || history.at(-1) === command ? history : [...history, command]);

/** Step through history. index === history.length means "the line being typed". Returns the new index. */
export const recall = (history, index, direction) => Math.min(history.length, Math.max(0, index + direction));
