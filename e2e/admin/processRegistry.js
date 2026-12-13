import { spawnSync } from 'node:child_process';

// Shared, module-scoped state between globalSetup.js and globalTeardown.js.
// Playwright loads both files in the same Node process for one `playwright
// test` invocation, so this module instance is genuinely shared between
// them — globalTeardown needs the exact child-process handles globalSetup
// created, not a re-derived guess, to shut everything down cleanly.
export const registry = {
  mongoProcess: null,
  backendProcess: null,
  frontendProcess: null,
};

export const PORTS = {
  // Deliberately different from the app's own documented defaults
  // (5173/4000) so this suite never collides with a developer's own
  // already-running `npm run dev` / `cd server && npm run dev`.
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

    // On Windows, a process spawned with { shell: true } runs under a
    // cmd.exe wrapper — killing that wrapper's pid (what proc.kill()
    // targets) never reaches the real child it launched (npx/vite, in
    // this suite's case), leaving it listening on its port forever. Found
    // directly: a prior run's backend/frontend survived globalTeardown and
    // blocked the next run's ports with EADDRINUSE. taskkill's /T kills
    // the whole process tree, not just the top pid, which actually works.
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
