/**
 * cb-progress-hub.tsx — P1-3: единый экран «Прогресс» планировщика единоборств.
 *
 * Самодостаточный экран: читает существующие журналы (1ПМ, дневник тренировок,
 * вес, sRPE, готовность, HRV, сохранённые планы) и показывает одну сводку —
 * adherence «план vs факт», e1RM по упражнениям, вес/темп сгонки, готовность и
 * HRV, ACWR. Вся арифметика — в чистом агрегаторе `combat-progress-hub.ts`;
 * здесь только рендер на токенах `var(--...)` и честные пустые состояния
 * («пока нет данных») без фиктивных точек. Тапы ≥44px, только обычные кнопки —
 * без нативных форм-контролов и браузерных API-ловушек (см. source guard в тесте).
 *
 * Журналы лежат в localStorage вне React-дерева, поэтому экран перечитывает их
 * по событиям: завершение тренировки, обновление плана/замеров и `storage`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import './combat-progress-hub.css';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import {
  buildCombatProgressHub,
  aggregateCombatDailyLoads,
  type CombatProgressHub,
} from '../../../engines/combat/combat-progress-hub';
import { loadCombat1Rm, COMBAT_1RM_KEY } from '../../../engines/combat/combat-1rm-journal';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { loadCombatPlan, loadCombatPlans } from '../../../engines/combat/combat-storage';
import { loadWeighIns, COMBAT_WIGHINS_KEY } from '../../../engines/combat/combat-measurements.engine';
import { readCombatReadiness, COMBAT_READINESS_KEY } from '../../../engines/combat/combat-readiness.engine';
import { loadHrvHistory } from '../../../engines/combat/combat-monitoring.engine';
import { loadDiaryLogsCB } from '../../../engines/combat/combat-diary.engine';
import type { AcwrZone } from '../../../engines/combat/combat-graphs';
import type { CombatPlanFactWeekStatus } from '../../../engines/combat/combat-plan-fact.engine';
import type { CombatReadinessLevel } from '../../../engines/combat/combat-readiness.engine';
import { localIsoDate } from '../../../core/local-date';
import { onPlRuntimeSaved } from '../../../core/pl-runtime-events';
import { BTN_GHOST, HINT_SM, Highlight, PHASE_RU, SectionCard, TEXT_1, ruLabel } from './CombatUI';

const WATCH_KEYS = new Set([
  'he_workout_log_v2',
  COMBAT_1RM_KEY,
  COMBAT_WIGHINS_KEY,
  COMBAT_READINESS_KEY,
  'he_srpe_sessions',
  'he_training_log',
  'he_hrv_log',
  'he_hrv_history',
  'he_diary_hrv',
  'he_hrv_log_v2',
  'he_hrv_history_v2',
  'he_combat_plan_v1',
  'he_combat_plans_v1',
]);

const LEVEL_RU: Record<CombatReadinessLevel, string> = {
  green: 'зелёная',
  yellow: 'жёлтая',
  red: 'красная',
};

const LEVEL_COLOR: Record<CombatReadinessLevel, string> = {
  green: 'var(--success, #2ed573)',
  yellow: 'var(--warning, #ffa502)',
  red: 'var(--danger, #ff4757)',
};

const HRV_GRADE_RU: Record<'optimal' | 'caution' | 'dangerous', string> = {
  optimal: 'в норме',
  caution: 'снижен',
  dangerous: 'ниже базы',
};

const HRV_GRADE_COLOR: Record<'optimal' | 'caution' | 'dangerous', string> = {
  optimal: 'var(--success, #2ed573)',
  caution: 'var(--warning, #ffa502)',
  dangerous: 'var(--danger, #ff4757)',
};

const ACWR_ZONE_RU: Record<AcwrZone, string> = {
  optimal: 'оптимум 0.8–1.3',
  caution: 'пограничная 1.3–1.5',
  dangerous: 'перегруз >1.5',
  undertrained: 'недогруз <0.8',
};

const ACWR_ZONE_COLOR: Record<AcwrZone, string> = {
  optimal: 'var(--success, #2ed573)',
  caution: 'var(--warning, #ffa502)',
  dangerous: 'var(--danger, #ff4757)',
  undertrained: 'var(--info, #1e90ff)',
};

const WEEK_STATUS_RU: Record<CombatPlanFactWeekStatus, string> = {
  done: 'выполнена',
  behind: 'отставание',
  'in-progress': 'идёт',
  upcoming: 'впереди',
};

const weekStatusColor = (s: CombatPlanFactWeekStatus): string =>
  s === 'done'
    ? 'var(--success, #2ed573)'
    : s === 'behind'
      ? 'var(--warning, #ffa502)'
      : s === 'in-progress'
        ? 'var(--accent-purple, #a78bfa)'
        : 'var(--text-dim, rgba(248,250,252,0.68))';

const fmt1 = (n: number | null | undefined): string =>
  typeof n === 'number' && Number.isFinite(n) ? n.toFixed(1) : '—';

const signed = (n: number, digits = 1): string => `${n > 0 ? '+' : ''}${n.toFixed(digits)}`;

const Empty: React.FC<{ marker: string; children: React.ReactNode }> = ({ marker, children }) => (
  <div className="cb-progress-empty" data-cb={marker}>
    {children}
  </div>
);

/**
 * Спарклайн по реальным точкам (минимум 2). Один замер не рисуется — линия
 * из одной точки была бы фикцией; вызывающий код показывает текстом «1 замер».
 */
