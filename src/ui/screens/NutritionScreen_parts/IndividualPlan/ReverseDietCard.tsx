import React, { useMemo, useState } from 'react';
import { GlassCard } from './ui';
import { buildReverseDietPlan, type ReverseDietPace, type ReverseDietWeek } from '../../../../engines/reverse-diet.engine';
import { saveCustomTargets } from '../../../../engines/meal-custom-food';

interface Props {
  currentKcal: number;
  maintenanceKcal: number;
  weightKg: number;
  bodyFatPct?: number;
  sex?: 'male' | 'female';
  onApplyWeek1?: (week1: ReverseDietWeek) => void;
}

const PACES: Array<{ id: ReverseDietPace; label: string; sub: string }> = [
  { id: 'conservative', label: '🐢 +75 ккал/нед', sub: 'мин. залив' },
  { id: 'moderate', label: '⚖️ +125 ккал/нед', sub: 'стандарт' },
  { id: 'recovery', label: '🚀 +200 ккал/нед', sub: 'выход из REDs' },
];

export const ReverseDietCard: React.FC<Props> = ({
  currentKcal,
  maintenanceKcal,
  weightKg,
  bodyFatPct,
  sex = 'male',
  onApplyWeek1,
}) => {
  const defaultStart = Math.max(1200, Math.round(currentKcal || 1800));
  const defaultMaint = Math.max(defaultStart + 200, Math.round(maintenanceKcal || defaultStart + 500));

  const [startKcal, setStartKcal] = useState<number>(defaultStart);
  const [targetMaint, setTargetMaint] = useState<number>(defaultMaint);
  const [pace, setPace] = useState<ReverseDietPace>('moderate');
  const [appliedToast, setAppliedToast] = useState<string | null>(null);

  const plan = useMemo(
    () =>
      buildReverseDietPlan({
        currentKcal: startKcal,
        targetMaintenanceKcal: targetMaint,
        weightKg: Math.max(35, weightKg || 80),
        bodyFatPct,
        sex,
        pace,
      }),
    [startKcal, targetMaint, weightKg, bodyFatPct, sex, pace],
  );

  const week1 = plan.weeks[0];

  const handleApplyWeek1 = () => {
    if (!week1) return;
    try {
      saveCustomTargets({
        kcal: week1.kcal,
        protein: week1.proteinG,
        fat: week1.fatG,
        carbs: week1.carbsG,
        fiber: Math.round((week1.kcal / 1000) * 14),
        water: Math.round((Math.max(35, weightKg || 80) * 35) / 100) / 10,
      });
      window.dispatchEvent(new Event('he:custom-targets-changed'));
    } catch {
      /* safe fallback */
    }
    onApplyWeek1?.(week1);
    setAppliedToast(`✅ Цели Недели 1 применены (${week1.kcal} ккал · Б${week1.proteinG} Ж${week1.fatG} У${week1.carbsG})`);
    window.setTimeout(() => setAppliedToast(null), 4000);
  };

  return (
    <GlassCard color="#00e68a">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>🔄 Обратная диета (Reverse Diet)</div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
            Плавный выход из дефицита до поддержки · протокол Carbon / IOC REDs 2023
          </div>
        </div>
        {plan.redsRecoveryNeeded && (
          <span
            style={{
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 700,
              background: 'rgba(239,68,68,0.16)',
              color: '#f87171',
              border: '1px solid rgba(239,68,68,0.3)',
            }}
          >
            ⚠️ Стартовый EA {plan.startingEa.ea} (REDs риск)
          </span>
        )}
      </div>

      {/* Start & Maintenance inputs */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
        <div>
          <label htmlFor="rd-start-kcal" style={{ display: 'block', fontSize: 10, color: 'rgba(255,255,255,0.65)', marginBottom: 4 }}>
            Текущие ккал
          </label>
          <input
            id="rd-start-kcal"
            type="number"
            inputMode="numeric"
            value={startKcal}
            onChange={(e) => setStartKcal(Math.max(1000, Number(e.target.value) || 1200))}
            style={{
              width: '100%',
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'var(--surface-2, #181d26)',
              color: '#fff',
              fontSize: 13,
              boxSizing: 'border-box',
            }}
          />
        </div>
        <div>
          <label htmlFor="rd-maint-kcal" style={{ display: 'block', fontSize: 10, color: 'rgba(255,255,255,0.65)', marginBottom: 4 }}>
            Цель поддержки (TDEE)
          </label>
          <input
            id="rd-maint-kcal"
            type="number"
            inputMode="numeric"
            value={targetMaint}
            onChange={(e) => setTargetMaint(Math.max(startKcal + 50, Number(e.target.value) || startKcal + 300))}
            style={{
              width: '100%',
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'var(--surface-2, #181d26)',
              color: '#fff',
              fontSize: 13,
              boxSizing: 'border-box',
            }}
          />
        </div>
      </div>

      {/* Pace selector */}
      <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginBottom: 4 }}>Темп повышения калорий</div>
        <div role="radiogroup" aria-label="Темп обратной диеты" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PACES.map((p) => {
            const active = pace === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPace(p.id)}
                style={{
                  flex: '1 1 110px',
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: active ? '1px solid rgba(0,230,138,0.45)' : '1px solid rgba(255,255,255,0.08)',
                  background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                  color: active ? '#00e68a' : 'rgba(255,255,255,0.82)',
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div>{p.label}</div>
                <div style={{ fontSize: 10, opacity: 0.7 }}>{p.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Summary strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 6,
          marginBottom: 8,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Длительность</div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{plan.totalWeeks} нед.</div>
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Прирост</div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#00e68a' }}>+{plan.totalGainKcal} ккал</div>
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>EA старт → финал</div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#60a5fa' }}>
            {plan.startingEa.ea} → {plan.finalEa.ea}
          </div>
        </div>
      </div>

      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.78)', lineHeight: 1.45, marginBottom: 8 }}>{plan.rationale}</div>

      {/* Week-by-week schedule */}
      <div style={{ maxHeight: 200, overflowY: 'auto', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', marginBottom: 10 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10, fontVariantNumeric: 'tabular-nums' }}>
          <thead>
            <tr style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.7)' }}>
              <th style={{ padding: '6px 6px', textAlign: 'left' }}>Нед.</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Ккал</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Б</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Ж</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>У</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>EA</th>
              <th style={{ padding: '6px 6px', textAlign: 'right' }}>Вода/глик.</th>
            </tr>
          </thead>
          <tbody>
            {plan.weeks.map((w) => (
              <tr key={w.week} style={{ borderTop: '1px solid rgba(255,255,255,0.04)', color: '#fff' }}>
                <td style={{ padding: '6px 6px', fontWeight: 700, color: w.week === 1 ? '#00e68a' : '#fff' }}>Н{w.week}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 700 }}>{w.kcal}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right', color: '#60a5fa' }}>{w.proteinG}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right', color: '#fbbf24' }}>{w.fatG}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right', color: '#fb923c' }}>{w.carbsG}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right', color: w.ea.status === 'optimal' ? '#00e68a' : '#fbbf24' }}>
                  {w.ea.ea}
                </td>
                <td style={{ padding: '6px 6px', textAlign: 'right', color: 'rgba(255,255,255,0.65)' }}>
                  +{w.expectedGlycogenWaterKg} кг
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        onClick={handleApplyWeek1}
        aria-label="Применить Неделю 1 обратной диеты в цели"
        style={{
          width: '100%',
          minHeight: 44,
          padding: '10px 14px',
          borderRadius: 12,
          border: '1px solid rgba(0,230,138,0.35)',
          background: 'rgba(0,230,138,0.14)',
          color: '#00e68a',
          fontSize: 12,
          fontWeight: 800,
          cursor: 'pointer',
        }}
      >
        ✅ Применить Неделю 1 в цели ({week1?.kcal ?? startKcal} ккал)
      </button>
      {appliedToast && (
        <div style={{ marginTop: 6, fontSize: 10, color: '#00e68a', fontWeight: 600 }}>{appliedToast}</div>
      )}
    </GlassCard>
  );
};
