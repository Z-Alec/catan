import { defaultOptions, startServer } from './server.js';

const server = await startServer(defaultOptions(process.env));
console.log(`Hexlands listening on http://localhost:${server.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void server.close().then(() => process.exit(0));
  });
}
