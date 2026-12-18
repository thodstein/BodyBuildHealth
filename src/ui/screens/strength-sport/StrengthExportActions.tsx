/**
 * StrengthExportActions.tsx — единый набор общих действий экспорта плана ТА/стронга.
 *
 * Используется и шагом «Экспорт» конструктора (StrengthSportConstructor), и
 * StrengthSportPlanView, чтобы отчёт/печать/дайджест/Telegram/CSV/XLSX/ICS не
 * дублировали обработчики. Вся выдача идёт через core/apk-share (native —
 * Documents+Share) и clipboard.ts; прямых window.open / a.download нет.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { buildStrengthSportReport } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import {
  buildStrengthPrintHtml,
  buildStrengthTelegramUrl,
  shareStrengthDigest,
  buildStrengthDigestWithHash,
  downloadStrengthIcs,
  downloadStrengthCsv,
  downloadStrengthXlsx,
} from '../../../engines/strength-sport/strength-sport-export';
import { copyOrShareText, printHtmlApk, shareOutcomeLabel } from '../../../core/apk-share';
import { copyText } from './clipboard';
import { BTN, BTN_SMALL, Divider, GroupHeading } from './StrengthUI';

export type StrengthExportActionsProps = {
  plan: StrengthSportPlan;
  /** Текущее сообщение родителя (для a11y-озвучки; визуальный тост показывает родитель). */
  msg?: string;
  setMsg?: (m: string) => void;
  /** Таймер очистки сообщения родителя; если не задан — компонент чистит сам. */
  clearMsgLater?: (ms: number) => void;
  /** Дата старта для .ics; по умолчанию — plan.inputSnapshot.startDate. */
  startDate?: string;
  /** Демо-веса не подтверждены: печать заблокирована до ChipToggle. */
  demoBlocked?: boolean;
  onDemoBlocked?: () => void;
  compact?: boolean;
};

