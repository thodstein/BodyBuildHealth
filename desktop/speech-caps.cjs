'use strict';

/**
 * speech-caps.cjs — диктовка Windows-версии (desktop/main.cjs).
 *
 * В Electron нет Web Speech Recognition, поэтому единственный честный путь —
 * системный распознаватель Windows (System.Speech, языковые пакеты «Речь
 * Windows»):
 *  1) querySpeechRecognizers — какие распознаватели установлены (UI показывает
 *     честный статус: «нет распознавателя» или «распознаватель Windows»);
 *  2) recognizeWavFile — распознать WAV-файл (16 кГц, моно, 16 бит) через
 *     SpeechRecognitionEngine с DictationGrammar.
 *
 * Чистый CommonJS, только встроенные модули Node.js. Пользовательские данные
 * (путь к WAV, культура) передаются в PowerShell только внутри base64 JSON;
 * сам скрипт ASCII-safe.
 */

const { spawn } = require('node:child_process');

const POWERSHELL_EXE = 'powershell.exe';
const DEFAULT_TIMEOUT_MS = 20000;
const RECOGNIZE_TIMEOUT_MS = 90000;
const MAX_OUTPUT_CHARS = 256 * 1024;
const MAX_RECOGNIZERS = 32;
const MAX_RECOGNIZER_NAME = 120;
const MAX_TEXT_LENGTH = 20000;
const CULTURE_RE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

/**
 * Собирает ASCII-safe скрипт PowerShell для запроса установленных
 * распознавателей. Строки вывода: `<culture>|<name>`.
 */
function buildQueryScript() {
  return [
    "$ErrorActionPreference='Stop'",
    'try {',
    '  Add-Type -AssemblyName System.Speech',
    '  $list = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers())',
    '  foreach ($r in $list) {',
    "    if ($null -ne $r -and $null -ne $r.Culture) { Write-Output ($r.Culture.Name + '|' + [string]$r.Name) }",
    '  }',
    '} catch {',
    '  [Console]::Error.WriteLine([string]$_.Exception.Message)',
    '  exit 1',
    '}',
  ].join('\r\n');
}

/**
 * Собирает скрипт распознавания WAV-файла. Запрос `{ path, culture }` — в
 * base64 JSON (UTF-8), чтобы кириллица/пробелы в пути не ломали разбор.
 */
function buildRecognizeScript(request) {
  const payload = Buffer.from(JSON.stringify(request), 'utf8').toString('base64');
  return [
    "$ErrorActionPreference='Stop'",
    'try {',
    `  $req = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')))`,
    '  Add-Type -AssemblyName System.Speech',
    '  $engine = $null',
    '  if ($req.culture) {',
    '    try {',
    '      $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine ([System.Globalization.CultureInfo]::new([string]$req.culture))',
    '    } catch { $engine = $null }',
    '  }',
    '  if ($null -eq $engine) { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine }',
    '  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
    '  $engine.SetInputToWaveFile([string]$req.path)',
    '  $parts = New-Object System.Collections.ArrayList',
    '  while ($true) {',
    '    $res = $engine.Recognize()',
    '    if ($null -eq $res) { break }',
    '    $t = [string]$res.Text',
    '    if ($t.Trim().Length -gt 0) { [void]$parts.Add($t.Trim()) }',
    '  }',
    '  $engine.Dispose()',
    "  Write-Output (($parts.ToArray()) -join ' ')",
    '} catch {',
    '  [Console]::Error.WriteLine([string]$_.Exception.Message)',
    '  exit 1',
    '}',
  ].join('\r\n');
}

function normalizeCulture(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  return CULTURE_RE.test(raw) ? raw : '';
}

/**
 * Разбирает stdout запроса: строки `<culture>|<name>`. Мусор/дубли/слишком
 * длинные имена отбрасываются; максимум MAX_RECOGNIZERS.
 */
