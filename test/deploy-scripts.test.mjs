// The VM scripts, run for real with fake systemctl / caddy / curl in a temp directory:
// success, every failure that must roll back, and everything the forced command must refuse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root } from './helpers.mjs';

const ACTIVATE = path.join(root, 'deploy', 'vm', 'nishant-activate');
const DEPLOY = path.join(root, 'deploy', 'vm', 'nishant-deploy');
const SHA_A = 'aaaaaaa1111111';
const SHA_B = 'bbbbbbb2222222';

// A throw-away VM: a root directory, fake commands that log what they were asked, and a way to make one fail.
function vm() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nishant-vm-'));
  const bin = path.join(dir, 'bin');
  const log = path.join(dir, 'calls.log');
  fs.mkdirSync(bin);
  fs.writeFileSync(log, '');
  const fake = (name, body) => { fs.writeFileSync(path.join(bin, name), `#!/bin/bash\necho "${name} $*" >> "${log}"\n${body}\n`, { mode: 0o755 }); };
  // FAIL names the step that fails: "validate", "reload", "restart", "health"; "restart-once" fails only the first restart.
  fake('systemctl', `case "$FAIL:$1" in reload:reload) exit 1;; restart:restart) exit 1;; restart-once:restart) c="${dir}/restarts"; n=$(cat "$c" 2>/dev/null || echo 0); echo $((n+1)) > "$c"; [ "$n" -eq 0 ] && exit 1;; esac; exit 0`);
  fake('caddy', `[ "$FAIL" = validate ] && exit 1; exit 0`);
  fake('curl', `[ "$FAIL" = health ] && exit 22; [ "$FAIL" = health-after-restart ] && [ -e "${dir}/restarted" ] && exit 22; exit 0`);
  const upload = (sha, extra = {}) => {
    const base = path.join(dir, 'incoming', sha);
    const files = {
      'site/index.html': `<html>${sha}</html>`, 'server/index.mjs': '', 'server/app.mjs': '', 'lib/index.mjs': '', 'content/profile.json': '{}',
      'meta/headers.caddy': '(hire_header) {\n\theader X-Hire-Me "x@example.test"\n}\n(page_csp) {\n\theader Content-Security-Policy "default-src \'none\'"\n}\n',
      ...extra,
    };
    for (const [f, body] of Object.entries(files)) {
      if (body === null) continue;
      fs.mkdirSync(path.dirname(path.join(base, f)), { recursive: true });
      fs.writeFileSync(path.join(base, f), body);
    }
    return base;
  };
  const run = (script, args, env = {}) => spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    env: { PATH: `${bin}:${process.env.PATH}`, NISHANT_ROOT: dir, CADDYFILE: path.join(dir, 'Caddyfile'), HEALTH_DELAY: '0', HEALTH_TRIES: '3', ...env },
  });
  const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
  const current = () => (fs.existsSync(path.join(dir, 'current')) ? path.basename(fs.readlinkSync(path.join(dir, 'current'))) : null);
  return { dir, upload, run, calls, current, releases: () => (fs.existsSync(path.join(dir, 'releases')) ? fs.readdirSync(path.join(dir, 'releases')).sort() : []) };
}
const activate = (v, sha, env) => v.run(ACTIVATE, [sha], env);

// ---------- activation ----------

test('activate: copies the upload, swaps the symlink, validates, reloads Caddy, restarts Node, health-checks, tidies up', () => {
  const v = vm();
  v.upload(SHA_A);
  const r = activate(v, SHA_A);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(v.current(), SHA_A);
  assert.equal(fs.readFileSync(path.join(v.dir, 'current', 'site', 'index.html'), 'utf8'), `<html>${SHA_A}</html>`);
  assert.deepEqual(v.calls(), ['caddy validate --config ' + path.join(v.dir, 'Caddyfile') + ' --adapter caddyfile', 'systemctl reload caddy', 'systemctl restart nishant.service', 'curl -fsS --max-time 3 -A curl/healthcheck -o /dev/null http://127.0.0.1:8080/projects']);
  assert.ok(!fs.existsSync(path.join(v.dir, 'incoming', SHA_A)), 'the upload is removed');
  assert.ok(!fs.existsSync(path.join(v.dir, 'current.new')) && !fs.existsSync(path.join(v.dir, 'releases', `${SHA_A}.tmp`)));
  assert.match(r.stdout, /is live/);
});

test('activate: the second release replaces the first and the first is kept for rollback', () => {
  const v = vm();
  v.upload(SHA_A); activate(v, SHA_A);
  v.upload(SHA_B);
  assert.equal(activate(v, SHA_B).status, 0);
  assert.equal(v.current(), SHA_B);
  assert.deepEqual(v.releases(), [SHA_A, SHA_B].sort());
});

