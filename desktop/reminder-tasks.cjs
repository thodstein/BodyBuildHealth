'use strict';

/**
 * reminder-tasks.cjs — резервный планировщик напоминаний Windows-версии
 * (desktop/main.cjs): регистрация заданий Task Scheduler в папке \HealthEngine\,
 * которые запускают `<exe> --fire-reminder <id>`.
 *
 * Когда приложение уже запущено, второй экземпляр получает argv; когда закрыто —
 * Task Scheduler запускает приложение headless, оно показывает уведомление,
 * обновляет хранилище и завершается. Чистый CommonJS, только встроенные модули
 * Node.js. Пользовательские данные передаются в PowerShell только внутри base64
 * JSON, сам скрипт ASCII-safe.
 */

const { spawn } = require('node:child_process');

const TASK_FOLDER = '\\HealthEngine\\';
const TASK_PREFIX = 'Reminder-';
const FIRE_FLAG = '--fire-reminder';
const DUE_TOLERANCE_MS = 120000;
const LATE_GRACE_MS = 30 * 60 * 1000;

const MIN_ONCE_LEAD_MS = 5000;
const POWERSHELL_EXE = 'powershell.exe';
const DEFAULT_TIMEOUT_MS = 25000;
const MAX_OUTPUT_CHARS = 64 * 1024;
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function isValidId(id) {
  return typeof id === 'number' && Number.isInteger(id) && id >= 0;
}

function normalizeTolerance(toleranceMs) {
  return typeof toleranceMs === 'number' && Number.isFinite(toleranceMs) && toleranceMs >= 0
    ? toleranceMs
    : DUE_TOLERANCE_MS;
}

/**
 * Отображаемое полное имя задания: `HealthEngine\Reminder-<id>`.
 * Для невалидного id (не целое >= 0) — пустая строка.
 */
function taskName(id) {
  const shortName = taskPathName(id);
  if (!shortName) return '';
  return `${TASK_FOLDER.slice(1)}${shortName}`;
}

/**
 * Короткое имя задания для Register-ScheduledTask -TaskName (папка задаётся
 * отдельно через -TaskPath '\HealthEngine\'): `Reminder-<id>`.
 */
function taskPathName(id) {
  if (!isValidId(id)) return '';
  return `${TASK_PREFIX}${id}`;
}

function taskFolder() {
  return TASK_FOLDER;
}

/**
 * `--fire-reminder 42` или `--fire-reminder=42`; валидный id — целое >= 0.
 */
function parseFireReminderArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (typeof arg !== 'string') continue;
    let raw = null;
    if (arg === FIRE_FLAG) {
      // Второй экземпляр Electron (second-instance) получает commandLine, куда
      // Chromium вставляет свои ключи между `--fire-reminder` и значением:
      // ищем первый чисто числовой аргумент после флага (до 16 позиций).
      const limit = Math.min(argv.length, i + 17);
      for (let j = i + 1; j < limit; j += 1) {
        const candidate = argv[j];
        if (typeof candidate === 'string' && /^\d+$/.test(candidate)) {
          raw = candidate;
          break;
        }
      }
      if (raw === null) return null;
    } else if (arg.startsWith(`${FIRE_FLAG}=`)) {
      raw = arg.slice(FIRE_FLAG.length + 1);
    } else {
      continue;
    }
    if (!/^\d+$/.test(raw)) return null;
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
    return parsed;
  }
  return null;
}

/**
 * Capacitor LocalNotifications: 1 = воскресенье … 7 = суббота.
 * Возвращает имя дня для PowerShell New-ScheduledTaskTrigger -DaysOfWeek.
 */
function normalizeWeekdayForTaskScheduler(weekday) {
  if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
    return null;
  }
  return WEEKDAY_NAMES[weekday - 1];
}

