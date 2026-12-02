/**
 * ManualImportCard.tsx — импорт программы из CSV/XLSX (round-trip с экспортом
 * ручного конструктора: шаг «Итог» → CSV / XLSX).
 *
 * Парсинг — `manual-import.ts`, сохранение — `trySaveUserProgram`, чтобы не
 * показывать «сохранено», когда запись не легла (invalid / нет места).
 */
import React, { useRef, useState } from 'react';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { trySaveUserProgram } from '../../../engines/user-program/program-store';
import { ruCount, RU_SETS, RU_WEEKS } from '../../../engines/ru-plural';
import { parseProgramCsv, parseProgramXlsx } from './manual-import';
import { ACCENT, ACCENT_BORDER, BTN_PRIMARY, CARD, DIM, HINT_SM } from './ManualUI';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

type Status = { tone: 'ok' | 'error'; text: string };

export const ManualImportCard: React.FC<{ onImported: (program: UserProgram) => void }> = ({ onImported }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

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

      const weeks = parsed.program.bb?.weeks ?? [];
      const sets = weeks.reduce(
        (sum, week) =>
          sum + week.sessions.reduce((s, ses) => s + ses.blocks.reduce((b, blk) => b + blk.sets.length, 0), 0),
        0,
      );
      setStatus({
        tone: 'ok',
        text:
          `✅ «${parsed.program.meta.title}» · ${ruCount(weeks.length, RU_WEEKS)} × ${parsed.program.meta.daysPerWeek} дн/нед · ` +
          ruCount(sets, RU_SETS),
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
      style={{ ...CARD, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
      aria-labelledby="manual-import-title"
      data-manual-import="1"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span id="manual-import-title" style={{ fontSize: 13, fontWeight: 850, color: '#fff' }}>
          📥 Импорт CSV / XLSX
        </span>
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
          }}
        >
          round-trip с экспортом
        </span>
      </div>
      <div style={HINT_SM}>
        Экспортируйте программу на шаге «Итог» (CSV или XLSX) и загрузите файл сюда. Формат: одна строка = один подход
        (Неделя, День, Упражнение, Сеты, Повт, RIR, кг, %1RM). Строки с ошибками покажут номер и колонку.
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

      <button
        type="button"
        disabled={busy}
        aria-label="Выбрать файл программы CSV или XLSX"
        onClick={() => inputRef.current?.click()}
        style={{
          ...BTN_PRIMARY,
          minHeight: 44,
          padding: '10px 14px',
          fontSize: 12,
          fontWeight: 800,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: busy ? 0.6 : 1,
          cursor: busy ? 'wait' : 'pointer',
        }}
      >
        {busy ? '⏳ Читаем файл…' : '📂 Выбрать CSV или XLSX'}
      </button>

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
          }}
        >
          {status.text}
        </div>
      )}
      <div style={{ fontSize: 10, color: DIM, lineHeight: 1.5 }}>
        Программа сохранится в «Мои программы». Суперсеты и тип блока в CSV/XLSX не передаются — после импорта их можно
        проставить в редакторе.
      </div>
    </section>
  );
};
