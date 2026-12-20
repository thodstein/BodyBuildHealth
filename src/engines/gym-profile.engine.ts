/**
 * gym-profile.engine.ts — профили зала (оборудование, гриф, блины, шаг весов).
 *
 * Зачем: в зале у человека разные снаряды и шаг гантелей/тренажёров; один и тот же
 * «+2.5 кг» не подходит для гантелей 12.5→15 и для блока с шагом 5 кг. Профиль
 * питает степперы веса, калькулятор блинов и рекомендации «следующий подход».
 * Всё хранится локально в localStorage; план и медицинские данные не затрагиваются.
 */
import { formatWeight, weightNumber, weightUnitLabel, type ProfileUnits } from '../core/profile-units';

export interface GymProfile {
  id: string;
  name: string;
  /** Вес грифа, кг (для штанги; 0 — если гриф не используется). */
  barWeightKg: number;
  /** Доступные блины, кг (номиналы на одну сторону). */
  platesKg: number[];
  /** Шаг веса для гантелей (на одну гантель), кг. */
  dumbbellStepKg: number;
  /** Шаг веса для блочных/рычажных тренажёров, кг. */
  machineStepKg: number;
  /** Доступное оборудование (свободные ключи: barbell, dumbbells, machines, bodyweight...). */
  equipment?: string[];
}

export const GYM_PROFILES_KEY = 'he_gym_profiles_v1';
export const GYM_ACTIVE_PROFILE_KEY = 'he_gym_active_profile_id_v1';

const DEFAULT_PROFILES: GymProfile[] = [
  {
    id: 'gym',
    name: 'Зал',
    barWeightKg: 20,
    platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
    dumbbellStepKg: 2.5,
    machineStepKg: 5,
    equipment: ['barbell', 'dumbbells', 'machines'],
  },
  {
    id: 'home',
    name: 'Дом',
    barWeightKg: 20,
    platesKg: [20, 10, 5, 2.5, 1.25],
    dumbbellStepKg: 2.5,
    machineStepKg: 5,
    equipment: ['barbell', 'dumbbells'],
  },
];

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

function cleanPlates(value: unknown): number[] {
  const raw = Array.isArray(value) ? value : [];
  const out = raw
    .map((v) => num(v, 0, 0, 500))
    .filter((v) => v > 0)
    .sort((a, b) => b - a);
  return [...new Set(out)].slice(0, 20);
}

export function normalizeGymProfile(raw: unknown, fallbackId = 'gym'): GymProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GymProfile>;
  const name = String(r.name ?? '')
    .trim()
    .slice(0, 40);
  if (!name) return null;
  const id =
    String(r.id ?? '')
      .trim()
      .slice(0, 40) || fallbackId;
  const plates = cleanPlates(r.platesKg);
  return {
    id,
    name,
    barWeightKg: num(r.barWeightKg, 20, 0, 100),
    platesKg: plates.length > 0 ? plates : [25, 20, 15, 10, 5, 2.5, 1.25],
    dumbbellStepKg: num(r.dumbbellStepKg, 2.5, 0.25, 25),
    machineStepKg: num(r.machineStepKg, 5, 0.25, 50),
    equipment: Array.isArray(r.equipment)
      ? [
          ...new Set(
            r.equipment
              .map((x) =>
                String(x ?? '')
                  .trim()
                  .slice(0, 24),
              )
              .filter(Boolean),
          ),
        ].slice(0, 20)
      : undefined,
  };
}

export function defaultGymProfiles(): GymProfile[] {
  return DEFAULT_PROFILES.map((p) => ({
    ...p,
    platesKg: [...p.platesKg],
    equipment: p.equipment ? [...p.equipment] : undefined,
  }));
}

export function loadGymProfiles(): GymProfile[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(GYM_PROFILES_KEY);
    if (!raw) return defaultGymProfiles();
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const seen = new Set<string>();
    const out: GymProfile[] = [];
    for (const item of list) {
      const clean = normalizeGymProfile(item, `gym_${out.length + 1}`);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      out.push(clean);
    }
    return out.length > 0 ? out : defaultGymProfiles();
  } catch {
    return defaultGymProfiles();
  }
}

function persist(profiles: GymProfile[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(GYM_PROFILES_KEY, JSON.stringify(profiles));
    return true;
  } catch {
    return false;
  }
}

export function saveGymProfile(profile: Partial<GymProfile> & { name: string }): GymProfile[] {
  const current = loadGymProfiles();
  const clean = normalizeGymProfile(
    {
      ...profile,
      id: profile.id || `gym_${Date.now().toString(36)}`,
    },
    `gym_${current.length + 1}`,
  );
  if (!clean) return current;
  const idx = current.findIndex((p) => p.id === clean.id);
  const next = idx >= 0 ? current.map((p, i) => (i === idx ? clean : p)) : [...current, clean];
  persist(next);
  return next;
}