const Sparkline: React.FC<{
  values: number[];
  color: string;
  label: string;
  spark: string;
}> = ({ values, color, label, spark }) => {
  const gid = React.useId().replace(/:/g, '');
  const clean = (Array.isArray(values) ? values : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length < 2) return null;
  const W = 280;
  const H = 56;
  const PAD = 4;
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const range = max - min;
  const stepX = (W - PAD * 2) / (clean.length - 1);
  const pts = clean.map((v, i) => ({
    x: PAD + i * stepX,
    y: range > 0 ? PAD + (1 - (v - min) / range) * (H - PAD * 2) : H / 2,
  }));
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${path} L${pts[pts.length - 1].x.toFixed(1)} ${H - PAD} L${pts[0].x.toFixed(1)} ${H - PAD} Z`;
  return (
    <svg
      className="cb-progress-spark"
      data-cb="progress-spark"
      data-spark={spark}
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={H}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id={`cbp-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#cbp-${gid})`} />
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="2.4" fill={color} />
      ))}
    </svg>
  );
};

export interface CbProgressHubProps {
  /** План для adherence/весогонки; не передан — берётся из сохранённых планов. */
  plan?: CombatPlan | null;
  onBack?: () => void;
  /** Для тестов/сторис: инжектируемая «сегодня» (по умолчанию localIsoDate()). */
  todayIso?: string;
}

