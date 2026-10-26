import { spawn, spawnSync } from 'node:child_process';
import { connect } from 'node:net';

const PORT = process.env.PORT ?? '3000';
const TUNNEL_URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

if (spawnSync('cloudflared', ['--version']).error) {
  console.error('cloudflared is not installed. Install it with:\n\n  brew install cloudflared\n');
  process.exit(1);
}

const build = spawnSync('npm', ['run', 'build', '-w', '@hexlands/client'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const isListening = (port) =>
  new Promise((resolve) => {
    const socket = connect(Number(port), '127.0.0.1');
    socket.once('connect', () => resolve(socket.end() && true));
    socket.once('error', () => resolve(false));
  });

const server = (await isListening(PORT))
  ? (console.log(`Reusing the Hexlands server already running on port ${PORT}.`), null)
  : spawn('npm', ['run', 'start', '-w', '@hexlands/server'], {
      stdio: 'inherit',
      env: { ...process.env, PORT },
    });

const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

let announced = false;
const announce = (chunk) => {
  const url = chunk.toString().match(TUNNEL_URL_PATTERN)?.[0];
  if (!url || announced) return;
  announced = true;
  console.log(`\n  Share this with your friends:  ${url}\n  Create a room there and send them the room link.\n`);
};
tunnel.stdout.on('data', announce);
tunnel.stderr.on('data', announce);

const stop = () => {
  tunnel.kill();
  server?.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
tunnel.on('exit', stop);
server?.on('exit', stop);
