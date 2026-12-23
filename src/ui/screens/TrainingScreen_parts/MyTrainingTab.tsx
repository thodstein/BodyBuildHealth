import React, { useEffect, useRef, useState } from 'react';
import { EXERCISE_DB } from '../../../engines/training.engine';
import { StrengthDiary } from '../../../engines/strength-diary.engine';
import { GROUP_LABELS } from './shared';
import { applyToPlanner, getPlannerApply } from './planner-bridge';
import { ruCount, RU_TRAININGS } from '../../../engines/ru-plural';
import { saveTextFileApk } from '../../../core/apk-share';
import { saveNativeJsonBackup, loadNativeJsonBackup } from '../../../core/native-bridge';
import './library-zone.css';

/**
 * Безопасный расчётный 1ПМ (Эпли): reps>=30 или мусор → null вместо Infinity/отрицательных.
 * Каноническая формула — см. src/engines/e1rm.ts: epley1RM = round(w * (1 + r / 30)).
 */
export function safeE1rm(weight: number, reps: number): number | null {
  const w = Number(weight);
  const r = Number(reps);
  if (!Number.isFinite(w) || !Number.isFinite(r) || w <= 0 || r < 1 || r >= 30) return null;
  return Math.round(w * (1 + r / 30));
}

/** Ключ недели для группировки тоннажа: ISO-неделя (YYYY-Www), локальные даты, мусор → null. */
export function weekKeyForDate(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d, 12, 0, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  const day = (dt.getDay() + 6) % 7;
  const thursday = new Date(dt);
  thursday.setDate(dt.getDate() - day + 3);
  const isoYear = thursday.getFullYear();
  const jan4 = new Date(isoYear, 0, 4, 12, 0, 0, 0);
  const janDay = (jan4.getDay() + 6) % 7;
  const week1Thu = new Date(jan4);
  week1Thu.setDate(jan4.getDate() - janDay + 3);
  const week = 1 + Math.round((thursday.getTime() - week1Thu.getTime()) / (7 * 86400000));
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

export type MyTrainingExercise = { name: string; sets: number; reps: number; rir: number };
type PlanWeek = { week: number; exercises: MyTrainingExercise[] };
type SavedPlan = {
  id: string;
  name: string;
  date: string;
  exercises: MyTrainingExercise[];
  weekCount?: number;
  weeksPlan?: PlanWeek[];
};
type SavedCycle = {
  id: string;
  name: string;
  date: string;
  weeks: number;
  goal: string;
  level: string;
  days: number;
  exercises?: MyTrainingExercise[];
};

type ProgressPoint = { date: string; e1rm: number };
type ProgressTopExercise = { exercise: string; count: number; best: number; history: ProgressPoint[] };
type ProgressData = {
  noData?: boolean;
  topExercises?: ProgressTopExercise[];
  weeks?: [string, number][];
  total?: number;
  totalTonnageAll?: number;
};

type SubTab = 'exercises' | 'plans' | 'cycles' | 'progress';

/** Один инстанс дневника на модуль: не создаём новый на каждое открытие «Прогресса». */
let progressDiaryInstance: StrengthDiary | null = null;
function getProgressDiary(): StrengthDiary {
  if (!progressDiaryInstance) progressDiaryInstance = new StrengthDiary();
  return progressDiaryInstance;
}

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: 'exercises', label: '🏋️ Упражнения' },
  { id: 'plans', label: '📋 Планы' },
  { id: 'cycles', label: '🔄 Циклы' },
  { id: 'progress', label: '📊 Прогресс' },
];

const GROUP_OPTIONS = [...new Set(EXERCISE_DB.map((e) => e.group || '').filter(Boolean))].sort();

/** Подписи категорий, которых нет в общем словаре shared.ts (сырые ключи каталога). */
const EXTRA_GROUP_LABELS: Record<string, string> = {
  calves: 'Икры',
  triceps: 'Трицепс',
  biceps: 'Бицепс',
  forearms: 'Предплечья',
  traps: 'Трапеции',
  abs: 'Пресс',
  glutes: 'Ягодицы',
  hamstrings: 'Бицепс бедра',
  quadriceps: 'Квадрицепсы',
  lats: 'Широчайшие',
  lower_back: 'Поясница',
  neck: 'Шея',
  cardio: 'Кардио',
};

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null; // приватный режим / доступ к хранилищу запрещён
  }
}

function writeStorage(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false; // квота или запрет хранилища — вызывающий показывает честную ошибку
  }
}

function normalizeExercises(raw: unknown): MyTrainingExercise[] {
  if (!Array.isArray(raw)) return [];
  const out: MyTrainingExercise[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) continue;
    const sets = Number(rec.sets);
    const reps = Number(rec.reps);
    const rir = rec.rir === undefined || rec.rir === null ? 2 : Number(rec.rir);
    if (!Number.isFinite(sets) || !Number.isInteger(sets) || sets < 1 || sets > 20) continue;
    if (!Number.isFinite(reps) || !Number.isInteger(reps) || reps < 1 || reps > 100) continue;
    if (!Number.isFinite(rir) || rir < 0 || rir > 10) continue;
    out.push({ name, sets, reps, rir });
  }
  return out;
}