export const CbProgressHub: React.FC<CbProgressHubProps> = ({ plan, onBack, todayIso }) => {
  const [revision, setRevision] = useState(0);
  const [autoToday, setAutoToday] = useState(() => localIsoDate());
  const today = todayIso ?? autoToday;

  useEffect(() => {
    const bump = () => {
      setAutoToday(localIsoDate());
      setRevision((v) => v + 1);
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || WATCH_KEYS.has(e.key)) bump();
    };
    const offRuntime = onPlRuntimeSaved(bump);
    window.addEventListener('he-workout-finished', bump);
    window.addEventListener('he-combat-updated', bump);
    window.addEventListener('he-combat-weighin', bump);
    window.addEventListener('he-combat-tests-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      offRuntime();
      window.removeEventListener('he-workout-finished', bump);
      window.removeEventListener('he-combat-updated', bump);
      window.removeEventListener('he-combat-weighin', bump);
      window.removeEventListener('he-combat-tests-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const resolvedPlan = useMemo<CombatPlan | null>(() => {
    if (plan !== undefined) return plan;
    try {
      const list = loadCombatPlans();
      if (list.length) return list[0];
      return loadCombatPlan();
    } catch {
      return null;
    }
  }, [plan, revision]);

  const data = useMemo<CombatProgressHub>(() => {
    const sessions = loadSessions();
    const oneRm = loadCombat1Rm();
    const weighIns = loadWeighIns();
    const readiness = readCombatReadiness(undefined, today);
    const hrvHistory = loadHrvHistory();
    let dailyLoads: ReturnType<typeof aggregateCombatDailyLoads> = [];
    try {
      let srpeRows: unknown[] = [];
      try {
        const raw = JSON.parse(localStorage.getItem('he_srpe_sessions') || '[]');
        if (Array.isArray(raw)) srpeRows = raw;
      } catch {
        /* битый sRPE-журнал — фолбэк на дневник */
      }
      const srpeDaily = aggregateCombatDailyLoads(srpeRows);
      dailyLoads = srpeDaily.length ? srpeDaily : aggregateCombatDailyLoads(loadDiaryLogsCB());
    } catch {
      dailyLoads = [];
    }
    return buildCombatProgressHub({
      plan: resolvedPlan,
      sessions,
      oneRm,
      weighIns,
      readiness,
      hrvHistory,
      dailyLoads,
      today,
    });
  }, [resolvedPlan, revision, today]);

  const fact = data.planFact;
  const planMissing = !resolvedPlan;
  const readinessVerdict = data.readiness.active ? data.readiness.verdict : null;
  const hrvGrade = data.hrv.hasTrend ? data.hrv.grade : null;

  return (
    <div className="cb-progress-hub" data-cb="progress-hub">
      <div className="cb-progress-head" data-cb="progress-head">
        {onBack ? (
          <button
            type="button"
            className="cb-progress-back"
            data-cb="progress-back"
            onClick={onBack}
            aria-label="Назад к планировщику"
            style={{ ...BTN_GHOST, minHeight: 44, minWidth: 44, padding: '10px 14px', fontSize: 13 }}
          >
            ← Назад
          </button>
        ) : null}
        <div className="cb-progress-head-title">
          <div style={{ fontSize: 16, fontWeight: 900, color: TEXT_1, letterSpacing: -0.01 * 16 }}>📈 Прогресс</div>
          <div style={HINT_SM}>e1RM · вес и весогонка · готовность и HRV · ACWR · план vs факт · сегодня {today}</div>
        </div>
      </div>

      {!data.hasAnyData && (
        <div className="cb-progress-empty" data-cb="progress-empty-all">
          Пока нет данных для прогресса — выполните тренировку, запишите 1ПМ, вес или чек-ин готовности.
        </div>
      )}

      {/* 1. Adherence: план vs факт */}
      <SectionCard icon="🎯" title="План vs факт" subtitle="adherence: закрытые плановые дни по дневнику тренировок">
        <div data-cb="progress-adherence" className="cb-progress-stack">
          {planMissing ? (
            <Empty marker="progress-adherence-empty">
              План не выбран — adherence появится после выбора программы или сборки плана.
            </Empty>
          ) : !data.today ? (
            <Empty marker="progress-adherence-empty">Дата «сегодня» не определена — adherence не считается.</Empty>
          ) : !fact || fact.state === 'no-plan' ? (
            <Empty marker="progress-adherence-empty">
              У плана нет даты старта — adherence не считается, проценты не выдумываются.
            </Empty>
          ) : (
            <>
              {fact.state === 'no-sessions' ? (
                <Empty marker="progress-adherence-empty">
                  Пока нет тренировок в дневнике — adherence появится после первого выполненного дня.
                </Empty>
              ) : null}
              {fact.pct !== null && (
                <>
                  <div
                    data-cb="progress-adherence-summary"
                    className="cb-progress-row"
                    style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
                  >
                    <span>
                      <Highlight
                        color={
                          fact.pct >= 80
                            ? 'var(--success, #2ed573)'
                            : fact.pct < 50
                              ? 'var(--warning, #ffa502)'
                              : 'var(--accent-purple, #a78bfa)'
                        }
                      >
                        {fact.done} из {fact.plannedDue} · {fact.pct}%
                      </Highlight>
                      {fact.unlinked > 0 ? <span style={{ opacity: 0.75 }}> · вне плана: {fact.unlinked}</span> : null}
                    </span>
                  </div>
                  <div
                    className="cb-progress-bar"
                    role="progressbar"
                    aria-label="Adherence плана"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={fact.pct}
                  >
                    <span style={{ width: `${Math.max(0, Math.min(100, fact.pct))}%` }} />
                  </div>
                </>
              )}
              <div className="cb-progress-chips">
                {fact.weeks.map((wk) => (
                  <span
                    key={wk.week}
                    data-cb-week={String(wk.week)}
                    data-status={wk.status}
                    className="cb-progress-chip"
                    title={`Неделя ${wk.week} · ${WEEK_STATUS_RU[wk.status]}`}
                    style={{ color: weekStatusColor(wk.status) }}
                  >
                    Н{wk.week} · {wk.status === 'upcoming' ? '—' : `${wk.done}/${wk.due}`}
                    {wk.deload ? ' · разгрузка' : ''}
                  </span>
                ))}
              </div>
              {fact.missed.length > 0 && (
                <div data-cb="progress-adherence-missed" style={HINT_SM}>
                  <Highlight color="var(--warning, #ffa502)">пропущено:</Highlight> {fact.missed.join('; ')}
                </div>
              )}
              {data.planProgress && data.planProgress.status === 'active' && data.planProgress.currentWeek != null && (
                <div data-cb="progress-adherence-week" style={HINT_SM}>
                  Сейчас неделя {data.planProgress.currentWeek} из {data.planProgress.totalWeeks}
                  {data.planProgress.currentPhase ? ` · ${ruLabel(PHASE_RU, data.planProgress.currentPhase)}` : ''}
                  {data.planProgress.currentTaper ? ' · тапер' : ''}
                  {data.planProgress.currentDeload ? ' · разгрузка' : ''}
                  {data.planProgress.daysToFight != null && data.planProgress.daysToFight >= 0
                    ? ` · до боя ${data.planProgress.daysToFight} дн.`
                    : ''}
                </div>
              )}
            </>
          )}
        </div>
      </SectionCard>

      {/* 2. e1RM по журналу 1ПМ */}
      <SectionCard icon="🏋" title="Сила · e1RM" subtitle="лучший расчётный 1ПМ по журналу (Epley) — без нормативов">
        <div data-cb="progress-e1rm" className="cb-progress-stack">
          {data.e1rm.exercises.length === 0 ? (
            <Empty marker="progress-e1rm-empty">
              Пока нет данных 1ПМ — запишите результат тестовой недели или добавьте вручную в журнал 1ПМ.
            </Empty>
          ) : (
            data.e1rm.exercises.map((ex) => {
              const col =
                ex.trend === 'down'
                  ? 'var(--warning, #ffa502)'
                  : ex.trend === 'up'
                    ? 'var(--success, #2ed573)'
                    : 'var(--accent-purple, #a78bfa)';
              return (
                <div
                  key={ex.exerciseId}
                  data-cb="progress-e1rm-item"
                  data-exercise-id={ex.exerciseId}
                  data-trend={ex.trend ?? 'none'}
                  className="cb-progress-item"
                >
                  <div className="cb-progress-row">
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1 }}>{ex.name}</span>
                    <span
                      data-cb="progress-e1rm-best"
                      style={{ fontSize: 12.5, fontWeight: 800, color: col, fontVariantNumeric: 'tabular-nums' }}
                    >
                      {ex.bestE1rm} кг
                    </span>
                  </div>
                  <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                    лучший: {fmt1(ex.bestWeightKg)} кг × {ex.bestReps} ({ex.bestDate}) · последний: {ex.latestE1rm} кг (
                    {ex.latestDate})
                  </div>
                  {ex.series.length >= 2 ? (
                    <Sparkline
                      values={ex.series.map((p) => p.e1rm)}
                      color={col}
                      spark="e1rm"
                      label={`e1RM ${ex.name}: ${ex.pointsCount} замеров`}
                    />
                  ) : (
                    <div data-cb="progress-e1rm-single" style={HINT_SM}>
                      1 замер — тренд появится после второго.
                    </div>
                  )}
                  <div
                    data-cb="progress-e1rm-trend"
                    data-trend={ex.trend ?? 'none'}
                    style={{ ...HINT_SM, color: col, fontWeight: 700 }}
                  >
                    {ex.trend === null || ex.changeKg === null
                      ? 'Тренда нет: один замер'
                      : ex.trend === 'flat'
                        ? `Без изменений: ${ex.changeKg} кг`
                        : `${ex.changeKg > 0 ? '↑' : '↓'} ${signed(ex.changeKg)} кг` +
                          (ex.changePct != null ? ` (${signed(ex.changePct)}%)` : '')}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SectionCard>

      {/* 3. Вес и весогонка */}
      <SectionCard icon="⚖️" title="Вес и весогонка" subtitle="журнал веса · темп сгонки · отклонение от плана">
        <div data-cb="progress-weight" className="cb-progress-stack">
          {data.weight.count === 0 ? (
            <Empty marker="progress-weight-empty">
              Пока нет замеров веса — добавьте вес в замерах лагеря, и здесь появится динамика.
            </Empty>
          ) : (
            <>
              <div
                data-cb="progress-weight-latest"
                className="cb-progress-row"
                style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
              >
                <span>{fmt1(data.weight.latestKg)} кг</span>
                <span style={{ ...HINT_SM, fontWeight: 600 }}>{data.weight.latestDate ?? '—'}</span>
              </div>
              <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                {data.weight.targetKg != null ? `Цель: ${fmt1(data.weight.targetKg)} кг · ` : ''}
                {data.weight.count >= 2
                  ? `${data.weight.count} замеров`
                  : '1 замер — тренд и темп сгонки ещё не считаются'}
              </div>
              {data.weight.count >= 2 && (
                <Sparkline
                  values={data.weight.points.map((p) => p.kg)}
                  color="var(--accent-pink, #f472b6)"
                  spark="weight"
                  label={`Вес: ${data.weight.count} замеров`}
                />
              )}
              <div data-cb="progress-weight-trend" style={HINT_SM}>
                {data.weight.trendKgPerWeek != null
                  ? `Тренд: ${signed(data.weight.trendKgPerWeek, 2)} кг/нед по последним замерам, не гарантия.`
                  : data.weight.note}
              </div>
              {data.weight.cutRateKgPerWeek != null && (
                <div data-cb="progress-weight-cut" style={HINT_SM}>
                  Темп сгонки: {data.weight.cutRateKgPerWeek.toFixed(2)} кг/нед ·{' '}
                  {data.weight.cutLevel === 'cutting'
                    ? 'сгонка'
                    : data.weight.cutLevel === 'gaining'
                      ? 'набор'
                      : 'удержание'}
                  {data.weight.cutDays != null ? ` · ${data.weight.cutDays} дн.` : ''}
                </div>
              )}
              {data.weight.etaToTargetDays != null && data.weight.targetKg != null && (
                <div data-cb="progress-weight-eta" style={HINT_SM}>
                  До цели {fmt1(data.weight.targetKg)} кг ≈ {data.weight.etaToTargetDays} дн. (линейный прогноз, не
                  гарантия).
                </div>
              )}
              {data.weight.deviation && (
                <div data-cb="progress-weight-deviation" data-level={data.weight.deviation.level} style={HINT_SM}>
                  {data.weight.deviation.level === 'unknown'
                    ? data.weight.deviation.note
                    : `${data.weight.deviation.note} · план ${fmt1(data.weight.deviation.plannedKg)} кг · факт ${fmt1(
                        data.weight.deviation.actualKg,
                      )} кг${
                        data.weight.deviation.deltaKg != null ? ` · ${signed(data.weight.deviation.deltaKg, 1)} кг` : ''
                      }`}
                </div>
              )}
              {data.weight.advice && data.weight.advice.status !== 'no_data' && (
                <div data-cb="progress-weight-advice" data-status={data.weight.advice.status} style={HINT_SM}>
                  {data.weight.advice.advice}
                </div>
              )}
            </>
          )}
        </div>
      </SectionCard>

      {/* 4. Готовность и HRV */}
      <SectionCard
        icon="🫀"
        title="Готовность и HRV"
        subtitle="чек-ин на сегодня · HRV — ориентир, не медицинский прогноз"
      >
        <div data-cb="progress-readiness" className="cb-progress-stack">
          {readinessVerdict ? (
            <div data-cb="progress-readiness-verdict" data-level={readinessVerdict.level} className="cb-progress-item">
              <div className="cb-progress-row">
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: LEVEL_COLOR[readinessVerdict.level],
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  Готовность {readinessVerdict.score}/100 · {LEVEL_RU[readinessVerdict.level]}
                </span>
                {data.readiness.checkin && <span style={HINT_SM}>сон {data.readiness.checkin.sleepHours} ч</span>}
              </div>
              <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                объём ×{readinessVerdict.volumeMultiplier} · RIR{' '}
                {readinessVerdict.rirShift > 0 ? `+${readinessVerdict.rirShift}` : '0'} · вес ×
                {readinessVerdict.loadMultiplier}
              </div>
              {readinessVerdict.reasons.length > 0 && <div style={HINT_SM}>{readinessVerdict.reasons.join(' · ')}</div>}
            </div>
          ) : (
            <Empty marker="progress-readiness-empty">{data.readiness.note}</Empty>
          )}
        </div>

        <div data-cb="progress-hrv" className="cb-progress-stack" style={{ marginTop: 8 }}>
          {data.hrv.readings === 0 ? (
            <Empty marker="progress-hrv-empty">
              Пока нет HRV-замеров — утренний RMSSD появится здесь после записи.
            </Empty>
          ) : !hrvGrade ? (
            <div data-cb="progress-hrv-insufficient" className="cb-progress-item" style={HINT_SM}>
              HRV {data.hrv.last != null ? `${data.hrv.last} мс` : '—'} · {data.hrv.note}
            </div>
          ) : (
            <div data-cb="progress-hrv-summary" data-grade={hrvGrade} className="cb-progress-item">
              <div className="cb-progress-row">
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: HRV_GRADE_COLOR[hrvGrade],
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  HRV {data.hrv.last ?? '—'} мс · {HRV_GRADE_RU[hrvGrade]}
                </span>
                <span style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                  ср {data.hrv.mean ?? '—'} ± {data.hrv.sd ?? '—'} мс
                </span>
              </div>
              {data.hrv.ewma != null && (
                <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>EWMA {data.hrv.ewma} мс</div>
              )}
              <div style={HINT_SM}>{data.hrv.note}</div>
              {data.hrv.lnRmssd && (
                <div data-cb="progress-hrv-lnrmssd" style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                  lnRMSSD {data.hrv.lnRmssd.lnRmssd.toFixed(2)} · SWC ±{data.hrv.lnRmssd.swc.toFixed(2)} ·{' '}
                  {data.hrv.lnRmssd.status === 'above'
                    ? 'выше обычного'
                    : data.hrv.lnRmssd.status === 'below'
                      ? 'ниже обычного'
                      : 'в обычном диапазоне'}
                </div>
              )}
            </div>
          )}
        </div>
      </SectionCard>

      {/* 5. ACWR */}
      <SectionCard
        icon="📊"
        title="Нагрузка · ACWR"
        subtitle="7/28 дней по sRPE × минуты · ориентир, не прогноз травмы"
      >
        <div data-cb="progress-acwr" className="cb-progress-stack">
          {!data.acwr.latest ? (
            <Empty marker="progress-acwr-empty">{data.acwr.note}</Empty>
          ) : (
            <>
              <div data-cb="progress-acwr-latest" data-zone={data.acwr.latest.zone} className="cb-progress-row">
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: ACWR_ZONE_COLOR[data.acwr.latest.zone],
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  ACWR {data.acwr.latest.ratio.toFixed(2)} · {ACWR_ZONE_RU[data.acwr.latest.zone]}
                </span>
                <span style={HINT_SM}>{data.acwr.latest.date}</span>
              </div>
              {data.acwr.points.length >= 2 && (
                <Sparkline
                  values={data.acwr.points.map((p) => p.ratio)}
                  color="var(--accent-cyan, #38bdf8)"
                  spark="acwr"
                  label={`ACWR 7/28: ${data.acwr.points.length} точек`}
                />
              )}
              <div style={HINT_SM}>{data.acwr.note}</div>
            </>
          )}
        </div>
      </SectionCard>
    </div>
  );
};
