/**
 * ManualBackupCard.tsx — полный бэкап ручного планировщика одним файлом.
 *
 * Чего не хватало: PL-бэкап не трогает программы пользователя, а экспорт одной
 * программы JSON не переносит именованные контрольные точки, sidecar
 * авто-перехода недель и undo-историю. Эта карточка переносит всё вместе.
 *
 * Экспорт — `saveTextFileApk` (APK: Documents + Share, web: обычный файл; `<a download>`
 * в WebView файла не создаёт). Импорт — только через `parseManualBackup`
 * (allowlist + лимиты в UTF-16 байтах + `isUserProgramShape` + `isCheckpoint`):
 * сначала предпросмотр «что восстановится / что перезапишется», затем
 * подтверждение `useConfirmDialog` и только потом `restoreManualBackup`; сообщения —
 * `role="status"`/`alert` без ложного успеха.
 */
import React, { useRef, useState } from 'react';
import { saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import { RU_POINTS, RU_PROGRAMS, ruCount } from '../../../engines/ru-plural';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { isCheckpoint, parseCheckpoint } from './checkpoints';
import { useConfirmDialog } from './ConfirmDialog';
import {
  CHECKPOINTS_KEY,
  MANUAL_BACKUP_FILE_MAX_BYTES,
  MANUAL_BACKUP_TOTAL_MAX_BYTES,
  USER_PROGRAMS_KEY,
  backupProgramsForPreview,
  collectManualBackup,
  manualBackupKeyLabel,
  manualBackupMb,
  parseManualBackup,
  removedProgramsForPreview,
  restoreManualBackup,
  storedProgramsForPreview,
  type ManualBackup,
} from './manual-backup';
import { ACCENT, ACCENT_BORDER, BTN, BTN_PRIMARY, CARD, DIM, DIM_STRONG, HINT_SM, ONE_LINE } from './ManualUI';

export type ManualBackupStatus = { tone: 'ok' | 'error' | 'info'; text: string };
export interface ManualBackupCardProps {
  onRestored: (ok: boolean) => void;
  /** Controlled-статус (поднят в ProgramManagerPanel): переживает размонтирование карточки. */
  status?: ManualBackupStatus | null;
  onStatusChange?: (status: ManualBackupStatus | null) => void;
}

/** «1 битая программа», «2 битые программы», «5 битых программ». */
const RU_DROPPED_PROGRAMS = ['битая программа', 'битые программы', 'битых программ'] as const;

function localStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Только валидные программы (легаси нормализуется общим помощником): битые не считаем. */
function validPrograms(backup: ManualBackup): UserProgram[] {
  return backupProgramsForPreview(backup);
}

function countPrograms(backup: ManualBackup): number {
  return validPrograms(backup).length;
}

/** id и названия программ, которые уже лежат в хранилище (легаси — через миграцию). */
function storedPrograms(storage: Storage): Array<{ id: string; title: string }> {
  return storedProgramsForPreview(storage);
}

/**
 * Программы, которых нет в файле: `restoreManualBackup` пишет массив
 * `he_user_programs` целиком, поэтому такие программы будут УДАЛЕНЫ.
 */
function removedPrograms(backup: ManualBackup, storage: Storage): Array<{ id: string; title: string }> {
  return removedProgramsForPreview(backup, storage);
}

/** Дата бэкапа для предпросмотра; пустая/битая — честное «не указана». */
function backupCreatedLabel(backup: ManualBackup): string {
  if (!backup.createdAt) return 'дата не указана';
  const time = new Date(backup.createdAt);
  if (Number.isNaN(time.getTime())) return 'дата не распознана';
  return time.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Короткая дата программы (обновление) для компактной строки предпросмотра. */
function programDateLabel(program: UserProgram): string {
  const iso = program.meta.updatedAt || program.meta.createdAt;
  if (!iso) return '';
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return '';
  return time.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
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

export const ManualBackupCard: React.FC<ManualBackupCardProps> = ({
  onRestored,
  status: statusProp,
  onStatusChange,
}) => {
  const { confirm } = useConfirmDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [innerStatus, setInnerStatus] = useState<ManualBackupStatus | null>(null);
  const controlled = statusProp !== undefined || onStatusChange !== undefined;
  const status = controlled ? (statusProp ?? null) : innerStatus;
  const setStatus = (next: ManualBackupStatus | null) => {
    if (!controlled) setInnerStatus(next);
    onStatusChange?.(next);
  };
  // Свёрнута по умолчанию: описание бэкапа — 3 строки, а обе кнопки живут и в
  // свёрнутой строке (⬇/⬆ 44px). Раскрытие — клик по заголовку.
  const [open, setOpen] = useState(false);
  // Предпросмотр: файл разобран, но НЕ записан — восстановление только по кнопке.
  const [preview, setPreview] = useState<ManualBackup | null>(null);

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
    setPreview(null);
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

      // Файл только разобран: показываем, что и что перезапишет, и ждём кнопку
      // «Восстановить». `restoreManualBackup` здесь не вызывается.
      setPreview(parsed.backup);
      setStatus({ tone: 'info', text: 'Файл разобран. Проверьте, что будет восстановлено, и нажмите «Восстановить».' });
    } catch (err) {
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось прочитать файл: ${errorText(err, 'неизвестная ошибка')}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const cancelRestore = () => {
    if (busy) return;
    setPreview(null);
    if (inputRef.current) inputRef.current.value = '';
    setStatus({ tone: 'info', text: 'Восстановление отменено — текущие данные не изменены.' });
  };

  const handleRestore = async () => {
    const backup = preview;
    if (!backup || busy) return;
    const confirmStorage = localStore();
    const confirmRemoved = confirmStorage ? removedPrograms(backup, confirmStorage).length : 0;
    const removeNote = confirmRemoved > 0 ? ` Программы, которых нет в файле (${confirmRemoved}), будут удалены.` : '';
    const ok = await confirm({
      title: 'Восстановить бэкап?',
      message: `Текущие программы, контрольные точки, план недели, авто-переход недель и история правок будут перезаписаны данными из файла.${removeNote} Это действие нельзя отменить.`,
      confirmLabel: 'Восстановить',
      danger: true,
    });
    if (!ok) {
      setStatus({ tone: 'info', text: 'Восстановление отменено — текущие данные не изменены.' });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const storage = localStore();
      if (!storage) {
        setStatus({ tone: 'error', text: '⚠ Локальное хранилище недоступно — восстановление отменено.' });
        return;
      }

      const result = restoreManualBackup(backup, storage);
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
        text: `✅ Восстановлено: ${describeBackupKeys(backup, result.restored)}.${skippedNote}${checkpointNote}`,
      });
      onRestored(true);
    } catch (err) {
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось прочитать файл: ${errorText(err, 'неизвестная ошибка')}`,
      });
    } finally {
      setPreview(null);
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
      style={{
        ...CARD,
        padding: open ? 12 : '4px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: open ? 8 : 0,
        minWidth: 0,
      }}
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

      {/* Предпросмотр: что именно ляжет в хранилище и что будет перезаписано.
          Файл уже разобран `parseManualBackup`, записи ещё не было. */}
      {preview &&
        (() => {
          const programs = validPrograms(preview);
          const storage = localStore();
          const existing = new Set(storage ? storedPrograms(storage).map((program) => program.id) : []);
          const overwrites = programs.filter((program) => existing.has(program.meta.id));
          const removed = storage ? removedPrograms(preview, storage) : [];
          return (
            <div
              data-manual-backup-preview="open"
              role="group"
              aria-label="Что будет восстановлено"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: '8px 10px',
                borderRadius: 10,
                border: `1px solid ${ACCENT_BORDER}`,
                background: 'rgba(0,230,138,0.06)',
                fontSize: 11,
                lineHeight: 1.5,
                minWidth: 0,
              }}
            >
              <span style={{ fontWeight: 800, color: ACCENT }}>
                📦 Восстановить: {ruCount(programs.length, RU_PROGRAMS)}
              </span>
              <span style={{ fontSize: 10, color: DIM }}>
                Версия {preview.version} · создан {backupCreatedLabel(preview)}
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {programs.slice(0, 6).map((program) => (
                  <span
                    key={program.meta.id}
                    data-manual-backup-preview-program="1"
                    style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}
                  >
                    <span style={{ color: '#fff', flex: '1 1 auto', ...ONE_LINE }} title={program.meta.title}>
                      {program.meta.title}
                    </span>
                    {programDateLabel(program) && (
                      <span style={{ fontSize: 10, color: DIM, flexShrink: 0 }}>{programDateLabel(program)}</span>
                    )}
                    {existing.has(program.meta.id) && (
                      <span
                        data-manual-backup-overwrite="1"
                        style={{ fontSize: 9.5, fontWeight: 800, color: '#fbbf24', flexShrink: 0 }}
                      >
                        перезапишется
                      </span>
                    )}
                  </span>
                ))}
                {programs.length > 6 && <span style={{ fontSize: 10, color: DIM }}>…и ещё {programs.length - 6}</span>}
              </span>
              <span style={{ fontSize: 10, color: DIM_STRONG, overflowWrap: 'anywhere' }}>
                В файле: {describeBackupKeys(preview, Object.keys(preview.keys))}.
              </span>
              {overwrites.length > 0 && (
                <span data-manual-backup-overwrite-count="1" style={{ fontSize: 10, color: '#fbbf24' }}>
                  Перезапишется {ruCount(overwrites.length, RU_PROGRAMS)} — id уже есть в хранилище.
                </span>
              )}
              {/* Восстановление пишет `he_user_programs` целиком: программы,
                  которых нет в файле, исчезнут — предупреждаем ДО кнопки. */}
              {removed.length > 0 && (
                <span data-manual-backup-remove-count="1" style={{ fontSize: 10, color: '#fca5a5' }}>
                  Удалится {ruCount(removed.length, RU_PROGRAMS)}, которых нет в файле:{' '}
                  {removed
                    .slice(0, 3)
                    .map((program) => program.title)
                    .join(', ')}
                  {removed.length > 3 ? ` …и ещё ${removed.length - 3}` : ''}.
                </span>
              )}
              <span style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                <button
                  type="button"
                  data-manual-backup-restore="1"
                  disabled={busy}
                  onClick={() => void handleRestore()}
                  style={{
                    ...BTN_PRIMARY,
                    flex: '1 1 auto',
                    minHeight: 44,
                    padding: '8px 12px',
                    fontSize: 12,
                    fontWeight: 800,
                    opacity: busy ? 0.6 : 1,
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  ⬆ Восстановить
                </button>
                <button
                  type="button"
                  data-manual-backup-cancel="1"
                  disabled={busy}
                  aria-label="Отменить восстановление бэкапа"
                  onClick={cancelRestore}
                  style={{
                    ...BTN,
                    flex: '0 0 auto',
                    minHeight: 44,
                    padding: '8px 12px',
                    fontSize: 12,
                    fontWeight: 800,
                    opacity: busy ? 0.6 : 1,
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  Отмена
                </button>
              </span>
            </div>
          );
        })()}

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
