/** StudioJointLoadCard.tsx — J-05: JSI/нагрузка и корреляции.
 *
 * Карточка-контейнер студии суставов: читает дневник симптомов
 * (`he_joint_symptom_log_v1`), дневник тренировок (`he_workout_log_v2`) и сон
 * (`he_sleep_diary`, при пустоте — фолбэк на `he_studio_checkin_v1`), строит
 * теплокарту суставов за 7 дней, недельную нагрузку за 4 недели, корреляции
 * боль↔сон↔нагрузка и предупреждения через `joint-load-insights.engine`.
 * Только scoped-классы `.tstudio-jload-*` и токены темы; корреляция ≠ причина,
 * ориентир, не диагноз.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { JOINT_SYMPTOM_LOG_KEY, loadJointSymptomLog } from '../../../engines/studios/joint-symptom-log.engine';
import {
  buildJointLoadInsights,
  type JointHeatmapRow,
  type JointLoadAlertTone,
  type JointLoadCorrelation,
  type JointLoadInsightsResult,
  type JointLoadLevel,
  type JointLoadSleep,
  type JointLoadWorkout,
  type JointLoadWorkoutExercise,
  type JointLoadWorkoutSet,
  type JointWeeklyLoad,
} from '../../../engines/studios/joint-load-insights.engine';
import { BarChart, EmptyState, LedgerTable, Note, StatusTag, Worksheet, type LedgerColumn } from './StudioKit';
import './StudioJointLoadCard.css';

const WORKOUT_LOG_KEY = 'he_workout_log_v2';
const SLEEP_DIARY_KEY = 'he_sleep_diary';
const CHECKIN_KEY = 'he_studio_checkin_v1';
const INTEL_UPDATED_EVENT = 'he-intel-updated';
const DASH = '—';

const LEVEL_META: Record<JointLoadLevel, { label: string; tone: 'neutral' | 'ok' | 'warn' | 'danger' | 'signal' }> = {
  0: { label: 'нет', tone: 'neutral' },
  1: { label: 'низкая', tone: 'ok' },
  2: { label: 'умеренная', tone: 'signal' },
  3: { label: 'высокая', tone: 'warn' },
  4: { label: 'пик', tone: 'danger' },
};

const DISCLAIMER_NOTE =
  'Пороги боли 7/4 — из существующих модулей (pain-insights/joint-symptom-log); порог перегруза 1.5× — эвристика приложения; корреляция не означает причину; ориентир, не диагноз.';

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function fmtNum(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function fmtDateShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : iso;
}

function fmtWeekRange(weekStart: string): string {
  return `${fmtDateShort(weekStart)}–${fmtDateShort(shiftIsoDate(weekStart, 6))}`;
}

function fmtR(r: number | null): string {
  return r === null || !Number.isFinite(r) ? DASH : r.toFixed(2);
}

/* ── Чтение localStorage (guarded) ───────────────────────────────────────── */

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    /* приватный режим / SSR — читаем как пусто */
    return null;
  }
}

function readWorkoutLog(): JointLoadWorkout[] {
  const raw = readStorage(WORKOUT_LOG_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: JointLoadWorkout[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { date?: unknown; exercises?: unknown };
      if (typeof rec.date !== 'string' || !rec.date.trim()) continue;
      const rawExercises: unknown[] = Array.isArray(rec.exercises) ? rec.exercises : [];
      const exercises: JointLoadWorkoutExercise[] = [];
      for (const exRaw of rawExercises) {
        if (!exRaw || typeof exRaw !== 'object') continue;
        const ex = exRaw as {
          exerciseName?: unknown;
          name?: unknown;
          muscleGroup?: unknown;
          sets?: unknown;
        };
        const rawSets: unknown[] = Array.isArray(ex.sets) ? ex.sets : [];
        const sets: JointLoadWorkoutSet[] = [];
        for (const setRaw of rawSets) {
          if (!setRaw || typeof setRaw !== 'object') continue;
          const st = setRaw as { weightKg?: unknown; weight?: unknown; reps?: unknown };
          const weight = finiteNumber(st.weightKg) ?? finiteNumber(st.weight);
          const reps = finiteNumber(st.reps);
          const set: JointLoadWorkoutSet = {};
          if (weight !== null) set.weightKg = weight;
          if (reps !== null) set.reps = reps;
          sets.push(set);
        }
        exercises.push({
          exerciseName: typeof ex.exerciseName === 'string' ? ex.exerciseName : undefined,
          name: typeof ex.name === 'string' ? ex.name : undefined,
          muscleGroup: typeof ex.muscleGroup === 'string' ? ex.muscleGroup : undefined,
          sets,
        });
      }
      out.push({ date: rec.date, exercises });
    }
    return out;
  } catch {
    /* битый JSON дневника — работаем без тренировок */
    return [];
  }
}

