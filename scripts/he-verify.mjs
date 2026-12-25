#!/usr/bin/env node
// he-verify.mjs — launcher for the native Rust guard CLI (tools/he-verify).
// Builds the release binary on first use (or when its sources changed) and runs it.
// Usage: node scripts/he-verify.mjs <apk-design|biomechanics|apk-ci> [--root <dir>]
import { existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const crateDir = join(root, 'tools', 'he-verify');
const exeName = process.platform === 'win32' ? 'he-verify.exe' : 'he-verify';
const binPath = join(crateDir, 'target', 'release', exeName);

function newestSourceMtime() {
  let newest = 0;
  const bump = (p) => {
    try {
      const m = statSync(p).mtimeMs;
      if (m > newest) newest = m;
    } catch {
      // ignore unreadable entries
    }
  };
  bump(join(crateDir, 'Cargo.toml'));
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
      else if (e.isFile()) bump(p);
    }
  };
  walk(join(crateDir, 'src'));
  return newest;
}

function findCargo() {
  const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
  const candidates = [
    process.env.CARGO,
    process.env.CARGO_HOME ? join(process.env.CARGO_HOME, 'bin', exe) : null,
    join(homedir(), '.cargo', 'bin', exe),
    exe,
  ].filter(Boolean);
  for (const c of candidates) {
    if (c === exe || existsSync(c)) return c;
  }
  return exe;
}

function ensureBinary() {
  const binMtime = existsSync(binPath) ? statSync(binPath).mtimeMs : 0;
  if (binMtime > 0 && binMtime >= newestSourceMtime()) return;
  const cargo = findCargo();
  const cargoBinDir = dirname(cargo);
  const env = { ...process.env };
  if (cargoBinDir && cargoBinDir !== '.') {
    env.PATH = `${cargoBinDir}${process.platform === 'win32' ? ';' : ':'}${env.PATH ?? ''}`;
  }
  const res = spawnSync(cargo, ['build', '--release', '--quiet', '--manifest-path', join(crateDir, 'Cargo.toml')], {
    stdio: 'inherit',
    cwd: root,
    env,
  });
  if (res.error) {
    console.error(
      `[he-verify] Rust/cargo не найден (${res.error.message}). Установите Rust или соберите tools/he-verify вручную.`,
    );
    process.exit(1);
  }
  if (res.status !== 0) process.exit(res.status ?? 1);
}

ensureBinary();
const res = spawnSync(binPath, process.argv.slice(2), { stdio: 'inherit', cwd: root });
if (res.error) {
  console.error(`[he-verify] не удалось запустить ${binPath}: ${res.error.message}`);
  process.exit(1);
}
process.exit(res.status ?? 1);
