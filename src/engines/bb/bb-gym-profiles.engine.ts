/**
 * bb-gym-profiles.engine.ts — Профили залов («Зал / Дом / Командировка») и
 * точечная адаптация недели под командировочный инвентарь без пересборки всего плана.
 */
import type { BBPlan } from './bb-builder.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { isCandidateAllowed } from './bb-exercise-levels.engine';
import { trueMuscleOf } from '../movement-pattern';
import { refreshBBPlanSnapshots } from './bb-plan-snapshot.engine';
import type { PlatePreset } from './bb-plates.engine';
import { getExcludedMuscles } from '../manual-plan-builder';
import { isMobilityRestricted, resolveInjurySyndromeFilters } from './bb-mobility.engine';

export const GYM_PROFILES_STORAGE_KEY = 'he_bb_gym_profiles_v1';

export interface GymProfile {
  id: string;
  name: string;
  icon?: string;
  equipment: string[];
  platePreset?: PlatePreset['id'];
  maxSessionMinutes?: number;
  builtin?: boolean;
}

export const DEFAULT_GYM_PROFILES: GymProfile[] = [
  {
    id: 'gym_full',
    name: 'Полный зал',
    icon: '🏋️',
    equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
    platePreset: 'standard',
    maxSessionMinutes: 0,
    builtin: true,
  },
  {
    id: 'home_db_bench',
    name: 'Дом (гантели + турник)',
    icon: '🏠',
    equipment: ['dumbbell', 'bodyweight', 'bands'],
    platePreset: 'home_light',
    maxSessionMinutes: 60,
    builtin: true,
  },
  {
    id: 'travel_minimal',
    name: 'Командировка (минимум)',
    icon: '✈️',
    equipment: ['bodyweight', 'bands'],
    platePreset: 'home_light',
    maxSessionMinutes: 45,
    builtin: true,
  },
];

export function eqMatchesCatalog(allowedEq: string[], exEquipment: unknown, exName?: string): boolean {
  if (!allowedEq || allowedEq.length === 0) return true;
  const exEq = String(exEquipment || 'bodyweight').toLowerCase();
  const nm = String(exName || '').toLowerCase();
  const hasDipOrBar = allowedEq.some((k) => /pullup|dip|bar|gym|турник|брус/i.test(k));
  const needsDipOrBar = /брусь|брус|dip|турник|pull.?up|chin.?up|подтягиван|вис/i.test(nm);
  // Для минимального набора ['bodyweight', 'bands'] без турника/брусьев — не предлагаем турник и брусья.
  if (
    needsDipOrBar &&
    !hasDipOrBar &&
    allowedEq.every((k) => ['bodyweight', 'bands', 'band'].includes(k.toLowerCase()))
  ) {
    return false;
  }
  const map: Record<string, string[]> = {
    barbell: ['barbell', 'штанга', 'ez'],
    dumbbell: ['dumbbell', 'гантел'],
    cable: ['cable', 'блок', 'кроссов'],
    machine: ['machine', 'тренаж'],
    kettlebell: ['kettlebell', 'гиря', 'гир'],
    bodyweight: ['bodyweight', 'свой вес', 'турник', 'брусь'],
    bands: ['bands', 'band', 'резин'],
    band: ['bands', 'band', 'резин'],
  };
  return allowedEq.some((key) => {
    const k = key.toLowerCase();
    const tokens = map[k] || [k];
    return tokens.some((t) => exEq.includes(t));
  });
}

export function isBodyweightCatalogItem(ex: any): boolean {
  const eq = String(ex?.equipment || '').toLowerCase();
  const nm = String(ex?.name || '').toLowerCase();
  return (
    /bodyweight|свой вес|резин|band/.test(eq) ||
    /^(отжимания|подтягивания|планка|скручивания|подъём ног в висе|подъем ног|гиперэкстензия|берпи|брусья|обратные отжимания)/i.test(
      nm,
    )
  );
}

/** Загрузить профили залов (дефолты + пользовательские из localStorage). */
export function loadGymProfiles(): GymProfile[] {
  let custom: GymProfile[] = [];
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(GYM_PROFILES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed))
          custom = parsed.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string');
      }
    }
  } catch {
    custom = [];
  }
  const byId = new Map<string, GymProfile>();
  for (const d of DEFAULT_GYM_PROFILES) byId.set(d.id, d);
  for (const c of custom) byId.set(c.id, c);
  return [...byId.values()];
}

