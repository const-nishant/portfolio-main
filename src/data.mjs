// Build-time access to the one data layer. Every component reads from here;
// nothing in src/ keeps its own copy of any content.
import { loadContent } from '../lib/content.mjs';
import { buildModel } from '../lib/index.mjs';

import { buildInfo } from '../tools/build-info.mjs';

// The commit being built (hash and date from git; the build fails if git can't say).
export const build = buildInfo();

export const model = buildModel(loadContent(process.cwd()));
