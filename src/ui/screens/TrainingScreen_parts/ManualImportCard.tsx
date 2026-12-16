/**
 * ManualImportCard.tsx — импорт программы из CSV/XLSX (round-trip с экспортом
 * ручного конструктора: шаг «Итог» → CSV / XLSX).
 *
 * Парсинг — `manual-import.ts`, сохранение — `trySaveUserProgram`, чтобы не
 * показывать «сохранено», когда запись не легла (invalid / нет места).
 *
 * После успешного парса статус показывает ОДНУ сводку (программ, недель,
 * сессий, подходов) и явный список потерь формата: туда попадает только то, что
 * действительно не переносится (направление, роли/тип блоков, суперсеты, заметка
 * подхода и доп. параметры техник, поля вне таблицы и meta). Холд, тип сета,
 * мульти-техники, заметки недели/сессии, dayOfWeek и deloadApplied переносятся и
 * потерями не считаются. Числа берутся только из распарсенной программы — чего
 * парсер не сообщает (сколько в файле было суперсетов), помечается как «нет
 * данных», а не выдумывается.
 *
 * Статус можно поднять в родителя (`status` + `onStatusChange`): карточка
 * размонтируется при переходе пустой ветки в список программ, и без этого
 * отчёт импорта терялся бы. Без новых пропов работает как раньше (внутренний
 * state).
 */
import React, { useRef, useState } from 'react';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { trySaveUserProgram } from '../../../engines/user-program/program-store';
import { ruCount, RU_APPROACHES, RU_BLOCKS, RU_PROGRAMS, RU_SESSIONS, RU_WEEKS } from '../../../engines/ru-plural';
import { parseProgramCsv, parseProgramXlsx } from './manual-import';
import { cleanupEvictedPrograms } from './eviction-cleanup';
import { ACCENT, ACCENT_BORDER, BTN_PRIMARY, CARD, DIM, HINT_SM, ONE_LINE } from './ManualUI';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Сводка успешного импорта: только то, что пришло из `parseProgramCsv`/`parseProgramXlsx`. */
interface ImportSummary {
  title: string;
  programs: number;
  weeks: number;
  sessions: number;
  sets: number;
}

/** Потеря формата CSV/XLSX: что не переносится и почему это видно пользователю. */
interface ImportLoss {
  key:
    | 'supersets'
    | 'block-type'
    | 'roles'
    | 'direction'
    | 'error-rows'
    | 'set-extras'
    | 'block-extras'
    | 'schedule-notes'
    | 'evicted';
  text: string;
}

export type ManualImportStatus =
  { tone: 'ok'; summary: ImportSummary; losses: ImportLoss[] } | { tone: 'error'; text: string };

interface ManualImportCardProps {
  onImported: (program: UserProgram) => void;
  /** Controlled-статус (поднят в ProgramManagerPanel): переживает размонтирование карточки. */
  status?: ManualImportStatus | null;
  onStatusChange?: (status: ManualImportStatus | null) => void;
}