function buildTaskSpecs(entries, exePath, nowMs = Date.now()) {
  const out = [];
  if (!Array.isArray(entries)) return out;
  if (typeof exePath !== 'string' || exePath.trim().length === 0) return out;
  const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const seen = new Set();

  for (const raw of entries) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const id = raw.id;
    if (!isValidId(id) || seen.has(id)) continue;
    const name = taskPathName(id);
    if (!name) continue;
    const args = `${FIRE_FLAG} ${id}`;

    if (raw.kind === 'once') {
      const atMs = raw.atMs;
      if (typeof atMs !== 'number' || !Number.isFinite(atMs)) continue;
      if (atMs <= now + MIN_ONCE_LEAD_MS) continue;
      out.push({ id, name, kind: 'once', exePath, args, atMs });
      seen.add(id);
      continue;
    }

    if (raw.kind === 'recurring') {
      const repeat = raw.repeat;
      const hour = raw.hour;
      const minute = raw.minute;
      if (repeat !== 'daily' && repeat !== 'weekly') continue;
      if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) continue;
      if (typeof minute !== 'number' || !Number.isInteger(minute) || minute < 0 || minute > 59) continue;
      if (repeat === 'daily') {
        out.push({ id, name, kind: 'daily', exePath, args, hour, minute });
        seen.add(id);
        continue;
      }
      const weekday = normalizeWeekdayForTaskScheduler(raw.weekday);
      if (!weekday) continue;
      out.push({ id, name, kind: 'weekly', exePath, args, hour, minute, weekday });
      seen.add(id);
    }
  }
  return out;
}

function normalizeTaskFolder(folder) {
  if (typeof folder !== 'string' || folder.trim().length === 0) return TASK_FOLDER;
  let value = folder.trim();
  if (!value.startsWith('\\')) value = `\\${value}`;
  if (!value.endsWith('\\')) value = `${value}\\`;
  return value;
}

