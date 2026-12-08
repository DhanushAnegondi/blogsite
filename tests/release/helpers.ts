import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';

// The release scripts against a stand-in server: only status codes matter, so one handler answers every route.
const script = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url)).replaceAll('\\', '/');
let server: Server | undefined;

export async function serve(overrides: Record<string, number> = {}): Promise<string> {
  server = createServer((req, res) => {
    const path = req.url ?? '/';
    res.statusCode = overrides[path] ?? (path === '/no-signal-probe' ? 404 : 200);
    res.end(path === '/search-index.json' ? JSON.stringify({ records: [{ kind: 'article', slug: 'a' }] }) : 'x');
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export const closeServer = () => new Promise<void>((r) => (server ? server.close(() => r()) : r()));

// Async on purpose: the stand-in server lives in this process, a blocking spawn would starve it.
export const run = (file: string, env: Record<string, string>) =>
  new Promise<{ status: number | null; stdout: string }>((resolve) => {
    const child = spawn('bash', [script(file)], { env: { ...process.env, ...env }, timeout: 60_000 });
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.on('close', (status) => resolve({ status, stdout }));
  });
