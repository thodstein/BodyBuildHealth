import React, { useMemo, useState } from 'react';
import './library-zone.css';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import {
  getTrainingMethods,
  getVolumeReferences,
  getVolumeByMuscle,
  getSplitVisuals,
  type TrainingMethod,
} from '../../../engines/training-methodology.engine';
import type { Exercise, TrainingOutput, WorkoutLog } from '../../../core/types';
import type { StrengthStats } from '../../../engines/strength-diary.engine';
import type { useDataLink } from '../../../core/data-link';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { weekKeyForDate } from './MyTrainingTab';
import { ruCount, RU_APPROACHES } from '../../../engines/ru-plural';

const CAT_LABELS: Record<string, string> = {
  periodization: 'Периодизация',
  progression: 'Прогрессия',
  technique: 'Техника',
  intensity: 'Интенсивность',
  volume: 'Объём',
  frequency: 'Частота',
  specialization: 'Специализация',
  recovery: 'Восстановление',
  mobility: 'Мобильность',
  mindset: 'Психология',
};

const CAT: { id: string; label: string; icon: string; hint: string }[] = [
  { id: 'periodization', label: 'Периодизация', icon: '🗓️', hint: 'как менять объём/интенсивность по неделям' },
  { id: 'progression', label: 'Прогрессия', icon: '📈', hint: 'как расти без плато' },
  { id: 'intensity', label: 'Интенсивность', icon: '🔥', hint: 'дроп-сеты, кластеры' },
  { id: 'technique', label: 'Техника', icon: '🎯', hint: 'темп, паузы' },
  { id: 'volume', label: 'Объём', icon: '📦', hint: 'MEV/MAV/MRV' },
  { id: 'frequency', label: 'Частота', icon: '🔁', hint: 'сколько раз в неделю' },
  { id: 'specialization', label: 'Специализация', icon: '🎯', hint: 'отстающую' },
  { id: 'recovery', label: 'Восстановление', icon: '🔄', hint: 'делод, сон' },
  { id: 'mobility', label: 'Мобильность', icon: '🤸', hint: 'разминка' },
  { id: 'mindset', label: 'Психология', icon: '🧠', hint: 'фокус' },
];

const HUMAN_TIP: Record<string, string> = {
  periodization: '💡 Без калькулятора: выберите 1 схему волн (напр. DUP) и держите 4 недели.',
  progression: '💡 Двойная прогрессия: растите повторами до верха, затем +2.5 кг.',
  intensity: '💡 Суперсеты — для памп-дня, дроп — только последний подход изоляции.',
  technique: '💡 Темп 3-1-1-0 гипертрофия, 2-1-1-0 сила. Пауза внизу убирает читинг.',
  volume: '💡 MEV — минимум (6-8), MRV — потолок (15-22). Держитесь середины.',
  frequency: '💡 Натуральным — 2×/нед на группу лучше 1×.',
  specialization: '💡 Отстающую — 1.3× объёма за счёт других.',
  recovery: '💡 Делод — −30% объёма с тем же весом.',
  mobility: '💡 5 мин: бар×15 → 50%×10 → 70%×5 → рабочий.',
  mindset: '💡 Mind-muscle: 2с пауза в пике ×3 повтора в начале.',
};

const VOL_LEVEL_OPTIONS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
];

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  legs: 'Ноги',
  shoulders: 'Плечи',
  arms: 'Руки',
  core: 'Кор',
  quadriceps: 'Квадрицепсы',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодичные',
  calves: 'Икры',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  lats: 'Широчайшие',
  traps: 'Трапеции',
  abs: 'Пресс',
  lower_back: 'Поясница',
  forearms: 'Предплечья',
  neck: 'Шея',
};

type ProgressionStatus = 'progressing' | 'slow' | 'plateaued';

/**
 * Тренд по упражнению: группируем подходы по ISO-неделе (weekKeyForDate),
 * внутри недели суммируем объём (weight×reps) и сеты, затем сравниваем
 * средний объём за тренировку в первой и последней неделе. Средний на
 * тренировку — чтобы лишняя сессия в неделе не выглядела «прогрессом»,
 * а пропущенная — «плато». Упражнения с <2 неделями не показываем, максимум 10.
 */
