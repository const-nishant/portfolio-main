// Which interfaces are live (content/interfaces.json) and the copy that depends on it.
// A content string may be written three ways:
//   "plain text"
//   { "ifLive": "ssh", "live": "...", "planned": "..." }                     one interface decides
//   { "byLive": { "none": "...", "terminal": "...", "ssh": "...", "both": "..." } }   both decide
// buildModel() resolves every one of them, so no renderer ever sees the variants.

export const liveFlags = (interfaces) => ({ terminal: Boolean(interfaces?.terminal?.live), ssh: Boolean(interfaces?.ssh?.live) });

export const liveState = (flags) => (flags.terminal && flags.ssh ? 'both' : flags.terminal ? 'terminal' : flags.ssh ? 'ssh' : 'none');

const isVariant = (v) => v && typeof v === 'object' && !Array.isArray(v) && ('ifLive' in v || 'byLive' in v);

export function resolveText(value, flags) {
  if (!isVariant(value)) return value;
  if ('ifLive' in value) return flags[value.ifLive] ? value.live : value.planned;
  return value.byLive[liveState(flags)];
}

/** A copy of the content with every variant replaced by the text for the current flags. */
export function resolveContent(content) {
  const flags = liveFlags(content.interfaces);
  const walk = (v) => {
    if (isVariant(v)) return resolveText(v, flags);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return Object.fromEntries(Object.entries(content).map(([k, v]) => [k, k === 'interfaces' ? v : walk(v)]));
}