export const ManualImportCard: React.FC<ManualImportCardProps> = ({
  onImported,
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

  const handleFile = async (file: File) => {
    setBusy(true);
    setStatus(null);
    try {
      if (file.size > MAX_FILE_BYTES) {
        setStatus({ tone: 'error', text: '⚠ Файл больше 5 МБ — это не похоже на экспорт программы.' });
        return;
      }
      const name = file.name.toLowerCase();
      const title = file.name.replace(/\.(csv|xlsx)$/i, '').trim() || undefined;
      const looksXlsx = name.endsWith('.xlsx') || file.type.includes('spreadsheet');
      const parsed = looksXlsx
        ? parseProgramXlsx(await file.arrayBuffer(), { title })
        : parseProgramCsv(await file.text(), { title });
      if (!parsed.ok) {
        setStatus({ tone: 'error', text: parsed.error });
        return;
      }

      const saved = trySaveUserProgram(parsed.program, 'Импорт CSV/XLSX');
      if (!saved.ok) {
        setStatus({
          tone: 'error',
          text:
            saved.reason === 'invalid'
              ? '⚠ Не сохранено: программа не прошла проверку формата.'
              : '⚠ Не сохранено: нет места в хранилище — освободите данные и повторите.',
        });
        return;
      }
      // Лимит 30 мог вытеснить старую программу: чистим её историю/точки,
      // чтобы сироты не занимали квоту, и честно сообщаем об этом.
      const evictedIds = saved.evictedIds ?? [];
      if (evictedIds.length) cleanupEvictedPrograms(evictedIds);

      const weeks = parsed.program.bb?.weeks ?? [];
      const sessions = weeks.reduce((sum, week) => sum + week.sessions.length, 0);
      const blocks = weeks.reduce((sum, week) => sum + week.sessions.reduce((s, ses) => s + ses.blocks.length, 0), 0);
      const sets = weeks.reduce(
        (sum, week) =>
          sum + week.sessions.reduce((s, ses) => s + ses.blocks.reduce((b, blk) => b + blk.sets.length, 0), 0),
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
            'Отдельная техника блока (cue), обоснование, характер и правило прогрессии ' +
            'в CSV/XLSX не передаются (сколько было в программе: нет данных).',
        },
        {
          key: 'schedule-notes',
          text:
            'Фокус дня, флаги сессии/недели (phaseOverride, character, taperApplied) и метаданные программы ' +
            '(цель, уровень, автор, заметки тренера, расписание/schedule, микроцикл) в CSV/XLSX не переносятся — ' +
            'импорт собирает ББ-программу с дефолтами (нет данных).',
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
      const errorRows = 0; // успешный парс ошибок строк не содержит: они отменяют импорт
      if (errorRows > 0) {
        losses.push({ key: 'error-rows', text: `Строки с ошибками: ${errorRows}` });
      }
      if (evictedIds.length > 0) {
        losses.push({
          key: 'evicted',
          text: `Вытеснено старых программ из-за лимита 30: ${evictedIds.length} — их история правок и контрольные точки очищены.`,
        });
      }
      setStatus({
        tone: 'ok',
        summary: {
          title: parsed.program.meta.title,
          programs: 1,
          weeks: weeks.length,
          sessions,
          sets,
        },
        losses,
      });
      onImported(parsed.program);
    } catch (err) {
      setStatus({
        tone: 'error',
        text: `⚠ Не удалось прочитать файл: ${err instanceof Error && err.message ? err.message : 'неизвестная ошибка'}`,
      });
    } finally {
      setBusy(false);
    }
  };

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
      aria-labelledby="manual-import-title"
      data-manual-import={open ? 'open' : 'collapsed'}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-manual-import-toggle="1"
          aria-expanded={open}
          aria-label="Импорт CSV или XLSX — подробности"
          onClick={() => setOpen((v) => !v)}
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
            color: '#fff',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <span id="manual-import-title" style={{ fontSize: 12.5, fontWeight: 850, color: '#fff', ...ONE_LINE }}>
            📥 Импорт CSV / XLSX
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
          if (file) void handleFile(file);
        }}
      />

      {open && (
        <div style={{ ...HINT_SM, flex: '1 1 100%' }}>
          Экспортируйте программу на шаге «Итог» (CSV или XLSX) и загрузите файл сюда. Формат: одна строка = один подход
          (Неделя, День, Упражнение, Сеты, Повт, RIR, кг, %1RM). Строки с ошибками покажут номер и колонку.
        </div>
      )}

      {status && (
        <div
          role={status.tone === 'error' ? 'alert' : 'status'}
          data-import-status={status.tone}
          style={{
            fontSize: 11,
            lineHeight: 1.5,
            color: status.tone === 'error' ? '#fca5a5' : ACCENT,
            background: status.tone === 'error' ? 'rgba(239,68,68,0.08)' : 'rgba(0,230,138,0.08)',
            border: `1px solid ${status.tone === 'error' ? 'rgba(239,68,68,0.25)' : 'rgba(0,230,138,0.25)'}`,
            borderRadius: 10,
            padding: '8px 10px',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            maxWidth: '100%',
          }}
        >
          {status.tone === 'error' ? (
            status.text
          ) : (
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
