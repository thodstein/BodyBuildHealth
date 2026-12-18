/**
 * System guard for BodyBuildHealth (OpenCode V2 plugin).
 *
 * Two jobs, both Windows-only (no-op elsewhere):
 *
 * 1. Auto-close stuck processes. A periodic probe (`scripts/system-probe.ps1`) returns CPU / RAM /
 *    GPU / disk load and the process table. The guard kills only OpenCode-owned leftovers:
 *      - processes inside the OpenCode process tree that report `Responding = false` for several
 *        consecutive samples (hung GUI children);
 *      - orphaned helper processes (headless Chrome, vitest/tsc/npm workers, ...) whose parent is
 *        gone, that no longer belong to any live OpenCode process and stay idle.
 *    Servers, the desktop app, `keep-awake` and the probe itself are never touched.
 *
 * 2. Spread load instead of hammering one resource. Heavy shell commands (`vitest`, `tsc`,
 *    `vite build`, `npm run/install`, `npx`, headless Chrome, OCR, emulator, ...) go through a
 *    soft queue: at most `heavyLimit` at a time, and a command waits while RAM / CPU / GPU / disk
 *    pressure is above thresholds. Waits are bounded by `waitMaxSec`, so nothing deadlocks.
 *
 * Tools (namespace `system`): status, config, cleanup.
 * Tunables live in plugin storage (`systemGuard`), defaults below.
 *
 * Loaded automatically from `.opencode/plugins/`.
 */
import { Plugin } from '@opencode/plugin';
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface ProcInfo {
  pid: number;
  ppid: number;
  name: string;
  ageS: number;
  cpu: number;
  wsMB: number;
  ioKBps: number;
  responding: boolean;
  cmd: string;
}

interface GpuInfo {
  name: string;
  utilPct: number;
  vramUsedMB: number;
  vramTotalMB: number;
  tempC: number;
}

interface DiskInfo {
  drive: string;
  totalGB: number;
  freeGB: number;
}

interface Snapshot {
  time: string;
  cpuPct: number;
  cpuLogical: number;
  ramTotalMB: number;
  ramAvailMB: number;
  ramUsedPct: number;
  commitPct: number;
  gpu: GpuInfo | null;
  disks: DiskInfo[];
  diskBusyPct: number;
  diskQueue: number;
  procs: ProcInfo[];
}

interface GuardConfig {
  enabled: boolean;
  autoKill: boolean;
  heavyLimit: number;
  waitMaxSec: number;
  intervalSec: number;
  ramAvailMinMB: number;
  ramUsedHotPct: number;
  cpuHotPct: number;
  gpuHotPct: number;
  diskBusyHotPct: number;
  diskFreeWarnGB: number;
  hangSamples: number;
  orphanIdleSamples: number;
  orphanMinAgeSec: number;
}

interface KillRecord {
  time: string;
  pid: number;
  name: string;
  kind: 'hung' | 'orphan' | 'manual';
  detail: string;
  tree: number[];
}

interface Registration {
  dispose(): Promise<void>;
}

const STORAGE_KEY = 'systemGuard';
const PROBE_SCRIPT = join('scripts', 'system-probe.ps1');
const LOG_FILE = join(tmpdir(), 'opencode-system-guard.log');
const STATE_FILE = join(tmpdir(), 'opencode-system-guard.state.json');

const DEFAULT_CONFIG: GuardConfig = {
  enabled: true,
  autoKill: true,
  heavyLimit: 2,
  waitMaxSec: 30,
  intervalSec: 60,
  ramAvailMinMB: 350,
  ramUsedHotPct: 94,
  cpuHotPct: 93,
  gpuHotPct: 97,
  diskBusyHotPct: 95,
  diskFreeWarnGB: 3,
  hangSamples: 2,
  orphanIdleSamples: 2,
  orphanMinAgeSec: 120,
};

