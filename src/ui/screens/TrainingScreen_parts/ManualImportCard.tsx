/**
 * ManualImportCard.tsx — импорт программы из CSV/XLSX (round-trip с экспортом
 * ручного конструктора: шаг «Итог» → CSV / XLSX).
 *
 * Парсинг — `manual-import.ts`, но файл не сохраняется сразу: сначала превью
 * (`buildImportReport`), запись — только по кнопке «📥 Импортировать» через
 * `trySaveUserProgram`, чтобы не показывать «сохранено», когда запись не легла
 * (invalid / нет места). «Отмена» закрывает превью и ничего не пишет.
 * Файл можно выбрать кнопкой (основной клавиатурный путь) или перетащить в
 * раскрытую карточку (drag-and-drop — только дополнение; при нескольких файлах
 * берётся первый). Если после успешной записи `buildImportReport`/`onImported`
 * бросают исключение, статус честно говорит «программа сохранена», импорт не
 * залипает, а `importedId` остаётся для «↩ Отменить импорт».
 *
 * После успешного импорта статус показывает ОДНУ сводку (программ, недель,
 * сессий, подходов) и явный список потерь формата: туда попадает только то, что
 * действительно не переносится (направление, роли/тип блоков, суперсеты, заметка
 * подхода и доп. параметры техник, поля вне таблицы и meta). Холд, тип сета,
 * мульти-техники, заметки недели/сессии, dayOfWeek, deloadApplied, taperApplied, фокус дня и
 * техника блока (cue) переносятся и потерями не считаются. Числа берутся только из распарсенной программы — чего
 * парсер не сообщает (сколько в файле было суперсетов), помечается как «нет
 * данных», а не выдумывается. Ещё в ok-статусе есть «↩ Отменить импорт»:
 * удаляет ТОЛЬКО созданную этим импортом программу (`deleteUserProgramChecked` +
 * `cleanupEvictedPrograms`), не трогая существующие; вытесненные лимитом 30
 * старые программы не восстанавливаются — это сказано честно.
 *
 * Статус можно поднять в родителя (`status` + `onStatusChange`): карточка
 * размонтируется при переходе пустой ветки в список программ, и без этого
 * отчёт импорта терялся бы. Без новых пропов работает как раньше (внутренний
 * state).
 */
import React, { useRef, useState } from 'react';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { deleteUserProgramChecked, trySaveUserProgram } from '../../../engines/user-program/program-store';
import { ruCount, RU_APPROACHES, RU_BLOCKS, RU_PROGRAMS, RU_SESSIONS, RU_WEEKS } from '../../../engines/ru-plural';
import { parseProgramCsv, parseProgramXlsx } from './manual-import';
import { cleanupEvictedPrograms } from './eviction-cleanup';
import { ACCENT, ACCENT_BORDER, BTN, BTN_PRIMARY, CARD, DIM, DIM_STRONG, HINT_SM, ONE_LINE } from './ManualUI';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Перетаскивают ли файлы (а не текст/ссылку): только тогда перехватываем drag. */
function hasDraggedFiles(event: React.DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? []);
  return types.includes('Files') || (event.dataTransfer?.files?.length ?? 0) > 0;
}

/** Сводка импорта: только то, что пришло из `parseProgramCsv`/`parseProgramXlsx`. */
interface ImportSummary {
  title: string;
  programs: number;
  weeks: number;
  sessions: number;
  blocks: number;
  sets: number;
}

/** Потеря формата CSV/XLSX: что не переносится и почему это видно пользователю. */
interface ImportLoss {
  key:
    'supersets' | 'block-type' | 'roles' | 'direction' | 'set-extras' | 'block-extras' | 'schedule-notes' | 'evicted';
  text: string;
}

