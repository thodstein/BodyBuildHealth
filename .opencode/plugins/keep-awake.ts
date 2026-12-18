/**
 * Keep-awake guard for BodyBuildHealth (OpenCode V2 plugin).
 *
 * While any agent session is executing, holds a Windows execution-state request
 * (ES_CONTINUOUS | ES_SYSTEM_REQUIRED via `scripts/keep-awake.ps1`) so the machine does not enter
 * idle sleep during long agent runs. The display may still turn off; processes keep working.
 * The request is released when every session becomes idle.
 *
 * Works on Windows only; on other platforms it is a no-op.
 *
 * Loaded automatically from `.opencode/plugins/`.
 */
import { Plugin } from '@opencode/plugin';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const KEEPER_SCRIPT = join('scripts', 'keep-awake.ps1');
const EXECUTION_EVENTS = [
  'session.execution.started',
  'session.execution.succeeded',
  'session.execution.failed',
  'session.execution.interrupted',
] as const;

export default Plugin.define({
  id: 'keep-awake',
  async setup(ctx) {
    if (process.platform !== 'win32') return;

    const cwd = ctx.location.directory;
    const script = join(cwd, KEEPER_SCRIPT);
    const active = new Set<string>();
    const abort = new AbortController();
    let keeper: ChildProcess | null = null;

    const ensureKeeper = () => {
      if (keeper && keeper.exitCode === null && !keeper.killed) return;
      if (!existsSync(script)) {
        console.error(`[keep-awake] script not found: ${script}`);
        return;
      }
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          script,
          '-ParentPid',
          String(process.pid),
        ],
        { windowsHide: true, stdio: 'ignore' },
      );
      child.on('error', (error) => {
        console.error('[keep-awake] failed to start keeper:', error);
        if (keeper === child) keeper = null;
      });
      child.on('exit', (code) => {
        if (keeper !== child) return; // stopped on purpose by release()
        keeper = null;
        if (code !== 0) console.error(`[keep-awake] keeper exited unexpectedly (code ${code})`);
      });
      child.unref();
      keeper = child;
      console.log(`[keep-awake] holding system awake (active sessions: ${active.size})`);
    };

    const release = () => {
      if (!keeper) return;
      const child = keeper;
      keeper = null;
      try {
        child.kill();
      } catch (error) {
        console.error('[keep-awake] failed to stop keeper:', error);
      }
      console.log('[keep-awake] released, no active sessions');
    };

    const start = (sessionID: string | undefined) => {
      if (!sessionID) return;
      active.add(sessionID);
      ensureKeeper();
    };

    const finish = (sessionID: string | undefined) => {
      if (!sessionID) return;
      active.delete(sessionID);
      if (active.size === 0) release();
    };

    // Fallback arm: the context hook runs before every model call of the agent loop, so an
    // execution that started before the plugin loaded is still protected from its next step.
    const contextRegistration = await ctx.session.hook('context', (event) => {
      start(event.sessionID);
    });

    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          types: [...EXECUTION_EVENTS],
          signal: abort.signal,
        })) {
          const sessionID = event.data?.sessionID;
          if (!sessionID) continue;
          if (event.type === 'session.execution.started') start(sessionID);
          else finish(sessionID);
        }
      } catch (error) {
        if (!abort.signal.aborted) console.error('[keep-awake] event loop stopped:', error);
      }
    })();

    return async () => {
      abort.abort();
      await contextRegistration.dispose();
      release();
    };
  },
});
