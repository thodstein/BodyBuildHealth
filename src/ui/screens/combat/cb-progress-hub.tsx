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
import {
  readCombatReadiness,
  loadCombatReadinessHistory,
  COMBAT_READINESS_KEY,
  COMBAT_READINESS_HISTORY_KEY,
} from '../../../engines/combat/combat-readiness.engine';
import { loadHrvHistory } from '../../../engines/combat/combat-monitoring.engine';
import { loadDiaryLogsCB } from '../../../engines/combat/combat-diary.engine';
import type { AcwrZone } from '../../../engines/combat/combat-graphs';
import type { CombatPlanFactWeekStatus } from '../../../engines/combat/combat-plan-fact.engine';
import type { CombatReadinessLevel } from '../../../engines/combat/combat-readiness.engine';
import { localIsoDate } from '../../../core/local-date';
import { onPlRuntimeSaved } from '../../../core/pl-runtime-events';
import { BTN_GHOST, HINT_SM, Highlight, PHASE_RU, SectionCard, TEXT_1, ruLabel } from './CombatUI';
import { useCombatI18n } from './combat-i18n';

type CombatL = (ru: string, en: string) => string;

const WATCH_KEYS = new Set([
  'he_workout_log_v2',
  COMBAT_1RM_KEY,
  COMBAT_WIGHINS_KEY,
  COMBAT_READINESS_KEY,
  COMBAT_READINESS_HISTORY_KEY,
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

const LEVEL_COLOR: Record<CombatReadinessLevel, string> = {
  green: 'var(--success, #2ed573)',
  yellow: 'var(--warning, #ffa502)',
  red: 'var(--danger, #ff4757)',
};

const readinessLevelLabel = (level: CombatReadinessLevel, L: CombatL): string => {
  if (level === 'green') return L('зелёная', 'green');
  if (level === 'yellow') return L('жёлтая', 'yellow');
  return L('красная', 'red');
};

const HRV_GRADE_COLOR: Record<'optimal' | 'caution' | 'dangerous', string> = {
  optimal: 'var(--success, #2ed573)',
  caution: 'var(--warning, #ffa502)',
  dangerous: 'var(--danger, #ff4757)',
};

const hrvGradeLabel = (grade: 'optimal' | 'caution' | 'dangerous', L: CombatL): string => {
  if (grade === 'optimal') return L('в норме', 'normal');
  if (grade === 'caution') return L('снижен', 'reduced');
  return L('ниже базы', 'below baseline');
};

const ACWR_ZONE_COLOR: Record<AcwrZone, string> = {
  optimal: 'var(--success, #2ed573)',
  caution: 'var(--warning, #ffa502)',
  dangerous: 'var(--danger, #ff4757)',
  undertrained: 'var(--info, #1e90ff)',
};

const acwrZoneLabel = (zone: AcwrZone, L: CombatL): string => {
  if (zone === 'optimal') return L('оптимум 0.8–1.3', 'optimal 0.8–1.3');
  if (zone === 'caution') return L('пограничная 1.3–1.5', 'borderline 1.3–1.5');
  if (zone === 'dangerous') return L('перегруз >1.5', 'overload >1.5');
  return L('недогруз <0.8', 'underload <0.8');
};

const weekStatusLabel = (s: CombatPlanFactWeekStatus, L: CombatL): string => {
  if (s === 'done') return L('выполнена', 'done');
  if (s === 'behind') return L('отставание', 'behind');
  if (s === 'in-progress') return L('идёт', 'in progress');
  return L('впереди', 'upcoming');
};

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  transmutation: 'Transmutation',
  realization: 'Realization',
  gpp: 'GPP',
  power: 'Power',
  taper: 'Taper',
  deload: 'Deload',
  conjugate: 'Conjugate',
  transition: 'Transition',
  intensification: 'Intensification',
  peaking: 'Peaking',
};

const phaseLabel = (phase: string, L: CombatL): string => {
  const ru = ruLabel(PHASE_RU, phase);
  return L(ru, PHASE_EN[phase] ?? ru);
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
  const { L } = useCombatI18n();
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
    const readinessHistory = loadCombatReadinessHistory();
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
      readinessHistory,
      hrvHistory,
      dailyLoads,
      today,
    });
  }, [resolvedPlan, revision, today]);

  const fact = data.planFact;
  const planMissing = !resolvedPlan;
  const readinessVerdict = data.readiness.active ? data.readiness.verdict : null;
  const readinessHistory = data.readiness.history;
  const readinessLatestLevel =
    readinessHistory.points.length > 0 ? readinessHistory.points[readinessHistory.points.length - 1].level : 'green';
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
            aria-label={L('Назад к планировщику', 'Back to planner')}
            style={{ ...BTN_GHOST, minHeight: 44, minWidth: 44, padding: '10px 14px', fontSize: 13 }}
          >
            {L('← Назад', '← Back')}
          </button>
        ) : null}
        <div className="cb-progress-head-title">
          <div style={{ fontSize: 16, fontWeight: 900, color: TEXT_1, letterSpacing: -0.01 * 16 }}>
            {L('📈 Прогресс', '📈 Progress')}
          </div>
          <div style={HINT_SM}>
            {L(
              'e1RM · вес и весогонка · готовность и HRV · ACWR · план vs факт',
              'e1RM · weight & weight cut · readiness & HRV · ACWR · plan vs fact',
            )}{' '}
            · {L('сегодня', 'today')} {today}
          </div>
        </div>
      </div>

      {!data.hasAnyData && (
        <div className="cb-progress-empty" data-cb="progress-empty-all">
          {L(
            'Пока нет данных для прогресса — выполните тренировку, запишите 1ПМ, вес или чек-ин готовности.',
            'No progress data yet — log a workout, a 1RM, a weigh-in or a readiness check-in.',
          )}
        </div>
      )}

      {/* 1. Adherence: план vs факт */}
      <SectionCard
        icon="🎯"
        title={L('План vs факт', 'Plan vs fact')}
        subtitle={L(
          'adherence: закрытые плановые дни по дневнику тренировок',
          'adherence: planned days closed by the workout log',
        )}
      >
        <div data-cb="progress-adherence" className="cb-progress-stack">
          {planMissing ? (
            <Empty marker="progress-adherence-empty">
              {L(
                'План не выбран — adherence появится после выбора программы или сборки плана.',
                'No plan selected — adherence will appear after choosing a program or building a plan.',
              )}
            </Empty>
          ) : !data.today ? (
            <Empty marker="progress-adherence-empty">
              {L(
                'Дата «сегодня» не определена — adherence не считается.',
                'Today’s date is unknown — adherence is not calculated.',
              )}
            </Empty>
          ) : !fact || fact.state === 'no-plan' ? (
            <Empty marker="progress-adherence-empty">
              {L(
                'У плана нет даты старта — adherence не считается, проценты не выдумываются.',
                'The plan has no start date — adherence is not calculated and percentages are not invented.',
              )}
            </Empty>
          ) : (
            <>
              {fact.state === 'no-sessions' ? (
                <Empty marker="progress-adherence-empty">
                  {L(
                    'Пока нет тренировок в дневнике — adherence появится после первого выполненного дня.',
                    'No workouts in the log yet — adherence will appear after the first completed day.',
                  )}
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
                        {fact.done} {L('из', 'of')} {fact.plannedDue} · {fact.pct}%
                      </Highlight>
                      {fact.unlinked > 0 ? (
                        <span style={{ opacity: 0.75 }}>
                          {' '}
                          · {L(`вне плана: ${fact.unlinked}`, `off-plan: ${fact.unlinked}`)}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div
                    className="cb-progress-bar"
                    role="progressbar"
                    aria-label={L('Adherence плана', 'Plan adherence')}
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
                    title={L(
                      `Неделя ${wk.week} · ${weekStatusLabel(wk.status, L)}`,
                      `Week ${wk.week} · ${weekStatusLabel(wk.status, L)}`,
                    )}
                    style={{ color: weekStatusColor(wk.status) }}
                  >
                    {L(`Н${wk.week}`, `W${wk.week}`)} · {wk.status === 'upcoming' ? '—' : `${wk.done}/${wk.due}`}
                    {wk.deload ? ` · ${L('разгрузка', 'deload')}` : ''}
                  </span>
                ))}
              </div>
              {fact.missed.length > 0 && (
                <div data-cb="progress-adherence-missed" style={HINT_SM}>
                  <Highlight color="var(--warning, #ffa502)">{L('пропущено:', 'missed:')}</Highlight>{' '}
                  {fact.missed.join('; ')}
                </div>
              )}
              {data.planProgress && data.planProgress.status === 'active' && data.planProgress.currentWeek != null && (
                <div data-cb="progress-adherence-week" style={HINT_SM}>
                  {L(
                    `Сейчас неделя ${data.planProgress.currentWeek} из ${data.planProgress.totalWeeks}`,
                    `Current week ${data.planProgress.currentWeek} of ${data.planProgress.totalWeeks}`,
                  )}
                  {data.planProgress.currentPhase ? ` · ${phaseLabel(data.planProgress.currentPhase, L)}` : ''}
                  {data.planProgress.currentTaper ? ` · ${L('тапер', 'taper')}` : ''}
                  {data.planProgress.currentDeload ? ` · ${L('разгрузка', 'deload')}` : ''}
                  {data.planProgress.daysToFight != null && data.planProgress.daysToFight >= 0
                    ? ` · ${L(`до боя ${data.planProgress.daysToFight} дн.`, `${data.planProgress.daysToFight} d to fight`)}`
                    : ''}
                </div>
              )}
            </>
          )}
        </div>
      </SectionCard>

      {/* 2. e1RM по журналу 1ПМ */}
      <SectionCard
        icon="🏋"
        title={L('Сила · e1RM', 'Strength · e1RM')}
        subtitle={L(
          'лучший расчётный 1ПМ по журналу (Epley) — без нормативов',
          'best estimated 1RM from the log (Epley) — no standards',
        )}
      >
        <div data-cb="progress-e1rm" className="cb-progress-stack">
          {data.e1rm.exercises.length === 0 ? (
            <Empty marker="progress-e1rm-empty">
              {L(
                'Пока нет данных 1ПМ — запишите результат тестовой недели или добавьте вручную в журнал 1ПМ.',
                'No 1RM data yet — record a test-week result or add one manually to the 1RM log.',
              )}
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
                      {ex.bestE1rm} {L('кг', 'kg')}
                    </span>
                  </div>
                  <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                    {L(
                      `лучший: ${fmt1(ex.bestWeightKg)} кг × ${ex.bestReps} (${ex.bestDate}) · последний: ${ex.latestE1rm} кг (${ex.latestDate})`,
                      `best: ${fmt1(ex.bestWeightKg)} kg × ${ex.bestReps} (${ex.bestDate}) · latest: ${ex.latestE1rm} kg (${ex.latestDate})`,
                    )}
                  </div>
                  {ex.series.length >= 2 ? (
                    <Sparkline
                      values={ex.series.map((p) => p.e1rm)}
                      color={col}
                      spark="e1rm"
                      label={L(
                        `e1RM ${ex.name}: ${ex.pointsCount} замеров`,
                        `e1RM ${ex.name}: ${ex.pointsCount} measurements`,
                      )}
                    />
                  ) : (
                    <div data-cb="progress-e1rm-single" style={HINT_SM}>
                      {L(
                        '1 замер — тренд появится после второго.',
                        '1 measurement — the trend will appear after the second.',
                      )}
                    </div>
                  )}
                  <div
                    data-cb="progress-e1rm-trend"
                    data-trend={ex.trend ?? 'none'}
                    style={{ ...HINT_SM, color: col, fontWeight: 700 }}
                  >
                    {ex.trend === null || ex.changeKg === null
                      ? L('Тренда нет: один замер', 'No trend: a single measurement')
                      : ex.trend === 'flat'
                        ? L(`Без изменений: ${ex.changeKg} кг`, `Unchanged: ${ex.changeKg} kg`)
                        : `${ex.changeKg > 0 ? '↑' : '↓'} ${signed(ex.changeKg)} ${L('кг', 'kg')}` +
                          (ex.changePct != null ? ` (${signed(ex.changePct)}%)` : '')}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SectionCard>

      {/* 3. Вес и весогонка */}
      <SectionCard
        icon="⚖️"
        title={L('Вес и весогонка', 'Weight & weight cut')}
        subtitle={L('журнал веса · темп сгонки · отклонение от плана', 'weigh-in log · cut rate · deviation from plan')}
      >
        <div data-cb="progress-weight" className="cb-progress-stack">
          {data.weight.count === 0 ? (
            <Empty marker="progress-weight-empty">
              {L(
                'Пока нет замеров веса — добавьте вес в замерах лагеря, и здесь появится динамика.',
                'No weigh-ins yet — add your weight in camp measurements and trends will appear here.',
              )}
            </Empty>
          ) : (
            <>
              <div
                data-cb="progress-weight-latest"
                className="cb-progress-row"
                style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1, fontVariantNumeric: 'tabular-nums' }}
              >
                <span>
                  {fmt1(data.weight.latestKg)} {L('кг', 'kg')}
                </span>
                <span style={{ ...HINT_SM, fontWeight: 600 }}>{data.weight.latestDate ?? '—'}</span>
              </div>
              <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                {data.weight.targetKg != null
                  ? `${L(`Цель: ${fmt1(data.weight.targetKg)} кг`, `Target: ${fmt1(data.weight.targetKg)} kg`)} · `
                  : ''}
                {data.weight.count >= 2
                  ? L(`${data.weight.count} замеров`, `${data.weight.count} weigh-ins`)
                  : L(
                      '1 замер — тренд и темп сгонки ещё не считаются',
                      '1 weigh-in — trend and cut rate are not calculated yet',
                    )}
              </div>
              {data.weight.count >= 2 && (
                <Sparkline
                  values={data.weight.points.map((p) => p.kg)}
                  color="var(--accent-pink, #f472b6)"
                  spark="weight"
                  label={L(`Вес: ${data.weight.count} замеров`, `Weight: ${data.weight.count} weigh-ins`)}
                />
              )}
              <div data-cb="progress-weight-trend" style={HINT_SM}>
                {data.weight.trendKgPerWeek != null
                  ? L(
                      `Тренд: ${signed(data.weight.trendKgPerWeek, 2)} кг/нед по последним замерам, не гарантия.`,
                      `Trend: ${signed(data.weight.trendKgPerWeek, 2)} kg/week from recent weigh-ins, not a guarantee.`,
                    )
                  : data.weight.note}
              </div>
              {data.weight.cutRateKgPerWeek != null && (
                <div data-cb="progress-weight-cut" style={HINT_SM}>
                  {L('Темп сгонки:', 'Cut rate:')} {data.weight.cutRateKgPerWeek.toFixed(2)} {L('кг/нед', 'kg/week')} ·{' '}
                  {data.weight.cutLevel === 'cutting'
                    ? L('сгонка', 'cutting')
                    : data.weight.cutLevel === 'gaining'
                      ? L('набор', 'gaining')
                      : L('удержание', 'maintenance')}
                  {data.weight.cutDays != null ? ` · ${data.weight.cutDays} ${L('дн.', 'd')}` : ''}
                </div>
              )}
              {data.weight.etaToTargetDays != null && data.weight.targetKg != null && (
                <div data-cb="progress-weight-eta" style={HINT_SM}>
                  {L(
                    `До цели ${fmt1(data.weight.targetKg)} кг ≈ ${data.weight.etaToTargetDays} дн. (линейный прогноз, не гарантия).`,
                    `To target ${fmt1(data.weight.targetKg)} kg ≈ ${data.weight.etaToTargetDays} d (linear projection, not a guarantee).`,
                  )}
                </div>
              )}
              {data.weight.deviation && (
                <div data-cb="progress-weight-deviation" data-level={data.weight.deviation.level} style={HINT_SM}>
                  {data.weight.deviation.level === 'unknown'
                    ? data.weight.deviation.note
                    : `${data.weight.deviation.note} · ${L('план', 'plan')} ${fmt1(data.weight.deviation.plannedKg)} ${L('кг', 'kg')} · ${L('факт', 'actual')} ${fmt1(
                        data.weight.deviation.actualKg,
                      )} ${L('кг', 'kg')}${
                        data.weight.deviation.deltaKg != null
                          ? ` · ${signed(data.weight.deviation.deltaKg, 1)} ${L('кг', 'kg')}`
                          : ''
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
        title={L('Готовность и HRV', 'Readiness & HRV')}
        subtitle={L(
          'чек-ин на сегодня · HRV — ориентир, не медицинский прогноз',
          'check-in for today · HRV is a guide, not a medical forecast',
        )}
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
                  {L('Готовность', 'Readiness')} {readinessVerdict.score}/100 ·{' '}
                  {readinessLevelLabel(readinessVerdict.level, L)}
                </span>
                {data.readiness.checkin && (
                  <span style={HINT_SM}>
                    {L(`сон ${data.readiness.checkin.sleepHours} ч`, `sleep ${data.readiness.checkin.sleepHours} h`)}
                  </span>
                )}
              </div>
              <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                {L(
                  `объём ×${readinessVerdict.volumeMultiplier} · RIR ${readinessVerdict.rirShift > 0 ? `+${readinessVerdict.rirShift}` : '0'} · вес ×${readinessVerdict.loadMultiplier}`,
                  `volume ×${readinessVerdict.volumeMultiplier} · RIR ${readinessVerdict.rirShift > 0 ? `+${readinessVerdict.rirShift}` : '0'} · load ×${readinessVerdict.loadMultiplier}`,
                )}
              </div>
              {readinessVerdict.reasons.length > 0 && <div style={HINT_SM}>{readinessVerdict.reasons.join(' · ')}</div>}
            </div>
          ) : (
            <Empty marker="progress-readiness-empty">{data.readiness.note}</Empty>
          )}
          <div data-cb="progress-readiness-history" className="cb-progress-stack">
            {readinessHistory.count >= 2 ? (
              <>
                <div data-cb="progress-readiness-spark">
                  <Sparkline
                    values={readinessHistory.points.map((p) => p.score)}
                    color={LEVEL_COLOR[readinessLatestLevel]}
                    label={L('Динамика готовности по чек-инам', 'Readiness trend across check-ins')}
                    spark="readiness"
                  />
                </div>
                {readinessHistory.average7d != null && (
                  <div data-cb="progress-readiness-avg7d" style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                    {L('среднее за 7 дн.:', '7-day average:')} {fmt1(readinessHistory.average7d)}
                  </div>
                )}
                <div
                  data-cb="progress-readiness-trend"
                  data-trend={readinessHistory.trend ?? 'none'}
                  style={{ ...HINT_SM, fontWeight: 700 }}
                >
                  {readinessHistory.trend === 'up'
                    ? L('↑ растёт', '↑ rising')
                    : readinessHistory.trend === 'down'
                      ? L('↓ снижается', '↓ falling')
                      : L('→ без изменений', '→ unchanged')}
                </div>
                <div data-cb="progress-readiness-history-note" style={HINT_SM}>
                  {readinessHistory.note}
                </div>
              </>
            ) : (
              <Empty marker="progress-readiness-history-empty">{readinessHistory.note}</Empty>
            )}
          </div>
        </div>

        <div data-cb="progress-hrv" className="cb-progress-stack" style={{ marginTop: 8 }}>
          {data.hrv.readings === 0 ? (
            <Empty marker="progress-hrv-empty">
              {L(
                'Пока нет HRV-замеров — утренний RMSSD появится здесь после записи.',
                'No HRV readings yet — morning RMSSD will appear here after you log it.',
              )}
            </Empty>
          ) : !hrvGrade ? (
            <div data-cb="progress-hrv-insufficient" className="cb-progress-item" style={HINT_SM}>
              HRV {data.hrv.last != null ? `${data.hrv.last} ${L('мс', 'ms')}` : '—'} · {data.hrv.note}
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
                  HRV {data.hrv.last ?? '—'} {L('мс', 'ms')} · {hrvGradeLabel(hrvGrade, L)}
                </span>
                <span style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                  {L('ср', 'avg')} {data.hrv.mean ?? '—'} ± {data.hrv.sd ?? '—'} {L('мс', 'ms')}
                </span>
              </div>
              {data.hrv.ewma != null && (
                <div style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                  EWMA {data.hrv.ewma} {L('мс', 'ms')}
                </div>
              )}
              <div style={HINT_SM}>{data.hrv.note}</div>
              {data.hrv.lnRmssd && (
                <div data-cb="progress-hrv-lnrmssd" style={{ ...HINT_SM, fontVariantNumeric: 'tabular-nums' }}>
                  lnRMSSD {data.hrv.lnRmssd.lnRmssd.toFixed(2)} · SWC ±{data.hrv.lnRmssd.swc.toFixed(2)} ·{' '}
                  {data.hrv.lnRmssd.status === 'above'
                    ? L('выше обычного', 'above usual')
                    : data.hrv.lnRmssd.status === 'below'
                      ? L('ниже обычного', 'below usual')
                      : L('в обычном диапазоне', 'within usual range')}
                </div>
              )}
            </div>
          )}
        </div>
      </SectionCard>

      {/* 5. ACWR */}
      <SectionCard
        icon="📊"
        title={L('Нагрузка · ACWR', 'Load · ACWR')}
        subtitle={L(
          '7/28 дней по sRPE × минуты · ориентир, не прогноз травмы',
          '7/28 days by sRPE × minutes · a guide, not an injury forecast',
        )}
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
                  ACWR {data.acwr.latest.ratio.toFixed(2)} · {acwrZoneLabel(data.acwr.latest.zone, L)}
                </span>
                <span style={HINT_SM}>{data.acwr.latest.date}</span>
              </div>
              {data.acwr.points.length >= 2 && (
                <Sparkline
                  values={data.acwr.points.map((p) => p.ratio)}
                  color="var(--accent-cyan, #38bdf8)"
                  spark="acwr"
                  label={L(
                    `ACWR 7/28: ${data.acwr.points.length} точек`,
                    `ACWR 7/28: ${data.acwr.points.length} points`,
                  )}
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