export type ManualImportStatus =
  | {
      tone: 'ok';
      summary: ImportSummary;
      losses: ImportLoss[];
      /** id созданной импортом программы — для «↩ Отменить импорт». */
      importedId?: string;
      /** Сколько старых программ вытеснил лимит 30 при сохранении. */
      evictedCount?: number;
    }
  | {
      tone: 'error';
      text: string;
      /** Остаётся после неудачного undo: созданная программа ещё в хранилище — можно повторить. */
      importedId?: string;
      evictedCount?: number;
    }
  | { tone: 'info'; text: string };

/**
 * Чистый расчёт сводки и потерь формата по распарсенной программе.
 * `evicted` сюда не входит: вытеснение лимита 30 известно только после
 * фактической записи `trySaveUserProgram`.
 */
export function buildImportReport(program: UserProgram): { summary: ImportSummary; losses: ImportLoss[] } {
  const weeks = program.bb?.weeks ?? [];
  const sessions = weeks.reduce((sum, week) => sum + week.sessions.length, 0);
  const blocks = weeks.reduce((sum, week) => sum + week.sessions.reduce((s, ses) => s + ses.blocks.length, 0), 0);
  const sets = weeks.reduce(
    (sum, week) => sum + week.sessions.reduce((s, ses) => s + ses.blocks.reduce((b, blk) => b + blk.sets.length, 0), 0),
    0,
  );
  // Потери формата показываются одним списком; чисел не выдумываем: парсер
  // не сообщает, сколько в файле было суперсетов, — это «нет данных».
  // Направление в файле не выводится (`manual-import.ts`: meta.direction и
  // body.direction всегда 'bb'), тип/роль блока — всегда accessory.
  const losses: ImportLoss[] = [
    {
      key: 'supersets',
      text: 'Суперсеты не переносятся — связь блоков в CSV/XLSX не читается (сколько их было в файле: нет данных).',
    },
    {
      key: 'direction',
      text:
        'Направление программы не переносится: любая программа из CSV/XLSX сохраняется как ББ-программа — ' +
        'ПЛ, армрестлинг, единоборства и гибрид не читаются (исходное направление в файле: нет данных).',
    },
    {
      key: 'set-extras',
      text:
        'Заметка подхода и доп. параметры техник (вес/повторы дропа, мини-сеты, пауза) в CSV/XLSX не ' +
        'передаются — колонок для них нет (сколько было в программе: нет данных).',
    },
    {
      key: 'block-extras',
      text:
        'Обоснование, характер и правило прогрессии блока ' +
        'в CSV/XLSX не передаются (сколько было в программе: нет данных).',
    },
    {
      key: 'schedule-notes',
      text:
        'Метаданные программы (цель, уровень, автор, заметки тренера, расписание/schedule, микроцикл) ' +
        'в CSV/XLSX не переносятся — импорт собирает ББ-программу с дефолтами (нет данных).',
    },
  ];
  if (blocks > 0) {
    losses.push({
      key: 'block-type',
      text: `Тип блока не переносится: ${ruCount(blocks, RU_BLOCKS)} → «аксессуар».`,
    });
    losses.push({
      key: 'roles',
      text:
        `Роль блока не переносится: основной/аксессуар в CSV/XLSX не читается — ` +
        `все ${ruCount(blocks, RU_BLOCKS)} → «аксессуар» (сколько было основными в файле: нет данных).`,
    });
  }
  return {
    summary: {
      title: program.meta.title,
      programs: 1,
      weeks: weeks.length,
      sessions,
      blocks,
      sets,
    },
    losses,
  };
}

interface ManualImportCardProps {
  onImported: (program: UserProgram) => void;
  /** Отмена уже созданной импортом программы (кнопка «↩ Отменить импорт»). */
  onImportUndone?: (id: string) => void;
  /** Controlled-статус (поднят в ProgramManagerPanel): переживает размонтирование карточки. */
  status?: ManualImportStatus | null;
  onStatusChange?: (status: ManualImportStatus | null) => void;
}

