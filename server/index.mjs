// Starts the curl / JSON server. Reads content/ once at start; it was validated by the build, so this
// process needs no dev dependency (only lib/, content/ and server/ are deployed).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../lib/content.mjs';
import { buildModel } from '../lib/index.mjs';
import { createServer } from './app.mjs';
import { listenTarget, shutdownOnSignals } from './listen.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = createServer(buildModel(loadContent(root)));
const target = listenTarget();
shutdownOnSignals(server);
server.listen(target, () => {
  const a = server.address();
  console.log(target.activated ? 'curl interface on the socket from systemd' : `curl interface on http://${a.address}:${a.port}`);
});