export function computeProgressionTrends(
  historyWorkouts: WorkoutLog[],
): { name: string; trend: number; status: ProgressionStatus }[] {
  type WeekStat = { sessions: number; volume: number; sets: number };
  const byExercise = new Map<string, Map<string, WeekStat>>();

  for (const w of historyWorkouts) {
    const weekKey = weekKeyForDate(w.date) || (w.date ? w.date.slice(0, 10) : '');
    if (!weekKey) continue;
    for (const ex of w.exercises || []) {
      const legacy = ex as unknown as { name?: string };
      const name = ex.exerciseName || legacy.name || ex.exerciseId;
      if (!name) continue;
      const sets = ex.sets || [];
      const volume = sets.reduce((sum, s) => {
        const weight = Number.isFinite(s.weight) ? s.weight : 0;
        const reps = Number.isFinite(s.reps) ? s.reps : 0;
        return sum + weight * reps;
      }, 0);
      let weeks = byExercise.get(name);
      if (!weeks) {
        weeks = new Map<string, WeekStat>();
        byExercise.set(name, weeks);
      }
      const stat = weeks.get(weekKey) || { sessions: 0, volume: 0, sets: 0 };
      stat.sessions += 1;
      stat.volume += volume;
      stat.sets += sets.length;
      weeks.set(weekKey, stat);
    }
  }

  const trends: { name: string; trend: number; status: ProgressionStatus }[] = [];
  for (const [name, weeks] of byExercise) {
    if (weeks.size < 2) continue;
    const ordered = [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b));
    const first = ordered[0][1];
    const last = ordered[ordered.length - 1][1];
    const firstAvg = first.sessions > 0 ? first.volume / first.sessions : 0;
    const lastAvg = last.sessions > 0 ? last.volume / last.sessions : 0;
    let pct: number;
    let status: ProgressionStatus;
    if (firstAvg > 0) {
      pct = Math.round(((lastAvg - firstAvg) / firstAvg) * 100);
      status = pct > 3 ? 'progressing' : pct > 0 ? 'slow' : 'plateaued';
    } else if (lastAvg > 0) {
      // В первой неделе базы нет (напр. только вес тела / нулевой объём) — ненулевой объём позже = рост.
      pct = 100;
      status = 'progressing';
    } else {
      pct = 0;
      status = 'plateaued';
    }
    trends.push({ name, trend: pct, status });
  }
  return trends.slice(0, 10);
}

/**
 * Распределение интенсивности по реально измеренным RIR/RPE.
 * RIR 0-1 → low, 2-3 → mid, 4+ → high. Сеты без RIR и без RPE не учитываются;
 * если измеренных сетов нет — null (UI показывает честный баннер, а не полосы).
 */
export function computeIntensityDistribution(
  historyWorkouts: WorkoutLog[],
): { low: number; mid: number; high: number; total: number } | null {
  let lowRir = 0;
  let midRir = 0;
  let highRir = 0;

  for (const w of historyWorkouts) {
    for (const ex of w.exercises || []) {
      for (const s of ex.sets || []) {
        let rir: number | null = null;
        if (typeof s.rir === 'number' && Number.isFinite(s.rir) && !s.rirMissing) {
          rir = s.rir;
        } else if (typeof s.rpe === 'number' && Number.isFinite(s.rpe)) {
          rir = 10 - s.rpe;
        }
        if (rir === null) continue;
        if (rir <= 1) lowRir++;
        else if (rir <= 3) midRir++;
        else highRir++;
      }
    }
  }

  const total = lowRir + midRir + highRir;
  if (total === 0) return null;
  return {
    low: Math.round((lowRir / total) * 100),
    mid: Math.round((midRir / total) * 100),
    high: Math.round((highRir / total) * 100),
    total,
  };
}

type CatalogLookup = { byId: Map<string, Exercise>; byName: Map<string, Exercise> };

function lookupExerciseGroup(ex: WorkoutLog['exercises'][number], lookup: CatalogLookup): string {
  const legacy = ex as unknown as { name?: string; group?: string };
  const name = ex.exerciseName || legacy.name;
  const fromCatalog = lookup.byId.get(ex.exerciseId) || (name ? lookup.byName.get(name) : undefined);
  return fromCatalog?.group || legacy.group || 'other';
}

/** Уникальные ISO-недели тренировок: реальный знаменатель недельного объёма/частоты. */
function uniqueWeekKeys(workouts: WorkoutLog[]): Set<string> {
  const keys = new Set<string>();
  for (const w of workouts) {
    const key = weekKeyForDate(w.date) || (w.date ? w.date.slice(0, 10) : '');
    if (key) keys.add(key);
  }
  return keys;
}