export const ManualImportCard: React.FC<ManualImportCardProps> = ({
  onImported,
  onImportUndone,
  status: statusProp,
  onStatusChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [innerStatus, setInnerStatus] = useState<ManualImportStatus | null>(null);
  const controlled = statusProp !== undefined || onStatusChange !== undefined;
  const status = controlled ? (statusProp ?? null) : innerStatus;
  const setStatus = (next: ManualImportStatus | null) => {
    if (!controlled) setInnerStatus(next);
    onStatusChange?.(next);
  };
  // Свёрнута по умолчанию: карточка нужна раз в жизни, а на первом экране держала
  // ~120px описания формата. Кнопка «📂» остаётся доступной и в свёрнутой строке.
  const [open, setOpen] = useState(false);
  // Файл разобран, но ещё НЕ записан: предпросмотр до подтверждения.
  const [pending, setPending] = useState<UserProgram | null>(null);
  const pendingReport = pending ? buildImportReport(pending) : null;
  // Drag-and-drop — только дополнение к кнопке выбора файла (клавиатурный путь
  // остаётся кнопкой); подсветка активна только в раскрытой карточке.
  const [dragOver, setDragOver] = useState(false);
  // Защита от повторного подтверждения до перерисовки (два клика в одном тике).
  const importingRef = useRef(false);
  // Уже сохранённый pending: после успеха (даже если onImported/buildImportReport
  // бросили) повторный confirm того же файла не создаёт дубль.
  const savedProgramRef = useRef<UserProgram | null>(null);
  // Порядковый номер выбора файла: асинхронный разбор предыдущего файла не
  // должен перетирать статус/превью более нового выбора («последний побеждает»).
  const pickSeqRef = useRef(0);

  const resetInput = () => {
    if (inputRef.current) inputRef.current.value = '';
  };

  /**
   * Общий путь для `<input type="file">` и drop: сброс input (повторный выбор
   * того же файла работает), лимит 5 МБ, разбор CSV/XLSX, превью без записи.
   * Гонка async-разбора: последний выбор побеждает (seq guard), поздний
   * результат/ошибка старого запроса отбрасываются и не снимают `busy`.
   */
  const handlePickedFile = async (file: File) => {
    const seq = ++pickSeqRef.current;
    resetInput();
    importingRef.current = false;
    savedProgramRef.current = null;
    setDragOver(false);
    setBusy(true);
    setStatus(null);
    setPending(null);
    try {
      if (file.size > MAX_FILE_BYTES) {
        if (seq !== pickSeqRef.current) return;
        setStatus({ tone: 'error', text: '⚠ Файл больше 5 МБ — это не похоже на экспорт программы.' });
        return;
      }
      const name = file.name.toLowerCase();
      const title = file.name.replace(/\.(csv|xlsx)$/i, '').trim() || undefined;
      const looksXlsx = name.endsWith('.xlsx') || file.type.includes('spreadsheet');
      let parsed: ReturnType<typeof parseProgramCsv>;
      if (looksXlsx) {
        const data = await file.arrayBuffer();
        if (seq !== pickSeqRef.current) return;
        parsed = parseProgramXlsx(data, { title });
      } else {
        const text = await file.text();
        if (seq !== pickSeqRef.current) return;
        parsed = parseProgramCsv(text, { title });
      }
      if (seq !== pickSeqRef.current) return;
      if (!parsed.ok) {
        setStatus({ tone: 'error', text: parsed.error });
        return;
      }
      // Файл только разобран: показываем предпросмотр (что будет создано и что
      // потеряется), запись — только по кнопке «📥 Импортировать».
      setPending(parsed.program);
    } catch (err) {
      // Ошибка устаревшего запроса не должна перетирать статус нового файла.
      if (seq !== pickSeqRef.current) return;
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось прочитать файл: ${err instanceof Error && err.message ? err.message : 'неизвестная ошибка'}`,
      });
    } finally {
      // Снимаем busy только актуальным запросом: старый не «отпускает» спиннер
      // посреди разбора нового файла.
      if (seq === pickSeqRef.current) setBusy(false);
    }
  };

  const confirmImport = () => {
    const program = pending;
    if (!program || busy || importingRef.current || savedProgramRef.current === program) return;
    importingRef.current = true;
    setBusy(true);
    try {
      let saved: ReturnType<typeof trySaveUserProgram>;
      try {
        saved = trySaveUserProgram(program, 'Импорт CSV/XLSX');
      } catch (err) {
        // Превью и pending не теряем: запись не легла, повторить можно.
        setStatus({
          tone: 'error',
          text: `⚠ Не сохранено: не удалось записать программу${
            err instanceof Error && err.message ? ` (${err.message})` : ''
          } — повторите попытку.`,
        });
        return;
      }
      if (!saved.ok) {
        // Превью и pending не сбрасываем: пользователь может повторить попытку.
        setStatus({
          tone: 'error',
          text:
            saved.reason === 'invalid'
              ? '⚠ Не сохранено: программа не прошла проверку формата.'
              : '⚠ Не сохранено: нет места в хранилище — освободите данные и повторите.',
        });
        return;
      }
      // Программа уже в хранилище: превью закрываем и помечаем pending
      // сохранённым, чтобы исключение в пост-обработке не дало сохранить дубль.
      savedProgramRef.current = program;
      setPending(null);
      resetInput();
      const importedId = program.meta.id;
      const evictedIds = saved.evictedIds ?? [];
      try {
        // Лимит 30 мог вытеснить старую программу: чистим её историю/точки,
        // чтобы сироты не занимали квоту, и честно сообщаем об этом.
        if (evictedIds.length) cleanupEvictedPrograms(evictedIds);
        const report = buildImportReport(program);
        const losses = [...report.losses];
        if (evictedIds.length > 0) {
          losses.push({
            key: 'evicted',
            text: `Вытеснено старых программ из-за лимита 30: ${evictedIds.length} — их история правок и контрольные точки очищены.`,
          });
        }
        setStatus({
          tone: 'ok',
          summary: report.summary,
          losses,
          importedId,
          evictedCount: evictedIds.length,
        });
        onImported(program);
      } catch (err) {
        // Запись уже прошла: не притворяемся, что импорт не состоялся, и не
        // оставляем UI в подвешенном состоянии — честная ошибка + importedId
        // для кнопки «↩ Отменить импорт».
        const reason = err instanceof Error && err.message ? err.message : 'неизвестная ошибка';
        setStatus({
          tone: 'error',
          text:
            `⚠ Программа сохранена, но не удалось обновить список/отчёт: ${reason}. ` +
            'Она уже в «Мои программы» — не импортируйте файл повторно; при необходимости отмените импорт ниже.',
          importedId,
          evictedCount: evictedIds.length,
        });
      }
    } finally {
      // Импорт не залипает после исключения: importingRef всегда снимается,
      // а от синхронного дубля того же pending защищает savedProgramRef.
      importingRef.current = false;
      setBusy(false);
    }
  };

  const cancelImport = () => {
    if (busy) return;
    importingRef.current = false;
    savedProgramRef.current = null;
    setDragOver(false);
    setPending(null);
    resetInput();
    setStatus({ tone: 'info', text: 'Импорт отменён — программа не создана.' });
  };

  const handleDragEnter = (event: React.DragEvent<HTMLElement>) => {
    if (!open || !hasDraggedFiles(event)) return;
    event.preventDefault();
    if (!busy) setDragOver(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (!open || !hasDraggedFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    if (!busy) setDragOver(true);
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
    if (file) void handlePickedFile(file);
  };

  const undoImport = () => {
    const undoState = status && status.tone !== 'info' ? status : null;
    if (busy || !undoState?.importedId) return;
    const id = undoState.importedId;
    const evictedCount = undoState.evictedCount ?? 0;
    setBusy(true);
    try {
      // Удаляем только созданную этим импортом программу (id новый из парсера).
      const removed = deleteUserProgramChecked(id);
      if (!removed.ok) {
        setStatus({
          tone: 'error',
          text: '⚠ Не удалось удалить созданную программу — проверьте хранилище и попробуйте ещё раз.',
          importedId: id,
          evictedCount,
        });
        return;
      }
      // Снимаем историю правок/чекпоинты/рантайм созданной программы.
      cleanupEvictedPrograms([id]);
      onImportUndone?.(id);
      const evictedNote =
        evictedCount > 0 ? ` Вытесненные из-за лимита 30 программы не восстанавливаются (${evictedCount}).` : '';
      setStatus({ tone: 'info', text: `↩ Импорт отменён: созданная программа удалена.${evictedNote}` });
    } catch {
      setStatus({
        tone: 'error',
        text: '⚠ Не удалось удалить созданную программу — проверьте хранилище и попробуйте ещё раз.',
        importedId: id,
        evictedCount,
      });
    } finally {
      setBusy(false);
    }
  };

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
      aria-labelledby="manual-import-title"
      data-manual-import={open ? 'open' : 'collapsed'}
      data-manual-import-drop={open && dragOver ? 'over' : 'idle'}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-manual-import-toggle="1"
          aria-expanded={open}
          aria-label="Импорт CSV или XLSX — подробности"
          onClick={() => {
            setDragOver(false);
            setOpen((v) => !v);
          }}
          title="Формат: одна строка = один подход (Неделя, День, Упражнение, Сеты, Повт, RIR, кг, %1RM)"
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
          <span id="manual-import-title" style={{ fontSize: 12.5, fontWeight: 850, color: 'var(--text, #f8fafc)', ...ONE_LINE }}>
            📥 Импорт CSV / XLSX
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
              round-trip с экспортом
            </span>
          )}
          <span aria-hidden style={{ marginLeft: 'auto', fontSize: 10, color: DIM, flexShrink: 0 }}>
            {open ? '▴' : '▾'}
          </span>
        </button>
        <button
          type="button"
          disabled={busy}
          aria-label="Выбрать файл программы CSV или XLSX"
          onClick={() => inputRef.current?.click()}
          style={{
            ...BTN_PRIMARY,
            minHeight: 44,
            flex: open ? '1 1 100%' : '0 0 44px',
            width: open ? 'auto' : 44,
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
          {busy ? '⏳ Читаем…' : open ? '📂 Выбрать CSV или XLSX' : '📂'}
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        style={{ display: 'none' }}
        data-manual-import-input="1"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handlePickedFile(file);
        }}
      />

      {open && (
        <div style={{ ...HINT_SM, flex: '1 1 100%' }}>
          Экспортируйте программу на шаге «Итог» (CSV или XLSX) и загрузите файл сюда. Формат: одна строка = один подход
          (Неделя, День, Упражнение, Сеты, Повт, RIR, кг, %1RM). Строки с ошибками покажут номер и колонку.
          <span data-manual-import-drop-hint="1" style={{ display: 'block', color: dragOver ? ACCENT : undefined }}>
            …или перетащите файл CSV/XLSX сюда (если файлов несколько — берётся первый).
          </span>
        </div>
      )}

      {pending && pendingReport && (
        <div
          data-manual-import-preview="open"
          role="group"
          aria-label="Предпросмотр импорта"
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
          <span style={{ fontWeight: 800, color: ACCENT, overflowWrap: 'anywhere' }}>
            📥 Импорт: «{pendingReport.summary.title}»
          </span>
          <span style={{ fontSize: 10, color: DIM_STRONG }}>Направление: ББ (направление из файла не читается)</span>
          <span data-import-preview-summary="1" style={{ color: 'var(--text, #f8fafc)', overflowWrap: 'anywhere' }}>
            {ruCount(pendingReport.summary.programs, RU_PROGRAMS)} · {ruCount(pendingReport.summary.weeks, RU_WEEKS)} ·{' '}
            {ruCount(pendingReport.summary.sessions, RU_SESSIONS)} · {ruCount(pendingReport.summary.blocks, RU_BLOCKS)}{' '}
            · {ruCount(pendingReport.summary.sets, RU_APPROACHES)}
          </span>
          {pendingReport.losses.length > 0 && (
            <span data-import-losses="1" style={{ display: 'flex', flexDirection: 'column', gap: 2, color: '#fbbf24' }}>
              {pendingReport.losses.map((loss) => (
                <span key={loss.key} data-import-loss={loss.key}>
                  {'⚠ '}
                  {loss.text}
                </span>
              ))}
            </span>
          )}
          <span style={{ display: 'flex', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-manual-import-confirm="1"
              disabled={busy}
              aria-label="Импортировать программу"
              onClick={confirmImport}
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
              📥 Импортировать
            </button>
            <button
              type="button"
              data-manual-import-cancel="1"
              disabled={busy}
              aria-label="Отменить импорт"
              onClick={cancelImport}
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
      )}

      {status && (
        <div
          role={status.tone === 'error' ? 'alert' : 'status'}
          data-import-status={status.tone}
          style={{
            fontSize: 11,
            lineHeight: 1.5,
            color: status.tone === 'error' ? '#fca5a5' : status.tone === 'info' ? '#cbd5e1' : ACCENT,
            background:
              status.tone === 'error'
                ? 'rgba(239,68,68,0.08)'
                : status.tone === 'info'
                  ? 'rgba(255,255,255,0.04)'
                  : 'rgba(0,230,138,0.08)',
            border: `1px solid ${
              status.tone === 'error'
                ? 'rgba(239,68,68,0.25)'
                : status.tone === 'info'
                  ? 'rgba(255,255,255,0.10)'
                  : 'rgba(0,230,138,0.25)'
            }`,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            padding: '8px 10px',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            maxWidth: '100%',
          }}
        >
          {status.tone === 'ok' ? (
            <span data-import-summary style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>{`✅ «${status.summary.title}»`}</span>
              <span>
                {ruCount(status.summary.programs, RU_PROGRAMS)} · {ruCount(status.summary.weeks, RU_WEEKS)} ·{' '}
                {ruCount(status.summary.sessions, RU_SESSIONS)} · {ruCount(status.summary.sets, RU_APPROACHES)}
              </span>
              {status.losses.length > 0 && (
                <span
                  data-import-losses="1"
                  style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4, color: '#fbbf24' }}
                >
                  {status.losses.map((loss) => (
                    <span key={loss.key} data-import-loss={loss.key}>
                      {'⚠ '}
                      {loss.text}
                    </span>
                  ))}
                </span>
              )}
            </span>
          ) : (
            <span style={{ display: 'block' }}>{status.text}</span>
          )}
          {(status.tone === 'ok' || status.tone === 'error') && status.importedId && (
            <button
              type="button"
              data-import-undo="1"
              disabled={busy}
              aria-label="Отменить импорт: удалить созданную программу"
              onClick={undoImport}
              style={{
                ...BTN,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 44,
                marginTop: 6,
                padding: '8px 12px',
                fontSize: 12,
                fontWeight: 800,
                opacity: busy ? 0.6 : 1,
                cursor: busy ? 'wait' : 'pointer',
                whiteSpace: 'pre-wrap',
                textAlign: 'left',
              }}
            >
              ↩ Отменить импорт
            </button>
          )}
        </div>
      )}

      {open && (
        <div style={{ fontSize: 10, color: DIM, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
          Программа сохранится в «Мои программы». Направление (импортируется как ББ-программа), роли и тип блоков
          («аксессуар»), суперсеты и часть полей вне таблицы в CSV/XLSX не передаются — после импорта проверьте
          программу в редакторе.
        </div>
      )}
    </section>
  );
};
