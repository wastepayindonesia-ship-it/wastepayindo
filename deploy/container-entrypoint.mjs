import { lstatSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

/** Validate the actual runtime mount, not only next.config at build time. */
export function assertSafePublicOrigin(root) {
  const stat = lstatSync(root);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Unsafe public origin');
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name.toLowerCase() === 'uploads' || entry.isSymbolicLink()) throw new Error('Unsafe public origin');
    if (entry.isDirectory()) assertSafePublicOrigin(path.join(root, entry.name));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { assertSafePublicOrigin(path.resolve('public')); }
  catch { console.error(JSON.stringify({ event: 'container-refused', reason: 'unsafe-public-origin' })); process.exit(1); }
  const [command, ...args] = process.argv.slice(2);
  if (!command) process.exit(1);
  const child = spawn(command, args, { stdio: 'inherit', shell: false });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
  child.on('error', () => { console.error(JSON.stringify({ event: 'child-start-failed' })); process.exitCode = 1; });
  child.on('exit', (code, signal) => { process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 143); });
}
