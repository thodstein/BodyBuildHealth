/**
 * bb-personal-sfr.engine.ts — Персональная адаптация SFR (Stimulus-to-Fatigue Ratio).
 *
 * Статический `bb-sfr-db.ts` даёт популяционный рейтинг SFR 1..5. На практике
 * одно и то же упражнение у разных атлетов даёт разный памп, DOMS и нагрузку
 * на суставы. Модуль собирает субъективный и объективный фидбек по упражнению
 * и плавно смешивает личный SFR со статическим (`w = samples / (samples + 3)`,
 * потолок веса личного опыта 0.65).
 */

export const PERSONAL_SFR_STORAGE_KEY = 'he_bb_personal_sfr_v1';

export interface PersonalSfrObservation {
  exerciseKey: string;
  exerciseName?: string;
  muscle?: string;
  /** Субъективный памп / связь мышца-мозг (1..5). */
  pumpScore: number;
  /** Отсроченная мышечная боль / системная усталость (1..5). */
  sorenessScore: number;
  /** Дискомфорт в суставах/связках (0 = нет, 3 = выраженный). */
  jointDiscomfort: number;
  /** Дельта производительности относительно прошлого цикла (-1..1). */
  performanceDelta: number;
  observedAt: string;
}

export interface PersonalSfrSummary {
  exerciseKey: string;
  samples: number;
  personalSfr: number;
  avgPump: number;
  avgSoreness: number;
  avgJointDiscomfort: number;
  lastObservedAt: string;
}

export type PersonalSfrStore = Record<string, PersonalSfrSummary>;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Канонический ключ упражнения для персонального SFR. */
export function normalizeSfrExerciseKey(ex: { id?: string; name?: string; exerciseKey?: string } | string): string {
  if (typeof ex === 'string') {
    return ex
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '');
  }
  const raw = ex?.exerciseKey || ex?.id || ex?.name || '';
  return String(raw)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '');
}

function scoreObservation(obs: PersonalSfrObservation): number {
  const pump = clamp(Number(obs.pumpScore) || 3, 1, 5);
  const soreness = clamp(Number(obs.sorenessScore) || 2, 1, 5);
  const joint = clamp(Number(obs.jointDiscomfort) || 0, 0, 3);
  const perf = clamp(Number(obs.performanceDelta) || 0, -1, 1);

  // Стимул (памп + прогресс) минус избыточная усталость/суставной стресс.
  const pumpTerm = (pump - 3) * 0.55;
  const sorenessPenalty = soreness > 3 ? (soreness - 3) * 0.4 : soreness < 2 ? -0.15 : 0.1;
  const jointPenalty = joint * 0.7;
  const perfBonus = perf * 0.6;

  return clamp(3.2 + pumpTerm + sorenessPenalty + perfBonus - jointPenalty, 1, 5);
}

/** Чтение словаря персонального SFR из localStorage (безопасно для SSR/worker). */
export function loadPersonalSfrStore(): PersonalSfrStore {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(PERSONAL_SFR_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as PersonalSfrStore;
  } catch {
    return {};
  }
}

/** Сохранение словаря персонального SFR в localStorage. */
export function savePersonalSfrStore(store: PersonalSfrStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PERSONAL_SFR_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* quota/worker noop */
  }
}

/** Полный сброс персональных наблюдений SFR. */
export function clearPersonalSfrStore(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(PERSONAL_SFR_STORAGE_KEY);
  } catch {
    /* noop */
  }
}

/** Зафиксировать новое наблюдение SFR по упражнению и пересчитать скользящие средние. */
export function recordPersonalSfrObservation(obs: PersonalSfrObservation): PersonalSfrSummary {
  const store = loadPersonalSfrStore();
  const keys = Array.from(
    new Set(
      [
        normalizeSfrExerciseKey(obs.exerciseKey),
        obs.exerciseName ? normalizeSfrExerciseKey(obs.exerciseName) : '',
      ].filter(Boolean),
    ),
  );
  const primaryKey = keys[0] || 'unknown_exercise';
  const prev = store[primaryKey];
  const obsScore = scoreObservation(obs);
  const nPrev = prev?.samples ?? 0;
  const nNext = nPrev + 1;

  const pump = clamp(Number(obs.pumpScore) || 3, 1, 5);
  const soreness = clamp(Number(obs.sorenessScore) || 2, 1, 5);
  const joint = clamp(Number(obs.jointDiscomfort) || 0, 0, 3);

  const summary: PersonalSfrSummary = {
    exerciseKey: primaryKey,
    samples: nNext,
    personalSfr: round1(((prev?.personalSfr ?? obsScore) * nPrev + obsScore) / nNext),
    avgPump: round1(((prev?.avgPump ?? pump) * nPrev + pump) / nNext),
    avgSoreness: round1(((prev?.avgSoreness ?? soreness) * nPrev + soreness) / nNext),
    avgJointDiscomfort: round1(((prev?.avgJointDiscomfort ?? joint) * nPrev + joint) / nNext),
    lastObservedAt: obs.observedAt || new Date().toISOString(),
  };

  for (const k of keys) {
    store[k] = k === primaryKey ? summary : { ...summary, exerciseKey: k };
  }
  savePersonalSfrStore(store);
  return summary;
}

/** Найти персональную сводку SFR по id или названию упражнения. */
export function getPersonalSfrSummary(
  ex: { id?: string; name?: string; exerciseKey?: string } | string,
  store?: PersonalSfrStore,
): PersonalSfrSummary | null {
  const s = store ?? loadPersonalSfrStore();
  if (!s || Object.keys(s).length === 0) return null;
  if (typeof ex === 'string') {
    return s[normalizeSfrExerciseKey(ex)] ?? null;
  }
  const idKey = ex?.id ? normalizeSfrExerciseKey(ex.id) : '';
  if (idKey && s[idKey]) return s[idKey];
  const customKey = ex?.exerciseKey ? normalizeSfrExerciseKey(ex.exerciseKey) : '';
  if (customKey && s[customKey]) return s[customKey];
  const nameKey = ex?.name ? normalizeSfrExerciseKey(ex.name) : '';
  if (nameKey && s[nameKey]) return s[nameKey];
  return null;
}

/**
 * Смешивает статический SFR (`baseSfr`) с персональной статистикой:
 * вес личного опыта `w = min(0.65, samples / (samples + 3))`.
 * При отсутствии наблюдений возвращает `baseSfr` без лишних вычислений (O(1) fast-path).
 */
export function computeBlendedSfr(
  ex: { id?: string; name?: string; exerciseKey?: string },
  baseSfr: number | null,
  storeOverride?: PersonalSfrStore,
): number | null {
  try {
    if (!storeOverride && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PERSONAL_SFR_STORAGE_KEY);
      if (!raw) return baseSfr;
    }
    const summary = getPersonalSfrSummary(ex, storeOverride);
    if (!summary || summary.samples <= 0) return baseSfr;
    const w = Math.min(0.65, summary.samples / (summary.samples + 3));
    const anchor = baseSfr ?? 3.5;
    return round1(clamp(anchor * (1 - w) + summary.personalSfr * w, 1, 5));
  } catch {
    return baseSfr;
  }
}
