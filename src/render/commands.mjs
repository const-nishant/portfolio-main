// COMMANDS: the output block of one command variant, as an HTML string shared by
// src/components/Commands.astro (build time) and the browser (when a flag or example is picked).
import { esc } from './html.mjs';

export const commandRun = (v) => `<div class="run"><div class="dim"><span>$</span> ${esc(v.run)}</div>${v.lines.map((l) => `<div>${esc(l)}</div>`).join('')}<div class="dim">${esc(v.foot)}</div></div>`;
