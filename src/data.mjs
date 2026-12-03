// Build-time access to the one data layer. Every component reads from here;
// nothing in src/ keeps its own copy of any content.
import { loadContent } from '../lib/content.mjs';
import { buildModel } from '../lib/index.mjs';

export const model = buildModel(loadContent(process.cwd()));
