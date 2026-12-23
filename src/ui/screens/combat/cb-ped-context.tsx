/**
 * cb-ped-context.tsx — читаемая карточка ПЕД-контекста для конструктора единоборств.
 *
 * Только отображение: читает he_profile_v2 (pharma.currentSubstances), НЕ добавляет
 * входов в план и НЕ выводит дозировки мг как рекомендации. Влияние на план идёт
 * исключительно через адаптер движка (combat-ped-adaptation), а границы и
 * предупреждения — из combat-explanations (COMBAT_PED_DISCLAIMER).
 */
import React from 'react';
import { COMBAT_PED_DISCLAIMER } from '../../../engines/combat/combat-explanations';
import { HINT_SM, ACCENT } from './CombatUI';

const PROFILE_KEY = 'he_profile_v2';

function readProfilePedInfo(): { names: string[]; doseCount: number } {
  try {
    if (typeof localStorage === 'undefined') return { names: [], doseCount: 0 };
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { names: [], doseCount: 0 };
    const p = JSON.parse(raw);
    const list = Array.isArray(p?.pharma?.currentSubstances) ? p.pharma.currentSubstances : [];
    const names: string[] = [];
    let doseCount = 0;
    for (const s of list) {
      const label = String(s?.name || s?.id || '').trim();
      if (label && !names.includes(label)) names.push(label);
      const dose = Number(s?.doseMg);
      if (Number.isFinite(dose) && dose > 0) doseCount += 1;
    }
    // readProfileExtra дополнительно читает fallback-карту pharma.doses, если
    // у веществ не указан doseMg — считаем дозы так же, без значений мг.
    if (doseCount === 0 && p?.pharma?.doses && typeof p.pharma.doses === 'object') {
      for (const v of Object.values(p.pharma.doses)) {
        const dose = Number(v);
        if (Number.isFinite(dose) && dose > 0) doseCount += 1;
      }
    }
    return { names, doseCount };
  } catch {
    return { names: [], doseCount: 0 };
  }
}

export interface CbPedContextProps {
  /** Переопределение списка веществ (например, для тестов/превью). */
  substances?: string[];
  /** Сколько веществ имеют указанную дозу (только число, без мг). */
  doseCount?: number;
}

export const CbPedContextCard: React.FC<CbPedContextProps> = ({ substances, doseCount } = {}) => {
  const info = substances
    ? { names: substances.filter(Boolean), doseCount: Math.max(0, doseCount ?? 0) }
    : readProfilePedInfo();
  const hasSubstances = info.names.length > 0;

  return (
    <section
      data-cb="ped-context"
      className="cb-ped-context"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '12px 14px',
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'var(--surface-1, #12161d)',
        border: '1px solid rgba(167,139,250,0.22)',
        borderLeft: `4px solid ${ACCENT}`,
        fontSize: 12,
        color: 'var(--text, #f8fafc)',
      }}
    >
      <div className="cb-ped-title" style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
        💊 ПЕД-контекст профиля
      </div>

      <div className="cb-ped-row" data-cb="ped-substances" style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--text, #f8fafc)' }}>
        {hasSubstances ? (
          <>
            В профиле указаны активные вещества: <b>{info.names.join(', ')}</b> · доз указано: {info.doseCount}
          </>
        ) : (
          'профиль не содержит активных веществ'
        )}
      </div>

      <div className="cb-ped-row" style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--text, #f8fafc)' }}>
        <b>Как ПЕД-контекст влияет на план</b> — только через адаптер движка:
        <ul className="cb-ped-list" style={{ margin: '4px 0 0', paddingLeft: 18, display: 'grid', gap: 3 }}>
          <li>MRV-множитель недельного объёма — в пределах дисциплинарного капа движка.</li>
          <li>Интенсивность курса: «Лёгкая» ×0.97, «Тяжёлая» ×1.03 (±3%); «Средняя» — без отдельной надбавки.</li>
          <li>
            Уровень «На курсе» сам по себе, без списка веществ, PED-надбавку объёма не добавляет — работают только капы
            уровня.
          </li>
        </ul>
      </div>

      <div
        className="cb-ped-warning"
        role="note"
        style={{
          fontSize: 11,
          lineHeight: 1.5,
          color: 'var(--warning, #ffa502)',
          background: 'rgba(245,158,11,0.10)',
          border: '1px solid rgba(245,158,11,0.26)',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          padding: '8px 10px',
        }}
      >
        ⚠ {COMBAT_PED_DISCLAIMER}
      </div>

      <div className="cb-ped-note" style={HINT_SM}>
        Планировщик не назначает дозировки и ПКТ. Вопросы здоровья, анализов и антидопинговых правил (WADA) — к врачу и
        профильному специалисту.
      </div>
    </section>
  );
};

export default CbPedContextCard;
