/** QualityHub.tsx — отдельный инструмент «Качество программы» (без диагностики).
 * Ранее был внутри QualityDiagnosticsHub (хаб 2-в-1). Теперь — самостоятельная вкладка.
 * Диагностика — в DiagnosticsHub (отдельный инструмент).
 */
import React, { useCallback, useState } from 'react';
import { CalcQualityTab } from './CalcQualityTab';
import BBFeedbackCard from './BBFeedbackCard';
import { QualityMasthead } from './StudioQualityExtras';
import { ExplainSheet } from './StudioExplainSheet';

export interface QualityHubProps {
  onBuildPlan: () => void;
  calVersion?: number;
}

export const QualityHub: React.FC<QualityHubProps> = ({ onBuildPlan, calVersion }) => {
  const [summary, setSummary] = useState<{
    score: number | null;
    grade: string;
    issues: { id?: string; severity?: string; message: string }[];
  }>({ score: null, grade: '', issues: [] });
  const [explainOpen, setExplainOpen] = useState(false);
  const handleSummary = useCallback(
    (s: {
      score: number | null;
      grade: string;
      issues: { id?: string; severity?: string; message: string }[];
      perMuscle: { muscle: string; status: string }[];
    }) => {
      setSummary({ score: s.score, grade: s.grade, issues: s.issues });
    },
    [],
  );
  return (
    <div
      className="train-qualitytool tstudio"
      data-studio="load"
      style={{ padding: '4px 0 18px', color: 'var(--ts-text, var(--text, #f8fafc))', maxWidth: 860, margin: '0 auto' }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Качество программы
        </h2>
        <p className="tstudio-stage-sub">
          ББ/ПЛ/Гибрид · MEV/MAV/MRV (Israetel) · PED dose-aware · лаборатория · PRO
          (паттерны/углы/растяжка/техника/цель — Schoenfeld/Contreras) · графики tonnage/KPSH/UOI. Диагностика вынесена
          в отдельную студию.
        </p>
      </header>
      <QualityMasthead
        score={summary.score}
        grade={summary.grade}
        topIssues={summary.issues.slice(0, 3).map((i) => ({
          id: i.id,
          severity: i.severity,
          message: i.message,
        }))}
        onExplain={() => setExplainOpen(true)}
      />
      <ExplainSheet open={explainOpen} topic="quality" onClose={() => setExplainOpen(false)} />
      <div style={{ marginBottom: 10 }}>
        <BBFeedbackCard />
      </div>
      <CalcQualityTab onBuildPlan={onBuildPlan} calVersion={calVersion} onQualitySummary={handleSummary} />
    </div>
  );
};
export default QualityHub;