function normalizePlans(raw: unknown): SavedPlan[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedPlan[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || !rec.id) continue;
    if (!Array.isArray(rec.exercises)) continue;
    const weeksPlan = Array.isArray(rec.weeksPlan)
      ? rec.weeksPlan
          .filter((w): w is Record<string, unknown> => !!w && typeof w === 'object')
          .map((w, idx) => {
            const weekRaw = Number(w.week);
            return {
              week: Number.isFinite(weekRaw) && weekRaw >= 1 ? Math.round(weekRaw) : idx + 1,
              exercises: normalizeExercises(w.exercises),
            };
          })
          .filter((w) => w.exercises.length > 0)
      : undefined;
    const weekCountRaw = Number(rec.weekCount);
    out.push({
      id: rec.id,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name : 'План',
      date: typeof rec.date === 'string' ? rec.date : '',
      exercises: normalizeExercises(rec.exercises),
      ...(Number.isFinite(weekCountRaw) && weekCountRaw > 0 ? { weekCount: Math.round(weekCountRaw) } : {}),
      ...(weeksPlan && weeksPlan.length > 0 ? { weeksPlan } : {}),
    });
  }
  return out;
}

function normalizeCycles(raw: unknown): SavedCycle[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedCycle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || !rec.id) continue;
    const weeksRaw = Number(rec.weeks);
    const daysRaw = Number(rec.days);
    out.push({
      id: rec.id,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name : 'Цикл',
      date: typeof rec.date === 'string' ? rec.date : '',
      weeks: Number.isFinite(weeksRaw) && weeksRaw > 0 ? Math.round(weeksRaw) : 0,
      goal: typeof rec.goal === 'string' ? rec.goal : '',
      level: typeof rec.level === 'string' ? rec.level : '',
      days: Number.isFinite(daysRaw) && daysRaw > 0 ? Math.round(daysRaw) : 0,
      exercises: Array.isArray(rec.exercises) ? normalizeExercises(rec.exercises) : undefined,
    });
  }
  return out;
}

function formatRuDate(date: unknown): string {
  if (typeof date !== 'string' || !date.trim()) return '—';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru');
}

