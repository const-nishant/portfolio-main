// Starts the curl / JSON server. Reads content/ once at start. PORT (default 8080), HOST (default 127.0.0.1).
import { loadContent } from '../lib/content.mjs';
import { buildModel } from '../lib/index.mjs';
import { validateContent } from '../tools/validate-content.mjs';
import { createServer } from './app.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { errors } = validateContent(root);
if (errors.length) { console.error(`content validation failed:\n${errors.map((e) => `  - ${e}`).join('\n')}`); process.exit(1); }
const model = buildModel(loadContent(root));
const server = createServer(model);
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => console.log(`curl interface on http://${host}:${port}`));
