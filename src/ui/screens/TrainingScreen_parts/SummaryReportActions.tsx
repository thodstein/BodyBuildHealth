/**
 * SummaryReportActions.tsx — «Отчёт для тренера» (Markdown) и AI-ready JSON
 * из «Итогов» (S4). Офлайн: копирование/шаринг текста и сохранение файла через
 * apk-share; честный статус результата, без мёртвых кнопок.
 */
import React, { useState } from 'react';
import type { WorkoutLog } from '../../../core/types';
import { localIsoDate } from '../../../core/local-date';
import {
  copyOrShareText,
  printHtmlApk,
  saveTextFileApk,
  shareOutcomeLabel,
  type ApkShareOutcome,
} from '../../../core/apk-share';
import { buildAiSummaryJson, buildTrainerMarkdownReport } from './trainer-report';

export interface SummaryReportActionsProps {
  workouts: WorkoutLog[];
  periodLabel: string;
  level?: string;
  goal?: string;
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Простой печатный HTML из того же Markdown: текст экранирован, читаем на бумаге. */
export function buildTrainerReportHtml(markdown: string, dateISO: string): string {
  const safeMd = escapeHtml(markdown);
  const safeDate = escapeHtml(dateISO || localIsoDate());
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Отчёт для тренера — ${safeDate}</title>
<style>
  body { margin: 24px; color: #0f172a; background: #ffffff; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
<pre style="white-space:pre-wrap;font:14px/1.5 monospace">${safeMd}</pre>
</body>
</html>`;
}

export const SummaryReportActions: React.FC<SummaryReportActionsProps> = ({ workouts, periodLabel, level, goal }) => {
  const [markdownOutcome, setMarkdownOutcome] = useState<ApkShareOutcome | null>(null);
  const [jsonOutcome, setJsonOutcome] = useState<ApkShareOutcome | null>(null);
  const [printOutcome, setPrintOutcome] = useState<ApkShareOutcome | null>(null);
  const [busy, setBusy] = useState<'md' | 'json' | 'print' | null>(null);

  const shareTrainer = async () => {
    setBusy('md');
    try {
      const md = buildTrainerMarkdownReport(workouts, {
        periodLabel,
        athleteLevel: level,
        goal,
        exportedAt: localIsoDate(),
      });
      const outcome = await copyOrShareText(md, 'Отчёт для тренера');
      setMarkdownOutcome(outcome);
    } finally {
      setBusy(null);
    }
  };

  const exportJson = async () => {
    setBusy('json');
    try {
      const json = buildAiSummaryJson(workouts, {
        periodLabel,
        athleteLevel: level,
        goal,
        exportedAt: new Date().toISOString(),
      });
      const outcome = await saveTextFileApk(
        `training_ai_summary_${localIsoDate()}.json`,
        JSON.stringify(json, null, 2),
        'application/json;charset=utf-8',
      );
      setJsonOutcome(outcome);
    } finally {
      setBusy(null);
    }
  };

  const printReport = async () => {
    setBusy('print');
    try {
      const dateISO = localIsoDate();
      const md = buildTrainerMarkdownReport(workouts, {
        periodLabel,
        athleteLevel: level,
        goal,
        exportedAt: dateISO,
      });
      const html = buildTrainerReportHtml(md, dateISO);
      const outcome = await printHtmlApk(html, `trainer-report-${dateISO}.html`, md);
      setPrintOutcome(outcome);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-pl="summary-report-actions" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={shareTrainer}
        disabled={busy != null || workouts.length === 0}
        style={{
          flex: '1 1 140px',
          minHeight: 44,
          padding: '9px 12px',
          borderRadius: 12,
          border: '1px solid rgba(96,165,250,0.35)',
          background: 'rgba(96,165,250,0.10)',
          color: '#60a5fa',
          fontSize: 11,
          fontWeight: 800,
          cursor: workouts.length ? 'pointer' : 'default',
          opacity: workouts.length ? 1 : 0.55,
        }}
      >
        {busy === 'md' ? '…' : markdownOutcome ? shareOutcomeLabel(markdownOutcome) : '📝 Отчёт тренеру'}
      </button>
      <button
        type="button"
        onClick={exportJson}
        disabled={busy != null || workouts.length === 0}
        style={{
          flex: '1 1 140px',
          minHeight: 44,
          padding: '9px 12px',
          borderRadius: 12,
          border: '1px solid rgba(168,85,247,0.35)',
          background: 'rgba(168,85,247,0.10)',
          color: '#a78bfa',
          fontSize: 11,
          fontWeight: 800,
          cursor: workouts.length ? 'pointer' : 'default',
          opacity: workouts.length ? 1 : 0.55,
        }}
      >
        {busy === 'json' ? '…' : jsonOutcome ? shareOutcomeLabel(jsonOutcome) : '🤖 AI JSON'}
      </button>
      <button
        type="button"
        data-action="print"
        onClick={printReport}
        disabled={busy != null || workouts.length === 0}
        style={{
          flex: '1 1 140px',
          minHeight: 44,
          padding: '9px 12px',
          borderRadius: 12,
          border: '1px solid rgba(74,222,128,0.35)',
          background: 'rgba(74,222,128,0.10)',
          color: '#4ade80',
          fontSize: 11,
          fontWeight: 800,
          cursor: workouts.length ? 'pointer' : 'default',
          opacity: workouts.length ? 1 : 0.55,
        }}
      >
        {busy === 'print' ? '…' : printOutcome ? shareOutcomeLabel(printOutcome) : '🖨 Печать / PDF'}
      </button>
    </div>
  );
};

export default SummaryReportActions;
