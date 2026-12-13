// Shared helpers for globalSetup.js / globalTeardown.js.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SERVER_DIR = path.join(ROOT_DIR, 'server');

export async function waitForHttp(url, { timeoutMs = 30_000, intervalMs = 300 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out waiting for ${url} to respond OK: ${lastErr?.message}`);
}

// Spawns a child process and resolves once a line matching `readyPattern`
// appears on its stdout — used for the ephemeral mongod helper, whose
// readiness can't be polled over HTTP.
export function spawnAndWaitForStdout(command, args, { cwd, env, readyPattern, timeoutMs = 30_000, label }) {
  return new Promise((resolve, reject) => {
    // No shell: these are always plain `node` invocations, directly
    // executable on every platform. Running through a shell wrapper on
    // Windows would make the spawned pid untrackable for a clean kill.
    const proc = spawn(command, args, { cwd, env: { ...process.env, ...env } });
    let buffer = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error(`[e2e] ${label} did not become ready within ${timeoutMs}ms. Output so far:\n${buffer}`)); }
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const match = buffer.match(readyPattern);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc, match });
      }
    });
    proc.stderr.on('data', (chunk) => { process.stderr.write(`[${label}] ${chunk}`); });
    proc.on('exit', (code) => {
      if (!settled) { settled = true; clearTimeout(timer); reject(new Error(`[e2e] ${label} exited early with code ${code}. Output so far:\n${buffer}`)); }
    });
    proc.on('error', (err) => {
      if (!settled) { settled = true; clearTimeout(timer); reject(err); }
    });
  });
}

// Runs a one-off script to completion (used for seeding) — rejects on a
// non-zero exit code.
export function runToCompletion(command, args, { cwd, env, label, timeoutMs = 30_000 }) {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { cwd, env: { ...process.env, ...env } });
    let buffer = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`[e2e] ${label} did not finish within ${timeoutMs}ms. Output so far:\n${buffer}`));
    }, timeoutMs);
    proc.stdout.on('data', (chunk) => { buffer += chunk.toString(); });
    proc.stderr.on('data', (chunk) => { process.stderr.write(`[${label}] ${chunk}`); });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(); else reject(new Error(`[e2e] ${label} exited with code ${code}. Output so far:\n${buffer}`));
    });
    proc.on('error', (err) => { clearTimeout(timer); reject(err); });
  });
}
