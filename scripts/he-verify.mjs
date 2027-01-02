#!/usr/bin/env node
// scripts/he-verify.mjs — build/install helper for the native Rust guard CLI (tools/he-verify)
// plus a legacy CLI entrypoint. Hot path: npm scripts call `he-verify <cmd>` directly from
// node_modules/.bin (installed by postinstall) — no Node process per check.
// The copied native shim re-execs target/release/he-verify and rebuilds it when sources change.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { delimiter, dirname, join } from 'node:path';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const crateDir = join(root, 'tools', 'he-verify');
const exeName = process.platform === 'win32' ? 'he-verify.exe' : 'he-verify';
const targetBin = join(crateDir, 'target', 'release', exeName);
const shimBin = join(root, 'node_modules', '.bin', exeName);
const args = process.argv.slice(2);
const installOnly = args.length === 0 || (args.length === 1 && args[0] === '--install');

function newestSourceMtime() {
  let newest = 0;
  const bump = (p) => {
    try {
      const m = statSync(p).mtimeMs;
      if (m > newest) newest = m;
    } catch {
      // ignore missing entries
    }
  };
  bump(join(crateDir, 'Cargo.toml'));
  bump(join(crateDir, 'Cargo.lock'));
  const walk = (dir) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.rs')) bump(p);
    }
  };
  walk(join(crateDir, 'src'));
  return newest;
}

function findCargo() {
  const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
  const candidates = [process.env.CARGO];
  if (process.env.CARGO_HOME) candidates.push(join(process.env.CARGO_HOME, 'bin', exe));
  candidates.push(join(homedir(), '.cargo', 'bin', exe));
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (dir) candidates.push(join(dir, exe));
  }
  return candidates.find((c) => c && existsSync(c)) ?? null;
}

function ensureFresh() {
  const fresh = existsSync(targetBin) && statSync(targetBin).mtimeMs >= newestSourceMtime();
  if (!fresh) {
    const cargo = findCargo();
    if (!cargo) {
      console.error('[he-verify] Rust/cargo не найден — guard-проверки требуют Rust (tools/he-verify).');
      return false;
    }
    const env = { ...process.env };
    const cargoDir = dirname(cargo);
    if (cargoDir && cargoDir !== '.') {
      env.PATH = `${cargoDir}${delimiter}${env.PATH ?? ''}`;
    }
    const res = spawnSync(cargo, ['build', '--release', '--quiet', '--manifest-path', join(crateDir, 'Cargo.toml')], {
      stdio: 'inherit',
      cwd: root,
      env,
    });
    if (res.error || res.status !== 0) {
      console.error(`[he-verify] cargo build не удался${res.error ? `: ${res.error.message}` : ''}`);
      return false;
    }
  }
  return existsSync(targetBin);
}

function installShim() {
  if (!ensureFresh()) return false;
  try {
    mkdirSync(dirname(shimBin), { recursive: true });
    copyFileSync(targetBin, shimBin);
    if (process.platform !== 'win32') chmodSync(shimBin, 0o755);
    return true;
  } catch (e) {
    console.error(`[he-verify] не удалось установить ${shimBin}: ${e.message}`);
    return false;
  }
}

if (installOnly) {
  // postinstall must not fail on machines without Rust (e.g. Vercel builds that never run guards)
  if (!installShim()) {
    console.warn('[he-verify] guard CLI не установлен (Rust/cargo недоступен) — verify:* требуют Rust.');
  }
  process.exit(0);
}

// Legacy CLI: `node scripts/he-verify.mjs <apk-design|biomechanics|apk-ci|srcbb|…>`
if (!installShim()) process.exit(1);
const res = spawnSync(shimBin, args, { stdio: 'inherit', cwd: process.cwd() });
if (res.error) {
  console.error(`[he-verify] не удалось запустить ${shimBin}: ${res.error.message}`);
  process.exit(1);
}
process.exit(res.status ?? 1);