const CONFIG_LIMITS: Record<keyof GuardConfig, [number, number]> = {
  enabled: [0, 1],
  autoKill: [0, 1],
  heavyLimit: [1, 8],
  waitMaxSec: [0, 600],
  intervalSec: [20, 600],
  ramAvailMinMB: [64, 4096],
  ramUsedHotPct: [50, 99],
  cpuHotPct: [50, 99],
  gpuHotPct: [50, 99],
  diskBusyHotPct: [50, 99],
  diskFreeWarnGB: [1, 100],
  hangSamples: [1, 10],
  orphanIdleSamples: [1, 10],
  orphanMinAgeSec: [5, 3600],
};

const OPENCODE_ROOTS = /^(opencode-cli|opencode|opencode-pty|OpenCode)\.exe$/i;
const PROTECTED_NAMES = new Set([
  'opencode-cli.exe',
  'opencode.exe',
  'opencode-pty.exe',
  'OpenCode.exe',
  'conhost.exe',
  'csrss.exe',
  'wininit.exe',
  'services.exe',
  'lsass.exe',
  'smss.exe',
  'winlogon.exe',
  'explorer.exe',
  'dwm.exe',
  'fontdrvhost.exe',
  'sihost.exe',
  'taskhostw.exe',
  'searchhost.exe',
  'textinputhost.exe',
  'applicationframehost.exe',
  'system',
  'registry',
  'memory compression',
]);
const PROTECTED_CMD = /keep-awake\.ps1|system-probe\.ps1/i;
const ORPHAN_NAME =
  /^(node|chrome|msedge|powershell|pwsh|cmd|esbuild|tesseract|java|qemu-system-x86_64|bun|deno|python|python3)\.exe$/i;
const ORPHAN_CMD =
  /chrome-devtools-mcp|playwright|vitest|\bvite\b|typescript|\btsc\b|npm-cli|npm\\bin|tesseract|opencode|mediapipe|esbuild|bunx|\btsx\b/i;
const HEAVY_CMD =
  /\b(vitest|playwright|chrome-devtools|tesseract|esbuild|webpack|rollup|gradlew?|emulator|storybook|tsc)\b|\bvite\s+build\b|\bcap\s+(sync|run)\b|\badb\b|\bnpm(\.cmd)?\s+(run|test|install|ci|exec)\b|\bnpx\s+(?!(-y\s+)?prettier\b)|\bnode\s+--max-old-space-size|\bnode\s+scripts[\\/]/i;

