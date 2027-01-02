// LEGACY PL-AUTO — не расширять, новые фичи только в v2
import React from 'react';
import type { LMSBuildOutput } from '../../../engines/lms/lms-builder.engine';
import { BbFoldCard } from '../TrainingScreen_parts/training-ui';

export const BlockView: React.FC<{ plan: LMSBuildOutput | null }> = ({ plan }) => {
  if (!plan || !plan.weeks.length) return <div className="pl-blockview" style={{ fontSize: 11, color: 'var(--text, #f8fafc)', padding: 8 }}>Нет плана — соберите цикл или сезон</div>;
  const weeks = plan.weeks;
  const maxDays = Math.max(...weeks.map(w => w.days.length));
  // e1RM тренд по неделям (средний по всем lifts, для velocity cap)
  const e1rmTrend = weeks.map(w => {
    const avg = w.days.reduce((a,d)=>a+d.exercises.reduce((aa,e)=>aa+e.workSets.reduce((aaa,ws)=>aaa+ws.weight/(ws.pct||0.7),0)/e.workSets.length,0)/d.exercises.length,0)/w.days.length;
    return Math.round(avg);
  });
  // Единый кит (BbFoldCard): длинная вторичная деталь блока — свёрнута по умолчанию.
  return (
    <BbFoldCard className="pl-blockview" icon="📦" accent="#a78bfa"
      title={`PowerSheets: ${weeks.length} нед × ${maxDays} дн (недели side-by-side)`} style={{ marginTop: 8 }}>
      <div className="ath-table-scroll">
      <div style={{ display: 'grid', gridTemplateColumns: `80px repeat(${weeks.length}, minmax(110px, 1fr))`, gap: 4, minWidth: Math.max(320, 80 + weeks.length * 114) }}>
        <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text, #f8fafc)', padding: 6 }}>День / Нед</div>
        {weeks.map(w => (
          <div key={w.week} style={{ fontSize: 10, fontWeight: 800, color: w.taperWeek ? 'var(--warning, #ffa502)' : w.meetWeek ? 'var(--danger, #ff4757)' : 'var(--text, #f8fafc)', background: w.taperWeek ? 'var(--warn-soft, rgba(255,165,2,0.14))' : w.meetWeek ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-2, #181d26)', padding: 6, borderRadius: 6, textAlign: 'center' }}>
            Нед {w.week} {w.taperWeek ? '📉' : w.meetWeek ? '🏁' : ''} {w.macroPhase ? `· ${w.macroPhase}` : ''}
          </div>
        ))}
        {Array.from({ length: maxDays }, (_, di) => (
          <React.Fragment key={di}>
            <div style={{ fontSize: 10, color: 'var(--accent-purple, #a78bfa)', padding: 6, background: 'var(--surface-2, #181d26)', borderRadius: 6 }}>День {di + 1}</div>
            {weeks.map(w => {
              const d = w.days[di];
              if (!d) return <div key={w.week + '-' + di} style={{ padding: 6, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', borderRadius: 6 }} />;
              return (
                <div key={w.week + '-' + di} style={{ padding: 6, background: 'var(--surface-2, #181d26)', borderRadius: 6, fontSize: 10, lineHeight: 1.4 }}>
                  {d.exercises.slice(0, 3).map((e, ei) => (
                    <div key={ei} style={{ color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <b>{e.name}</b> {e.workSets.map(ws => `${ws.sets}×${ws.reps}@${Math.round(ws.pct*100)}%`).join(' ')} RIR{e.rir}
                    </div>
                  ))}
                  {d.exercises.length > 3 && <div style={{ color: 'var(--text, #f8fafc)' }}>+{d.exercises.length - 3} упр</div>}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 6 }}>PowerSheets-стиль: недели side-by-side, RPE/RIR/%/вес в одной строке. e1RM тренд: {e1rmTrend.join(' → ')} кг. Прокрутите горизонтально.</div>
      <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 4 }}>First-rep velocity cap: падение &gt;8% от нед 1 → volume -20% (VBT). MVT squat 0.25 м/с.</div>
      </div>
    </BbFoldCard>
  );
};
