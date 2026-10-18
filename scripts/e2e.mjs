import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playWsGame } from './e2e/wsGame.mjs';
import { playBrowserGame } from './e2e/browserGame.mjs';

const OUT = process.env.E2E_OUT ?? join(tmpdir(), 'hexlands-e2e');
const SERVER_BOOT_MS = 30_000;
const SERVER_FAILURE = /failed in room/;

const WS_SCENARIOS = [
  { expansion: 'base', players: 3 },
  { expansion: 'base', players: 4 },
  { expansion: 'base', players: 6 },
  { expansion: 'ck', players: 3 },
  { expansion: 'ck', players: 4 },
  { expansion: 'ck', players: 5 },
];

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function startServer(port, log) {
  const child = spawn('npm', ['run', 'start', '-w', '@hexlands/server'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const failures = [];
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), SERVER_BOOT_MS);
    const watch = (chunk) => {
      const text = chunk.toString();
      log.write(text);
      if (SERVER_FAILURE.test(text)) failures.push(text.trim().split('\n')[0]);
      if (text.includes(`localhost:${port}`)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on('data', watch);
    child.stderr.on('data', watch);
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)));
  });
  return { ready, failures, stop: () => process.kill(-child.pid, 'SIGTERM') };
}

const label = ({ expansion, players }) => `ws ${expansion === 'ck' ? 'C&K' : 'Base'} ${players}p`;

function report(name, { failures, summary }) {
  const verdict = failures.length === 0 ? 'PASS' : 'FAIL';
  const facts = Object.entries(summary).map(([k, v]) => `${k}=${v}`).join(' ');
  console.log(`${verdict} ${name}: ${facts}`);
  for (const why of failures) console.log(`    - ${why}`);
  return failures.length === 0;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const build = spawnSync('npm', ['run', 'build', '-w', '@hexlands/client'], { stdio: ['ignore', 'pipe', 'inherit'] });
  if (build.status !== 0) {
    console.log('FAIL client build');
    process.exit(1);
  }
  const port = await freePort();
  const log = createWriteStream(join(OUT, 'server.log'));
  const server = startServer(port, log);
  await server.ready;
  const base = `http://localhost:${port}`;
  console.log(`server on ${base}, artifacts in ${OUT}`);

  let ok = true;
  try {
    const only = process.env.E2E_ONLY;
    const runs = WS_SCENARIOS.filter((s) => !only || label(s).startsWith(only)).map(async (s) => {
      const result = await playWsGame({ base, ...s }).catch((e) => ({ failures: [String(e?.stack ?? e)], summary: {} }));
      ok = report(label(s), result) && ok;
    });
    if (!only || 'browser Base 3p'.startsWith(only)) {
      runs.push(
        playBrowserGame({ base, out: OUT })
          .catch((e) => ({ failures: [String(e?.stack ?? e)], summary: {} }))
          .then((result) => {
            ok = report('browser Base 3p', result) && ok;
          }),
      );
    }
    await Promise.all(runs);
  } finally {
    server.stop();
    log.end();
  }
  const serverOk = report('server log', { failures: server.failures, summary: { errors: server.failures.length } });
  process.exit(ok && serverOk ? 0 : 1);
}

await main();