function psSingleQuoted(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Собирает PowerShell-скрипт синхронизации заданий. Пользовательские данные
 * (exePath, id, время) не подставляются в текст скрипта — только в base64 JSON;
 * сам скрипт ASCII-safe.
 *
 * Порядок: сначала регистрируем/заменяем нужные задания (Register -Force),
 * затем удаляем только устаревшие задания в папке (имена не из набора), затем
 * проверяем фактическое наличие через Get-ScheduledTask и печатаем последней
 * строкой JSON { ok, expected, registered, missing }. Пустой набор = удалить все.
 */
function buildSyncScript(specs, taskFolder = TASK_FOLDER) {
  const list = Array.isArray(specs) ? specs : [];
  const folderLiteral = psSingleQuoted(normalizeTaskFolder(taskFolder));
  const payload = Buffer.from(JSON.stringify(list), 'utf8').toString('base64');
  const lines = [
    "$ErrorActionPreference='Stop'",
    // PowerShell 5.1: пайплайн пустого массива из ConvertFrom-Json ('[]')
    // передаёт в Where-Object сам пустой массив одной строкой — разбираем
    // результат вручную и отбрасываем null/массив/записи без имени.
    '$specs = @()',
    `$parsedSpecs = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')))`,
    'if ($null -ne $parsedSpecs) {',
    '  foreach ($item in @($parsedSpecs)) {',
    '    if ($null -ne $item -and -not ($item -is [array]) -and -not [string]::IsNullOrEmpty([string]$item.name)) { $specs += $item }',
    '  }',
    '}',
    '$expectedNames = @()',
    'foreach ($s in $specs) {',
    '  $expectedNames += [string]$s.name',
    '}',
    'try {',
    '  foreach ($s in $specs) {',
    '    $name = [string]$s.name',
    "    if ([string]::IsNullOrEmpty($name)) { throw 'Reminder task name is empty' }",
    '    $action = New-ScheduledTaskAction -Execute $s.exePath -Argument $s.args',
    "    if ($s.kind -eq 'once') {",
    '      $trigger = New-ScheduledTaskTrigger -Once -At ([DateTimeOffset]::FromUnixTimeMilliseconds([long]$s.atMs).LocalDateTime)',
    "    } elseif ($s.kind -eq 'daily') {",
    '      $trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours([int]$s.hour).AddMinutes([int]$s.minute))',
    "    } elseif ($s.kind -eq 'weekly') {",
    '      $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $s.weekday -At ([datetime]::Today.AddHours([int]$s.hour).AddMinutes([int]$s.minute))',
    '    } else {',
    "      throw ('Unknown reminder task kind: ' + [string]$s.kind)",
    '    }',
    '    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)',
    `    Register-ScheduledTask -TaskName $name -TaskPath ${folderLiteral} -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`,
    '  }',
    `  $existing = @(Get-ScheduledTask -TaskPath ${folderLiteral} -ErrorAction SilentlyContinue | Where-Object { $null -ne $_ })`,
    '  foreach ($task in $existing) {',
    '    $taskName = [string]$task.TaskName',
    '    if ($expectedNames -notcontains $taskName) {',
    `      Unregister-ScheduledTask -TaskName $taskName -TaskPath ${folderLiteral} -Confirm:$false -ErrorAction Stop | Out-Null`,
    '    }',
    '  }',
    `  $present = @(Get-ScheduledTask -TaskPath ${folderLiteral} -ErrorAction SilentlyContinue | Where-Object { $null -ne $_ } | ForEach-Object { [string]$_.TaskName })`,
    '  $missing = @($expectedNames | Where-Object { $present -notcontains $_ })',
    '  $registered = @($expectedNames | Where-Object { $present -contains $_ }).Count',
    '  $ok = ($missing.Count -eq 0 -and $registered -eq $expectedNames.Count)',
    '  $result = [ordered]@{ ok = $ok; expected = $expectedNames.Count; registered = $registered; missing = @($missing) }',
    '  Write-Output (ConvertTo-Json -InputObject $result -Compress -Depth 4)',
    '  if (-not $ok) { exit 1 }',
    '} catch {',
    '  $message = [string]$_.Exception.Message',
    '  $failed = [ordered]@{ ok = $false; expected = $expectedNames.Count; registered = 0; missing = @($expectedNames); error = $message }',
    '  Write-Output (ConvertTo-Json -InputObject $failed -Compress -Depth 4)',
    '  [Console]::Error.WriteLine($message)',
    '  exit 1',
    '}',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

function normalizeSyncMissing(value) {
  if (typeof value === 'string') return value.length > 0 ? [value] : [];
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0) out.push(item);
  }
  return out;
}

function normalizeSyncCount(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  if (!Number.isInteger(value)) return null;
  return value;
}

/**
 * Разбирает последнюю JSON-строку результата синхронизации из stdout PowerShell.
 * Устойчив к дополнительным строкам вывода до/после JSON. Возвращает null, если
 * валидной строки результата нет.
 */
function parseSyncResult(stdout) {
  if (typeof stdout !== 'string' || stdout.trim().length === 0) return null;
  const lines = stdout.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim().replace(/^\uFEFF/, '');
    if (!line.startsWith('{') || !line.endsWith('}')) continue;
    try {
      const raw = JSON.parse(line);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      if (typeof raw.ok !== 'boolean') continue;
      if (!('missing' in raw)) continue;
      const missing = normalizeSyncMissing(raw.missing);
      const expected = normalizeSyncCount(raw.expected);
      const registered = normalizeSyncCount(raw.registered);
      if (missing === null || expected === null || registered === null) continue;
      const parsed = { ok: raw.ok, expected, registered, missing };
      if (typeof raw.error === 'string' && raw.error.trim().length > 0) {
        parsed.error = raw.error.trim();
      }
      return parsed;
    } catch {
      /* строка не JSON — ищем выше */
    }
  }
  return null;
}

/**
 * Base64 UTF-16LE для powershell.exe -EncodedCommand.
 */
