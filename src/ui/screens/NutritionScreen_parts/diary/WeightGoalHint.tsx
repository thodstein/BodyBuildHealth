import React, { useMemo } from 'react';
import { formatDate } from '../../../../core/utils/date-utils';
import { suggestKcalAdjustment } from './diary-weight-goal';

interface WeightGoalHintProps {
  diaryData: Record<string, any>;
  weightEntries: Array<{ date: string; weight: number }>;
  targetKcal: number;
  goal?: string;
  todayISO?: string;
}

export const WeightGoalHint: React.FC<WeightGoalHintProps> = ({
  diaryData,
  weightEntries,
  targetKcal,
  goal,
  todayISO,
}) => {
  const suggestion = useMemo(
    () =>
      suggestKcalAdjustment({
        diaryData,
        weightEntries,
        targetKcal,
        goal,
        todayISO: todayISO ?? formatDate(new Date()),
      }),
    [diaryData, weightEntries, targetKcal, goal, todayISO],
  );

  if (!suggestion) return null;

  return (
    <div
      className="nd-weighthint"
      style={{
        padding: 14,
        borderRadius: 18,
        background: 'linear-gradient(135deg, #18181b 0%, #1e1e22 100%)',
        border: '1px solid rgba(255,255,255,0.06)',
        borderLeft: '3px solid var(--accent)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2 }}>💡 Подсказка по весу</div>
      <div style={{ fontSize: 12, lineHeight: 1.55, color: 'rgba(255,255,255,0.8)', marginTop: 6 }}>
        {suggestion.text}
      </div>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', marginTop: 6 }}>
        по последним {suggestion.daysUsed} дням дневника
      </div>
    </div>
  );
};
