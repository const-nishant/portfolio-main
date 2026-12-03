// The COMMANDS section as data: every command with its flag variants and
// examples, each already run through the pipe engine. The "decisions"
// command has no pipe; it gets one variant per project, built from the
// projects' own decisions.
import { evaluate, pipeText } from './pipe.mjs';

// "context" -> "context    " so values line up in a 10-wide key column.
export const decisionLine = (d) => `${d.key.padEnd(10)} ${d.value}`;

function pipeRun(model, name, v, isExample) {
  const result = evaluate(model, v.source, v.chain);
  const pipe = pipeText(model.filterLabels, v.source, v.chain);
  // Flag-style variants print the flag form and the pipe it stands for.
  const run = !isExample && v.label.startsWith('--') ? `nishant ${name} ${v.label}   # same as: ${pipe}` : pipe;
  return {
    label: v.label,
    description: v.description,
    source: v.source,
    chain: result.chain,
    run,
    copy: run.split('   #')[0],
    lines: result.lines,
    foot: result.isWc ? 'exit 0' : `${result.count} rows · exit ${result.exit}`,
    exit: result.exit,
    pipeable: true,
  };
}

export function commandViews(model) {
  return model.commands.commands.map((c) => {
    if (c.name === 'decisions') {
      const variants = model.projects.map((p) => {
        const run = `nishant decisions ${p.slug}`;
        return { label: p.slug, source: null, chain: [], run, copy: run, lines: p.decisions.map(decisionLine), foot: 'exit 0', exit: 0, pipeable: false };
      });
      return { name: c.name, short: c.short, description: c.description, variants, examples: [] };
    }
    return {
      name: c.name,
      short: c.short,
      description: c.description,
      variants: (c.variants || []).map((v) => pipeRun(model, c.name, v, false)),
      examples: (c.examples || []).map((v) => pipeRun(model, c.name, v, true)),
    };
  });
}