function encodePowerShell(script) {
  return Buffer.from(String(script ?? ''), 'utf16le').toString('base64');
}

function shouldIgnoreDuplicateFire(entry, nowMs, toleranceMs = DUE_TOLERANCE_MS) {
  try {
    if (!entry || typeof entry !== 'object') return false;
    const lastFiredAt = entry.lastFiredAt;
    if (typeof lastFiredAt !== 'number' || !Number.isFinite(lastFiredAt)) return false;
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return false;
    const tol = normalizeTolerance(toleranceMs);
    return Math.abs(nowMs - lastFiredAt) < tol;
  } catch {
    return false;
  }
}

function isRecurringDue(entry, nowMs, toleranceMs) {
  const repeat = entry.repeat;
  if (repeat !== 'daily' && repeat !== 'weekly') return false;
  const hour = entry.hour;
  const minute = entry.minute;
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) return false;
  if (typeof minute !== 'number' || !Number.isInteger(minute) || minute < 0 || minute > 59) return false;

  let targetJsDay = -1;
  if (repeat === 'weekly') {
    const weekday = entry.weekday;
    if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) return false;
    targetJsDay = weekday - 1;
  }

  const now = new Date(nowMs);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  const daySpan = Math.min(400, Math.max(1, Math.ceil(toleranceMs / 86400000) + 1));
  const span = repeat === 'weekly' ? daySpan * 7 + 7 : daySpan;
  for (let offset = -span; offset <= span; offset += 1) {
    const candidate = new Date(base.getTime());
    candidate.setDate(base.getDate() + offset);
    if (targetJsDay >= 0 && candidate.getDay() !== targetJsDay) continue;
    const diff = Math.abs(nowMs - candidate.getTime());
    if (diff < toleranceMs || (toleranceMs === 0 && diff === 0)) return true;
  }
  return false;
}

/**
 * Сработало ли напоминание сейчас (окно допуска вокруг планового времени).
 * once: |now - atMs| <= tolerance; recurring: |now - ближайшее HH:MM| < tolerance
 * (включая соседние сутки/недели — устойчиво к полуночи). Если lastFiredAt
 * рядом с now — false (дедупликация таймера приложения и задания планировщика).
 * nextOccurrenceFn принимается для совместимости сигнатуры; прошлые/будущие
 * срабатывания считаются локально.
 */
function isReminderDue(entry, nowMs, toleranceMs = DUE_TOLERANCE_MS, _nextOccurrenceFn) {
  try {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return false;
    const tol = normalizeTolerance(toleranceMs);
    if (shouldIgnoreDuplicateFire(entry, nowMs, tol)) return false;

    if (entry.kind === 'once') {
      const atMs = entry.atMs;
      if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false;
      return Math.abs(nowMs - atMs) <= tol;
    }
    if (entry.kind === 'recurring') return isRecurringDue(entry, nowMs, tol);
    return false;
  } catch {
    return false;
  }
}

/**
 * Срабатывание из Планировщика Windows (в т.ч. поздний запуск после сна/гибернации
 * с -StartWhenAvailable): допускаем ранний запуск в пределах DUE_TOLERANCE_MS и
 * опоздание до LATE_GRACE_MS (по умолчанию 30 минут). Дедупликация — по
 * lastFiredAt в окне lateMs, чтобы догоняющее задание не задвоило уведомление.
 */