/** Последние 14 тренировок в хронологическом порядке: из дневника история приходит «новые сначала». */
function recentWorkouts(historyWorkouts: WorkoutLog[]): WorkoutLog[] {
  return [...historyWorkouts].sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).slice(-14);
}

interface MethodsTabProps {
  linked: ReturnType<typeof useDataLink>;
  trainingOutput: TrainingOutput | null;
  diaryStats: StrengthStats[];
  historyWorkouts: WorkoutLog[];
  goal: string;
  level: string;
  daysPerWeek: number;
  recovery: number;
  fatigue: number;
  appliedMethods: Record<string, string>;
  onToggleMethod: (name: string, category: string) => void;
  onApplyComposition: () => void;
}

export const MethodsTab: React.FC<MethodsTabProps> = ({
  linked,
  trainingOutput,
  historyWorkouts,
  goal,
  level,
  daysPerWeek,
  appliedMethods,
  onToggleMethod,
  onApplyComposition,
}) => {
  const methods = useMemo(() => getTrainingMethods(), []);
  const volumes = useMemo(() => getVolumeReferences(), []);
  const visuals = useMemo(() => getSplitVisuals(), []);
  const exerciseLookup = useMemo<CatalogLookup>(() => {
    const byId = new Map<string, Exercise>();
    const byName = new Map<string, Exercise>();
    for (const e of EXERCISE_CATALOG) {
      byId.set(e.id, e);
      if (e.name) byName.set(e.name, e);
    }
    return { byId, byName };
  }, []);

  const [methodCat, setMethodCat] = useState('all');
  // ── Категории сворачиваются: за сеткой должны быть видны сами методики ──
  const [showCats, setShowCats] = useState(false);
  const [analysisLoaded, setAnalysisLoaded] = useState(false);
  const [volLevel, setVolLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [expandedSplit, setExpandedSplit] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  const cats = useMemo(() => [...new Set(methods.map((m) => m.category))], [methods]);
  const normalizedSearch = search.trim().toLowerCase();
  const searchMatched = useMemo(() => {
    if (!normalizedSearch) return methods;
    return methods.filter((m) =>
      [m.name, m.description, m.bestFor, m.howItWorks, m.popularizedBy, CAT_LABELS[m.category] || m.category]
        .join(' ')
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [methods, normalizedSearch]);
  const filtered = useMemo(
    () => (methodCat === 'all' ? searchMatched : searchMatched.filter((m) => m.category === methodCat)),
    [searchMatched, methodCat],
  );
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: searchMatched.length };
    for (const c of CAT) counts[c.id] = searchMatched.filter((m) => m.category === c.id).length;
    return counts;
  }, [searchMatched]);
  const hasActiveFilter = normalizedSearch !== '' || methodCat !== 'all';
  const resetFilters = () => {
    setSearch('');
    setMethodCat('all');
  };

  const hasHistory = historyWorkouts.length > 0;

  // ── Derived analytics from real data ──
  const realVolumes = useMemo(() => {
    if (!analysisLoaded || historyWorkouts.length === 0) return null;
    const groupVol: Record<string, { sets: number; totalReps: number; totalWeight: number }> = {};
    const recent = recentWorkouts(historyWorkouts);
    for (const w of recent) {
      for (const ex of w.exercises || []) {
        const group = lookupExerciseGroup(ex, exerciseLookup);
        if (!groupVol[group]) groupVol[group] = { sets: 0, totalReps: 0, totalWeight: 0 };
        const sets = ex.sets || [];
        groupVol[group].sets += sets.length;
        for (const s of sets) {
          groupVol[group].totalReps += s.reps || 0;
          groupVol[group].totalWeight += (s.weight || 0) * (s.reps || 0);
        }
      }
    }
    const weeks = Math.max(1, uniqueWeekKeys(recent).size);
    const result: Record<string, { weeklySets: number; weeklyVolume: number; avgReps: number }> = {};
    for (const [g, v] of Object.entries(groupVol)) {
      result[g] = {
        weeklySets: Math.round(v.sets / weeks),
        weeklyVolume: Math.round(v.totalWeight / weeks),
        avgReps: v.sets > 0 ? Math.round(v.totalReps / v.sets) : 0,
      };
    }
    return result;
  }, [analysisLoaded, historyWorkouts, exerciseLookup]);

  // ── Progression status ──
  const progressionStatus = useMemo(() => computeProgressionTrends(historyWorkouts), [historyWorkouts]);

  // ── Dynamic method recommendations ──
  const recommendations = useMemo(() => {
    const recs: { method: TrainingMethod; reason: string }[] = [];
    const isPlateaued = progressionStatus.some((p) => p.status === 'plateaued');
    const isSlow = progressionStatus.some((p) => p.status === 'slow');
    const pick = (...needles: string[]): TrainingMethod | null => {
      for (const needle of needles) {
        const low = needle.toLowerCase();
        const found = methods.find((m) => m.name.toLowerCase().includes(low));
        if (found) return found;
      }
      return null;
    };
    const add = (method: TrainingMethod | null, reason: string) => {
      if (!method || recs.some((r) => r.method.name === method.name)) return;
      recs.push({ method, reason });
    };

    if (goal === 'bulk' && (isPlateaued || isSlow)) {
      add(pick('Drop Set', 'Rest-Pause'), 'Плато в наборе массы — интенсификация для нового стимула');
      add(pick('Rest-Pause', 'Cluster'), 'Увеличение эффективных повторений близко к отказу');
    }
    if (goal === 'strength' && (isPlateaued || isSlow)) {
      add(pick('Cluster', 'Heavy'), 'Плато в силе — кластерные подходы с околомаксимальным весом');
      add(pick('DUP', 'Undulating'), 'Вариативность стимула для преодоления силового плато');
    }
    if (goal === 'cut') {
      add(pick('Myo-Rep', 'Density'), 'Экономия времени + поддержание объёма на сушке');
      add(pick('Density', 'EMOM'), 'Сохранение плотности тренировки при снижении калорий');
    }
    if (goal === 'recomp' || goal === 'maintenance') {
      add(pick('DUP', 'Block'), 'Одновременное развитие силы и гипертрофии');
    }
    if (level === 'beginner') {
      add(pick('Linear Periodization', 'Progressive Overload'), 'Линейный прогресс оптимален для новичков');
    }
    return recs.slice(0, 5);
  }, [goal, level, progressionStatus, methods]);

  // ── Intensity distribution from history (honest RIR only) ──
  const intensityDist = useMemo(() => computeIntensityDistribution(historyWorkouts), [historyWorkouts]);

  // ── Frequency analysis ──
  const frequencyAnalysis = useMemo(() => {
    if (!analysisLoaded || historyWorkouts.length === 0) return null;
    const groupDays: Record<string, Set<string>> = {};
    const recent = recentWorkouts(historyWorkouts);
    for (const w of recent) {
      const dayKey = w.date?.slice(0, 10) || '';
      for (const ex of w.exercises || []) {
        const group = lookupExerciseGroup(ex, exerciseLookup);
        if (!groupDays[group]) groupDays[group] = new Set();
        groupDays[group].add(dayKey);
      }
    }
    const weeks = Math.max(1, uniqueWeekKeys(recent).size);
    return Object.fromEntries(Object.entries(groupDays).map(([g, d]) => [g, Math.round((d.size / weeks) * 10) / 10]));
  }, [analysisLoaded, historyWorkouts, exerciseLookup]);

  const readinessRaw = linked?.readiness;
  const readiness =
    readinessRaw && Number.isFinite(readinessRaw.recovery) && Number.isFinite(readinessRaw.fatigue)
      ? readinessRaw
      : null;
  const readinessScore = readiness
    ? Math.max(0, Math.min(100, Math.round(readiness.recovery - readiness.fatigue)))
    : null;

  const levelKey: 'beginner' | 'intermediate' | 'advanced' =
    level === 'beginner' ? 'beginner' : level === 'advanced' || level === 'enhanced' ? 'advanced' : 'intermediate';
  const goalLabel = goal === 'bulk' ? 'Масса' : goal === 'cut' ? 'Сушка' : goal === 'strength' ? 'Сила' : goal;
  const levelLabel =
    level === 'beginner'
      ? 'Новичок'
      : level === 'intermediate'
        ? 'Средний'
        : level === 'advanced'
          ? 'Опытный'
          : 'Enhanced';
  const appliedCount = Object.keys(appliedMethods).length;

  return (
    <div className="train-methods lib-methods">
      <div className="lib-composite">
        <span className="lib-method-row">
          🧩 Композиция методик: <span className="lib-badge lib-badge-accent">{appliedCount}</span> из {cats.length}{' '}
          категорий{appliedCount > 0 ? ' (по одной из каждой)' : ''}
        </span>
        <button
          type="button"
          className="lib-btn lib-btn-sm"
          onClick={() => onApplyComposition()}
          disabled={appliedCount === 0}
        >
          Применить к плану ▶
        </button>
      </div>

      {appliedCount > 0 && (
        <div className="lib-badge-wrap">
          {Object.entries(appliedMethods).map(([category, name]) => (
            <button
              key={category}
              type="button"
              className="lib-chip"
              aria-label={`Убрать методику ${name} (${CAT_LABELS[category] || category})`}
              onClick={() => onToggleMethod(name, category)}
            >
              {CAT_LABELS[category] || category}: {name} ✕
            </button>
          ))}
        </div>
      )}

      {/* ── Data Analysis Trigger ── */}
      <button
        type="button"
        className="lib-cta"
        data-loaded={analysisLoaded ? 'true' : 'false'}
        onClick={() => setAnalysisLoaded(true)}
      >
        {analysisLoaded ? '✅ Данные загружены' : '📊 Использовать мои данные'}
      </button>

      {/* ── Real Data Section (only when loaded) ── */}
      {analysisLoaded &&
        (hasHistory ? (
          <>
            {/* Current Split + Training Status */}
            <div className="lib-card">
              <h4 className="lib-card-title">🔍 Анализ ваших тренировок</h4>
              <div className="lib-stats">
                <div className="lib-stat">
                  <div className="lib-stat-label">Сплит</div>
                  <div className="lib-stat-value">{trainingOutput?.splitName || 'Не определён'}</div>
                </div>
                <div className="lib-stat">
                  <div className="lib-stat-label">Дней/нед</div>
                  <div className="lib-stat-value">{daysPerWeek}</div>
                </div>
                <div className="lib-stat">
                  <div className="lib-stat-label">Цель</div>
                  <div className="lib-stat-value">{goalLabel}</div>
                </div>
                <div className="lib-stat">
                  <div className="lib-stat-label">Уровень</div>
                  <div className="lib-stat-value">{levelLabel}</div>
                </div>
                <div className="lib-stat">
                  <div className="lib-stat-label">Готовность</div>
                  <div
                    className="lib-stat-value"
                    style={
                      readinessScore != null
                        ? {
                            color:
                              readinessScore > 30
                                ? 'var(--lz-success, var(--success))'
                                : 'var(--lz-warning, var(--warning))',
                          }
                        : undefined
                    }
                  >
                    {readinessScore != null ? `${readinessScore}%` : '—'}
                  </div>
                </div>
                <div className="lib-stat">
                  <div className="lib-stat-label">Тренировок</div>
                  <div className="lib-stat-value">{historyWorkouts.length}</div>
                </div>
              </div>
            </div>

            {/* Volume vs Benchmarks */}
            {realVolumes && Object.keys(realVolumes).length > 0 && (
              <div className="lib-card">
                <h4 className="lib-card-title">📊 Объём vs MEV/MAV/MRV</h4>
                {Object.entries(realVolumes)
                  .slice(0, 8)
                  .map(([group, v]) => {
                    const groupName = MUSCLE_LABELS[group] || group;
                    const ref =
                      getVolumeByMuscle(group) ??
                      (MUSCLE_LABELS[group] ? getVolumeByMuscle(MUSCLE_LABELS[group]) : undefined);
                    const lvl = ref ? ref[levelKey] : null;
                    if (!lvl) {
                      return (
                        <div key={group} className="lib-card-head">
                          <span className="lib-method-row">
                            <b>{groupName}</b>
                          </span>
                          <span className="lib-badge">
                            {ruCount(v.weeklySets, RU_APPROACHES)}/нед · ориентир не задан
                          </span>
                        </div>
                      );
                    }
                    const pct = lvl.mrv > 0 ? Math.min(100, (v.weeklySets / lvl.mrv) * 100) : 0;
                    const barColor =
                      v.weeklySets < lvl.mev
                        ? 'var(--lz-danger, var(--danger))'
                        : v.weeklySets < lvl.mav
                          ? 'var(--lz-warning, var(--warning))'
                          : v.weeklySets <= lvl.mrv
                            ? 'var(--lz-success, var(--success))'
                            : 'var(--lz-danger, var(--danger))';
                    return (
                      <div key={group}>
                        <div className="lib-card-head">
                          <span className="lib-method-row">
                            <b>{groupName}</b>
                          </span>
                          <span className="lib-method-row" style={{ color: barColor }}>
                            {ruCount(v.weeklySets, RU_APPROACHES)}/нед (MEV:{lvl.mev} MAV:{lvl.mav} MRV:{lvl.mrv})
                          </span>
                        </div>
                        <div
                          style={{
                            height: 6,
                            borderRadius: 3,
                            background: 'var(--lz-surface-3, rgba(255,255,255,0.075))',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              background: barColor,
                              borderRadius: 3,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* Progression Status */}
            {progressionStatus.length > 0 && (
              <div className="lib-card">
                <h4 className="lib-card-title">📈 Статус прогрессии</h4>
                {progressionStatus.map((p) => {
                  const statusColor =
                    p.status === 'progressing'
                      ? 'var(--lz-success, var(--success))'
                      : p.status === 'slow'
                        ? 'var(--lz-warning, var(--warning))'
                        : 'var(--lz-danger, var(--danger))';
                  return (
                    <div key={p.name} className="lib-card-head">
                      <span className="lib-method-row">{p.name}</span>
                      <span className="lib-badge" style={{ color: statusColor }}>
                        {p.status === 'progressing' ? '↑ Прогресс' : p.status === 'slow' ? '→ Медленно' : '— Плато'} (
                        {p.trend > 0 ? '+' : ''}
                        {p.trend}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Intensity Distribution */}
            <div className="lib-card">
              <h4 className="lib-card-title">🎯 Распределение интенсивности (RIR)</h4>
              {intensityDist ? (
                <>
                  <div
                    role="img"
                    aria-label={`RIR 0-1: ${intensityDist.low}%, RIR 2-3: ${intensityDist.mid}%, RIR 4+: ${intensityDist.high}%`}
                    style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden' }}
                  >
                    <div
                      style={{ width: `${intensityDist.low}%`, background: 'var(--lz-danger, var(--danger))' }}
                      title="RIR 0-1"
                    />
                    <div
                      style={{ width: `${intensityDist.mid}%`, background: 'var(--lz-warning, var(--warning))' }}
                      title="RIR 2-3"
                    />
                    <div
                      style={{ width: `${intensityDist.high}%`, background: 'var(--lz-success, var(--success))' }}
                      title="RIR 4+"
                    />
                  </div>
                  <div className="lib-badge-wrap">
                    <span className="lib-badge lib-badge-danger">🔴 RIR 0-1: {intensityDist.low}%</span>
                    <span className="lib-badge lib-badge-warn">🟠 RIR 2-3: {intensityDist.mid}%</span>
                    <span className="lib-badge lib-badge-accent">🟢 RIR 4+: {intensityDist.high}%</span>
                  </div>
                  <div className="lib-method-row">из {intensityDist.total} измеренных сетов</div>
                </>
              ) : (
                <div className="lib-banner lib-banner-warn">Нет данных RIR/RPE — распределение не строится</div>
              )}
            </div>

            {/* Frequency Analysis */}
            {frequencyAnalysis && Object.keys(frequencyAnalysis).length > 0 && (
              <div className="lib-card">
                <h4 className="lib-card-title">🔄 Частота тренировки групп</h4>
                <div className="lib-badge-wrap">
                  {Object.entries(frequencyAnalysis).map(([group, freq]) => (
                    <span key={group} className={`lib-badge ${freq >= 2 ? 'lib-badge-accent' : 'lib-badge-danger'}`}>
                      {MUSCLE_LABELS[group] || group}: {freq}×/нед
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Recovery Status */}
            {readiness && (
              <div className="lib-card">
                <h4 className="lib-card-title">💤 Статус восстановления</h4>
                <div className="lib-stats">
                  <div className="lib-stat">
                    <div className="lib-stat-label">Усталость</div>
                    <div
                      className="lib-stat-value"
                      style={{
                        color:
                          readiness.fatigue > 50
                            ? 'var(--lz-danger, var(--danger))'
                            : 'var(--lz-success, var(--success))',
                      }}
                    >
                      {Math.round(readiness.fatigue)}%
                    </div>
                  </div>
                  <div className="lib-stat">
                    <div className="lib-stat-label">Восстановление</div>
                    <div
                      className="lib-stat-value"
                      style={{
                        color:
                          readiness.recovery > 60
                            ? 'var(--lz-success, var(--success))'
                            : 'var(--lz-warning, var(--warning))',
                      }}
                    >
                      {Math.round(readiness.recovery)}%
                    </div>
                  </div>
                  <div className="lib-stat">
                    <div className="lib-stat-label">Готовность</div>
                    <div className="lib-stat-value">{readinessScore != null ? `${readinessScore}%` : '—'}</div>
                  </div>
                </div>
              </div>
            )}

            {/* Dynamic Recommendations */}
            {recommendations.length > 0 && (
              <div className="lib-rec">
                <h4 className="lib-card-title">💡 Рекомендованные методики</h4>
                {recommendations.map(({ method, reason }) => {
                  const applied = appliedMethods[method.category] === method.name;
                  return (
                    <div key={method.name} className="lib-rec-item">
                      <div className="lib-rec-title">
                        {applied ? '✓ ' : ''}
                        {method.name}
                      </div>
                      <div className="lib-method-row">{reason}</div>
                      <div className="lib-method-row">{method.description}</div>
                      <div className="lib-method-row">
                        <b>Протокол:</b> {method.example} · <b>Уровень доказательности:</b> {method.evidenceLevel}
                      </div>
                      {applied ? (
                        <div>
                          <span className="lib-badge lib-badge-accent">✅ Применена к плану</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="lib-btn lib-btn-sm"
                          onClick={() => onToggleMethod(method.name, method.category)}
                        >
                          Применить к плану
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="lib-empty" role="status">
            <span className="lib-empty-icon" aria-hidden="true">
              📭
            </span>
            <div className="lib-empty-title">В дневнике пока нет тренировок — анализ появится после первых записей</div>
          </div>
        ))}

      {/* ── Method Reference Library (always visible) ── */}
      <h4 className="lib-title">📚 Библиотека методик</h4>
      <input
        className="lib-search"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔍 Поиск по методикам..."
        aria-label="Поиск методик"
      />
      {hasActiveFilter && (
        <div className="lib-badge-wrap">
          <button type="button" className="lib-btn lib-btn-ghost lib-btn-sm" onClick={resetFilters}>
            ✕ Сбросить
          </button>
        </div>
      )}
      <button
        type="button"
        className="lib-filter-toggle"
        aria-expanded={showCats}
        aria-label={showCats ? 'Скрыть категории' : 'Показать категории'}
        onClick={() => setShowCats((v) => !v)}
      >
        <span>
          {showCats ? '▾' : '▸'} 🗂 Категории
          {methodCat !== 'all' ? ` · ${CAT_LABELS[methodCat] || methodCat}` : ''}
        </span>
        <span>{filtered.length} метод.</span>
      </button>
      {showCats && (
        <div className="lib-cats">
          {[{ id: 'all', label: 'Все', icon: '📚', hint: 'все методики' }, ...CAT].map((c) => {
            const active = methodCat === c.id;
            return (
              <button
                key={c.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                onClick={() => setMethodCat(c.id)}
              >
                <span>
                  {c.icon} <b>{c.label}</b> ({categoryCounts[c.id] ?? 0})
                </span>
                <span className="lib-method-row">{c.hint}</span>
              </button>
            );
          })}
        </div>
      )}
      {methodCat !== 'all' && HUMAN_TIP[methodCat] && (
        <div className="lib-banner lib-banner-info">{HUMAN_TIP[methodCat]}</div>
      )}
      {filtered.length === 0 ? (
        <div className="lib-empty">
          <span className="lib-empty-icon" aria-hidden="true">
            🔍
          </span>
          <div className="lib-empty-title">Ничего не найдено</div>
          <div>Попробуйте изменить запрос или сбросить фильтр.</div>
        </div>
      ) : (
        filtered.map((m) => {
          const applied = appliedMethods[m.category] === m.name;
          return (
            <div key={m.name} className="lib-method" data-applied={applied ? 'true' : 'false'}>
              <div className="lib-method-title">
                {applied ? '✓ ' : ''}
                {m.name} <span className="lib-badge lib-badge-accent">{CAT_LABELS[m.category] || m.category}</span>
              </div>
              <div className="lib-method-row">{m.description}</div>
              <div className="lib-method-row">
                <b>Лучше всего для:</b> {m.bestFor}
              </div>
              <div className="lib-method-row">
                <b>Как работает:</b> {m.howItWorks}
              </div>
              <div className="lib-method-row">
                <b>Протокол:</b> {m.example}
              </div>
              <div className="lib-method-row">
                <b>Док-во:</b> {m.evidenceLevel} · <b>Авторы:</b> {m.popularizedBy}
              </div>
              {m.caveats?.length > 0 && <div className="lib-caveat">⚠ {m.caveats.join(' | ')}</div>}
              {applied ? (
                <div>
                  <span className="lib-badge lib-badge-accent">✅ Применена к плану</span>
                </div>
              ) : (
                <button type="button" className="lib-btn lib-btn-sm" onClick={() => onToggleMethod(m.name, m.category)}>
                  Применить к плану
                </button>
              )}
            </div>
          );
        })
      )}

      <h4 className="lib-title">📊 Объёмные ориентиры (MEV / MAV / MRV)</h4>
      <PopupSelect
        label="Уровень для ориентиров"
        value={volLevel}
        options={VOL_LEVEL_OPTIONS}
        onChange={(v) => setVolLevel(v as 'beginner' | 'intermediate' | 'advanced')}
      />
      {volumes.map((v) => {
        const lvl = v[volLevel];
        return (
          <div key={v.muscle} className="lib-vol">
            <div className="lib-card-head">
              <span className="lib-method-title">{v.muscle}</span>
              <span className="lib-badge lib-badge-accent">
                MEV {lvl.mev} · MAV {lvl.mav} · MRV {lvl.mrv}
              </span>
            </div>
            <div className="lib-method-row">📡 {lvl.frequency}</div>
            <div
              aria-hidden="true"
              style={{
                height: 5,
                borderRadius: 3,
                background: 'var(--lz-surface-3, rgba(255,255,255,0.075))',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, (lvl.mav / (lvl.mrv || 1)) * 100)}%`,
                  height: '100%',
                  background:
                    'linear-gradient(90deg, var(--lz-success, var(--success)), var(--lz-warning, var(--warning)), var(--lz-danger, var(--danger)))',
                  borderRadius: 3,
                }}
              />
            </div>
            <div className="lib-method-row">{v.notes}</div>
            <div className="lib-method-row">🏋️ {v.bestExercises.join(' · ')}</div>
          </div>
        );
      })}

      <h4 className="lib-title">📐 Визуализация сплитов (нажмите для раскрытия)</h4>
      {visuals.map((s, i) => {
        const open = expandedSplit === i;
        const toggleSplit = () => setExpandedSplit(open ? null : i);
        return (
          <div
            key={s.name}
            className="lib-split"
            data-open={open ? 'true' : 'false'}
            role="button"
            tabIndex={0}
            aria-expanded={open}
            aria-label={`${s.name}: ${open ? 'свернуть' : 'раскрыть'}`}
            onClick={toggleSplit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                toggleSplit();
              }
            }}
          >
            <div className="lib-card-head">
              <span className="lib-method-title">{s.name}</span>
              <span className="lib-badge lib-badge-accent" aria-hidden="true">
                {open ? '▲' : '▼'}
              </span>
            </div>
            <div className="lib-method-row">
              📊 {s.totalVolume} · 🔁 {s.totalFrequency}
            </div>
            <div className="lib-method-row">✅ Подходит: {s.suitability.join(', ')}</div>
            {open && (
              <div className="lib-list">
                {s.days.map((d, di) => (
                  <div key={`${d.day}-${di}`} className="lib-daydetail">
                    <div className="lib-card-head">
                      <span className="lib-method-title">
                        Д{d.day}: {d.name}
                      </span>
                      <span className="lib-badge lib-badge-accent">
                        {d.volume} объём · {d.intensity} инт.
                      </span>
                    </div>
                    <div className="lib-method-row">🎯 {d.focus}</div>
                    <div className="lib-method-row">Шаблоны: {d.patterns.join(' · ')}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {(methodCat === 'all' || methodCat === 'periodization') && (
        <div className="lib-card">
          <h4 className="lib-title">🏁 Taper-планер → Интеллект</h4>
          <div className="lib-banner lib-banner-ok">
            Полный инструмент вынесен в <b>⚡ Интеллект → 🔄 Периодизация и тапер → taper</b> (PL 1-3нед по усталости +
            BB шоу-пик + весовая + таймлайн). Канон — <b>TaperPlannerTab</b> там.
          </div>
        </div>
      )}

      {/* Запас прокрутки: конец не должен уходить под нижнюю навигацию */}
      <div className="lib-bottom-space" aria-hidden="true" />
    </div>
  );
};