test('activate: a failed Caddy validation puts the previous release back and exits 1', () => {
  const v = vm();
  v.upload(SHA_A); activate(v, SHA_A);
  v.upload(SHA_B);
  const r = activate(v, SHA_B, { FAIL: 'validate' });
  assert.equal(r.status, 1);
  assert.equal(v.current(), SHA_A);
  assert.match(r.stderr, /failed; putting back/);
  // After the first release's four calls: the failed validation stops everything, then only the rollback's reload and restart.
  assert.deepEqual(v.calls().slice(4), ['caddy validate --config ' + path.join(v.dir, 'Caddyfile') + ' --adapter caddyfile', 'systemctl reload caddy', 'systemctl restart nishant.service']);
});

test('activate: a Node server that never answers is rolled back, with Caddy and Node reloaded onto the old release', () => {
  const v = vm();
  v.upload(SHA_A); activate(v, SHA_A);
  fs.writeFileSync(path.join(v.dir, 'calls.log'), '');
  v.upload(SHA_B);
  const r = activate(v, SHA_B, { FAIL: 'health' });
  assert.equal(r.status, 1);
  assert.equal(v.current(), SHA_A);
  assert.match(r.stderr, /did not answer/);
  const calls = v.calls();
  assert.equal(calls.filter((c) => c === 'systemctl restart nishant.service').length, 2, 'restarted for the new release, then for the old');
  assert.equal(calls.filter((c) => c === 'systemctl reload caddy').length, 2);
  assert.equal(calls.filter((c) => c.startsWith('curl')).length, 3, 'three health tries');
});

test('activate: a failing systemctl restart or reload rolls back too', () => {
  for (const fail of ['restart-once', 'reload']) {
    const v = vm();
    v.upload(SHA_A); activate(v, SHA_A);
    v.upload(SHA_B);
    const r = activate(v, SHA_B, { FAIL: fail });
    assert.equal(r.status, 1, fail);
    assert.equal(v.current(), SHA_A, fail);
  }
});

test('activate: the very first release has nothing to roll back to and says so by failing', () => {
  const v = vm();
  v.upload(SHA_A);
  const r = activate(v, SHA_A, { FAIL: 'health' });
  assert.equal(r.status, 1);
});

test('activate: re-running the live release only reloads the services', () => {
  const v = vm();
  v.upload(SHA_A); activate(v, SHA_A);
  v.upload(SHA_A);
  const r = activate(v, SHA_A);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already live/);
  assert.equal(v.current(), SHA_A);
});

test('activate: refuses a bad name, a missing upload, an incomplete upload, symlinks and a snippet without the headers', () => {
  const v = vm();
  for (const bad of ['', '../etc', 'ABCDEF1', 'abc', 'aaaaaaa; rm -rf /', 'g'.repeat(10), 'a'.repeat(41)]) {
    const r = activate(v, bad);
    assert.equal(r.status, 1, JSON.stringify(bad));
    assert.match(r.stderr, /bad release name/, JSON.stringify(bad));
  }
  assert.match(activate(v, SHA_A).stderr, /nothing was uploaded/);
  v.upload(SHA_A, { 'site/index.html': null });
  assert.match(activate(v, SHA_A).stderr, /site\/index\.html is missing/);
  fs.rmSync(path.join(v.dir, 'incoming'), { recursive: true });
  const base = v.upload(SHA_A);
  fs.symlinkSync('/etc/passwd', path.join(base, 'site', 'leak'));
  assert.match(activate(v, SHA_A).stderr, /symlinks are not allowed/);
  fs.rmSync(path.join(v.dir, 'incoming'), { recursive: true });
  v.upload(SHA_A, { 'meta/headers.caddy': '(page_csp) {\n\theader Content-Security-Policy "x"\n}\n' });
  assert.match(activate(v, SHA_A).stderr, /no X-Hire-Me/);
  fs.rmSync(path.join(v.dir, 'incoming'), { recursive: true });
  v.upload(SHA_A, { 'meta/headers.caddy': '(hire_header) {\n\theader X-Hire-Me "x"\n}\n' });
  assert.match(activate(v, SHA_A).stderr, /no Content-Security-Policy/);
  assert.equal(v.current(), null, 'nothing went live');
  assert.deepEqual(v.calls(), [], 'no service was touched');
});

test('activate: keeps the newest N releases, never the live one or the previous one', () => {
  const v = vm();
  const names = Array.from({ length: 7 }, (_, i) => `${String(i + 1).repeat(7)}`);
  names.forEach((n, i) => {
    v.upload(n);
    assert.equal(activate(v, n, { NISHANT_KEEP: '3' }).status, 0);
    const when = new Date(Date.now() - (names.length - i) * 60_000);
    fs.utimesSync(path.join(v.dir, 'releases', n), when, when); // older ones are older
  });
  assert.equal(v.current(), names.at(-1));
  assert.ok(v.releases().includes(names.at(-1)));
  assert.ok(v.releases().length <= 4, v.releases().join(' '));
  assert.ok(!v.releases().includes(names[0]));
});

