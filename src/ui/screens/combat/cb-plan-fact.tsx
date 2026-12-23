/**
 * cb-plan-fact.tsx — G4: карточка «План vs факт».
 *
 * Журнал (`he_workout_log_v2`) лежит в localStorage вне React-дерева, поэтому
 * карточка перечитывает его по событиям: завершение тренировки
 * (`he-workout-finished`), публикация недели (`he-pl-runtime-updated` через
 * `onPlRuntimeSaved`) и запись из другой вкладки (`storage`). Расчёт целиком в
 * движке (`buildCombatPlanFact`) — здесь только рендер, без собственной арифметики.
 * `today` — состояние, а не константа на монтировании: иначе после полуночи
 * карточка считала бы долг по вчерашнему дню до следующего события.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { SectionCard, Highlight } from './CombatUI';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { buildCombatPlanFact, type CombatPlanFactWeekStatus } from '../../../engines/combat/combat-plan-fact.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { localIsoDate } from '../../../core/local-date';
import { onPlRuntimeSaved } from '../../../core/pl-runtime-events';

const WEEK_STATUS_RU: Record<CombatPlanFactWeekStatus, string> = {
  done: 'выполнена',
  behind: 'отставание',
  'in-progress': 'идёт',
  upcoming: 'впереди',
};

const WEEK_STATUS_COLOR: Record<CombatPlanFactWeekStatus, string> = {
  done: '#2ed573',
  behind: '#ffa502',
  'in-progress': '#a78bfa',
  upcoming: '#94a3b8',
};

export const CbPlanFactCard: React.FC<{ plan: CombatPlan }> = ({ plan }) => {
  const [revision, setRevision] = useState(0);
  const [today, setToday] = useState(() => localIsoDate());

  useEffect(() => {
    const bump = () => {
      setToday(localIsoDate());
      setRevision((v) => v + 1);
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'he_workout_log_v2') bump();
    };
    const offRuntime = onPlRuntimeSaved(bump);
    window.addEventListener('he-workout-finished', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      offRuntime();
      window.removeEventListener('he-workout-finished', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const fact = useMemo(
    () =>
      buildCombatPlanFact({
        plan,
        sessions: loadSessions(),
        startDate: plan.inputSnapshot?.startDate ?? undefined,
        today,
      }),
    // revision — триггер перечитывания журнала, даже если дата не сменилась.
    [plan, revision, today],
  );

  // Без якоря плана дат не существует — карточка молчит, а не показывает 0%.
  if (fact.state === 'no-plan') return null;

  const summary =
    fact.pct === null
      ? fact.state === 'no-sessions'
        ? 'пока нет тренировок'
        : 'план ещё не начался'
      : `${fact.done} из ${fact.plannedDue} · ${fact.pct}%`;

  return (
    <SectionCard icon="🎯" title="План vs факт" subtitle="дни тренировок по неделям плана · из дневника" accent>
      <div data-cb="plan-fact" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          data-cb="plan-fact-summary"
          style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', fontVariantNumeric: 'tabular-nums' }}
        >
          <Highlight
            color={
              fact.pct !== null && fact.pct >= 80
                ? '#2ed573'
                : fact.pct !== null && fact.pct < 50
                  ? '#ffa502'
                  : '#a78bfa'
            }
          >
            {summary}
          </Highlight>
          {fact.unlinked > 0 ? <span style={{ opacity: 0.75 }}> · вне плана: {fact.unlinked}</span> : null}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {fact.weeks.map((wk) => {
            const col = WEEK_STATUS_COLOR[wk.status];
            return (
              <span
                key={wk.week}
                data-cb-week={String(wk.week)}
                data-status={wk.status}
                title={`Неделя ${wk.week} · ${WEEK_STATUS_RU[wk.status]}`}
                style={{
                  padding: '4px 8px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: col + '14',
                  border: `0.5px solid ${col}2e`,
                  color: col,
                  fontSize: 11,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                Н{wk.week} ·{' '}
                <Highlight color={col}>{wk.status === 'upcoming' ? '—' : `${wk.done}/${wk.due}`}</Highlight>
                {wk.deload ? ' · разгрузка' : ''}
              </span>
            );
          })}
        </div>

        {fact.missed.length > 0 && (
          <div data-cb="plan-fact-missed" style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', opacity: 0.85, lineHeight: 1.45 }}>
            <Highlight color="var(--warning, #ffa502)">пропущено:</Highlight> {fact.missed.join('; ')}
          </div>
        )}
      </div>
    </SectionCard>
  );
};