/** Короткая дата для точек графика (MM-DD); пустое/битое значение не роняет рендер. */
function shortDay(date: unknown): string {
  if (typeof date !== 'string') return '—';
  const s = date.trim();
  if (!s) return '—';
  return s.length >= 10 ? s.slice(5, 10) : s;
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Сводка прогресса из логов дневника (WorkoutLog.exercises: StrengthLogEntry[]).
 * e1RM: максимум safeE1rm по сетам (weight>0); если сетов нет/нечего взять — estimated1RM.
 * Тоннаж: ex.totalVolume, иначе Σ weight×reps по сетам. Недели — ISO-ключи по возрастанию, последние 8.
 */
export function computeProgressSummary(logs: unknown[]): {
  topExercises: ProgressTopExercise[];
  weeks: [string, number][];
  total: number;
  totalTonnageAll: number;
} {
  const list = (Array.isArray(logs) ? logs : []).filter(
    (l): l is Record<string, unknown> => !!l && typeof l === 'object',
  );
  const sorted = [...list].sort((a, b) => trimmedString(a.date).localeCompare(trimmedString(b.date)));
  const e1rmByExercise: Record<string, ProgressPoint[]> = {};
  const tonnageByWeek: Record<string, number> = {};
  let totalTonnageAll = 0;

  for (const log of sorted) {
    const logDate = typeof log.date === 'string' ? log.date : '';
    const exercises = Array.isArray(log.exercises) ? log.exercises : [];
    let logVolume = 0;
    for (const rawEx of exercises) {
      if (!rawEx || typeof rawEx !== 'object') continue;
      const ex = rawEx as Record<string, unknown>;
      const name = trimmedString(ex.exerciseName) || trimmedString(ex.name) || trimmedString(ex.exerciseId) || '';
      const rawSets = Array.isArray(ex.sets) ? ex.sets : [];
      let bestSetE1rm: number | null = null;
      let setsVolume = 0;
      for (const rawSet of rawSets) {
        if (!rawSet || typeof rawSet !== 'object') continue;
        const s = rawSet as Record<string, unknown>;
        const weight = Number(s.weight);
        const reps = Number(s.reps);
        if (!Number.isFinite(weight) || weight <= 0) continue;
        const e1rm = safeE1rm(weight, reps);
        if (e1rm != null && (bestSetE1rm == null || e1rm > bestSetE1rm)) bestSetE1rm = e1rm;
        if (Number.isFinite(reps) && reps > 0) setsVolume += weight * reps;
      }
      let exerciseE1rm = bestSetE1rm;
      if (exerciseE1rm == null) {
        const estimated = Number(ex.estimated1RM);
        if (Number.isFinite(estimated) && estimated > 0) exerciseE1rm = Math.round(estimated);
      }
      if (name && exerciseE1rm != null && exerciseE1rm > 0) {
        if (!e1rmByExercise[name]) e1rmByExercise[name] = [];
        e1rmByExercise[name].push({ date: logDate, e1rm: exerciseE1rm });
      }
      const totalVolumeRaw = Number(ex.totalVolume);
      const exerciseVolume = Number.isFinite(totalVolumeRaw) && totalVolumeRaw > 0 ? totalVolumeRaw : setsVolume;
      logVolume += exerciseVolume;
    }
    const wk = weekKeyForDate(logDate.slice(0, 10)) || 'nodate';
    tonnageByWeek[wk] = (tonnageByWeek[wk] || 0) + logVolume;
    totalTonnageAll += logVolume;
  }

  const topExercises: ProgressTopExercise[] = Object.entries(e1rmByExercise)
    .map(([exercise, data]) => ({
      exercise,
      count: data.length,
      best: Math.max(...data.map((d) => d.e1rm)),
      history: data.slice(-12),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const weeks = (Object.entries(tonnageByWeek) as [string, number][])
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8);
  return { topExercises, weeks, total: sorted.length, totalTonnageAll };
}

/** Упражнения выбранной недели плана: поиск по номеру `week`, а не по индексу массива. */
export function exercisesOfPlanWeek(
  plan: {
    exercises: MyTrainingExercise[];
    weeksPlan?: { week: number; exercises: MyTrainingExercise[] }[];
  },
  selectedWeek?: number,
): MyTrainingExercise[] {
  const fallbackExercises = Array.isArray(plan.exercises) ? plan.exercises : [];
  const ws =
    Array.isArray(plan.weeksPlan) && plan.weeksPlan.length > 0
      ? plan.weeksPlan
      : [{ week: 1, exercises: fallbackExercises }];
  const first = ws[0];
  const wanted = selectedWeek ?? first.week;
  const found = ws.find((w) => w.week === wanted) ?? first;
  return Array.isArray(found.exercises) ? found.exercises : fallbackExercises;
}

export type MyTrainingTabProps = {
  customExercises: MyTrainingExercise[];
  setCustomExercises: React.Dispatch<React.SetStateAction<MyTrainingExercise[]>>;
  goal?: string;
  level?: string;
  daysPerWeek?: number;
  mesoLength?: number;
  onLoadToConstructor?: (plan: { name: string; exercises: MyTrainingExercise[] }) => void;
};

export const MyTrainingTab: React.FC<MyTrainingTabProps> = ({
  customExercises,
  setCustomExercises,
  goal = 'bulk',
  level = 'intermediate',
  daysPerWeek = 4,
  mesoLength = 6,
  onLoadToConstructor,
}) => {
  const safeExercises: MyTrainingExercise[] = normalizeExercises(Array.isArray(customExercises) ? customExercises : []);
  const [newExName, setNewExName] = useState('');
  const [newExSets, setNewExSets] = useState(3);
  const [newExReps, setNewExReps] = useState(10);
  const [newExRir, setNewExRir] = useState(2);
  const [planName, setPlanName] = useState('');
  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>(() => {
    const raw = readStorage('myTrainingPlans');
    if (!raw) return [];
    try {
      return normalizePlans(JSON.parse(raw));
    } catch {
      return []; // повреждённый JSON в myTrainingPlans не роняет вкладку
    }
  });
  // Многонедельные PL-программы: какую неделю показываем/загружаем (по умолчанию первая).
  const [planWeek, setPlanWeek] = useState<Record<string, number>>({});
  const [planSearch, setPlanSearch] = useState('');
  const [cycleName, setCycleName] = useState('');
  const [savedCycles, setSavedCycles] = useState<SavedCycle[]>(() => {
    const raw = readStorage('myTrainingCycles');
    if (!raw) return [];
    try {
      return normalizeCycles(JSON.parse(raw));
    } catch {
      return []; // повреждённый JSON в myTrainingCycles не роняет вкладку
    }
  });
  const [subTab, setSubTab] = useState<SubTab>('exercises');
  const [progressData, setProgressData] = useState<ProgressData | null>(null);

  /** Всплывающее уведомление: что/куда сохранилось или загрузилось. */
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  };

  /** Недели сохранённого плана (для старых записей — единственная «неделя» из exercises). */
  const weeksOfPlan = (plan: SavedPlan) =>
    Array.isArray(plan.weeksPlan) && plan.weeksPlan.length > 0
      ? plan.weeksPlan
      : [{ week: 1, exercises: Array.isArray(plan.exercises) ? plan.exercises : [] }];
  /** Выбранный номер недели плана; по умолчанию — номер первой недели (не жёсткая «1»). */
  const selectedWeekOfPlan = (plan: SavedPlan) => {
    const ws = weeksOfPlan(plan);
    return planWeek[plan.id] ?? ws[0]?.week ?? 1;
  };
  const exercisesOfPlan = (plan: SavedPlan) => exercisesOfPlanWeek(plan, selectedWeekOfPlan(plan));

  // ── Синхронизация упражнений с localStorage['myTrainingExercises'] (ключ TrainingScreen) ──
  // Гидратация на монтировании: сохранённый валидный массив важнее пропа (родитель мог
  // устареть, напр. Diary-вход добавил упражнение). Persist-эффект не пишет на первом
  // проходе — только после гидратации; при отсутствии/битом stored остаётся проп.
  const hydratedRef = useRef(false);
  const pendingRestoreRef = useRef(false);
  const restoredTargetRef = useRef<MyTrainingExercise[] | null>(null);
  const firstPersistRef = useRef(true);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    let stored: MyTrainingExercise[] | null = null;
    const raw = readStorage('myTrainingExercises');
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) stored = normalizeExercises(parsed);
      } catch {
        stored = null; // повреждённый JSON = как отсутствие stored
      }
    }
    const propNorm = Array.isArray(customExercises) ? normalizeExercises(customExercises) : [];
    if (stored != null && JSON.stringify(stored) !== JSON.stringify(propNorm)) {
      restoredTargetRef.current = stored;
      pendingRestoreRef.current = true;
      setCustomExercises(stored);
    } else if (stored == null) {
      // Нет/битый stored — оставляем проп и фиксируем его в хранилище.
      writeStorage('myTrainingExercises', JSON.stringify(propNorm));
    }
    // Гидратация выполняется один раз при монтировании.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (firstPersistRef.current) {
      firstPersistRef.current = false;
      return; // первый проход — гидратация, до неё не пишем
    }
    if (!hydratedRef.current) return;
    const propNorm = Array.isArray(customExercises) ? normalizeExercises(customExercises) : [];
    if (pendingRestoreRef.current && restoredTargetRef.current) {
      // Ждём, пока родитель применит восстановленный набор: пустым/старым пропом не затираем.
      if (JSON.stringify(propNorm) !== JSON.stringify(restoredTargetRef.current)) return;
      pendingRestoreRef.current = false;
      restoredTargetRef.current = null;
    }
    writeStorage('myTrainingExercises', JSON.stringify(propNorm));
  }, [customExercises]);

  const savedPlansRef = useRef(savedPlans);
  savedPlansRef.current = savedPlans;
  const savedCyclesRef = useRef(savedCycles);
  savedCyclesRef.current = savedCycles;

  // APK-бэкап планов: если localStorage был пуст на холодном запуске — восстанавливаем из Directory.Data.
  useEffect(() => {
    let alive = true;
    void loadNativeJsonBackup<unknown>('bb-my-training-plans.json').then((backup) => {
      if (!alive) return;
      const restored = normalizePlans(backup);
      if (restored.length === 0) return;
      if (savedPlansRef.current.length > 0) return;
      const stored = writeStorage('myTrainingPlans', JSON.stringify(restored));
      setSavedPlans(restored);
      if (stored) {
        void saveNativeJsonBackup('bb-my-training-plans.json', restored);
      } else {
        showToast('Не удалось сохранить восстановленные планы в память браузера', 'err');
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // APK-бэкап циклов: аналогично планам, с валидацией массива.
  useEffect(() => {
    let alive = true;
    void loadNativeJsonBackup<unknown>('bb-my-training-cycles.json').then((backup) => {
      if (!alive) return;
      const restored = normalizeCycles(backup);
      if (restored.length === 0) return;
      if (savedCyclesRef.current.length > 0) return;
      const stored = writeStorage('myTrainingCycles', JSON.stringify(restored));
      setSavedCycles(restored);
      if (stored) {
        void saveNativeJsonBackup('bb-my-training-cycles.json', restored);
      } else {
        showToast('Не удалось сохранить восстановленные циклы в память браузера', 'err');
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Прогресс из дневника: top-3 по расчётному 1ПМ + тоннаж по ISO-неделям.
  useEffect(() => {
    if (subTab !== 'progress') return;
    let alive = true;
    (async () => {
      try {
        const logs = await getProgressDiary().getWorkoutLogs();
        if (!alive) return;
        const summary = computeProgressSummary(Array.isArray(logs) ? logs : []);
        if (summary.total === 0) {
          setProgressData({ noData: true });
          return;
        }
        setProgressData(summary);
      } catch {
        if (alive) setProgressData({ noData: true }); // ошибка чтения дневника = честное «нет данных»
      }
    })();
    return () => {
      alive = false;
    };
  }, [subTab]);

  const addExercise = () => {
    const name = newExName.trim();
    if (!name) {
      showToast('Укажите название упражнения', 'err');
      return;
    }
    if (!Number.isInteger(newExSets) || newExSets < 1 || newExSets > 20) {
      showToast('Подходы: целое число от 1 до 20', 'err');
      return;
    }
    if (!Number.isInteger(newExReps) || newExReps < 1 || newExReps > 100) {
      showToast('Повторы: целое число от 1 до 100', 'err');
      return;
    }
    if (!Number.isFinite(newExRir) || newExRir < 0 || newExRir > 10) {
      showToast('RIR: число от 0 до 10', 'err');
      return;
    }
    const next: MyTrainingExercise[] = [...safeExercises, { name, sets: newExSets, reps: newExReps, rir: newExRir }];
    const stored = writeStorage('myTrainingExercises', JSON.stringify(next));
    setCustomExercises(next);
    setNewExName('');
    if (stored) {
      showToast('Упражнение «' + name + '» добавлено в текущий список', 'ok');
    } else {
      showToast('Не удалось сохранить список упражнений — локальное хранилище недоступно', 'err');
    }
  };

  const removeExercise = (index: number) => {
    const next = safeExercises.filter((_, j) => j !== index);
    const stored = writeStorage('myTrainingExercises', JSON.stringify(next));
    setCustomExercises(next);
    if (!stored) {
      showToast('Не удалось сохранить список упражнений — локальное хранилище недоступно', 'err');
    }
  };

  const clearExercises = () => {
    const stored = writeStorage('myTrainingExercises', JSON.stringify([]));
    setCustomExercises([]);
    if (stored) {
      showToast('Список упражнений очищен', 'ok');
    } else {
      showToast('Не удалось сохранить список упражнений — локальное хранилище недоступно', 'err');
    }
  };

  const savePlan = () => {
    if (safeExercises.length === 0) {
      showToast('Список упражнений пуст — добавьте хотя бы одно', 'err');
      return;
    }
    const plan: SavedPlan = {
      id: 'plan_' + Date.now(),
      name: planName.trim() || 'План ' + new Date().toLocaleDateString('ru'),
      date: new Date().toISOString(),
      exercises: safeExercises.map((e) => ({ ...e })),
    };
    const updated = [...savedPlans, plan];
    // Сначала пишем в хранилище: при квоте не показываем ложный успех, не добавляем план в UI и не пишем APK-бэкап.
    const stored = writeStorage('myTrainingPlans', JSON.stringify(updated));
    if (!stored) {
      showToast('Не удалось сохранить план: хранилище браузера переполнено или недоступно', 'err');
      return;
    }
    void saveNativeJsonBackup('bb-my-training-plans.json', updated);
    setSavedPlans(updated);
    setPlanName('');
    showToast('План «' + plan.name + '» (' + plan.exercises.length + ' упр.) сохранён во вкладке «Планы»', 'ok');
  };

  const deletePlan = (id: string) => {
    const updated = savedPlans.filter((p) => p.id !== id);
    const stored = writeStorage('myTrainingPlans', JSON.stringify(updated));
    if (!stored) {
      showToast('Не удалось удалить план: хранилище браузера переполнено или недоступно', 'err');
      return;
    }
    void saveNativeJsonBackup('bb-my-training-plans.json', updated);
    setSavedPlans(updated);
    showToast('План удалён из «Мои тренировки»', 'ok');
  };

  const exportPlanFile = (plan: SavedPlan) => {
    const safeName = (plan.name || 'plan').replace(/[^a-zA-Zа-яА-ЯёЁ0-9_-]+/g, '_').slice(0, 40) || 'plan';
    const ws = weeksOfPlan(plan);
    const lines = [
      `План: ${plan.name}`,
      `Дата: ${formatRuDate(plan.date)} · Недель: ${ws.length}`,
      '',
      ...ws
        .flatMap((w) => [
          ws.length > 1 ? `=== Неделя ${w.week} ===` : '',
          ...(w.exercises || []).map((e, i) => `${i + 1}. ${e.name} — ${e.sets}×${e.reps} @ RIR ${e.rir}`),
        ])
        .filter(Boolean),
    ].join('\n');
    void saveTextFileApk(`${safeName}.txt`, lines, 'text/plain;charset=utf-8').then((res) => {
      showToast(
        res === 'failed' ? 'Не удалось сохранить файл плана' : `📤 План «${plan.name}» сохранён в файл`,
        res === 'failed' ? 'err' : 'ok',
      );
    });
  };

  const loadPlan = (plan: { name?: string; exercises: MyTrainingExercise[] }) => {
    const exs = Array.isArray(plan.exercises) ? plan.exercises : [];
    setCustomExercises(exs.map((e) => ({ ...e })));
    showToast(
      'План «' + (plan.name || '—') + '» загружен: ' + exs.length + ' упр. в список (вкладка «Упражнения»)',
      'ok',
    );
  };

  const addPlanToCurrent = (plan: SavedPlan) => {
    const exs = Array.isArray(exercisesOfPlan(plan)) ? exercisesOfPlan(plan) : [];
    setCustomExercises((prev) => [...(Array.isArray(prev) ? prev : []), ...exs.map((e) => ({ ...e }))]);
    showToast('Добавлено ' + exs.length + ' упр. к текущему списку', 'ok');
  };

  const loadPlanToConstructor = (plan: SavedPlan) => {
    const selected = exercisesOfPlan(plan);
    const fallbackDays = (plan as unknown as { days?: { exercises?: unknown }[] }).days;
    const exs: MyTrainingExercise[] =
      Array.isArray(selected) && selected.length > 0
        ? selected
        : Array.isArray(plan.exercises)
          ? plan.exercises
          : Array.isArray(fallbackDays)
            ? normalizeExercises(fallbackDays.flatMap((d) => (Array.isArray(d?.exercises) ? d.exercises : [])))
            : [];
    const data = exs.map((e) => ({ name: e.name, sets: e.sets || 3, reps: e.reps || 10, rir: e.rir ?? 2 }));
    // planner-bridge: kind 'split' исторически получает подготовленный список упражнений.
    applyToPlanner({ kind: 'split', label: plan.name, data: data as any });
    const applied = getPlannerApply();
    const bridgeOk = applied?.kind === 'split';
    let callbackOk = false;
    if (onLoadToConstructor) {
      try {
        onLoadToConstructor({ name: plan.name, exercises: exs });
        callbackOk = true;
      } catch {
        callbackOk = false; // локальный конструктор не принял план
      }
    }
    if (callbackOk) {
      showToast('План «' + plan.name + '» (' + exs.length + ' упр.) загружен в конструктор', 'ok');
    } else if (bridgeOk) {
      showToast('План «' + plan.name + '» готов — откройте Планировщик (ББ/Ручной) и нажмите «Применить»', 'ok');
    } else {
      showToast('Не удалось передать план в конструктор — локальное хранилище недоступно', 'err');
    }
  };

  const saveCycle = () => {
    const cycle: SavedCycle = {
      id: 'cycle_' + Date.now(),
      name: cycleName.trim() || 'Цикл ' + new Date().toLocaleDateString('ru'),
      date: new Date().toISOString(),
      weeks: mesoLength,
      goal,
      level,
      days: daysPerWeek,
      exercises: safeExercises.map((e) => ({ ...e })),
    };
    const updated = [...savedCycles, cycle];
    const stored = writeStorage('myTrainingCycles', JSON.stringify(updated));
    if (!stored) {
      showToast('Не удалось сохранить цикл: хранилище браузера переполнено или недоступно', 'err');
      return;
    }
    void saveNativeJsonBackup('bb-my-training-cycles.json', updated);
    setSavedCycles(updated);
    setCycleName('');
    showToast('Цикл «' + cycle.name + '» (' + cycle.weeks + ' нед) сохранён во вкладке «Циклы»', 'ok');
  };

  const loadCycle = (cycle: SavedCycle) => {
    const exs = Array.isArray(cycle.exercises) ? cycle.exercises : [];
    if (exs.length === 0) {
      showToast('В этом цикле не сохранён список упражнений', 'err');
      return;
    }
    setCustomExercises(exs.map((e) => ({ ...e })));
    showToast('Цикл «' + cycle.name + '» загружен: ' + exs.length + ' упр. в список (вкладка «Упражнения»)', 'ok');
  };

  const deleteCycle = (id: string) => {
    const updated = savedCycles.filter((c) => c.id !== id);
    const stored = writeStorage('myTrainingCycles', JSON.stringify(updated));
    if (!stored) {
      showToast('Не удалось удалить цикл: хранилище браузера переполнено или недоступно', 'err');
      return;
    }
    void saveNativeJsonBackup('bb-my-training-cycles.json', updated);
    setSavedCycles(updated);
    showToast('Цикл удалён из «Мои тренировки»', 'ok');
  };

  const planQuery = planSearch.trim().toLowerCase();
  const filteredPlans = planQuery
    ? savedPlans.filter((plan) => {
        if (plan.name.toLowerCase().includes(planQuery)) return true;
        return weeksOfPlan(plan).some((w) =>
          (Array.isArray(w.exercises) ? w.exercises : []).some((ex) => ex.name.toLowerCase().includes(planQuery)),
        );
      })
    : savedPlans;

  return (
    <div className="train-mytraining lib-mytraining train-library ath-scope">
      <div className="lib-title">⭐ Моя тренировка</div>
      <div className="lib-intro">Пользовательские упражнения, планы и циклы</div>

      <div className="lib-subnav" role="group" aria-label="Разделы моих тренировок">
        {SUB_TABS.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={active}
              data-active={active ? 'true' : 'false'}
              onClick={() => setSubTab(t.id)}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'exercises' ? (
        <div className="lib-pane">
          <div className="lib-form">
            <h4 className="lib-form-title">➕ Добавить упражнение</h4>
            <div className="lib-form-grid" aria-hidden="true">
              <span className="lib-plan-meta">Упражнение</span>
              <span className="lib-plan-meta">Сеты</span>
              <span className="lib-plan-meta">Повторы</span>
              <span className="lib-plan-meta">RIR</span>
            </div>
            <div className="lib-form-grid">
              <input
                className="lib-input"
                value={newExName}
                onChange={(e) => setNewExName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addExercise();
                }}
                placeholder="Название упражнения"
                aria-label="Название упражнения"
              />
              <input
                className="lib-input"
                type="number"
                min={1}
                max={20}
                step={1}
                value={newExSets}
                onChange={(e) => setNewExSets(Number(e.target.value) || 0)}
                placeholder="Напр. 3"
                aria-label="Подходы"
              />
              <input
                className="lib-input"
                type="number"
                min={1}
                max={100}
                step={1}
                value={newExReps}
                onChange={(e) => setNewExReps(Number(e.target.value) || 0)}
                placeholder="Напр. 10"
                aria-label="Повторы"
              />
              <input
                className="lib-input"
                type="number"
                min={0}
                max={10}
                step={1}
                value={newExRir}
                onChange={(e) => setNewExRir(Number(e.target.value) || 0)}
                placeholder="0-10"
                aria-label="RIR"
              />
            </div>
            <div className="lib-badge-wrap">
              <span className="lib-badge">Категория:</span>
              {GROUP_OPTIONS.slice(0, 12).map((g) => {
                const label = GROUP_LABELS[g] || EXTRA_GROUP_LABELS[g] || g;
                return (
                  <button key={g} type="button" className="lib-chip" onClick={() => setNewExName(`${label}: `)}>
                    {label}
                  </button>
                );
              })}
            </div>
            <button type="button" className="lib-btn lib-btn-block" onClick={addExercise}>
              Добавить
            </button>
          </div>

          {safeExercises.length > 0 ? (
            <div className="lib-form">
              <h4 className="lib-form-title">📝 Мои упражнения ({safeExercises.length})</h4>
              <div className="lib-list">
                {safeExercises.map((ex, i) => (
                  <div key={`${ex.name}-${i}`} className="lib-myex lib-plan-head">
                    <div>
                      <div className="lib-plan-title">{ex.name}</div>
                      <div className="lib-plan-meta">
                        {ex.sets}×{ex.reps} @ RIR {ex.rir}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="lib-btn lib-btn-danger lib-btn-sm"
                      aria-label={`Удалить упражнение ${ex.name}`}
                      onClick={() => removeExercise(i)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <div className="lib-form-row">
                <input
                  className="lib-input"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="Название плана..."
                  aria-label="Название плана"
                />
                <button type="button" className="lib-btn" onClick={savePlan}>
                  💾 Сохранить план
                </button>
                <button type="button" className="lib-btn lib-btn-danger" onClick={clearExercises}>
                  Очистить
                </button>
              </div>
            </div>
          ) : (
            <div className="lib-empty">
              <div className="lib-empty-icon" aria-hidden="true">
                🏋️
              </div>
              <div className="lib-empty-title">Список упражнений пуст</div>
              <div>Добавьте упражнение в форме выше — оно появится здесь и сохранится в браузере.</div>
            </div>
          )}
        </div>
      ) : subTab === 'plans' ? (
        <div className="lib-pane">
          <input
            className="lib-search"
            type="search"
            value={planSearch}
            onChange={(e) => setPlanSearch(e.target.value)}
            placeholder="🔍 Поиск по планам..."
            aria-label="Поиск по планам"
          />
          <div className="lib-plan-meta" aria-live="polite">
            Показано: {filteredPlans.length} из {savedPlans.length}
          </div>
          {savedPlans.length === 0 ? (
            <div className="lib-empty">
              <div className="lib-empty-icon" aria-hidden="true">
                📋
              </div>
              <div className="lib-empty-title">Нет сохранённых планов</div>
              <div>
                Соберите упражнения во вкладке «Упражнения» и нажмите «💾 Сохранить план» — план появится здесь.
              </div>
            </div>
          ) : filteredPlans.length === 0 ? (
            <div className="lib-empty">
              <div className="lib-empty-icon" aria-hidden="true">
                🔍
              </div>
              <div className="lib-empty-title">Ничего не найдено</div>
              <div>Попробуйте изменить поисковый запрос.</div>
            </div>
          ) : (
            filteredPlans.map((plan) => (
              <div key={plan.id} className="lib-plan">
                <div className="lib-plan-head">
                  <div>
                    <div className="lib-plan-title">{plan.name}</div>
                    <div className="lib-plan-meta">
                      {`${formatRuDate(plan.date)} · ${exercisesOfPlan(plan).length} упр.${
                        weeksOfPlan(plan).length > 1 ? ` · ${weeksOfPlan(plan).length} нед` : ''
                      }`}
                    </div>
                  </div>
                  <div className="lib-plan-actions">
                    <button
                      type="button"
                      className="lib-btn lib-btn-accent-ghost lib-btn-sm"
                      onClick={() => loadPlan({ ...plan, exercises: exercisesOfPlan(plan) })}
                    >
                      Загрузить
                    </button>
                    <button
                      type="button"
                      className="lib-btn lib-btn-violet lib-btn-sm"
                      onClick={() => addPlanToCurrent(plan)}
                    >
                      ➕ В мою
                    </button>
                    <button
                      type="button"
                      className="lib-btn lib-btn-violet lib-btn-sm"
                      onClick={() => loadPlanToConstructor(plan)}
                    >
                      📥 В конструктор
                    </button>
                    <button
                      type="button"
                      className="lib-btn lib-btn-sky lib-btn-sm"
                      onClick={() => exportPlanFile(plan)}
                    >
                      📤 В файл
                    </button>
                    <button
                      type="button"
                      className="lib-btn lib-btn-danger lib-btn-sm"
                      onClick={() => deletePlan(plan.id)}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
                {weeksOfPlan(plan).length > 1 && (
                  <div className="lib-weeks" role="group" aria-label="Недели плана">
                    {weeksOfPlan(plan).map((w) => {
                      const active = selectedWeekOfPlan(plan) === w.week;
                      return (
                        <button
                          key={w.week}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          aria-pressed={active}
                          onClick={() => setPlanWeek((p) => ({ ...p, [plan.id]: w.week }))}
                        >
                          нед {w.week}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="lib-plan-chips">
                  {exercisesOfPlan(plan).map((ex, i) => (
                    <span key={`${ex.name}-${i}`} className="lib-plan-chip">
                      {ex.name} {ex.sets}×{ex.reps}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : subTab === 'cycles' ? (
        <div className="lib-pane">
          <div className="lib-form">
            <h4 className="lib-form-title">🔄 Новый цикл</h4>
            <div className="lib-form-row">
              <input
                className="lib-input"
                value={cycleName}
                onChange={(e) => setCycleName(e.target.value)}
                placeholder="Название цикла..."
                aria-label="Название цикла"
              />
              <button type="button" className="lib-btn" onClick={saveCycle}>
                💾 Сохранить
              </button>
            </div>
            <div className="lib-plan-meta">
              Цикл создаётся на основе текущих настроек плана: {mesoLength} нед · {daysPerWeek} д/н · цель {goal} ·
              уровень {level}. В снимок попадут упражнения текущего списка ({safeExercises.length}).
            </div>
          </div>
          {savedCycles.length === 0 ? (
            <div className="lib-empty">
              <div className="lib-empty-icon" aria-hidden="true">
                🔄
              </div>
              <div className="lib-empty-title">Нет сохранённых циклов</div>
              <div>Нажмите «💾 Сохранить» — цикл появится здесь.</div>
            </div>
          ) : (
            savedCycles.map((cycle) => {
              const cycleExs = Array.isArray(cycle.exercises) ? cycle.exercises : [];
              return (
                <div key={cycle.id} className="lib-cycle">
                  <div className="lib-plan-head">
                    <div>
                      <div className="lib-plan-title">{cycle.name}</div>
                      <div className="lib-plan-meta">
                        {`${formatRuDate(cycle.date)} · ${cycle.weeks} нед · ${cycle.days} д/н · ${cycle.goal} · ${
                          cycle.level
                        }${cycleExs.length > 0 ? ` · ${cycleExs.length} упр.` : ''}`}
                      </div>
                    </div>
                    <div className="lib-plan-actions">
                      {cycleExs.length > 0 && (
                        <button
                          type="button"
                          className="lib-btn lib-btn-accent-ghost lib-btn-sm"
                          onClick={() => loadCycle(cycle)}
                        >
                          Загрузить
                        </button>
                      )}
                      <button
                        type="button"
                        className="lib-btn lib-btn-danger lib-btn-sm"
                        onClick={() => deleteCycle(cycle.id)}
                      >
                        Удалить
                      </button>
                    </div>
                  </div>
                  {cycleExs.length > 0 && (
                    <div className="lib-plan-chips">
                      {cycleExs.map((ex, i) => (
                        <span key={`${ex.name}-${i}`} className="lib-plan-chip">
                          {ex.name} {ex.sets}×{ex.reps}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="lib-pane">
          <div className="lib-title">📊 Прогресс из дневника</div>
          {!progressData || progressData.noData ? (
            <div className="lib-empty">
              <div className="lib-empty-icon" aria-hidden="true">
                📊
              </div>
              <div className="lib-empty-title">Нет данных</div>
              <div>Запишите тренировку во вкладке «Тренировка → Дневник», чтобы увидеть прогресс.</div>
            </div>
          ) : (
            (() => {
              const topExercises = Array.isArray(progressData.topExercises) ? progressData.topExercises : [];
              const weeks = Array.isArray(progressData.weeks) ? progressData.weeks : [];
              const total = Number(progressData.total) || 0;
              const tonnage = Number(progressData.totalTonnageAll) || 0;
              return (
                <>
                  <div className="lib-pstat lib-pstats">
                    <div className="lib-plan-title">Сводка</div>
                    <div className="lib-grid">
                      <div className="lib-stat">
                        <div className="lib-stat-label">Тренировок</div>
                        <div className="lib-stat-value">{total}</div>
                      </div>
                      <div className="lib-stat">
                        <div className="lib-stat-label">Тоннаж</div>
                        <div className="lib-stat-value">{(tonnage / 1000).toFixed(1)}k кг</div>
                      </div>
                    </div>
                  </div>

                  <div className="lib-ptop">
                    <div className="lib-plan-title">Топ-3 упражнения: расчётный 1ПМ</div>
                    {topExercises.length === 0 ? (
                      <div className="lib-plan-meta">Недостаточно данных</div>
                    ) : (
                      topExercises.map((ex, i) => {
                        const history = Array.isArray(ex.history) ? ex.history : [];
                        const values = history.map((d) => d.e1rm).filter((v) => Number.isFinite(v));
                        const max = values.length > 0 ? Math.max(...values) : 0;
                        const low = values.length > 0 ? Math.min(...values) : 0;
                        const spread = max - low;
                        const first = history[0]?.e1rm ?? 0;
                        const showChange =
                          history.length > 1 ? Math.round(((max - first) / Math.max(1, first)) * 100) : 0;
                        return (
                          <div key={`${ex.exercise}-${i}`} className="lib-card">
                            <div className="lib-plan-head">
                              <div className="lib-plan-title">
                                {i + 1}. {ex.exercise}
                              </div>
                              <div className={showChange > 0 ? 'lib-badge lib-badge-accent' : 'lib-badge'}>
                                {showChange > 0 ? '+' : ''}
                                {showChange}% · лучший {ex.best}кг ({ruCount(ex.count, RU_TRAININGS)})
                              </div>
                            </div>
                            <div
                              style={{
                                height: 24,
                                marginTop: 6,
                                borderRadius: 8,
                                overflow: 'hidden',
                                background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                              }}
                            >
                              <svg
                                viewBox={`0 0 ${Math.max(history.length, 1) * 20} 24`}
                                preserveAspectRatio="none"
                                style={{ width: '100%', height: '100%', display: 'block' }}
                              >
                                {(() => {
                                  if (history.length < 2) return null;
                                  const maxV = Math.max(...values, 1);
                                  const minV = Math.min(...values, 0);
                                  const range = Math.max(maxV - minV, 1);
                                  const pts = history
                                    .map((d, idx) => {
                                      const x = idx * 20 + 10;
                                      const y = 22 - ((d.e1rm - minV) / range) * 18;
                                      return `${x},${y}`;
                                    })
                                    .join(' ');
                                  return (
                                    <polyline
                                      points={pts}
                                      fill="none"
                                      stroke="var(--accent, #00e68a)"
                                      strokeWidth="1.5"
                                    />
                                  );
                                })()}
                              </svg>
                            </div>
                            {history.length > 1 ? (
                              <div
                                className="lib-plan-meta"
                                style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4 }}
                              >
                                <span>{shortDay(history[0].date)}</span>
                                <span>Спред: {spread}кг</span>
                                <span>{shortDay(history[history.length - 1].date)}</span>
                              </div>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="lib-pweeks">
                    <div className="lib-plan-title">Тоннаж по неделям (8 нед)</div>
                    {weeks.length === 0 ? (
                      <div className="lib-plan-meta">Нет данных</div>
                    ) : (
                      (() => {
                        const maxT = Math.max(...weeks.map((w) => Number(w[1]) || 0), 1);
                        return (
                          <div className="lib-list">
                            {weeks.map((w, i) => {
                              const val = Number(w[1]) || 0;
                              return (
                                <div key={`${w[0]}-${i}`} className="lib-myex">
                                  <span className="lib-plan-meta" style={{ minWidth: 72 }}>
                                    {w[0]}
                                  </span>
                                  <div
                                    style={{
                                      height: 8,
                                      borderRadius: 2,
                                      width: Math.round((val / maxT) * 150) + 'px',
                                      minWidth: 4,
                                      background: 'var(--info, #1e90ff)',
                                      opacity: 0.55,
                                    }}
                                  />
                                  <span className="lib-plan-meta" style={{ minWidth: 64, marginLeft: 'auto' }}>
                                    {Math.round(val).toLocaleString()} кг
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()
                    )}
                  </div>
                </>
              );
            })()
          )}
        </div>
      )}

      {/* Всплывающее уведомление: что и куда сохранено/загружено */}
      {toast && (
        <div role="status" aria-live="polite" className="lib-toast" data-type={toast.type}>
          {toast.type === 'ok' ? '✅ ' : '⚠️ '}
          {toast.msg}
        </div>
      )}
      <div className="lib-bottom-space" aria-hidden="true" />
    </div>
  );
};