export function deleteGymProfile(id: string): GymProfile[] {
  const current = loadGymProfiles();
  if (current.length <= 1) return current;
  const next = current.filter((p) => p.id !== id);
  const safe = next.length > 0 ? next : current;
  persist(safe);
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(GYM_ACTIVE_PROFILE_KEY) === id) {
      localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, safe[0].id);
    }
  } catch {
    /* ignore */
  }
  return safe;
}

export function activeGymProfile(profiles?: GymProfile[] | null): GymProfile {
  const list = profiles && profiles.length > 0 ? profiles : loadGymProfiles();
  try {
    const activeId = typeof localStorage === 'undefined' ? '' : localStorage.getItem(GYM_ACTIVE_PROFILE_KEY) || '';
    const hit = list.find((p) => p.id === activeId);
    if (hit) return hit;
  } catch {
    /* ignore */
  }
  return list[0] ?? defaultGymProfiles()[0];
}

export function setActiveGymProfile(id: string): boolean {
  const list = loadGymProfiles();
  if (!list.some((p) => p.id === id)) return false;
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, id);
    return true;
  } catch {
    return false;
  }
}

/** Шаг штанги: два самых маленьких блина (на обе стороны), иначе 2.5 кг. */
export function barbellStepKg(profile: Pick<GymProfile, 'platesKg'>): number {
  const positive = (profile.platesKg || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (positive.length === 0) return 2.5;
  const minPlate = Math.min(...positive);
  const step = Math.round(minPlate * 2 * 100) / 100;
  return step > 0 ? Math.max(0.25, step) : 2.5;
}

/** Подобрать шаг веса по названию упражнения и профилю зала. */
export function weightStepForExercise(name: string, profile: GymProfile | null | undefined): number {
  const p = profile ?? activeGymProfile();
  const n = String(name ?? '').toLowerCase();
  if (/гантел|dumbbell|db\b|гиря|kettlebell/.test(n)) return p.dumbbellStepKg;
  if (/блок|тренаж|кроссовер|crossover|блоч|рычаг|смит|машина|machine|stack|cable/.test(n)) return p.machineStepKg;
  return barbellStepKg(p);
}

export interface PlateBreakdown {
  achievableKg: number;
  remainderKg: number;
  perSide: number[];
  barWeightKg: number;
}

/**
 * Разложить целевой вес на гриф + блины (на одну сторону). Жадный алгоритм —
 * стандарт калькулятора блинов; недостижимый остаток честно возвращается.
 */
export function plateBreakdown(targetKg: number, profile: GymProfile | null | undefined): PlateBreakdown {
  const p = profile ?? activeGymProfile();
  const target = Math.max(0, Number(targetKg) || 0);
  const bar = Math.max(0, p.barWeightKg);
  if (target < bar) {
    return { achievableKg: target, remainderKg: 0, perSide: [], barWeightKg: bar };
  }
  const perSideLoad = (target - bar) / 2;
  const plates = [...p.platesKg]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => b - a);
  const used: number[] = [];
  let left = perSideLoad;
  for (const plate of plates) {
    while (left + 1e-9 >= plate) {
      used.push(plate);
      left = Math.round((left - plate) * 100) / 100;
    }
  }
  const achievable = Math.round((bar + used.reduce((s, n) => s + n, 0) * 2) * 100) / 100;
  const remainder = Math.max(0, Math.round((target - achievable) * 100) / 100);
  return { achievableKg: achievable, remainderKg: remainder, perSide: used, barWeightKg: bar };
}

export function formatPlateBreakdown(b: PlateBreakdown, units: ProfileUnits = 'metric'): string {
  if (units === 'imperial') {
    if (b.perSide.length === 0) return b.barWeightKg > 0 ? `гриф ${formatWeight(b.barWeightKg, units)}` : 'без блинов';
    const counts = new Map<number, number>();
    b.perSide.forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
    const parts = [...counts.entries()].map(([plate, count]) =>
      count > 1 ? `${count}×${weightNumber(plate, units)}` : `${weightNumber(plate, units)}`,
    );
    return `${b.barWeightKg > 0 ? `гриф ${formatWeight(b.barWeightKg, units)} + ` : ''}${parts.join(' + ')} ${weightUnitLabel(units)}/сторона`;
  }
  if (b.perSide.length === 0) return b.barWeightKg > 0 ? `гриф ${b.barWeightKg} кг` : 'без блинов';
  const counts = new Map<number, number>();
  b.perSide.forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
  const parts = [...counts.entries()].map(([plate, count]) => (count > 1 ? `${count}×${plate}` : `${plate}`));
  return `${b.barWeightKg > 0 ? `гриф ${b.barWeightKg} + ` : ''}${parts.join(' + ')} кг/сторона`;
}
