/** QualityHub.tsx — отдельный инструмент «Качество программы» (без диагностики).
 * Ранее был внутри QualityDiagnosticsHub (хаб 2-в-1). Теперь — самостоятельная вкладка.
 * Диагностика — в DiagnosticsHub (отдельный инструмент).
 */
import React from 'react';
import { CalcQualityTab } from './CalcQualityTab';
import BBFeedbackCard from './BBFeedbackCard';

export interface QualityHubProps {
  onBuildPlan: () => void;
  calVersion?: number;
}

export const QualityHub: React.FC<QualityHubProps> = ({ onBuildPlan, calVersion }) => {
  return (
    <div className="train-qualitytool ath-scope" style={{ padding: 4 }}>
      <div
        style={{
          fontSize: 10,
          color: 'var(--text, #f8fafc)',
          marginBottom: 8,
          padding: '6px 10px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
          border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))',
          lineHeight: 1.4,
        }}
      >
        ⭐ Отдельный инструмент качества: <b>ББ/ПЛ/Гибрид</b> · MEV/MAV/MRV (Israetel) · PED dose-aware · лаборатория ·
        PRO (паттерны/углы/растяжка/техника/цель ~ <b>Schoenfeld/Contreras</b>) · графики tonnage/KPSH/UOI. Диагностика
        вынесена в <b style={{ color: 'var(--accent-purple, #a78bfa)' }}>🔬 Диагностика</b>.
      </div>
      <div style={{ marginBottom: 10 }}>
        <BBFeedbackCard />
      </div>
      <CalcQualityTab onBuildPlan={onBuildPlan} calVersion={calVersion} />
    </div>
  );
};
export default QualityHub;