/** Сохранить или обновить профиль зала. Возвращает актуальный список. */
export function saveGymProfile(profile: GymProfile): GymProfile[] {
  const all = loadGymProfiles();
  const idx = all.findIndex((p) => p.id === profile.id);
  const def = DEFAULT_GYM_PROFILES.find((d) => d.id === profile.id);
  const saved: GymProfile = {
    ...profile,
    builtin: def ? (profile.builtin ?? def.builtin) : false,
  };
  if (idx >= 0) all[idx] = saved;
  else all.push(saved);
  const toStore = all.filter((p) => {
    const builtinDef = DEFAULT_GYM_PROFILES.find((d) => d.id === p.id);
    if (!builtinDef) return true;
    return JSON.stringify(p) !== JSON.stringify(builtinDef);
  });
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GYM_PROFILES_STORAGE_KEY, JSON.stringify(toStore));
    }
  } catch {
    /* quota */
  }
  return loadGymProfiles();
}

/** Удалить пользовательский профиль зала. Встроенные профили не удаляются. */
export function deleteGymProfile(id: string): GymProfile[] {
  if (DEFAULT_GYM_PROFILES.some((d) => d.id === id)) return loadGymProfiles();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(GYM_PROFILES_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        const next = parsed.filter((p: any) => p?.id !== id);
        localStorage.setItem(GYM_PROFILES_STORAGE_KEY, JSON.stringify(next));
      }
    }
  } catch {
    /* noop */
  }
  return loadGymProfiles();
}

/**
 * Адаптация одной недели плана под ограниченный инвентарь (командировка/дом):
 * заменяет несовместимые упражнения недели weekNumber на доступные из каталога
 * с сохранением целевой мышцы, сетов/повторов и обнулением веса для bodyweight.
 */