function clampNumber(value: unknown, fallback: number, key: keyof GuardConfig): number {
  const [min, max] = CONFIG_LIMITS[key];
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function sanitizeConfig(raw: unknown, base: GuardConfig): GuardConfig {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const next: GuardConfig = { ...base };
  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (typeof input.autoKill === 'boolean') next.autoKill = input.autoKill;
  for (const key of Object.keys(CONFIG_LIMITS) as (keyof GuardConfig)[]) {
    if (key === 'enabled' || key === 'autoKill') continue;
    if (input[key] !== undefined) next[key] = clampNumber(input[key], base[key], key);
  }
  return next;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logLine(text: string): void {
  try {
    if (existsSync(LOG_FILE) && statSync(LOG_FILE).size > 256 * 1024) writeFileSync(LOG_FILE, '', 'utf8');
    appendFileSync(LOG_FILE, `${new Date().toISOString()} ${text}\n`, 'utf8');
  } catch {
    // logging must never break the guard
  }
}

function isProtected(proc: ProcInfo): boolean {
  return PROTECTED_NAMES.has(proc.name.toLowerCase()) || PROTECTED_CMD.test(proc.cmd);
}

interface Analysis {
  byPid: Map<number, ProcInfo>;
  children: Map<number, number[]>;
  roots: number[];
  related: Set<number>;
  hung: ProcInfo[];
  orphans: ProcInfo[];
}

function analyze(snapshot: Snapshot, orphanMinAgeSec = 120): Analysis {
  const byPid = new Map<number, ProcInfo>();
  const children = new Map<number, number[]>();
  for (const proc of snapshot.procs) {
    byPid.set(proc.pid, proc);
    const list = children.get(proc.ppid);
    if (list) list.push(proc.pid);
    else children.set(proc.ppid, [proc.pid]);
  }

  const roots = snapshot.procs.filter((proc) => OPENCODE_ROOTS.test(proc.name)).map((proc) => proc.pid);
  const related = new Set<number>(roots);
  const stack = [...roots];
  while (stack.length > 0) {
    const pid = stack.pop();
    if (pid === undefined) continue;
    for (const child of children.get(pid) ?? []) {
      if (related.has(child)) continue;
      related.add(child);
      stack.push(child);
    }
    const proc = byPid.get(pid);
    if (proc && proc.ppid > 0 && byPid.has(proc.ppid) && !related.has(proc.ppid)) {
      related.add(proc.ppid);
      stack.push(proc.ppid);
    }
  }

  const hung: ProcInfo[] = [];
  const orphans: ProcInfo[] = [];
  for (const proc of snapshot.procs) {
    if (related.has(proc.pid)) {
      if (!isProtected(proc) && proc.responding === false) hung.push(proc);
      continue;
    }
    if (!ORPHAN_NAME.test(proc.name) || !ORPHAN_CMD.test(proc.cmd)) continue;
    if (proc.ppid === 0 || byPid.has(proc.ppid)) continue;
    if (proc.ageS < orphanMinAgeSec) continue;
    orphans.push(proc);
  }
  return { byPid, children, roots, related, hung, orphans };
}

function isIdle(proc: ProcInfo): boolean {
  return proc.cpu <= 1 && proc.ioKBps <= 64;
}

function pressure(snapshot: Snapshot | null, cfg: GuardConfig): string[] {
  if (!snapshot) return [];
  const hot: string[] = [];
  if (snapshot.ramAvailMB < cfg.ramAvailMinMB || snapshot.ramUsedPct >= cfg.ramUsedHotPct) {
    hot.push(`ram(avail ${snapshot.ramAvailMB}MB, used ${snapshot.ramUsedPct}%)`);
  }
  if (snapshot.gpu && snapshot.gpu.utilPct >= cfg.gpuHotPct) hot.push(`gpu(${snapshot.gpu.utilPct}%)`);
  if (snapshot.diskBusyPct >= cfg.diskBusyHotPct) hot.push(`ssd(${snapshot.diskBusyPct}%)`);
  return hot;
}

function subtreePids(analysis: Analysis, pid: number): number[] {
  const out: number[] = [];
  const stack = [pid];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    out.push(current);
    for (const child of analysis.children.get(current) ?? []) stack.push(child);
  }
  return out;
}

function formatMB(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

export default Plugin.define({
  id: 'system-guard',
  async setup(ctx) {
    if (process.platform !== 'win32') return;

    const cwd = ctx.location.directory;
    const probeScript = join(cwd, PROBE_SCRIPT);
    const abort = new AbortController();
    let disposed = false;

    let cfg: GuardConfig = sanitizeConfig(await ctx.storage.get(STORAGE_KEY), { ...DEFAULT_CONFIG });
    let snapshot: Snapshot | null = null;
    let probing: Promise<Snapshot | null> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastActivityAt = Date.now();
    const inFlight = new Map<string, number>();
    let waiting = 0;
    const strikes = new Map<number, { kind: 'hung' | 'orphan'; count: number; name: string }>();
    const recentKills: KillRecord[] = [];
    const registrations: Registration[] = [];

    const writeState = (extra: Record<string, unknown> = {}) => {
      try {
        const summary = snapshot
          ? {
              time: snapshot.time,
              cpuPct: snapshot.cpuPct,
              cpuLogical: snapshot.cpuLogical,
              ramTotalMB: snapshot.ramTotalMB,
              ramAvailMB: snapshot.ramAvailMB,
              ramUsedPct: snapshot.ramUsedPct,
              commitPct: snapshot.commitPct,
              gpu: snapshot.gpu,
              disks: snapshot.disks,
              diskBusyPct: snapshot.diskBusyPct,
              diskQueue: snapshot.diskQueue,
              hot: pressure(snapshot, cfg),
            }
          : null;
        writeFileSync(
          STATE_FILE,
          JSON.stringify(
            {
              updated: new Date().toISOString(),
              config: cfg,
              heavyInFlight: [...inFlight.keys()].length,
              waiting,
              recentKills: recentKills.slice(-10),
              snapshot: summary,
              ...extra,
            },
            null,
            2,
          ),
          'utf8',
        );
      } catch {
        // state file is diagnostic only
      }
    };

    const killTree = (
      analysis: Analysis,
      proc: ProcInfo,
      kind: KillRecord['kind'],
      detail: string,
    ): KillRecord | null => {
      const pids = subtreePids(analysis, proc.pid)
        .map((pid) => ({ pid, proc: analysis.byPid.get(pid) }))
        .filter((entry): entry is { pid: number; proc: ProcInfo } => Boolean(entry.proc))
        .filter((entry) => !isProtected(entry.proc) && entry.pid !== process.pid);
      const killed: number[] = [];
      // children first, then the root
      for (const entry of pids.reverse()) {
        try {
          process.kill(entry.pid, 'SIGKILL');
          killed.push(entry.pid);
        } catch {
          // already gone or not ours
        }
      }
      if (killed.length === 0) return null;
      const record: KillRecord = {
        time: new Date().toISOString(),
        pid: proc.pid,
        name: proc.name,
        kind,
        detail,
        tree: killed,
      };
      recentKills.push(record);
      if (recentKills.length > 20) recentKills.shift();
      logLine(`killed ${kind} ${proc.name}#${proc.pid} (${detail}) tree=[${killed.join(',')}]`);
      return record;
    };

    const tick = (snap: Snapshot) => {
      const analysis = analyze(snap, cfg.orphanMinAgeSec);
      if (!cfg.enabled || !cfg.autoKill) {
        strikes.clear();
        return;
      }
      const nextStrikes = new Map<number, { kind: 'hung' | 'orphan'; count: number; name: string }>();
      const toKill: { proc: ProcInfo; kind: 'hung' | 'orphan'; count: number }[] = [];

      for (const proc of analysis.hung) {
        const prev = strikes.get(proc.pid);
        const count = prev && prev.kind === 'hung' ? prev.count + 1 : 1;
        nextStrikes.set(proc.pid, { kind: 'hung', count, name: proc.name });
        if (count >= cfg.hangSamples) toKill.push({ proc, kind: 'hung', count });
      }
      for (const proc of analysis.orphans) {
        if (!isIdle(proc)) continue;
        const prev = strikes.get(proc.pid);
        const count = prev && prev.kind === 'orphan' ? prev.count + 1 : 1;
        nextStrikes.set(proc.pid, { kind: 'orphan', count, name: proc.name });
        if (count >= cfg.orphanIdleSamples) toKill.push({ proc, kind: 'orphan', count });
      }
      strikes.clear();
      for (const [pid, strike] of nextStrikes) strikes.set(pid, strike);

      for (const item of toKill) {
        killTree(analysis, item.proc, item.kind, `${item.count} samples, cmd=${item.proc.cmd.slice(0, 100)}`);
        strikes.delete(item.proc.pid);
      }

      // lease safety: a missed execute.after must not hold a queue slot forever
      const now = Date.now();
      for (const [id, startedAt] of inFlight) {
        if (now - startedAt > 30 * 60_000) {
          inFlight.delete(id);
          logLine(`throttle: lease expired ${id}`);
        }
      }
      writeState({
        hung: analysis.hung.map((p) => p.pid),
        orphans: analysis.orphans.map((p) => p.pid),
        strikes: strikes.size,
      });
    };

    const runProbe = (): Promise<Snapshot | null> =>
      new Promise((resolve) => {
        execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', probeScript],
          { timeout: 30_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
          (error, stdout) => {
            if (error) {
              logLine(`probe failed: ${String(error.message).slice(0, 200)}`);
              resolve(null);
              return;
            }
            try {
              const parsed = JSON.parse(String(stdout).replace(/^\uFEFF/, '')) as Snapshot;
              if (!parsed || !Array.isArray(parsed.procs)) throw new Error('unexpected probe output');
              resolve(parsed);
            } catch (parseError) {
              logLine(`probe parse failed: ${String(parseError).slice(0, 200)}`);
              resolve(null);
            }
          },
        );
      });

    const refresh = async (): Promise<Snapshot | null> => {
      if (probing) {
        await probing;
        return snapshot;
      }
      probing = (async () => {
        const snap = await runProbe();
        if (!snap || disposed) return null;
        snapshot = snap;
        tick(snap);
        return snap;
      })();
      try {
        return await probing;
      } finally {
        probing = null;
      }
    };

    const schedule = () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = null;
      if (!cfg.enabled) return;
      const active = Date.now() - lastActivityAt < 10 * 60_000;
      const delaySec = active ? cfg.intervalSec : Math.max(cfg.intervalSec * 3, 180);
      timer = setTimeout(() => {
        void refresh().finally(schedule);
      }, delaySec * 1000);
      timer.unref?.();
    };

    // Warm up: first snapshot soon after load, then follow the schedule.
    void refresh().finally(schedule);

    // Activity signal: keep the fast probe cadence while agents are executing.
    void (async () => {
      try {
        for await (const _event of ctx.event.subscribe({
          types: ['session.execution.started'],
          signal: abort.signal,
        })) {
          lastActivityAt = Date.now();
        }
      } catch (error) {
        if (!abort.signal.aborted) logLine(`event loop stopped: ${String(error).slice(0, 200)}`);
      }
    })();

    // Load governor: bound concurrent heavy commands and wait out resource pressure.
    const beforeRegistration = await ctx.tool.hook('execute.before', async (event) => {
      if (!cfg.enabled) return;
      const e = event as { tool?: string; id?: string; sessionID?: string; input?: { command?: unknown } };
      if (e.tool !== 'shell') return;
      const command = typeof e.input?.command === 'string' ? e.input.command : '';
      if (!command || !HEAVY_CMD.test(command)) return;

      const id = typeof e.id === 'string' && e.id ? e.id : `${e.sessionID ?? 'session'}:${Date.now()}`;
      const startedAt = Date.now();
      const maxWaitMs = cfg.waitMaxSec * 1000;
      let waitedFor: string | null = null;
      let countedWaiting = false;

      try {
        let waited = 0;
        while (true) {
          const stale = !snapshot || Date.now() - Date.parse(snapshot.time) > 15_000;
          if (stale) await refresh();
          const hot = pressure(snapshot, cfg);
          const slotFull = inFlight.size >= cfg.heavyLimit;
          if (!slotFull && hot.length === 0) break;
          waited = Date.now() - startedAt;
          if (waited >= maxWaitMs) {
            waitedFor = `${slotFull ? `slots(${inFlight.size}/${cfg.heavyLimit})` : hot.join(',')} timeout`;
            break;
          }
          if (!countedWaiting) {
            countedWaiting = true;
            waiting += 1;
          }
          waitedFor = slotFull ? `slot ${inFlight.size}/${cfg.heavyLimit}` : hot[0];
          await sleep(hot.length > 0 && !slotFull ? 2000 : 1000);
        }
      } finally {
        if (countedWaiting) waiting = Math.max(0, waiting - 1);
      }

      inFlight.set(id, startedAt);
      if (waitedFor) {
        logLine(
          `throttle: ${id.slice(0, 28)} waited ${Date.now() - startedAt}ms (${waitedFor}) :: ${command.slice(0, 90)}`,
        );
      }
    });
    registrations.push(beforeRegistration);

    const afterRegistration = await ctx.tool.hook('execute.after', (event) => {
      const e = event as { tool?: string; id?: string };
      if (e.tool !== 'shell' || typeof e.id !== 'string') return;
      if (inFlight.delete(e.id)) logLine(`throttle: released ${e.id.slice(0, 28)} (in-flight ${inFlight.size})`);
    });
    registrations.push(afterRegistration);

    const toolRegistration = await ctx.tool.transform((editor) => {
      editor.namespace({
        name: 'system',
        description: 'Windows system guard: load of RAM/GPU/SSD/CPU, heavy-task queue, hung-process cleanup',
      });

      editor.add({
        name: 'status',
        description:
          'Show current resource load (CPU, RAM, GPU, SSD/disk), pressure verdict, top processes, ' +
          'OpenCode process tree and the guard queue state. Refreshes the probe before answering.',
        options: { namespace: 'system', codemode: true },
        input: { type: 'object', properties: {}, additionalProperties: false },
        execute: async () => {
          const snap = (await refresh()) ?? snapshot;
          if (!snap)
            return {
              content: 'system_status: не удалось получить снимок (проба не выполнилась, смотри лог охранника).',
            };
          const analysis = analyze(snap, cfg.orphanMinAgeSec);
          const hot = pressure(snap, cfg);
          const ageS = Math.max(0, Math.round((Date.now() - Date.parse(snap.time)) / 1000));
          const lines: string[] = [];
          lines.push(`Нагрузка (снимок ${ageS}s назад, ${snap.cpuLogical} потоков):`);
          lines.push(`- CPU: ${snap.cpuPct}%`);
          lines.push(
            `- RAM: ${snap.ramUsedPct}% занято — свободно ${formatMB(snap.ramAvailMB)} из ${formatMB(snap.ramTotalMB)} (commit ${snap.commitPct}%)`,
          );
          if (snap.gpu) {
            lines.push(
              `- GPU: ${snap.gpu.name} — ${snap.gpu.utilPct}%, VRAM ${snap.gpu.vramUsedMB}/${snap.gpu.vramTotalMB} MB, ${snap.gpu.tempC}°C`,
            );
          } else {
            lines.push('- GPU: nvidia-smi недоступен');
          }
          const diskList = snap.disks.map((d) => `${d.drive} ${d.freeGB}/${d.totalGB} GB свободно`).join('; ');
          lines.push(`- Диск: busy ${snap.diskBusyPct}%, queue ${snap.diskQueue}${diskList ? `; ${diskList}` : ''}`);
          const lowDisks = snap.disks.filter((d) => d.freeGB < cfg.diskFreeWarnGB);
          const warnings = [
            ...hot,
            ...lowDisks.map((d) => `мало места ${d.drive}(${d.freeGB}GB)`),
            ...(snap.cpuPct >= cfg.cpuHotPct ? [`cpu загружен(${snap.cpuPct}%)`] : []),
          ];
          lines.push(
            warnings.length === 0 ? 'Вердикт: все ресурсы в норме' : `Вердикт: горячо — ${warnings.join(', ')}`,
          );
          const byCpu = [...snap.procs].sort((a, b) => b.cpu - a.cpu).slice(0, 5);
          const byRam = [...snap.procs].sort((a, b) => b.wsMB - a.wsMB).slice(0, 5);
          lines.push(
            `Топ по CPU: ${byCpu.map((p) => `${p.name}#${p.pid} ${p.cpu}% / ${Math.round(p.wsMB)} MB`).join(', ')}`,
          );
          lines.push(`Топ по RAM: ${byRam.map((p) => `${p.name}#${p.pid} ${Math.round(p.wsMB)} MB`).join(', ')}`);
          lines.push(
            `OpenCode-дерево: ${analysis.related.size} процессов (корней ${analysis.roots.length}); hung-кандидатов: ${
              analysis.hung.length ? analysis.hung.map((p) => `${p.name}#${p.pid}`).join(', ') : 'нет'
            }`,
          );
          lines.push(
            `Осиротевшие кандидаты: ${
              analysis.orphans.length ? analysis.orphans.map((p) => `${p.name}#${p.pid}`).join(', ') : 'нет'
            }`,
          );
          lines.push(
            `Охранник: enabled=${cfg.enabled}, autoKill=${cfg.autoKill}, heavyLimit=${cfg.heavyLimit}, waitMaxSec=${cfg.waitMaxSec}, intervalSec=${cfg.intervalSec}; тяжёлых сейчас: ${inFlight.size}, ждут: ${waiting}`,
          );
          lines.push(
            `Закрыто автоматически: ${
              recentKills.length
                ? recentKills
                    .slice(-5)
                    .map((k) => `${k.time.slice(11, 19)} ${k.name}#${k.pid} (${k.kind})`)
                    .join('; ')
                : 'никого'
            }`,
          );
          return { content: lines.join('\n') };
        },
      });

      editor.add({
        name: 'config',
        description:
          'Read or update system-guard settings (enabled, autoKill, heavyLimit, waitMaxSec, intervalSec, thresholds, hangSamples...). ' +
          'Pass reset=true to restore defaults.',
        options: { namespace: 'system', codemode: true },
        input: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            autoKill: { type: 'boolean' },
            heavyLimit: { type: 'number', description: 'Max concurrent heavy shell commands (1..8)' },
            waitMaxSec: { type: 'number', description: 'Max wait in the queue before proceeding anyway (0..600)' },
            intervalSec: { type: 'number', description: 'Probe interval while agents are active (20..600)' },
            ramAvailMinMB: { type: 'number' },
            ramUsedHotPct: { type: 'number' },
            cpuHotPct: { type: 'number', description: 'CPU load shown as a warning in status (not used for gating)' },
            gpuHotPct: { type: 'number' },
            diskBusyHotPct: { type: 'number' },
            diskFreeWarnGB: { type: 'number' },
            hangSamples: { type: 'number', description: 'Consecutive unresponsive samples before killing' },
            orphanIdleSamples: { type: 'number', description: 'Consecutive idle samples before killing an orphan' },
            orphanMinAgeSec: {
              type: 'number',
              description: 'Minimum age of an orphan process before it can be killed',
            },
            reset: { type: 'boolean', description: 'Restore defaults before applying other fields' },
          },
          additionalProperties: false,
        },
        execute: async (input) => {
          const args = (input ?? {}) as Record<string, unknown>;
          const base = args.reset === true ? { ...DEFAULT_CONFIG } : { ...cfg };
          const raw = args.reset === true ? { ...args } : { ...cfg, ...args };
          cfg = sanitizeConfig(raw, base);
          await ctx.storage.set(STORAGE_KEY, cfg);
          schedule();
          writeState();
          return { content: `system_config:\n${JSON.stringify(cfg, null, 2)}` };
        },
      });

      editor.add({
        name: 'cleanup',
        description:
          'Scan for hung / orphaned OpenCode-owned processes right now. apply=true kills them (with their child trees); default is a dry run.',
        options: { namespace: 'system', codemode: true },
        input: {
          type: 'object',
          properties: { apply: { type: 'boolean', description: 'Kill the candidates instead of only listing them' } },
          additionalProperties: false,
        },
        execute: async (input) => {
          const args = (input ?? {}) as { apply?: boolean };
          const snap = await refresh();
          if (!snap) return { content: 'system_cleanup: проба не выполнилась, смотри лог охранника.' };
          const analysis = analyze(snap, cfg.orphanMinAgeSec);
          const hung = analysis.hung;
          const orphans = analysis.orphans.filter(isIdle);
          if (hung.length === 0 && orphans.length === 0) return { content: 'system_cleanup: кандидатов нет.' };
          if (args.apply !== true) {
            const lines = [
              'system_cleanup (dry run; передай apply=true, чтобы закрыть):',
              ...hung.map((p) => `- hung: ${p.name}#${p.pid} (Responding=false) ${p.cmd.slice(0, 90)}`),
              ...orphans.map(
                (p) => `- orphan: ${p.name}#${p.pid} idle, ${Math.round(p.wsMB)} MB; ${p.cmd.slice(0, 90)}`,
              ),
            ];
            return { content: lines.join('\n') };
          }
          const killed: string[] = [];
          for (const proc of hung) {
            const rec = killTree(analysis, proc, 'manual', 'cleanup tool: hung');
            if (rec) killed.push(`hung ${proc.name}#${proc.pid} -> [${rec.tree.join(',')}]`);
          }
          for (const proc of orphans) {
            const rec = killTree(analysis, proc, 'manual', 'cleanup tool: orphan');
            if (rec) killed.push(`orphan ${proc.name}#${proc.pid} -> [${rec.tree.join(',')}]`);
          }
          writeState();
          return {
            content: killed.length
              ? `system_cleanup: закрыто\n${killed.join('\n')}`
              : 'system_cleanup: закрыть не удалось (процессы уже завершились).',
          };
        },
      });
    });
    registrations.push(toolRegistration);

    logLine(`system-guard loaded: ${JSON.stringify(cfg)}`);

    return async () => {
      disposed = true;
      abort.abort();
      if (timer) clearTimeout(timer);
      for (const registration of registrations) {
        try {
          await registration.dispose();
        } catch {
          // ignore unload errors
        }
      }
    };
  },
});
