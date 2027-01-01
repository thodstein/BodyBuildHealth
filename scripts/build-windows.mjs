#!/usr/bin/env node
/**
 * build-windows.mjs — отдельная сборка Windows-версии Health Engine.
 *
 * Шаги:
 *  1) иконка desktop/build/icon.ico (из public/icon-192.svg);
 *  2) web-билд `npm run build` с VITE_APP_DESKTOP=1 и VITE_APP_PLATFORM=desktop
 *     (Vite вырезает telegram-web-app.js и фиксирует платформу desktop);
 *  3) electron-builder: NSIS-установщик + portable ZIP (x64) в dist-windows/.
 *
 * Подпись: если заданы WIN_CSC_LINK/CSC_LINK и WIN_CSC_KEY_PASSWORD/CSC_KEY_PASSWORD
 * (в CI — из GitHub Secrets), electron-builder сам подписывает exe и установщик
 * (SHA-256 + RFC3161 timestamp). Без сертификата собирается неподписанная версия.
 *
 * Флаги:
 *   --skip-web   не пересобирать dist (использовать готовый web-билд);
 *   --dir        только распакованная папка (для локальной проверки/смоука).
 *
 * Публикация (GitHub Release) — только через .github/workflows/windows-build.yml:
 * локальная сборка всегда идёт с --publish never (D-06: провайдера публикации в
 * electron-builder.cjs нет).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    stdio: 'inherit',
    // shell нужен только для .cmd-обёрток (npm.cmd); node запускаем напрямую:
    // путь к node.exe может содержать пробелы ("C:\Program Files\nodejs\node.exe").
    shell: Boolean(options.shell),
    env: { ...process.env, ...(options.env || {}) },
  });
  if (result.error) {
    console.error(`[build-windows] не удалось запустить ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[build-windows] ${command} ${commandArgs.join(' ')} завершился с кодом ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

function runNpm(script, options = {}) {
  // npm-cli.js запускается тем же node напрямую — без cmd.exe и проблем с путями.
  const candidates = [
    process.env.npm_execpath,
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter((candidate) => typeof candidate === 'string' && candidate.endsWith('npm-cli.js'));
  const npmCli = candidates.find((candidate) => existsSync(candidate));
  if (npmCli) {
    run(process.execPath, [npmCli, 'run', script], options);
    return;
  }
  run('npm', ['run', script], { ...options, shell: process.platform === 'win32' });
}

const iconScript = join('scripts', 'build-windows-icon.mjs');
run(process.execPath, [iconScript]);

if (!hasFlag('--skip-web')) {
  runNpm('build', {
    env: { VITE_APP_DESKTOP: '1', VITE_APP_PLATFORM: 'desktop' },
  });
}

if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error(
    '[build-windows] нет dist/index.html — сначала выполните npm run build (или не передавайте --skip-web)',
  );
  process.exit(1);
}

const builderCli = join(root, 'node_modules', 'electron-builder', 'cli.js');
if (!existsSync(builderCli)) {
  console.error('[build-windows] не найден electron-builder — выполните npm ci');
  process.exit(1);
}

// D-06: локальная сборка ничего не публикует — релиз собирает и прикладывает
// только workflow windows-build.yml (gh release upload).
const builderArgs = [builderCli, '--config', 'electron-builder.cjs', '--x64', '--publish', 'never'];
if (hasFlag('--dir')) {
  builderArgs.push('--dir');
} else {
  builderArgs.push('--win', 'nsis', 'zip');
}
run(process.execPath, builderArgs);
