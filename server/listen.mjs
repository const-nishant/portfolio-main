// Where the server listens. Under systemd socket activation (deploy/systemd/nishant.socket) the listening
// socket is owned by systemd and handed over as file descriptor 3; the server then keeps no port of its own,
// and a restart never refuses a connection: they wait in the socket until the new process accepts them.
// Otherwise PORT (default 8080) and HOST (default 127.0.0.1).
const SD_LISTEN_FDS_START = 3;

export function listenTarget(env = process.env, pid = process.pid) {
  if (Number(env.LISTEN_PID) === pid && Number(env.LISTEN_FDS) >= 1) return { fd: SD_LISTEN_FDS_START, activated: true };
  const port = env.PORT === undefined || env.PORT === '' ? 8080 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`PORT must be a number from 0 to 65535, got "${env.PORT}"`);
  return { port, host: env.HOST || '127.0.0.1', activated: false };
}

/** Stop accepting, let requests in flight finish, close idle keep-alive connections, then exit. */
export function shutdownOnSignals(server, { timeoutMs = 10_000, exit = process.exit, signals = ['SIGTERM', 'SIGINT'] } = {}) {
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: finishing requests in flight, then exiting`);
    const timer = setTimeout(() => { console.error('requests still open after the timeout, exiting anyway'); exit(1); }, timeoutMs);
    timer.unref();
    server.close(() => exit(0));
    server.closeIdleConnections();
  };
  for (const s of signals) process.on(s, stop);
  return stop;
}