export function adaptWeekForTravel(
  plan: BBPlan,
  weekNumber: number,
  equipment: string[],
): { plan: BBPlan; replaced: number; rationale: string } {
  const cloned: BBPlan = structuredClone(plan);
  const weekObj = cloned.weeks.find((w) => w.week === weekNumber);
  if (!weekObj || !equipment || equipment.length === 0) {
    return { plan: cloned, replaced: 0, rationale: 'Адаптация недели не потребовалась.' };
  }
  const level = (cloned.level || cloned.inputSnapshot?.level || 'intermediate') as any;
  const allowExotic = level === 'advanced' || level === 'enhanced';
  const exclIdsBase = (cloned.inputSnapshot?.excludedExercises || []) as string[];
  const mobBase = (cloned.inputSnapshot?.mobilityRestrictions || []) as string[];
  const snapInjuries = (cloned.inputSnapshot?.injuries || []) as any[];
  const weekStartDate = (() => {
    const rawStart = cloned.inputSnapshot?.planStartWeek;
    const m = rawStart ? /^(\d{4})-(\d{2})-(\d{2})/.exec(String(rawStart)) : null;
    const d = m
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (weekNumber - 1) * 7, 12, 0, 0)
      : new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const synFilters = resolveInjurySyndromeFilters(snapInjuries, weekStartDate, mobBase);
  const injExclMuscles = getExcludedMuscles(snapInjuries, weekStartDate);
  const mob = synFilters.mobilityRestrictions;
  const avAxial = !!cloned.inputSnapshot?.avoidAxialLoad || synFilters.avoidAxialLoad;
  const bannedLower = synFilters.syndromeBannedNeedles.map((s) => s.toLowerCase());

  let replaced = 0;
  for (const session of weekObj.sessions) {
    const usedNames = new Set(session.exercises.map((e) => (e.name || e.exerciseName || '').toLowerCase()));
    for (const ex of session.exercises) {
      if ((ex as any).warmupActivator) continue;
      if (
        (ex as any).travelAdaptedWeek === weekNumber &&
        JSON.stringify((ex as any).travelAdaptedEquipment || []) === JSON.stringify(equipment)
      ) {
        continue;
      }
      const curCat = (EXERCISE_CATALOG as any[]).find(
        (c) => c.id === ex.exerciseName || c.name === ex.name || c.name === ex.exerciseName,
      );
      if (curCat && eqMatchesCatalog(equipment, curCat.equipment, curCat.name)) continue;
      if (!curCat) {
        const curName = ex.name || ex.exerciseName || '';
        const inferredEq =
          (ex as any).equipment ||
          (/штанга|гриф|barbell|ссб|ssb|ez/i.test(curName)
            ? 'barbell'
            : /гантел/i.test(curName)
              ? 'dumbbell'
              : /блок|кросс|тяга верх/i.test(curName)
                ? 'cable'
                : /тренаж|гакк|смит|хаммер/i.test(curName)
                  ? 'machine'
                  : 'bodyweight');
        if (eqMatchesCatalog(equipment, inferredEq, curName)) continue;
      }

      const targetMuscle = ex.muscle;
      const candidates = (EXERCISE_CATALOG as any[]).filter((c) => {
        if (!eqMatchesCatalog(equipment, c.equipment, c.name)) return false;
        if (isMobilityRestricted(c, mob)) return false;
        const cNameLow = String(c.name || '').toLowerCase();
        const cIdLow = String(c.id || '').toLowerCase();
        if (bannedLower.some((n) => cNameLow.includes(n) || cIdLow.includes(n))) return false;
        const tm = trueMuscleOf(c);
        if (tm && injExclMuscles.has(tm)) return false;
        const matchesMuscle = tm === targetMuscle || String(c.group || '').toLowerCase() === targetMuscle;
        if (!matchesMuscle) return false;
        return isCandidateAllowed(c, {
          level,
          strictLevel: false,
          equipment,
          excludedExercises: exclIdsBase,
          avoidAxialLoad: avAxial,
          mobilityRestrictions: mob,
          maxTier: allowExotic ? 3 : 2,
        });
      });

      const pick = candidates.find((c) => !usedNames.has(String(c.name || '').toLowerCase())) || candidates[0];
      if (!pick) continue;

      usedNames.add(String(pick.name || '').toLowerCase());
      const prevName = ex.name || ex.exerciseName;
      ex.name = pick.name;
      ex.exerciseName = pick.name;
      (ex as any).exerciseId = pick.id || pick.name;
      (ex as any).equipment = pick.equipment || (isBodyweightCatalogItem(pick) ? 'bodyweight' : equipment[0]);
      if (pick.type) ex.exerciseType = pick.type;
      const bwZero = isBodyweightCatalogItem(pick);
      if (bwZero) {
        for (const ws of ex.workSets || []) ws.weight = 0;
        if (ex.warmupSets) ex.warmupSets = [];
      } else {
        for (const ws of ex.workSets || []) {
          if (ws.weight > 0) ws.weight = Math.max(2, Math.round(ws.weight * 0.7 * 2) / 2);
        }
      }
      (ex as any).travelAdaptedWeek = weekNumber;
      (ex as any).travelAdaptedEquipment = [...equipment];
      const setsNum = ex.sets || ex.workSets?.length || 2;
      const repsLabel = Array.isArray(ex.repsRange)
        ? `${ex.repsRange[0]}–${ex.repsRange[1]}`
        : `${ex.workSets?.[0]?.reps || 12}`;
      const note = `✈️ Замена под инвентарь недели ${weekNumber} (вместо «${prevName}»)`;
      const cue = bwZero
        ? `${setsNum}×${repsLabel} со своим весом/резиной @ RIR ${ex.rir ?? 2} — работайте в полной амплитуде без рывков.`
        : `${setsNum}×${repsLabel} @ RIR ${ex.rir ?? 2} — адаптировано под инвентарь [${equipment.join(', ')}].`;
      ex.comment = `${note} · ${cue}`;
      ex.rationale = note;
      replaced++;
    }
  }

  const eqLabel = equipment.join(', ');
  const rationale =
    replaced > 0
      ? `✈️ Неделя ${weekNumber} адаптирована под инвентарь [${eqLabel}]: заменено ${replaced} упр.`
      : `✈️ Неделя ${weekNumber} уже совместима с инвентарём [${eqLabel}].`;
  if (!Array.isArray(cloned.rationale)) cloned.rationale = [];
  if (replaced > 0 && !cloned.rationale.includes(rationale)) cloned.rationale.push(rationale);

  try {
    const origEquip = cloned.inputSnapshot?.equipment;
    refreshBBPlanSnapshots(cloned, {
      validationOptions: {
        level,
        equipment: Array.isArray(origEquip) && origEquip.length > 0 ? origEquip : equipment,
        excludedExercises: exclIdsBase,
        checkOrder: true,
        methodology: cloned.inputSnapshot?.methodology,
        onCourse: (cloned as any).onCourse,
        maxWorkingSets: cloned.maxWorkingSets,
        maxExercises: cloned.maxExercises,
      },
      refreshFrequency: true,
      refreshValidationRationale: true,
    });
  } catch {
    /* best effort snapshot refresh */
  }

  return { plan: cloned, replaced, rationale };
}