function isReminderLateDue(entry, nowMs, options = {}) {
  try {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return false;
    const opts = options && typeof options === 'object' ? options : {};
    const earlyMs = normalizeTolerance(opts.earlyMs === undefined ? DUE_TOLERANCE_MS : opts.earlyMs);
    const lateMs = normalizeTolerance(opts.lateMs === undefined ? LATE_GRACE_MS : opts.lateMs);
    if (shouldIgnoreDuplicateFire(entry, nowMs, Math.max(earlyMs, lateMs))) return false;

    if (entry.kind === 'once') {
      const atMs = entry.atMs;
      if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false;
      return nowMs >= atMs - earlyMs && nowMs <= atMs + lateMs;
    }
    if (entry.kind !== 'recurring') return false;
    const repeat = entry.repeat;
    if (repeat !== 'daily' && repeat !== 'weekly') return false;
    const hour = entry.hour;
    const minute = entry.minute;
    if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) return false;
    if (typeof minute !== 'number' || !Number.isInteger(minute) || minute < 0 || minute > 59) return false;
    let targetJsDay = -1;
    if (repeat === 'weekly') {
      const weekday = entry.weekday;
      if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) return false;
      targetJsDay = weekday - 1;
    }
    const now = new Date(nowMs);
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
    const daySpan = Math.min(400, Math.max(1, Math.ceil((earlyMs + lateMs) / 86400000) + 1));
    const span = repeat === 'weekly' ? daySpan * 7 + 7 : daySpan;
    for (let offset = -span; offset <= span; offset += 1) {
      const candidate = new Date(base.getTime());
      candidate.setDate(base.getDate() + offset);
      if (targetJsDay >= 0 && candidate.getDay() !== targetJsDay) continue;
      const at = candidate.getTime();
      if (nowMs >= at - earlyMs && nowMs <= at + lateMs) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Запуск PowerShell без исключений наружу. При таймауте процесс убивается.
 * Вывод ограничен MAX_OUTPUT_CHARS символов на поток.
 */
function runPowerShell(encodedOrScript, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const timeoutOption = opts.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : opts.timeoutMs;
  const timeoutMs =
    typeof timeoutOption === 'number' && Number.isFinite(timeoutOption) && timeoutOption >= 0
      ? timeoutOption
      : DEFAULT_TIMEOUT_MS;
  const spawnImpl = typeof opts.spawnImpl === 'function' ? opts.spawnImpl : spawn;
  const isEncoded = opts.isEncoded === true;

  return new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let child = null;
    let timeoutHandle = null;
    let exitTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      if (exitTimer) {
        clearTimeout(exitTimer);
        exitTimer = null;
      }
      resolve(result);
    };

    const appendOutput = (which, chunk) => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk ?? '');
      if (!text) return;
      if (which === 'stdout') {
        if (stdout.length < MAX_OUTPUT_CHARS) stdout += text.slice(0, MAX_OUTPUT_CHARS - stdout.length);
        return;
      }
      if (stderr.length < MAX_OUTPUT_CHARS) stderr += text.slice(0, MAX_OUTPUT_CHARS - stderr.length);
    };

    try {
      if (typeof encodedOrScript !== 'string' || encodedOrScript.length === 0) {
        finish({ ok: false, stdout: '', stderr: '', error: 'empty PowerShell script' });
        return;
      }
      const scriptArgs = [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        isEncoded ? '-EncodedCommand' : '-Command',
        encodedOrScript,
      ];
      child = spawnImpl(POWERSHELL_EXE, scriptArgs, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      if (!child || typeof child.on !== 'function') {
        finish({ ok: false, stdout: '', stderr: '', error: 'failed to spawn PowerShell' });
        return;
      }

      if (child.stdout && typeof child.stdout.on === 'function') {
        child.stdout.on('data', (chunk) => appendOutput('stdout', chunk));
      }
      if (child.stderr && typeof child.stderr.on === 'function') {
        child.stderr.on('data', (chunk) => appendOutput('stderr', chunk));
      }

      const settleFromExit = (code, signal) => {
        if (settled) return;
        if (code === 0) {
          finish({ ok: true, stdout, stderr });
          return;
        }
        const detail =
          stderr.trim() ||
          stdout.trim() ||
          (signal ? `PowerShell terminated by ${signal}` : `PowerShell exited with code ${code ?? 'unknown'}`);
        finish({ ok: false, stdout, stderr, error: detail.slice(0, 1000) });
      };

      child.on('error', (error) => {
        finish({ ok: false, stdout, stderr, error: String(error?.message || error) });
      });
      child.on('close', (code, signal) => settleFromExit(code, signal));
      child.on('exit', (code, signal) => {
        if (settled || exitTimer) return;
        // Мок/платформа может не прислать close — короткий запас на дозапись stdio.
        exitTimer = setTimeout(() => settleFromExit(code, signal), 25);
      });

      timeoutHandle = setTimeout(() => {
        if (settled) return;
        try {
          if (typeof child.kill === 'function') child.kill();
        } catch {
          /* процесс уже завершён */
        }
        finish({ ok: false, stdout, stderr, error: `PowerShell timeout after ${timeoutMs}ms` });
      }, timeoutMs);
    } catch (error) {
      finish({ ok: false, stdout, stderr, error: String(error?.message || error) });
    }
  });
}

