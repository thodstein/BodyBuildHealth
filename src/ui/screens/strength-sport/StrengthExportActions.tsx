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
import { useSsT } from './strength-sport-i18n';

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
  const { locale, L } = useSsT();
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
    border: '1px solid rgba(48,209,88,0.20)',
  };
  const printStyle: React.CSSProperties = {
    ...btnStyle,
    opacity: demoBlocked ? 0.45 : 1,
    cursor: demoBlocked ? 'not-allowed' : 'pointer',
  };

  const handleCopyReport = async () => {
    const txt = buildStrengthSportReport(plan);
    const ok = await copyText(txt);
    notify(ok ? L('Скопировано', 'Copied') : L('⚠ Не удалось скопировать', '⚠ Copy failed'), 2200);
  };

  const handlePrint = async () => {
    if (demoBlocked) {
      if (onDemoBlocked) onDemoBlocked();
      else
        notify(
          L(
            '⚠ Подтвердите демо-веса — план на placeholder-базе',
            '⚠ Confirm demo weights — the plan is placeholder-based',
          ),
          2400,
        );
      return;
    }
    const html = buildStrengthPrintHtml(plan);
    const out = await printHtmlApk(html, `strength-plan-${plan.id}.html`, buildStrengthDigestWithHash(plan));
    notify(
      out === 'failed'
        ? L('⚠ Не удалось напечатать план', '⚠ Failed to print the plan')
        : out === 'saved'
          ? L('🖨 Печать готова', '🖨 Print ready')
          : shareOutcomeLabel(out, locale),
      2400,
    );
  };

  const handleDigest = async () => {
    const d = shareStrengthDigest(plan);
    const ok = await copyText(d);
    notify(ok ? L('Скопировано', 'Copied') : L('⚠ Не удалось скопировать', '⚠ Copy failed'), 2200);
  };

  const handleTelegram = async () => {
    try {
      const o = await copyOrShareText(buildStrengthTelegramUrl(plan), 'Telegram');
      notify(
        o === 'failed'
          ? L('⚠ Не удалось поделиться ссылкой', '⚠ Failed to share the link')
          : o === 'shared'
            ? L('Ссылка отправлена', 'Link sent')
            : L('Ссылка скопирована — вставьте в Telegram', 'Link copied — paste it into Telegram'),
        2800,
      );
    } catch {
      notify(L('⚠ Не удалось поделиться ссылкой', '⚠ Failed to share the link'), 2400);
    }
  };

  const handleCsv = async () => {
    const ok = await downloadStrengthCsv(plan);
    notify(ok ? L('CSV сохранён', 'CSV saved') : L('⚠ CSV не сохранён', '⚠ CSV not saved'), 2200);
  };

  const handleXlsx = async () => {
    const kind = await downloadStrengthXlsx(plan);
    notify(
      kind === 'xlsx'
        ? L('XLSX сохранён', 'XLSX saved')
        : kind === 'xls'
          ? L('XLS сохранён (HTML)', 'XLS saved (HTML)')
          : L('⚠ XLSX/XLS не сохранён', '⚠ XLSX/XLS not saved'),
      2400,
    );
  };

  const handleIcs = async () => {
    const ok = await downloadStrengthIcs(plan, startDate ?? (plan.inputSnapshot as any)?.startDate);
    notify(ok ? L('ICS сохранён', 'ICS saved') : L('⚠ ICS не сохранён', '⚠ ICS not saved'), 2200);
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
        <div role="status" aria-live="polite" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
          {localMsg}
        </div>
      ) : null}
      {demoBlocked ? (
        <div
          data-ss="export-demo-hint"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: 'var(--text, #f8fafc)',
            background: 'rgba(245,158,11,0.10)',
            border: '1px solid rgba(245,158,11,0.24)',
            borderRadius: 10,
            padding: '8px 10px',
            lineHeight: 1.45,
          }}
        >
          {L(
            '⚠ Подтвердите демо-веса — план на placeholder-базе',
            '⚠ Confirm demo weights — the plan is placeholder-based',
          )}
        </div>
      ) : null}
      <div style={gridStyle}>
        <button
          type="button"
          data-ss="export-copy"
          aria-label={L('⎙ Копировать', '⎙ Copy')}
          onClick={handleCopyReport}
          style={btnStyle}
        >
          {L('⎙ Копировать', '⎙ Copy')}
        </button>
        <button
          type="button"
          data-ss="export-print"
          aria-label={L('🖨 Печать', '🖨 Print')}
          onClick={handlePrint}
          disabled={demoBlocked}
          title={demoBlocked ? L('Подтвердите демо-веса', 'Confirm demo weights') : undefined}
          style={printStyle}
        >
          {L('🖨 Печать', '🖨 Print')}
        </button>
        <button
          type="button"
          data-ss="export-digest"
          aria-label={L('📋 Дайджест', '📋 Digest')}
          onClick={handleDigest}
          style={btnStyle}
        >
          {L('📋 Дайджест', '📋 Digest')}
        </button>
        <button
          type="button"
          data-ss="export-telegram"
          aria-label={L('✈ Поделиться в Telegram', '✈ Share on Telegram')}
          title={L('Поделиться в Telegram', 'Share on Telegram')}
          onClick={handleTelegram}
          style={telegramStyle}
        >
          ✈ Telegram
        </button>
      </div>
      <Divider />
      <GroupHeading
        icon="📊"
        text={L('Файлы', 'Files')}
        desc={L('CSV / XLSX для Excel · ICS для календаря', 'CSV / XLSX for Excel · ICS for the calendar')}
      />
      <div style={gridStyle}>
        <button type="button" data-ss="export-csv" aria-label="📊 CSV" onClick={handleCsv} style={btnStyle}>
          📊 CSV
        </button>
        <button type="button" data-ss="export-xlsx" aria-label="📗 XLSX" onClick={handleXlsx} style={xlsxStyle}>
          📗 XLSX
        </button>
        <button
          type="button"
          data-ss="export-ics"
          aria-label={L('📅 План .ics', '📅 Plan .ics')}
          onClick={handleIcs}
          style={btnStyle}
        >
          {L('📅 План .ics', '📅 Plan .ics')}
        </button>
      </div>
    </div>
  );
};
