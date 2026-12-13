/**
 * ManualBackupCard.tsx — полный бэкап ручного планировщика одним файлом.
 *
 * Чего не хватало: PL-бэкап не трогает программы пользователя, а экспорт одной
 * программы JSON не переносит именованные контрольные точки, sidecar
 * авто-перехода недель и undo-историю. Эта карточка переносит всё вместе.
 *
 * Экспорт — `saveTextFileApk` (APK: Documents + Share, web: обычный файл; `<a download>`
 * в WebView файла не создаёт). Импорт — только через `parseManualBackup`
 * (allowlist + лимиты в UTF-16 байтах + `isUserProgramShape` + `isCheckpoint`),
 * подтверждение перезаписи — `useConfirmDialog`, сообщения — `role="status"`/`alert`
 * без ложного успеха.
 */
import React, { useRef, useState } from 'react';
import { saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import { RU_POINTS, RU_PROGRAMS, ruCount } from '../../../engines/ru-plural';
import { isUserProgramShape } from '../../../engines/user-program/program-store';
import { isCheckpoint, parseCheckpoint } from './checkpoints';
import { useConfirmDialog } from './ConfirmDialog';
import {
  CHECKPOINTS_KEY,
  MANUAL_BACKUP_FILE_MAX_BYTES,
  MANUAL_BACKUP_TOTAL_MAX_BYTES,
  USER_PROGRAMS_KEY,
  collectManualBackup,
  manualBackupKeyLabel,
  manualBackupMb,
  parseManualBackup,
  restoreManualBackup,
  type ManualBackup,
} from './manual-backup';
import { ACCENT, ACCENT_BORDER, BTN, BTN_PRIMARY, CARD, DIM, HINT_SM, ONE_LINE } from './ManualUI';

type Status = { tone: 'ok' | 'error' | 'info'; text: string };

/** «1 битая программа», «2 битые программы», «5 битых программ». */
const RU_DROPPED_PROGRAMS = ['битая программа', 'битые программы', 'битых программ'] as const;

function localStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Только валидные программы: битые записи в статусе не считаем. */
function countPrograms(backup: ManualBackup): number {
  try {
    const parsed = JSON.parse(backup.keys[USER_PROGRAMS_KEY] ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => isUserProgramShape(item)).length : 0;
  } catch {
    return 0;
  }
}

/** Только валидные контрольные точки (`isCheckpoint` + json разбирается в UserProgram). */
function countCheckpoints(backup: ManualBackup): number {
  try {
    const parsed = JSON.parse(backup.keys[CHECKPOINTS_KEY] ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter((item) => isCheckpoint(item) && parseCheckpoint(item) !== null).length
      : 0;
  } catch {
    return 0;
  }
}

/** Перечислить только фактически записанные ключи, без «обещанных» фич. */
function describeBackupKeys(backup: ManualBackup, keys: readonly string[]): string {
  const present = new Set(keys);
  const parts: string[] = [];
  if (present.has(USER_PROGRAMS_KEY)) parts.push(ruCount(countPrograms(backup), RU_PROGRAMS));
  for (const key of keys) {
    if (key === USER_PROGRAMS_KEY) continue;
    if (key === CHECKPOINTS_KEY) parts.push(ruCount(countCheckpoints(backup), RU_POINTS));
    else parts.push(manualBackupKeyLabel(key));
  }
  return parts.join(', ');
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export const ManualBackupCard: React.FC<{ onRestored: (ok: boolean) => void }> = ({ onRestored }) => {
  const { confirm } = useConfirmDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  // Свёрнута по умолчанию: описание бэкапа — 3 строки, а обе кнопки живут и в
  // свёрнутой строке (⬇/⬆ 44px). Раскрытие — клик по заголовку.
  const [open, setOpen] = useState(false);

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const storage = localStore();
      if (!storage) {
        setStatus({ tone: 'error', text: '⚠ Локальное хранилище недоступно — бэкап не создан.' });
        return;
      }
      let backup: ManualBackup | null;
      try {
        backup = collectManualBackup(storage);
      } catch (err) {
        setStatus({
          tone: 'error',
          text: `⚠ ${errorText(err, 'Не удалось прочитать локальное хранилище — бэкап не создан.')}`,
        });
        return;
      }
      if (!backup) {
        setStatus({ tone: 'error', text: '⚠ Нет сохранённых программ — бэкапить нечего.' });
        return;
      }
      const oversize = backup.oversize ?? [];
      if (oversize.includes(USER_PROGRAMS_KEY)) {
        setStatus({
          tone: 'error',
          text:
            `⚠ Программы не помещаются в бэкап: лимит ${manualBackupMb(MANUAL_BACKUP_TOTAL_MAX_BYTES)} МБ. ` +
            'Удалите лишние программы и повторите.',
        });
        return;
      }
      // Не отдаём файл, который сами не примем обратно (битые программы/чекпоинты).
      const check = parseManualBackup(JSON.stringify(backup));
      if (!check.backup) {
        setStatus({
          tone: 'error',
          text: `⚠ Бэкап не создан: ${check.error ?? 'данные в хранилище повреждены.'}`,
        });
        return;
      }

      const text = JSON.stringify(backup, null, 2);
      const outcome = await saveTextFileApk(
        `manual-planner-backup-${localIsoDate()}.json`,
        text,
        'application/json;charset=utf-8',
      );
      if (outcome === 'failed') {
        setStatus({ tone: 'error', text: '⚠ Не удалось сохранить файл бэкапа — попробуйте ещё раз.' });
        return;
      }

      const oversizeNote = oversize.length
        ? `\n⚠ Не вошли в бэкап: ${oversize.map(manualBackupKeyLabel).join(', ')}.`
        : '';
      const droppedNote =
        backup.droppedPrograms > 0
          ? `\n⚠ Пропущено ${ruCount(backup.droppedPrograms, RU_DROPPED_PROGRAMS)}: повреждены и не вошли в файл.`
          : '';
      setStatus({
        tone: 'ok',
        text: `${shareOutcomeLabel(outcome)}: ${describeBackupKeys(backup, Object.keys(backup.keys))}.${oversizeNote}${droppedNote}`,
      });
    } catch (err) {
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось создать бэкап: ${errorText(err, 'неизвестная ошибка')}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (file: File) => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      if (file.size > MANUAL_BACKUP_FILE_MAX_BYTES) {
        setStatus({
          tone: 'error',
          text:
            `⚠ Файл ${manualBackupMb(file.size)} МБ больше лимита ${manualBackupMb(MANUAL_BACKUP_FILE_MAX_BYTES)} МБ — ` +
            'такой бэкап не читаем.',
        });
        return;
      }
      const storage = localStore();
      if (!storage) {
        setStatus({ tone: 'error', text: '⚠ Локальное хранилище недоступно — восстановление отменено.' });
        return;
      }
      const parsed = parseManualBackup(await file.text());
      if (!parsed.backup) {
        setStatus({ tone: 'error', text: `⚠ ${parsed.error ?? 'Бэкап не распознан.'}` });
        return;
      }

      const ok = await confirm({
        title: 'Восстановить бэкап?',
        message:
          'Текущие программы, контрольные точки, план недели, авто-переход недель и история правок будут перезаписаны данными из файла. Это действие нельзя отменить.',
        confirmLabel: 'Восстановить',
        danger: true,
      });
      if (!ok) {
        setStatus({ tone: 'info', text: 'Восстановление отменено — текущие данные не изменены.' });
        return;
      }

      const result = restoreManualBackup(parsed.backup, storage);
      const skippedNote = result.skipped.length
        ? `\nНе записано: ${result.skipped.map(manualBackupKeyLabel).join(', ')}.`
        : '';
      const checkpointNote =
        result.droppedCheckpoints > 0
          ? `\n⚠ Пропущено контрольных точек: ${result.droppedCheckpoints} (битые или сверх лимита 20/1 МБ).`
          : '';
      if (result.error) {
        setStatus({ tone: 'error', text: `⚠ ${result.error}${skippedNote}${checkpointNote}` });
        if (!result.rolledBack && result.restored.length > 0) onRestored(false);
        return;
      }
      setStatus({
        tone: 'ok',
        text: `✅ Восстановлено: ${describeBackupKeys(parsed.backup, result.restored)}.${skippedNote}${checkpointNote}`,
      });
      onRestored(true);
    } catch (err) {
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось прочитать файл: ${errorText(err, 'неизвестная ошибка')}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const toneColor = status?.tone === 'error' ? '#fca5a5' : status?.tone === 'ok' ? ACCENT : '#cbd5e1';
  const toneBg =
    status?.tone === 'error'
      ? 'rgba(239,68,68,0.08)'
      : status?.tone === 'ok'
        ? 'rgba(0,230,138,0.08)'
        : 'rgba(255,255,255,0.04)';
  const toneBorder =
    status?.tone === 'error'
      ? 'rgba(239,68,68,0.25)'
      : status?.tone === 'ok'
        ? 'rgba(0,230,138,0.25)'
        : 'rgba(255,255,255,0.10)';

  return (
    <section
      style={{ ...CARD, padding: open ? 12 : '4px 10px', display: 'flex', flexDirection: 'column', gap: open ? 8 : 0, minWidth: 0 }}
      aria-labelledby="manual-backup-title"
      data-manual-backup={open ? 'open' : 'collapsed'}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-manual-backup-toggle="1"
          aria-expanded={open}
          aria-label="Бэкап планировщика — подробности"
          title="Один файл: программы, контрольные точки, план недели, авто-переход недель и история правок"
          onClick={() => setOpen((v) => !v)}
          style={{
            flex: '1 1 auto',
            minWidth: 0,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: 0,
            border: 'none',
            background: 'transparent',
            color: '#fff',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <span id="manual-backup-title" style={{ fontSize: 12.5, fontWeight: 850, color: '#fff', ...ONE_LINE }}>
            🗂 Бэкап планировщика
          </span>
          {open && (
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: ACCENT,
                background: 'rgba(0,230,138,0.10)',
                border: `1px solid ${ACCENT_BORDER}`,
                borderRadius: 999,
                padding: '2px 8px',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              программы · чекпоинты · неделя · undo
            </span>
          )}
          <span aria-hidden style={{ marginLeft: 'auto', fontSize: 10, color: DIM, flexShrink: 0 }}>
            {open ? '▴' : '▾'}
          </span>
        </button>
        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            flex: open ? '1 1 100%' : '0 0 auto',
            justifyContent: 'flex-end',
          }}
        >
          <button
            type="button"
            disabled={busy}
            aria-label="Скачать бэкап планировщика"
            onClick={() => void handleDownload()}
            style={{
              ...BTN_PRIMARY,
              flex: open ? '1 1 150px' : '0 0 44px',
              width: open ? 'auto' : 44,
              minHeight: 44,
              padding: open ? '10px 14px' : '10px',
              fontSize: 12,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              opacity: busy ? 0.6 : 1,
              cursor: busy ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            {busy ? '⏳' : open ? '⬇ Скачать бэкап' : '⬇'}
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label="Восстановить бэкап планировщика"
            onClick={() => inputRef.current?.click()}
            style={{
              ...BTN,
              flex: open ? '1 1 150px' : '0 0 44px',
              width: open ? 'auto' : 44,
              minHeight: 44,
              padding: open ? '10px 14px' : '10px',
              fontSize: 12,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              opacity: busy ? 0.6 : 1,
              cursor: busy ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            {busy ? '⏳' : open ? '⬆ Восстановить' : '⬆'}
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        data-manual-backup-input="1"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleFile(file);
        }}
      />

      {open && (
        <div style={{ ...HINT_SM, flex: '1 1 100%' }}>
          Один файл переносит все программы, именованные контрольные точки, план недели, авто-переход недель и историю
          правок (undo). Восстановление перезаписывает текущие данные — перед ним скачайте свежий бэкап.
        </div>
      )}

      {status && (
        <div
          role={status.tone === 'error' ? 'alert' : 'status'}
          data-manual-backup-status={status.tone}
          style={{
            fontSize: 11,
            lineHeight: 1.5,
            color: toneColor,
            background: toneBg,
            border: `1px solid ${toneBorder}`,
            borderRadius: 10,
            padding: '8px 10px',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            maxWidth: '100%',
          }}
        >
          {status.text}
        </div>
      )}

      {open && (
        <div style={{ fontSize: 10, color: DIM, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
          Файл локальный: данные не уходят в сеть. Если бэкап не влез в лимит, карточка скажет, какие ключи не вошли.
        </div>
      )}
    </section>
  );
};
