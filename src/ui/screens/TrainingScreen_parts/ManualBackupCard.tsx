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
 * `role="status"`/`alert` без ложного успеха. Файл можно выбрать кнопкой (основной
 * путь) или перетащить в раскрытую карточку (drag-and-drop — дополнение; при
 * нескольких файлах берётся первый, только предпросмотр, без авто-восстановления).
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
  MANUAL_BACKUP_HISTORY_PREFIX,
  MANUAL_BACKUP_TOTAL_MAX_BYTES,
  PL_RUNTIME_KEY,
  PL_RUNTIME_SRC_KEY,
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
  type ManualBackupProgramSelection,
  type ManualBackupRestoreSelection,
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

/** Ключи undo-истории, реально лежащие в бэкапе. */
function backupHistoryKeys(backup: ManualBackup): string[] {
  return Object.keys(backup.keys).filter(
    (key) =>
      key.startsWith(MANUAL_BACKUP_HISTORY_PREFIX) &&
      typeof backup.keys[key] === 'string' &&
      backup.keys[key].length > 0,
  );
}

function hasBackupCheckpoints(backup: ManualBackup): boolean {
  return typeof backup.keys[CHECKPOINTS_KEY] === 'string' && backup.keys[CHECKPOINTS_KEY].length > 0;
}

function hasBackupRuntime(backup: ManualBackup): boolean {
  return (
    (typeof backup.keys[PL_RUNTIME_KEY] === 'string' && backup.keys[PL_RUNTIME_KEY].length > 0) ||
    (typeof backup.keys[PL_RUNTIME_SRC_KEY] === 'string' && backup.keys[PL_RUNTIME_SRC_KEY].length > 0)
  );
}

interface BackupPick {
  programs: string[];
  checkpoints: boolean;
  runtime: boolean;
  history: boolean;
}

/** Дефолт предпросмотра: все программы и все категории, которые реально есть в файле. */
function initialBackupPick(backup: ManualBackup): BackupPick {
  return {
    programs: validPrograms(backup).map((program) => String(program.meta.id)),
    checkpoints: hasBackupCheckpoints(backup),
    runtime: hasBackupRuntime(backup),
    history: backupHistoryKeys(backup).length > 0,
  };
}

function sameBackupPick(a: BackupPick, b: BackupPick): boolean {
  if (a.checkpoints !== b.checkpoints || a.runtime !== b.runtime || a.history !== b.history) return false;
  if (a.programs.length !== b.programs.length) return false;
  const other = new Set(b.programs);
  return a.programs.every((id) => other.has(id));
}

/** Сколько точек бэкапа относится к выбранным программам (для честного статуса). */
function countCheckpointsForIds(backup: ManualBackup, ids: ReadonlySet<string>): number {
  try {
    const parsed = JSON.parse(backup.keys[CHECKPOINTS_KEY] ?? '[]');
    if (!Array.isArray(parsed)) return 0;
    return parsed.filter(
      (item) => isCheckpoint(item) && ids.has(String(item.programId)) && parseCheckpoint(item) !== null,
    ).length;
  } catch {
    return 0;
  }
}

/** Перечислить только фактически записанные ключи, без «обещанных» фич.
 *  `restored` помогает показать фактически записанные программы/точки при
 *  выборочном восстановлении, а не весь файл. */