function parseRecognizerLines(stdout) {
  const out = [];
  const seen = new Set();
  if (typeof stdout !== 'string') return out;
  for (const rawLine of stdout.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const sep = line.indexOf('|');
    if (sep <= 0) continue;
    const culture = normalizeCulture(line.slice(0, sep));
    const name = line
      .slice(sep + 1)
      .trim()
      .slice(0, MAX_RECOGNIZER_NAME);
    if (!culture || !name) continue;
    const key = `${culture.toLowerCase()}|${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ culture, name });
    if (out.length >= MAX_RECOGNIZERS) break;
  }
  return out;
}

/** Текст распознавания: склеиваем непустые строки, ограничиваем длину. */
function parseRecognitionOutput(stdout) {
  if (typeof stdout !== 'string') return '';
  const text = stdout
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
    .trim();
  return text.slice(0, MAX_TEXT_LENGTH);
}

function runPowerShell(script, options = {}) {
  const spawnImpl = typeof options.spawnImpl === 'function' ? options.spawnImpl : spawn;
  const timeoutMs =
    typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    let child = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };
    try {
      child = spawnImpl(
        options.powershellExe || POWERSHELL_EXE,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { windowsHide: true },
      );
    } catch (error) {
      finish({ code: -1, stdout: '', stderr: String(error?.message || error), timedOut: false });
      return;
    }
    if (!child || typeof child.on !== 'function') {
      finish({ code: -1, stdout: '', stderr: 'spawn-failed', timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    if (child.stdout && typeof child.stdout.on === 'function') {
      child.stdout.on('data', (chunk) => {
        if (stdout.length < MAX_OUTPUT_CHARS) stdout += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      });
    }
    if (child.stderr && typeof child.stderr.on === 'function') {
      child.stderr.on('data', (chunk) => {
        if (stderr.length < MAX_OUTPUT_CHARS) stderr += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      });
    }
    child.on('error', (error) => {
      finish({ code: -1, stdout, stderr: String(error?.message || error), timedOut: false });
    });
    child.on('close', (code) => {
      finish({ code: Number.isInteger(code) ? code : -1, stdout, stderr, timedOut: false });
    });
    timer = setTimeout(() => {
      try {
        if (typeof child.kill === 'function') child.kill();
      } catch {
        /* процесс уже завершён */
      }
      finish({ code: -1, stdout, stderr, timedOut: true });
    }, timeoutMs);
  });
}

function firstErrorLine(stderr, fallback) {
  const line = String(stderr || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find(Boolean);
  return (line || fallback || '').slice(0, 300);
}

/**
 * Запрос установленных распознавателей Windows.
 * Возвращает `{ ok, recognizers: [{culture, name}], error }`; вне Windows —
 * `ok: false, recognizers: []` (честный отказ, без исключений).
 */
async function querySpeechRecognizers(options = {}) {
  const platform = typeof options.platform === 'string' ? options.platform : process.platform;
  if (platform !== 'win32') {
    return { ok: false, recognizers: [], error: 'only-windows' };
  }
  const result = await runPowerShell(buildQueryScript(), {
    spawnImpl: options.spawnImpl,
    timeoutMs: options.timeoutMs,
    powershellExe: options.powershellExe,
  });
  if (result.timedOut) return { ok: false, recognizers: [], error: 'timeout' };
  if (result.code !== 0) {
    return { ok: false, recognizers: [], error: firstErrorLine(result.stderr, 'recognizer-query-failed') };
  }
  return { ok: true, recognizers: parseRecognizerLines(result.stdout), error: '' };
}

/**
 * Распознать WAV-файл системным движком. Возвращает `{ ok, text, error }`.
 * Пустой текст при ok:true — тишина/не распознано (UI скажет словами).
 */
async function recognizeWavFile(request, options = {}) {
  const platform = typeof options.platform === 'string' ? options.platform : process.platform;
  if (platform !== 'win32') return { ok: false, text: '', error: 'only-windows' };
  const filePath = typeof request?.filePath === 'string' ? request.filePath : '';
  if (!filePath) return { ok: false, text: '', error: 'missing-path' };
  const culture = normalizeCulture(request?.culture);
  const script = buildRecognizeScript({ path: filePath, culture });
  const result = await runPowerShell(script, {
    spawnImpl: options.spawnImpl,
    timeoutMs:
      typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : RECOGNIZE_TIMEOUT_MS,
    powershellExe: options.powershellExe,
  });
  if (result.timedOut) return { ok: false, text: '', error: 'timeout' };
  if (result.code !== 0) {
    return { ok: false, text: '', error: firstErrorLine(result.stderr, 'recognition-failed') };
  }
  return { ok: true, text: parseRecognitionOutput(result.stdout), error: '' };
}

module.exports = {
  CULTURE_RE,
  MAX_RECOGNIZERS,
  MAX_TEXT_LENGTH,
  buildQueryScript,
  buildRecognizeScript,
  normalizeCulture,
  parseRecognizerLines,
  parseRecognitionOutput,
  runPowerShell,
  querySpeechRecognizers,
  recognizeWavFile,
};
