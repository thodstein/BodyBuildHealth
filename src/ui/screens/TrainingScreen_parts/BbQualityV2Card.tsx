/**
 * BbQualityV2Card.tsx — V2-панель качества в шаге «План» ББ-авто (Quality Hub PRO, продолжение).
 * S5 («🛡 Единое качество плана») НЕ тронут — эта карточка рендерится ВНУТРИ него ниже,
 * показывает только НОВЫЙ сигнал V2 (без дублей объёма): session-кап, split-частота,
 * RIR, делод-призрак, плечо-v2, длина, нагрузка, MV. Read-only, мостов нет
 * (исправления — в хабе «Качество» через QualityActions).
 */
import React, { useMemo } from 'react';
import type { QualityScoreV2 } from '../../../engines/quality-score-v2.engine';
import { v2OnlyIssues, localizeV2Issue } from '../../../engines/bb/bb-quality-v2.engine';

const NUM: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

export interface BbQualityV2Context {
  level?: string;
  goal?: string;
  focus?: string;
  /** Цели акцента (специализация/слабые группы) — по ним не штрафуем «недогруз». */
  accent?: string[];
  peds?: string[];
}

const LEVEL_RU: Record<string, string> = { beginner: 'новичок', intermediate: 'средний', advanced: 'опытный', enhanced: 'на курсе' };
const GOAL_RU: Record<string, string> = { mass: 'масса', cut: 'сушка', recomp: 'рекомпозиция', maintenance: 'поддержание', strength_mass: 'сила+масса' };
const FOCUS_RU: Record<string, string> = { strength: 'сила', hypertrophy: 'гипертрофия', endurance: 'выносливость' };
const MUSCLE_RU: Record<string, string> = {
  chest: 'Грудь', back: 'Спина', quads: 'Квадрицепсы', hamstrings: 'Бицепс бедра', glutes: 'Ягодицы',
  shoulders: 'Плечи', delt_front: 'Передняя дельта', delt_mid: 'Средняя дельта', delt_rear: 'Задняя дельта',
  biceps: 'Бицепс', triceps: 'Трицепс', calves: 'Икры', abs: 'Пресс', traps: 'Трапеции', forearms: 'Предплечья',
};

export const BbQualityV2Card: React.FC<{ v2: QualityScoreV2 | null; todayBadge?: string | null; context?: BbQualityV2Context }> = ({ v2, todayBadge, context }) => {
  const only = useMemo(() => v2OnlyIssues(v2), [v2]);
  if (!v2) return null;
  const color = v2.score >= 85 ? 'var(--accent, #00e68a)' : v2.score >= 65 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)';
  const bars: Array<[string, number, number]> = [
    ['Объём', v2.breakdown.volume, 40],
    ['Частота', v2.breakdown.frequency, 15],
    ['RIR', v2.breakdown.rir, 10],
    ['Делод', v2.breakdown.deload, 10],
    ['Плечо', v2.breakdown.shoulder, 10],
    ['Длина', v2.breakdown.length, 10],
    ['Нагрузка', v2.breakdown.load, 5],
  ];
  const accentText = (context?.accent || []).map(m => MUSCLE_RU[m] || m).join(', ');
  return (
    <div data-bb="quality-v2" style={{ marginTop: 8, padding: '10px 12px', borderRadius: 'var(--ath-radius, 14px)', background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderLeft: `3px solid ${color}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, fontWeight: 800, color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>⭐ V2-качество {v2.grade}</span>
        <span style={{ fontSize: 18, fontWeight: 900, color, ...NUM }}>{v2.score}<span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>/100</span></span>
      </div>
      {/* Контекст пользователя: оценка читается «под него», а не абстрактно. */}
      {context && (context.level || context.goal || context.focus || accentText || context.peds?.length) && (
        <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248,250,252,0.68))', marginBottom: 6, lineHeight: 1.45 }}>
          Учтено: уровень {LEVEL_RU[context.level || ''] || context.level} · цель {GOAL_RU[context.goal || ''] || context.goal} · фокус {FOCUS_RU[context.focus || ''] || context.focus}
          {context.peds && context.peds.length > 0 ? ` · PED: ${context.peds.join(', ')}` : ''}
          {accentText ? ` · акцент: ${accentText} (не-целевые на поддержании — их «недогруз» не штрафуется)` : ''}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 6 }}>
        {bars.map(([label, got, max]) => {
          const pct = Math.round((got / max) * 100);
          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--text-secondary, rgba(248,250,252,0.82))' }}>
              <span style={{ minWidth: 56, fontWeight: 700 }}>{label}</span>
              <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--surface-3, #202733)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${pct}%`, background: pct >= 80 ? 'var(--accent, #00e68a)' : pct >= 50 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)', borderRadius: 3 }} />
              </div>
              <span style={{ ...NUM, minWidth: 40, textAlign: 'right', color: 'var(--text, #f8fafc)' }}>{got}/{max}</span>
            </div>
          );
        })}
      </div>
      {!v2.meta.hasDiary && (
        <div style={{ fontSize: 10.5, color: 'var(--text-muted, rgba(248,250,252,0.58))', marginBottom: 4 }}>
          Нагрузка: нет дневника sRPE — слой ACWR не штрафует (запишите тренировки для точности).
        </div>
      )}
      {v2.meta.hasDiary && todayBadge && (
        <div data-bb="quality-v2-today" style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
          {todayBadge}
        </div>
      )}
      {only.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {only.slice(0, 6).map(i => (
            <div key={i.id} style={{ fontSize: 10.5, padding: '5px 8px', borderRadius: 'var(--ath-radius-sm, 10px)', background: i.severity === 'critical' ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--warn-soft, rgba(255,165,2,0.14))', color: i.severity === 'critical' ? 'var(--danger, #ff4757)' : 'var(--warning, #ffa502)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
              • {localizeV2Issue(i.message)}
            </div>
          ))}
          {only.length > 6 && <div style={{ fontSize: 10.5, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>…и ещё {only.length - 6} (полный список — в хабе «Качество»)</div>}
        </div>
      ) : (
        <div style={{ fontSize: 10.5, color: 'var(--accent, #00e68a)' }}>✓ Новых V2-замечаний нет — частота/RIR/делод/плечо/длина в норме для ваших настроек.</div>
      )}
    </div>
  );
};

export default BbQualityV2Card;