export const StrengthExportActions: React.FC<StrengthExportActionsProps> = ({
  plan,
  msg,
  setMsg,
  clearMsgLater,
  startDate,
  demoBlocked,
  onDemoBlocked,
  compact,
}) => {
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [localMsg, setLocalMsg] = React.useState('');
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    },
    [],
  );
  const notify = (m: string, ms = 2000) => {
    if (setMsg) setMsg(m);
    else setLocalMsg(m);
    if (clearMsgLater) {
      clearMsgLater(ms);
      return;
    }
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => {
      if (setMsg) setMsg('');
      else setLocalMsg('');
    }, ms);
  };

  const btnStyle: React.CSSProperties = { ...(compact ? BTN_SMALL : BTN), minWidth: 0 };
  // Telegram-кнопка в 2-колоночной сетке: длинная подпись «Поделиться в Telegram»
  // вылезала на ~390px, поэтому текст компактный, переносимый, без nowrap.
  const telegramStyle: React.CSSProperties = { ...btnStyle, whiteSpace: 'normal', lineHeight: 1.2 };
  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${compact ? 120 : 140}px,1fr))`,
    gap: compact ? 8 : 10,
  };
  const xlsxStyle: React.CSSProperties = {
    ...btnStyle,
    background: 'rgba(48,209,88,0.12)',
    color: '#30d158',
    border: '0.5px solid rgba(48,209,88,0.20)',
  };
  const printStyle: React.CSSProperties = {
    ...btnStyle,
    opacity: demoBlocked ? 0.45 : 1,
    cursor: demoBlocked ? 'not-allowed' : 'pointer',
  };

  const handleCopyReport = async () => {
    const txt = buildStrengthSportReport(plan);
    const ok = await copyText(txt);
    notify(ok ? 'Скопировано' : '⚠ Не удалось скопировать', 2200);
  };

  const handlePrint = async () => {
    if (demoBlocked) {
      if (onDemoBlocked) onDemoBlocked();
      else notify('⚠ Подтвердите демо-веса — план на placeholder-базе', 2400);
      return;
    }
    const html = buildStrengthPrintHtml(plan);
    const out = await printHtmlApk(html, `strength-plan-${plan.id}.html`, buildStrengthDigestWithHash(plan));
    notify(
      out === 'failed' ? '⚠ Не удалось напечатать план' : out === 'saved' ? '🖨 Печать готова' : shareOutcomeLabel(out),
      2400,
    );
  };

  const handleDigest = async () => {
    const d = shareStrengthDigest(plan);
    const ok = await copyText(d);
    notify(ok ? 'Скопировано' : '⚠ Не удалось скопировать', 2200);
  };

  const handleTelegram = async () => {
    try {
      const o = await copyOrShareText(buildStrengthTelegramUrl(plan), 'Telegram');
      notify(
        o === 'failed'
          ? '⚠ Не удалось поделиться ссылкой'
          : o === 'shared'
            ? 'Ссылка отправлена'
            : 'Ссылка скопирована — вставьте в Telegram',
        2800,
      );
    } catch {
      notify('⚠ Не удалось поделиться ссылкой', 2400);
    }
  };

  const handleCsv = async () => {
    const ok = await downloadStrengthCsv(plan);
    notify(ok ? 'CSV сохранён' : '⚠ CSV не сохранён', 2200);
  };

  const handleXlsx = async () => {
    const kind = await downloadStrengthXlsx(plan);
    notify(kind === 'xlsx' ? 'XLSX сохранён' : kind === 'xls' ? 'XLS сохранён (HTML)' : '⚠ XLSX/XLS не сохранён', 2400);
  };

  const handleIcs = async () => {
    const ok = await downloadStrengthIcs(plan, startDate ?? (plan.inputSnapshot as any)?.startDate);
    notify(ok ? 'ICS сохранён' : '⚠ ICS не сохранён', 2200);
  };

  return (
    <div data-ss="export-actions" style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 10 }}>
      {/* Родитель (Constructor/PlanView) уже озвучивает msg через свой role=status;
          здесь оставляем только скрытый текст без live-region, чтобы не дублировать
          озвучку. Standalone-режим (без setMsg) озвучивает localMsg ниже. */}
      {msg ? (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            padding: 0,
            margin: -1,
            overflow: 'hidden',
            clip: 'rect(0,0,0,0)',
            whiteSpace: 'nowrap',
            border: 0,
          }}
        >
          {msg}
        </span>
      ) : null}
      {!setMsg && localMsg ? (
        <div role="status" aria-live="polite" style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.4 }}>
          {localMsg}
        </div>
      ) : null}
      {demoBlocked ? (
        <div
          data-ss="export-demo-hint"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: '#fff',
            background: 'rgba(245,158,11,0.10)',
            border: '1px solid rgba(245,158,11,0.24)',
            borderRadius: 10,
            padding: '8px 10px',
            lineHeight: 1.45,
          }}
        >
          ⚠ Подтвердите демо-веса — план на placeholder-базе
        </div>
      ) : null}
      <div style={gridStyle}>
        <button
          type="button"
          data-ss="export-copy"
          aria-label="⎙ Копировать"
          onClick={handleCopyReport}
          style={btnStyle}
        >
          ⎙ Копировать
        </button>
        <button
          type="button"
          data-ss="export-print"
          aria-label="🖨 Печать"
          onClick={handlePrint}
          disabled={demoBlocked}
          title={demoBlocked ? 'Подтвердите демо-веса' : undefined}
          style={printStyle}
        >
          🖨 Печать
        </button>
        <button type="button" data-ss="export-digest" aria-label="📋 Дайджест" onClick={handleDigest} style={btnStyle}>
          📋 Дайджест
        </button>
        <button
          type="button"
          data-ss="export-telegram"
          aria-label="✈ Поделиться в Telegram"
          title="Поделиться в Telegram"
          onClick={handleTelegram}
          style={telegramStyle}
        >
          ✈ Telegram
        </button>
      </div>
      <Divider />
      <GroupHeading icon="📊" text="Файлы" desc="CSV / XLSX для Excel · ICS для календаря" />
      <div style={gridStyle}>
        <button type="button" data-ss="export-csv" aria-label="📊 CSV" onClick={handleCsv} style={btnStyle}>
          📊 CSV
        </button>
        <button type="button" data-ss="export-xlsx" aria-label="📗 XLSX" onClick={handleXlsx} style={xlsxStyle}>
          📗 XLSX
        </button>
        <button type="button" data-ss="export-ics" aria-label="📅 План .ics" onClick={handleIcs} style={btnStyle}>
          📅 План .ics
        </button>
      </div>
    </div>
  );
};