function parseSleepDiary(raw: string | null): JointLoadSleep[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: JointLoadSleep[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { date?: unknown; hours?: unknown };
      if (typeof rec.date !== 'string' || !rec.date.trim()) continue;
      const hours = finiteNumber(rec.hours);
      if (hours === null) continue;
      out.push({ date: rec.date, hours });
    }
    return out;
  } catch {
    /* битый JSON дневника сна — пробуем фолбэк на чек-ины */
    return [];
  }
}

function parseCheckinSleep(raw: string | null): JointLoadSleep[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const list: unknown[] = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
    const out: JointLoadSleep[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { date?: unknown; input?: unknown };
      if (typeof rec.date !== 'string' || !rec.date.trim()) continue;
      if (!rec.input || typeof rec.input !== 'object') continue;
      const hours = finiteNumber((rec.input as { sleepHours?: unknown }).sleepHours);
      if (hours === null) continue;
      out.push({ date: rec.date, hours });
    }
    return out;
  } catch {
    /* битый JSON чек-инов — работаем без сна */
    return [];
  }
}

/* ── Карточка ────────────────────────────────────────────────────────────── */

export const StudioJointLoadCard: React.FC<{ joint?: string }> = ({ joint }) => {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === WORKOUT_LOG_KEY ||
        event.key === SLEEP_DIARY_KEY ||
        event.key === CHECKIN_KEY ||
        event.key === JOINT_SYMPTOM_LOG_KEY
      ) {
        bump();
      }
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') bump();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      window.addEventListener('focus', bump);
      // JointMasterCard после записи симптома шлёт notifyIntelUpdated() → обновляемся сразу.
      window.addEventListener(INTEL_UPDATED_EVENT, bump);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('focus', bump);
        window.removeEventListener(INTEL_UPDATED_EVENT, bump);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, []);

  const model: JointLoadInsightsResult = useMemo(() => {
    const sleepDiary = parseSleepDiary(readStorage(SLEEP_DIARY_KEY));
    const sleep = sleepDiary.length > 0 ? sleepDiary : parseCheckinSleep(readStorage(CHECKIN_KEY));
    return buildJointLoadInsights(
      {
        today: localIsoDate(),
        symptoms: loadJointSymptomLog(),
        workouts: readWorkoutLog(),
        sleep,
      },
      { selectedJoint: joint ?? null },
    );
  }, [tick, joint]);

  const selectedJoint = typeof joint === 'string' ? joint.trim() : '';
  const { heatmap, weeklyJointLoad, weeklyTotals, correlations, alerts, hasData } = model;

  const heatColumns: LedgerColumn<JointHeatmapRow>[] = [
    {
      key: 'joint',
      label: 'Сустав',
      render: (row) => {
        const isCurrent = selectedJoint.length > 0 && row.joint === selectedJoint;
        return (
          <span className="tstudio-jload-joint">
            <span>{row.label}</span>
            {isCurrent ? (
              <span aria-current="true" className="tstudio-jload-current">
                <StatusTag tone="signal">текущий</StatusTag>
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'painLatest',
      label: 'Боль (посл.)',
      align: 'right',
      render: (row) => (row.painLatest ? `${fmtNum(row.painLatest.pain, 0)}/10` : DASH),
    },
    {
      key: 'painAvg7d',
      label: 'Боль 7д (ср.)',
      align: 'right',
      render: (row) => (row.painAvg7d !== null ? `${fmtNum(row.painAvg7d, 1)}/10` : DASH),
    },
    {
      key: 'load7d',
      label: 'Нагрузка 7д',
      align: 'right',
      render: (row) => fmtNum(row.load7d, 1),
    },
    {
      key: 'sets7d',
      label: 'Сеты 7д',
      align: 'right',
      render: (row) => fmtNum(row.sets7d, 0),
    },
    {
      key: 'level',
      label: 'Уровень',
      render: (row) => <StatusTag tone={LEVEL_META[row.level].tone}>{LEVEL_META[row.level].label}</StatusTag>,
    },
  ];

  const weekColumns: LedgerColumn<JointWeeklyLoad>[] = [
    { key: 'weekStart', label: 'Неделя', render: (week) => fmtWeekRange(week.weekStart) },
    { key: 'totalLoad', label: 'Нагрузка', align: 'right', render: (week) => fmtNum(week.totalLoad, 1) },
    { key: 'sets', label: 'Сеты', align: 'right', render: (week) => fmtNum(week.sets, 0) },
    { key: 'sessions', label: 'Сессии', align: 'right', render: (week) => fmtNum(week.sessions, 0) },
  ];

  const corrColumns: LedgerColumn<JointLoadCorrelation>[] = [
    { key: 'label', label: 'Связь', render: (corr) => corr.label },
    { key: 'r', label: 'r', align: 'right', render: (corr) => fmtR(corr.r) },
    { key: 'n', label: 'n', align: 'right', render: (corr) => fmtNum(corr.n, 0) },
    { key: 'text', label: 'Интерпретация', render: (corr) => corr.text },
  ];

  const barData = weeklyTotals.map((week) => ({
    label: fmtDateShort(week.weekStart),
    value: week.load,
  }));

  const alertTone = (tone: JointLoadAlertTone): 'danger' | 'warn' | 'neutral' => {
    if (tone === 'danger') return 'danger';
    if (tone === 'warn') return 'warn';
    return 'neutral';
  };

  return (
    <Worksheet
      label="JSI и корреляции"
      desc="Теплокарта суставов за 7 дней, недельная нагрузка, корреляции боль↔сон↔нагрузка; корреляция ≠ причина, не диагноз"
    >
      {!hasData ? (
        <>
          <EmptyState
            title="Нет данных для корреляций"
            hint="Добавьте чек-ины боли и тренировки в дневник — карточка посчитает нагрузку и связи."
          />
          <Note>{DISCLAIMER_NOTE}</Note>
        </>
      ) : (
        <div className="tstudio-jload">
          <div className="tstudio-jload-block">
            <h3 className="tstudio-jload-sub">Теплокарта суставов · 7 дней</h3>
            <LedgerTable
              ariaLabel="Теплокарта суставов за 7 дней"
              columns={heatColumns}
              rows={heatmap}
              rowKey={(row) => row.joint}
              activeKey={selectedJoint || undefined}
            />
          </div>

          <div className="tstudio-jload-block">
            <h3 className="tstudio-jload-sub">Недельная нагрузка · 4 недели</h3>
            <BarChart
              data={barData}
              ariaLabel="Недельная нагрузка за 4 недели"
              formatValue={(value) => `${fmtNum(value, 0)} у.е.`}
            />
            <LedgerTable
              ariaLabel="Недельная нагрузка по неделям"
              columns={weekColumns}
              rows={weeklyJointLoad}
              rowKey={(week) => week.weekStart}
            />
          </div>

          <div className="tstudio-jload-block">
            <h3 className="tstudio-jload-sub">Корреляции боль ↔ сон ↔ нагрузка</h3>
            <LedgerTable
              ariaLabel="Корреляции боль ↔ сон ↔ нагрузка"
              columns={corrColumns}
              rows={correlations}
              rowKey={(corr) => corr.id}
            />
            <p className="tstudio-small tstudio-muted tstudio-jload-caption">
              Связь по дням за 28 дней: корреляция ≠ причина и не доказывает воздействие.
            </p>
          </div>

          {alerts.length > 0 ? (
            <div className="tstudio-jload-alerts" role="group" aria-label="Предупреждения по боли и нагрузке">
              {alerts.map((alert) => (
                <Note key={alert.id} tone={alertTone(alert.tone)}>
                  {alert.text}
                </Note>
              ))}
            </div>
          ) : (
            <Note>Явных сигналов перегруза нет.</Note>
          )}

          <Note>{DISCLAIMER_NOTE}</Note>
          <p className="tstudio-small tstudio-muted tstudio-jload-caption">
            Нагрузка — относительная метрика: подход = вес × повторы (при весе тела 0 кг — повторы). Привязка упражнений
            к суставам — эвристика приложения, ориентир.
          </p>
        </div>
      )}
    </Worksheet>
  );
};

export default React.memo(StudioJointLoadCard);
