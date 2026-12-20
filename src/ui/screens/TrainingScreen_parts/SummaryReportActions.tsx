/**
 * SummaryReportActions.tsx — «Отчёт для тренера» (Markdown) и AI-ready JSON
 * из «Итогов» (S4). Офлайн: копирование/шаринг текста и сохранение файла через
 * apk-share; честный статус результата, без мёртвых кнопок.
 */
import React, { useState } from 'react';
import type { WorkoutLog } from '../../../core/types';
import { localIsoDate } from '../../../core/local-date';
import { copyOrShareText, saveTextFileApk, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import { buildAiSummaryJson, buildTrainerMarkdownReport } from './trainer-report';

export interface SummaryReportActionsProps {
  workouts: WorkoutLog[];
  periodLabel: string;
  level?: string;
  goal?: string;
}

export const SummaryReportActions: React.FC<SummaryReportActionsProps> = ({ workouts, periodLabel, level, goal }) => {
  const [markdownOutcome, setMarkdownOutcome] = useState<ApkShareOutcome | null>(null);
  const [jsonOutcome, setJsonOutcome] = useState<ApkShareOutcome | null>(null);
  const [busy, setBusy] = useState<'md' | 'json' | null>(null);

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
    </div>
  );
};

export default SummaryReportActions;