/**
 * Синхронизирует задания Task Scheduler со списком напоминаний. Пустой список
 * тоже выполняет скрипт — он удаляет устаревшие задания в папке \HealthEngine\.
 * Никогда не бросает. Возвращает { ok, skipped?, expected, registered, missing, error }.
 */
async function syncReminderTasks(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { entries, exePath, nowMs = Date.now(), skip = false, spawnImpl, timeoutMs } = opts;
  try {
    const specs = buildTaskSpecs(entries, exePath, nowMs);
    const expected = specs.length;
    const expectedNames = specs.map((spec) => spec.name);
    if (skip) {
      return { ok: true, skipped: true, expected, registered: 0, missing: [], error: '' };
    }
    if (typeof exePath !== 'string' || exePath.trim().length === 0) {
      return { ok: false, expected: 0, registered: 0, missing: [], error: 'Invalid executable path' };
    }
    const script = buildSyncScript(specs);
    const encoded = encodePowerShell(script);
    const result = await runPowerShell(encoded, {
      isEncoded: true,
      ...(spawnImpl ? { spawnImpl } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    const parsed = parseSyncResult(result.stdout);
    if (!result.ok) {
      if (parsed) {
        // Скрипт завершился с кодом 1, но оставил структурированный JSON-результат
        // (например, проверка не нашла часть заданий или сработал catch).
        const missing = parsed.missing.length > 0 ? parsed.missing : expectedNames;
        let error = parsed.error || '';
        if (!error && missing.length > 0) error = `Missing reminder tasks: ${missing.join(', ')}`;
        if (!error && parsed.expected !== expected) {
          error = `Task count mismatch: expected ${expected}, script reported ${parsed.expected}`;
        }
        if (!error && parsed.registered !== expected) {
          error = `Registered ${parsed.registered} of ${expected} reminder tasks`;
        }
        if (!error) error = result.error || result.stderr || result.stdout || 'PowerShell failed';
        return {
          ok: false,
          expected,
          registered: parsed.registered,
          missing,
          error: String(error).trim().slice(0, 1000),
        };
      }
      const detail = result.error || result.stderr || result.stdout || 'PowerShell failed';
      return {
        ok: false,
        expected,
        registered: 0,
        missing: expectedNames,
        error: String(detail).trim().slice(0, 1000),
      };
    }
    if (!parsed) {
      return {
        ok: false,
        expected,
        registered: 0,
        missing: expectedNames,
        error: 'PowerShell returned no valid reminder sync result JSON',
      };
    }
    const { missing, registered } = parsed;
    let error = '';
    if (parsed.expected !== expected) {
      error = `Task count mismatch: expected ${expected}, script reported ${parsed.expected}`;
    } else if (missing.length > 0) {
      error = parsed.error || `Missing reminder tasks: ${missing.join(', ')}`;
    } else if (registered !== expected) {
      error = parsed.error || `Registered ${registered} of ${expected} reminder tasks`;
    } else if (!parsed.ok) {
      error = parsed.error || 'Task Scheduler verification failed';
    }
    const ok = parsed.ok === true && parsed.expected === expected && missing.length === 0 && registered === expected;
    return { ok, expected, registered, missing, error: ok ? '' : error || 'Task Scheduler verification failed' };
  } catch (error) {
    return {
      ok: false,
      expected: 0,
      registered: 0,
      missing: [],
      error: String(error?.message || error)
        .trim()
        .slice(0, 1000),
    };
  }
}

/**
 * Удаляет все задания напоминаний из папки \HealthEngine\. Никогда не бросает.
 */
async function unregisterAllReminderTasks(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { spawnImpl, timeoutMs } = opts;
  try {
    const script = buildSyncScript([], TASK_FOLDER);
    const encoded = encodePowerShell(script);
    const result = await runPowerShell(encoded, {
      isEncoded: true,
      ...(spawnImpl ? { spawnImpl } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    const parsed = parseSyncResult(result.stdout);
    if (!result.ok) {
      const detail = (parsed && parsed.error) || result.error || result.stderr || result.stdout || 'PowerShell failed';
      return { ok: false, error: String(detail).trim().slice(0, 1000) };
    }
    if (!parsed) {
      return { ok: false, error: 'PowerShell returned no valid reminder sync result JSON' };
    }
    if (parsed.ok !== true || parsed.expected !== 0 || parsed.registered !== 0 || parsed.missing.length > 0) {
      return { ok: false, error: parsed.error || 'Reminder task cleanup verification failed' };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: String(error?.message || error)
        .trim()
        .slice(0, 1000),
    };
  }
}

/**
 * В тестовом профиле (HE_DESKTOP_USER_DATA) Task Scheduler не трогаем, пока
 * явно не включён HE_DESKTOP_REMINDER_TASKS=1 (ручная проверка).
 */
function defaultShouldRunTaskScheduler(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const isTestProfile = Boolean(opts.isTestProfile);
  const env = opts.env && typeof opts.env === 'object' ? opts.env : process.env;
  return !isTestProfile || env.HE_DESKTOP_REMINDER_TASKS === '1';
}

/** Последний статус синхронизации говорит, что задачи в Планировщике могли остаться. */
function statusShowsReminderTasks(status) {
  if (!status || typeof status !== 'object') return false;
  const expected = Number(status.expected);
  const registered = Number(status.registered);
  return (Number.isFinite(expected) && expected > 0) || (Number.isFinite(registered) && registered > 0);
}

/**
 * D-19/D-17: план синхронизации Планировщика после восстановления напоминаний
 * на старте. При нуле напоминаний PowerShell не запускаем (syncTasks=false);
 * чистим оставшиеся задачи (cleanupStaleTasks) только если прошлый статус
 * синхронизации свидетельствует о зарегистрированных задачах.
 */
function planRestoreReminderScheduler(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const count = Number.isInteger(opts.entryCount) && opts.entryCount > 0 ? opts.entryCount : 0;
  return {
    persist: true,
    syncTasks: count > 0,
    cleanupStaleTasks: count === 0 && statusShowsReminderTasks(opts.lastStatus),
  };
}

module.exports = {
  TASK_FOLDER,
  TASK_PREFIX,
  FIRE_FLAG,
  DUE_TOLERANCE_MS,
  LATE_GRACE_MS,
  taskName,
  taskPathName,
  taskFolder,
  parseFireReminderArg,
  normalizeWeekdayForTaskScheduler,
  buildTaskSpecs,
  buildSyncScript,
  parseSyncResult,
  encodePowerShell,
  isReminderDue,
  isReminderLateDue,
  shouldIgnoreDuplicateFire,
  runPowerShell,
  syncReminderTasks,
  unregisterAllReminderTasks,
  defaultShouldRunTaskScheduler,
  statusShowsReminderTasks,
  planRestoreReminderScheduler,
};
