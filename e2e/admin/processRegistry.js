import { spawnSync } from 'node:child_process';

// Shared, module-scoped state between globalSetup.js and globalTeardown.js.
export const registry = {
  mongoProcess: null,
  backendProcess: null,
  frontendProcess: null,
};

export const PORTS = {
  // Deliberately different from the app's own documented defaults so this suite never collides with a developer's own
  frontend: 5183,
  backend: 4410,
};

export function killProcess(proc, label) {
  return new Promise((resolve) => {
    if (!proc || proc.exitCode !== null || proc.killed) return resolve();

    const timer = setTimeout(() => {
      console.warn(`[e2e] ${label} (pid ${proc.pid}) did not exit after SIGTERM, forcing.`);
      forceKill(proc.pid);
    }, 5000);
    proc.once('exit', () => { clearTimeout(timer); resolve(); });

    // On Windows, a process spawned with { shell: true } runs under a cmd.exe wrapper
    if (process.platform === 'win32') {
      forceKill(proc.pid);
    } else {
      try { proc.kill('SIGTERM'); } catch { clearTimeout(timer); resolve(); }
    }
  });
}

function forceKill(pid) {
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/pid', String(pid), '/T', '/F']); } catch { /* best-effort */ }
  } else {
    try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
  }
}