// ---------- the forced command ----------

function wrapper(command, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nishant-wrap-'));
  const log = path.join(dir, 'log');
  const fake = (name) => { fs.writeFileSync(path.join(dir, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n`, { mode: 0o755 }); return path.join(dir, name); };
  const r = spawnSync('sh', [DEPLOY], { encoding: 'utf8', env: { PATH: process.env.PATH, RRSYNC: fake('rrsync'), SUDO: fake('sudo'), ACTIVATE: '/usr/local/sbin/nishant-activate', SSH_ORIGINAL_COMMAND: command, ...extra } });
  return { ...r, log: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim() : '' };
}

test('forced command: rsync goes to rrsync locked to the incoming directory', () => {
  const r = wrapper('rsync --server -vlogDtprze.iLsfxCIvu --delete . aaaaaaa1/site/');
  assert.equal(r.status, 0);
  assert.equal(r.log, 'rrsync /srv/nishant/incoming');
});

test('forced command: "activate <hash>" runs the root script through sudo -n, with that one argument', () => {
  const r = wrapper(`activate ${SHA_A}`);
  assert.equal(r.status, 0);
  assert.equal(r.log, `sudo -n /usr/local/sbin/nishant-activate ${SHA_A}`);
});

test('forced command: everything else is refused and nothing is run', () => {
  const refused = ['', 'ls', 'bash', 'sh -c id', 'cat /etc/passwd', 'rsync', 'rsync --server', 'scp -t /tmp', 'sftp', 'activate', 'activate ', 'activate ABC', 'activate abc123; id', 'activate abc 123', 'activate ../x', 'activate $(id)', 'activate `id`', 'ACTIVATE abc1234', 'activate\tabc1234'];
  for (const c of refused) {
    const r = wrapper(c);
    assert.equal(r.status, 1, JSON.stringify(c));
    assert.equal(r.log, '', `${JSON.stringify(c)} ran something`);
  }
});

test('forced command: with no SSH_ORIGINAL_COMMAND (an interactive login) it refuses', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nishant-wrap-'));
  const r = spawnSync('sh', [DEPLOY], { encoding: 'utf8', env: { PATH: process.env.PATH, RRSYNC: '/bin/false', SUDO: '/bin/false' }, cwd: dir });
  assert.equal(r.status, 1);
});

// ---------- the files that go with them ----------

test('systemd units: the socket owns 127.0.0.1:8080, the service is unprivileged, restarts on failure and is hardened', () => {
  const socket = fs.readFileSync(path.join(root, 'deploy', 'systemd', 'nishant.socket'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'deploy', 'systemd', 'nishant.service'), 'utf8');
  assert.match(socket, /^ListenStream=127\.0\.0\.1:8080$/m);
  assert.match(socket, /^Accept=no$/m);
  assert.match(service, /^User=nishant$/m);
  assert.doesNotMatch(service, /^User=root$/m);
  assert.match(service, /^Restart=on-failure$/m);
  assert.match(service, /^Requires=nishant\.socket$/m);
  assert.match(service, /^ExecStart=\/usr\/bin\/node \/srv\/nishant\/current\/server\/index\.mjs$/m);
  for (const k of ['NoNewPrivileges=yes', 'ProtectSystem=strict', 'ProtectHome=yes', 'PrivateTmp=yes', 'PrivateDevices=yes', 'RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX', 'CapabilityBoundingSet=', 'ReadOnlyPaths=/srv/nishant']) assert.ok(service.split('\n').includes(k), k);
  assert.ok(!/^MemoryDenyWriteExecute=yes/m.test(service), 'V8 needs W+X memory');
});

test('sudoers lets the deploy user run only the activation script, with a hash argument', () => {
  const lines = fs.readFileSync(path.join(root, 'deploy', 'vm', 'sudoers.nishant'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  assert.deepEqual(lines, ['deploy ALL=(root) NOPASSWD: /usr/local/sbin/nishant-activate [0-9a-f]*']);
});

test('the example authorized_keys line is restricted and forced to the wrapper', () => {
  const line = fs.readFileSync(path.join(root, 'deploy', 'vm', 'authorized_keys.example'), 'utf8').split('\n').find((l) => l && !l.startsWith('#'));
  assert.match(line, /^restrict,command="\/usr\/local\/bin\/nishant-deploy" ssh-ed25519 /);
});

test('scripts are syntactically valid and executable', () => {
  for (const [shell, file] of [['bash', ACTIVATE], ['sh', DEPLOY]]) {
    assert.equal(spawnSync(shell, ['-n', file]).status, 0, file);
    assert.ok(fs.statSync(file).mode & 0o111, `${file} is not executable`);
  }
});
