// The server as a process: socket activation, graceful shutdown, and no dev dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { listenTarget, shutdownOnSignals } from '../server/listen.mjs';
import { raw, root } from './helpers.mjs';

const MAIL = raw.contact.find((c) => c.k === 'mail').v;
const get = (port, p = '/projects') => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p, agent: false, headers: { 'user-agent': 'curl/8' } }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject);
});
const waitFor = (child, re) => new Promise((resolve, reject) => {
  let out = '';
  const on = (d) => { out += d; if (re.test(out)) resolve(out); };
  child.stdout.on('data', on);
  child.stderr.on('data', on);
  child.on('exit', (code) => reject(new Error(`exited ${code} before "${re}": ${out}`)));
});
const exited = (child) => new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));

test('listenTarget: PORT and HOST by default, validated', () => {
  assert.deepEqual(listenTarget({}, 1), { port: 8080, host: '127.0.0.1', activated: false });
  assert.deepEqual(listenTarget({ PORT: '9000', HOST: '0.0.0.0' }, 1), { port: 9000, host: '0.0.0.0', activated: false });
  assert.deepEqual(listenTarget({ PORT: '0' }, 1), { port: 0, host: '127.0.0.1', activated: false });
  for (const bad of ['abc', '-1', '70000', '1.5']) assert.throws(() => listenTarget({ PORT: bad }, 1), /PORT must be/, bad);
});

test('listenTarget: systemd socket activation needs LISTEN_PID to be this process and at least one fd', () => {
  assert.deepEqual(listenTarget({ LISTEN_PID: '42', LISTEN_FDS: '1' }, 42), { fd: 3, activated: true });
  assert.equal(listenTarget({ LISTEN_PID: '41', LISTEN_FDS: '1', PORT: '1234' }, 42).activated, false); // meant for another process
  assert.equal(listenTarget({ LISTEN_PID: '42', LISTEN_FDS: '0' }, 42).activated, false);
  assert.equal(listenTarget({ LISTEN_FDS: '1' }, 42).activated, false);
});

test('shutdownOnSignals: closes the server, exits 0; a second signal does nothing; a hang is cut off by the timeout', async () => {
  const calls = [];
  const fake = { close: (cb) => { calls.push('close'); cb(); }, closeIdleConnections: () => calls.push('idle') };
  const exits = [];
  const stop = shutdownOnSignals(fake, { exit: (c) => exits.push(c), signals: [] });
  stop('SIGTERM');
  stop('SIGTERM');
  assert.deepEqual(calls, ['close', 'idle']);
  assert.deepEqual(exits, [0]);

  const hung = { close: () => {}, closeIdleConnections: () => {} };
  const hungExits = [];
  shutdownOnSignals(hung, { timeoutMs: 20, exit: (c) => hungExits.push(c), signals: [] })('SIGTERM');
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(hungExits, [1]);
});

test('the process serves, and SIGTERM ends it cleanly with exit 0', async () => {
  const child = spawn(process.execPath, ['server/index.mjs'], { cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const out = await waitFor(child, /http:\/\/127\.0\.0\.1:(\d+)/);
    const port = Number(/:(\d+)/.exec(out.split('http://')[1])[1]);
    const r = await get(port);
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-hire-me'], MAIL);
    const done = exited(child);
    child.kill('SIGTERM');
    assert.deepEqual(await done, { code: 0, signal: null });
  } finally { child.kill('SIGKILL'); }
});

test('an open request finishes before the process exits (restart drops nothing)', async () => {
  const child = spawn(process.execPath, ['server/index.mjs'], { cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const out = await waitFor(child, /http:\/\/127\.0\.0\.1:(\d+)/);
    const port = Number(/:(\d+)/.exec(out.split('http://')[1])[1]);
    // A request sent in two parts: the headers are not complete when SIGTERM arrives.
    const socket = net.connect(port, '127.0.0.1');
    await new Promise((r) => socket.on('connect', r));
    socket.write('GET /projects HTTP/1.1\r\nHost: x\r\nUser-Agent: curl/8\r\nConnection: close\r\n');
    await new Promise((r) => setTimeout(r, 100));
    const done = exited(child);
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 100));
    socket.write('\r\n');
    let reply = '';
    socket.on('data', (d) => { reply += d; });
    await new Promise((r) => socket.on('close', r));
    assert.match(reply, /^HTTP\/1\.1 200 OK/);
    assert.deepEqual(await done, { code: 0, signal: null });
  } finally { child.kill('SIGKILL'); }
});

test('socket activation: the server takes the listening socket systemd passes as fd 3', async () => {
  const holder = net.createServer();
  await new Promise((r) => holder.listen(0, '127.0.0.1', r));
  const { port } = holder.address();
  const fd = holder._handle.fd;
  // sh -c 'exec node' keeps the pid, so LISTEN_PID=$$ is the node process's pid, as systemd sets it.
  const child = spawn('sh', ['-c', `LISTEN_PID=$$ LISTEN_FDS=1 exec "${process.execPath}" server/index.mjs`], { cwd: root, env: { ...process.env, PORT: '1' }, stdio: ['ignore', 'pipe', 'pipe', fd] });
  try {
    await waitFor(child, /socket from systemd/);
    holder.close(); // the parent lets go; the child's copy keeps the socket open
    const r = await get(port, '/coffee');
    assert.equal(r.status, 418);
    const done = exited(child);
    child.kill('SIGTERM');
    assert.deepEqual(await done, { code: 0, signal: null });
  } finally { child.kill('SIGKILL'); holder.close(); }
});

test('the server needs nothing from node_modules: it imports only server/, lib/ and node: modules', () => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (spec.startsWith('node:')) continue;
      assert.ok(spec.startsWith('.'), `${path.relative(root, file)} imports "${spec}" (a package that would have to be installed on the VM)`);
      const target = path.resolve(path.dirname(file), spec);
      const rel = path.relative(root, target);
      assert.ok(/^(server|lib)\//.test(rel), `${path.relative(root, file)} reaches outside server/ and lib/: ${rel}`);
      visit(target);
    }
  };
  visit(path.join(root, 'server', 'index.mjs'));
  assert.ok(seen.size >= 8);
});