function describeBackupKeys(
  backup: ManualBackup,
  keys: readonly string[],
  restored?: { programIds?: readonly string[]; programIdSet?: ReadonlySet<string> },
): string {
  const present = new Set(keys);
  const parts: string[] = [];
  if (present.has(USER_PROGRAMS_KEY)) {
    const count = restored?.programIds ? restored.programIds.length : countPrograms(backup);
    parts.push(ruCount(count, RU_PROGRAMS));
  }
  for (const key of keys) {
    if (key === USER_PROGRAMS_KEY) continue;
    if (key === CHECKPOINTS_KEY) {
      const count = restored?.programIdSet
        ? countCheckpointsForIds(backup, restored.programIdSet)
        : countCheckpoints(backup);
      parts.push(ruCount(count, RU_POINTS));
    } else parts.push(manualBackupKeyLabel(key));
  }
  return parts.join(', ');
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Перетаскивают ли файлы (а не текст/ссылку): только тогда перехватываем drag. */
function hasDraggedFiles(event: React.DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? []);
  return types.includes('Files') || (event.dataTransfer?.files?.length ?? 0) > 0;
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
  // Drag-and-drop — только дополнение к кнопке выбора файла (клавиатурный путь
  // остаётся кнопкой); подсветка активна только в раскрытой карточке.
  const [dragOver, setDragOver] = useState(false);
  // Предпросмотр: файл разобран, но НЕ записан — восстановление только по кнопке.
  const [preview, setPreview] = useState<ManualBackup | null>(null);
  // Выбор в предпросмотре; null — дефолт (все программы и доступные категории).
  const [pick, setPick] = useState<BackupPick | null>(null);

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
    setDragOver(false);
    setBusy(true);
    setStatus(null);
    setPreview(null);
    setPick(null);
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
    setDragOver(false);
    setPreview(null);
    setPick(null);
    if (inputRef.current) inputRef.current.value = '';
    setStatus({ tone: 'info', text: 'Восстановление отменено — текущие данные не изменены.' });
  };

  const handleRestore = async () => {
    const backup = preview;
    if (!backup || busy) return;
    const programs = validPrograms(backup);
    const programIdSet = new Set(programs.map((program) => String(program.meta.id)));
    const initial = initialBackupPick(backup);
    const active = pick ?? initial;
    const selectedIds = active.programs.filter((id) => programIdSet.has(id));
    const selectedPrograms = programs.filter((program) => selectedIds.includes(String(program.meta.id)));
    const selectedIdSet = new Set(selectedIds);
    const allProgramsSelected = selectedPrograms.length === programs.length;
    const anyProgramSelected = selectedPrograms.length > 0;
    const programsSelection: ManualBackupProgramSelection = allProgramsSelected
      ? 'all'
      : anyProgramSelected
        ? selectedPrograms.map((program) => String(program.meta.id))
        : false;
    const allHistoryKeys = backupHistoryKeys(backup);
    const checkpointsForSelection = !anyProgramSelected
      ? 0
      : allProgramsSelected
        ? countCheckpoints(backup)
        : countCheckpointsForIds(backup, selectedIdSet);
    const historyForSelection = !anyProgramSelected
      ? []
      : allProgramsSelected
        ? allHistoryKeys
        : allHistoryKeys.filter((key) => selectedIdSet.has(key.slice(MANUAL_BACKUP_HISTORY_PREFIX.length)));
    // Per-program категории восстанавливаются только вместе с программами:
    // при programs:false и без данных для выбранных id они не применяются.
    const checkpointsAvailable =
      anyProgramSelected && hasBackupCheckpoints(backup) && (allProgramsSelected || checkpointsForSelection > 0);
    const historyAvailable =
      anyProgramSelected && (allProgramsSelected ? allHistoryKeys.length > 0 : historyForSelection.length > 0);
    const runtimeAvailable = hasBackupRuntime(backup);
    const checkpointsSelected = checkpointsAvailable && active.checkpoints;
    const historySelected = historyAvailable && active.history;
    const runtimeSelected = runtimeAvailable && active.runtime;
    const nothingSelected = !anyProgramSelected && !runtimeSelected;
    if (nothingSelected) {
      setStatus({ tone: 'info', text: 'Выберите, что восстановить.' });
      return;
    }
    const selection: ManualBackupRestoreSelection = {
      programs: programsSelection,
      checkpoints: checkpointsSelected,
      runtime: runtimeSelected,
      history: historySelected,
    };
    const confirmStorage = localStore();
    const confirmRemoved =
      programsSelection === 'all' && confirmStorage ? removedPrograms(backup, confirmStorage).length : 0;
    const removeNote = confirmRemoved > 0 ? ` Программы, которых нет в файле (${confirmRemoved}), будут удалены.` : '';
    const isDefault = sameBackupPick(active, initial);
    const fullAll = programsSelection === 'all' && checkpointsSelected && runtimeSelected && historySelected;
    const targets: string[] = [];
    if (programsSelection === 'all') targets.push('программы');
    else if (Array.isArray(programsSelection)) {
      targets.push(`выбранные программы (${ruCount(selectedPrograms.length, RU_PROGRAMS)})`);
    }
    if (checkpointsSelected) targets.push('контрольные точки');
    if (runtimeSelected) targets.push('план недели и авто-переход недель');
    if (historySelected) targets.push('история правок');
    const message = fullAll
      ? `Текущие программы, контрольные точки, план недели, авто-переход недель и история правок будут перезаписаны данными из файла.${removeNote} Это действие нельзя отменить.`
      : `Будут перезаписаны данными из файла: ${targets.join(', ')}.${removeNote}${
          programsSelection === 'all' ? '' : ' Остальные программы в хранилище останутся без изменений.'
        } Остальные данные не изменятся. Это действие нельзя отменить.`;
    const ok = await confirm({
      title: isDefault ? 'Восстановить бэкап?' : 'Восстановить выбранное?',
      message,
      confirmLabel: 'Восстановить',
      danger: programsSelection === 'all' || confirmRemoved > 0,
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

      const result = restoreManualBackup(backup, storage, { selection });
      const skippedNote = result.skipped.length
        ? `\nНе записано: ${result.skipped.map(manualBackupKeyLabel).join(', ')}.`
        : '';
      const checkpointNote =
        result.droppedCheckpoints > 0
          ? `\n⚠ Пропущено контрольных точек: ${result.droppedCheckpoints} (битые или сверх лимита 20/1 МБ).`
          : '';
      if (result.error) {
        setStatus({ tone: 'error', text: `⚠ ${result.error}${skippedNote}${checkpointNote}` });
        if (!result.rolledBack && (result.restored.length > 0 || result.removed.length > 0)) onRestored(false);
        return;
      }
      const partialIdSet = Array.isArray(programsSelection) ? new Set(programsSelection) : undefined;
      const restoredSummary = describeBackupKeys(backup, result.restored, {
        programIds: result.restoredProgramIds,
        programIdSet: partialIdSet,
      });
      setStatus({
        tone: 'ok',
        text: `✅ Восстановлено: ${restoredSummary || 'изменений нет'}.${skippedNote}${checkpointNote}`,
      });
      onRestored(true);
    } catch (err) {
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось прочитать файл: ${errorText(err, 'неизвестная ошибка')}`,
      });
    } finally {
      setDragOver(false);
      setPreview(null);
      setPick(null);
      setBusy(false);
    }
  };

  const handleDragEnter = (event: React.DragEvent<HTMLElement>) => {
    if (!open || !hasDraggedFiles(event) || busy) return;
    event.preventDefault();
    setDragOver(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (!open || !hasDraggedFiles(event)) return;
    if (busy) {
      // Идёт чтение/восстановление: drop не принимаем (курсор — запрет) и не подсвечиваем.
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!open) return;
    const next = event.relatedTarget as Node | null;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setDragOver(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLElement>) => {
    if (!open || !hasDraggedFiles(event)) return;
    event.preventDefault();
    setDragOver(false);
    if (busy) return;
    // Несколько файлов за раз: берём первый (это сказано в подсказке).
    const file = event.dataTransfer?.files?.[0];
    if (file) void handleFile(file);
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
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        ...CARD,
        ...(open && dragOver
          ? {
              border: `1px dashed ${ACCENT}`,
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              boxShadow: 'none',
            }
          : {}),
        padding: open ? 12 : '4px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: open ? 8 : 0,
        minWidth: 0,
      }}
      aria-labelledby="manual-backup-title"
      data-manual-backup={open ? 'open' : 'collapsed'}
      data-manual-backup-drop={open && dragOver ? 'over' : 'idle'}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-manual-backup-toggle="1"
          aria-expanded={open}
          aria-label="Бэкап планировщика — подробности"
          title="Один файл: программы, контрольные точки, план недели, авто-переход недель и история правок"
          onClick={() => {
            setDragOver(false);
            setOpen((v) => !v);
          }}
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
            color: 'var(--text, #f8fafc)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <span id="manual-backup-title" style={{ fontSize: 12.5, fontWeight: 850, color: 'var(--text, #f8fafc)', ...ONE_LINE }}>
            🗂 Бэкап планировщика
          </span>
          {open && (
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: ACCENT,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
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
          const programIds = programs.map((program) => String(program.meta.id));
          const storage = localStore();
          const existing = new Set(storage ? storedPrograms(storage).map((program) => program.id) : []);
          const initialPick = initialBackupPick(preview);
          const activePick = pick ?? initialPick;
          const selectedIdSet = new Set(activePick.programs.filter((id) => programIds.includes(id)));
          const selectedPrograms = programs.filter((program) => selectedIdSet.has(String(program.meta.id)));
          const allProgramsSelected = selectedPrograms.length === programs.length;
          const anyProgramSelected = selectedPrograms.length > 0;
          const overwrites = selectedPrograms.filter((program) => existing.has(String(program.meta.id)));
          const removed = storage ? removedPrograms(preview, storage) : [];
          const checkpointsInFile = hasBackupCheckpoints(preview);
          const runtimeInFile = hasBackupRuntime(preview);
          const allHistoryKeys = backupHistoryKeys(preview);
          const historyKeysForSelection = !anyProgramSelected
            ? []
            : allProgramsSelected
              ? allHistoryKeys
              : allHistoryKeys.filter((key) => selectedIdSet.has(key.slice(MANUAL_BACKUP_HISTORY_PREFIX.length)));
          const checkpointsCount = !anyProgramSelected
            ? 0
            : allProgramsSelected
              ? countCheckpoints(preview)
              : countCheckpointsForIds(preview, selectedIdSet);
          const historyCount = historyKeysForSelection.length;
          const checkpointsAvailable =
            anyProgramSelected && checkpointsInFile && (allProgramsSelected || checkpointsCount > 0);
          const historyAvailable =
            anyProgramSelected &&
            (allProgramsSelected ? allHistoryKeys.length > 0 : historyKeysForSelection.length > 0);
          const runtimeAvailable = runtimeInFile;
          const checkpointsOn = checkpointsAvailable && activePick.checkpoints;
          const historyOn = historyAvailable && activePick.history;
          const runtimeOn = runtimeAvailable && activePick.runtime;
          const partialPrograms = !allProgramsSelected;
          const nothingSelected = !anyProgramSelected && !runtimeOn;

          const applyPick = (patch: Partial<BackupPick>) => setPick({ ...activePick, ...patch });
          const toggleProgram = (id: string) => {
            const next = selectedIdSet.has(id)
              ? activePick.programs.filter((item) => item !== id)
              : [...activePick.programs, id];
            applyPick({ programs: programIds.filter((item) => next.includes(item)) });
          };
          const toggleProgramsCategory = () => {
            applyPick({ programs: allProgramsSelected ? [] : programIds });
          };
          const toggleCategory = (category: 'checkpoints' | 'runtime' | 'history') => {
            if (busy) return;
            const available =
              category === 'checkpoints'
                ? checkpointsAvailable
                : category === 'history'
                  ? historyAvailable
                  : runtimeAvailable;
            if (!available) return;
            applyPick({ [category]: !activePick[category] });
          };
          const pickButtonStyle = (pressed: boolean, disabled = false): React.CSSProperties => ({
            ...BTN,
            flex: '1 1 auto',
            minHeight: 44,
            minWidth: 0,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: `1px solid ${pressed ? ACCENT_BORDER : 'rgba(255,255,255,0.14)'}`,
            background: pressed ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.03)',
            color: pressed ? '#fff' : DIM_STRONG,
            opacity: disabled ? 0.45 : 1,
            cursor: disabled ? 'not-allowed' : busy ? 'wait' : 'pointer',
            fontSize: 11,
            fontWeight: 800,
            lineHeight: 1.3,
            textAlign: 'left',
            whiteSpace: 'normal',
          });
          const unavailableNotes = [
            !checkpointsInFile ? 'в файле нет контрольных точек' : '',
            !runtimeInFile ? 'в файле нет плана недели' : '',
            allHistoryKeys.length === 0 ? 'в файле нет истории правок' : '',
          ].filter(Boolean);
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
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: `1px solid ${ACCENT_BORDER}`,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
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
              <span style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, marginTop: 2 }}>
                <span style={{ fontSize: 10, color: DIM_STRONG }}>Что восстановить:</span>
                <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
                  <button
                    type="button"
                    data-manual-backup-pick="1"
                    data-manual-backup-pick-category="programs"
                    aria-pressed={anyProgramSelected}
                    disabled={busy}
                    onClick={toggleProgramsCategory}
                    style={pickButtonStyle(anyProgramSelected)}
                  >
                    Программы ({programs.length})
                    {partialPrograms && anyProgramSelected ? ` · выбрано ${selectedPrograms.length}` : ''}
                  </button>
                  <button
                    type="button"
                    data-manual-backup-pick="1"
                    data-manual-backup-pick-category="checkpoints"
                    aria-pressed={checkpointsOn}
                    disabled={busy || !checkpointsAvailable}
                    onClick={() => toggleCategory('checkpoints')}
                    title={
                      !anyProgramSelected && checkpointsInFile
                        ? 'Восстанавливаются только вместе с программами'
                        : checkpointsAvailable
                          ? undefined
                          : checkpointsInFile
                            ? 'В файле нет точек для выбранных программ'
                            : 'В файле нет контрольных точек'
                    }
                    style={pickButtonStyle(checkpointsOn, !checkpointsAvailable)}
                  >
                    Точки сохранения ({checkpointsCount})
                  </button>
                  <button
                    type="button"
                    data-manual-backup-pick="1"
                    data-manual-backup-pick-category="runtime"
                    aria-pressed={runtimeOn}
                    disabled={busy || !runtimeAvailable}
                    onClick={() => toggleCategory('runtime')}
                    title={runtimeAvailable ? undefined : 'В файле нет плана недели и авто-перехода недель'}
                    style={pickButtonStyle(runtimeOn, !runtimeAvailable)}
                  >
                    Рантайм/план выполнения
                  </button>
                  <button
                    type="button"
                    data-manual-backup-pick="1"
                    data-manual-backup-pick-category="history"
                    aria-pressed={historyOn}
                    disabled={busy || !historyAvailable}
                    onClick={() => toggleCategory('history')}
                    title={
                      !anyProgramSelected && allHistoryKeys.length > 0
                        ? 'Восстанавливаются только вместе с программами'
                        : historyAvailable
                          ? undefined
                          : allHistoryKeys.length > 0
                            ? 'В файле нет истории правок для выбранных программ'
                            : 'В файле нет истории правок'
                    }
                    style={pickButtonStyle(historyOn, !historyAvailable)}
                  >
                    История правок ({historyCount})
                  </button>
                </span>
                {!anyProgramSelected && (checkpointsInFile || allHistoryKeys.length > 0) && (
                  <span data-manual-backup-pick-note="per-program" style={{ fontSize: 9.5, color: DIM }}>
                    Точки сохранения и история правок восстанавливаются только вместе с программами — при снятых
                    программах они не изменятся.
                  </span>
                )}
                {unavailableNotes.length > 0 && (
                  <span style={{ fontSize: 9.5, color: DIM }}>
                    {unavailableNotes.join(' · ')} — категории недоступны и не изменят текущие данные.
                  </span>
                )}
                <span
                  data-manual-backup-program-list="1"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    maxHeight: 240,
                    overflowY: 'auto',
                    minWidth: 0,
                  }}
                >
                  {programs.map((program) => {
                    const id = String(program.meta.id);
                    const pressed = selectedIdSet.has(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        data-manual-backup-preview-program="1"
                        data-manual-backup-pick-program={id}
                        aria-pressed={pressed}
                        disabled={busy}
                        onClick={() => toggleProgram(id)}
                        style={{
                          ...BTN,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          minHeight: 44,
                          minWidth: 0,
                          width: '100%',
                          padding: '6px 8px',
                          borderRadius: 8,
                          border: `1px solid ${pressed ? ACCENT_BORDER : 'rgba(255,255,255,0.12)'}`,
                          background: pressed ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.03)',
                          color: pressed ? '#fff' : DIM_STRONG,
                          textAlign: 'left',
                          cursor: busy ? 'wait' : 'pointer',
                        }}
                      >
                        <span aria-hidden style={{ fontSize: 11, color: pressed ? ACCENT : DIM, flexShrink: 0 }}>
                          {pressed ? '✓' : '○'}
                        </span>
                        <span style={{ flex: '1 1 auto', minWidth: 0, ...ONE_LINE }} title={program.meta.title}>
                          {program.meta.title}
                        </span>
                        {programDateLabel(program) && (
                          <span style={{ fontSize: 10, color: DIM, flexShrink: 0 }}>{programDateLabel(program)}</span>
                        )}
                        {pressed && existing.has(id) && (
                          <span
                            data-manual-backup-overwrite="1"
                            style={{ fontSize: 9.5, fontWeight: 800, color: '#fbbf24', flexShrink: 0 }}
                          >
                            перезапишется
                          </span>
                        )}
                      </button>
                    );
                  })}
                </span>
              </span>
              <span style={{ fontSize: 10, color: DIM_STRONG, overflowWrap: 'anywhere' }}>
                В файле: {describeBackupKeys(preview, Object.keys(preview.keys))}.
              </span>
              {overwrites.length > 0 && (
                <span data-manual-backup-overwrite-count="1" style={{ fontSize: 10, color: '#fbbf24' }}>
                  Перезапишется {ruCount(overwrites.length, RU_PROGRAMS)} — id уже есть в хранилище.
                </span>
              )}
              {/* Полное восстановление пишет `he_user_programs` целиком: программы,
                  которых нет в файле, исчезнут — предупреждаем ДО кнопки. */}
              {allProgramsSelected && removed.length > 0 && (
                <span data-manual-backup-remove-count="1" style={{ fontSize: 10, color: '#fca5a5' }}>
                  Удалится {ruCount(removed.length, RU_PROGRAMS)}, которых нет в файле:{' '}
                  {removed
                    .slice(0, 3)
                    .map((program) => program.title)
                    .join(', ')}
                  {removed.length > 3 ? ` …и ещё ${removed.length - 3}` : ''}.
                </span>
              )}
              {partialPrograms && (
                <span data-manual-backup-partial-note="1" style={{ fontSize: 10, color: '#93c5fd' }}>
                  {anyProgramSelected
                    ? `Будут восстановлены: ${[
                        `выбранные программы (${ruCount(selectedPrograms.length, RU_PROGRAMS)})`,
                        checkpointsOn ? 'точки сохранения выбранных программ' : '',
                        historyOn ? 'история правок выбранных программ' : '',
                        runtimeOn ? 'план недели и авто-переход недель' : '',
                      ]
                        .filter(Boolean)
                        .join(', ')} — остальные программы и данные в хранилище останутся без изменений.`
                    : runtimeOn
                      ? 'Программы не выбраны — программы, точки сохранения и история правок останутся без изменений. Будет восстановлен план недели и авто-переход недель.'
                      : 'Программы не выбраны — текущие программы останутся без изменений.'}
                </span>
              )}
              <span style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                <button
                  type="button"
                  data-manual-backup-restore="1"
                  disabled={busy || nothingSelected}
                  onClick={() => void handleRestore()}
                  style={{
                    ...BTN_PRIMARY,
                    flex: '1 1 auto',
                    minHeight: 44,
                    padding: '8px 12px',
                    fontSize: 12,
                    fontWeight: 800,
                    opacity: busy || nothingSelected ? 0.6 : 1,
                    cursor: busy ? 'wait' : nothingSelected ? 'not-allowed' : 'pointer',
                  }}
                >
                  {nothingSelected ? 'Выберите, что восстановить' : '⬆ Восстановить'}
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
          <span data-manual-backup-drop-hint="1" style={{ display: 'block', color: dragOver ? ACCENT : undefined }}>
            …или перетащите файл .json сюда (если файлов несколько — берётся первый).
          </span>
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
            borderRadius: 'var(--ath-radius-sm, 10px)',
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
