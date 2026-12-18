/**
 * manual-quick-groups.ts — «Быстрое добавление» упражнений по карточкам групп мышц
 * в ручном ББ-редакторе.
 *
 * Карточки берут ключи из `GROUP_RU` (18 ключей: broad + гранулярные biceps/quads/
 * delt_front/abs/traps/forearms/full…). В каталоге `EXERCISE_CATALOG_FULL.group` есть
 * только broad-группы (chest/back/legs/shoulders/arms/core + единичные triceps/calves),
 * поэтому `getExercisesByGroup('biceps')` и т.п. возвращали [] — «нет упражнений»,
 * а broad-группы резались до 6 — «очень мало». Здесь ключ карточки разворачивается
 * в реальный пул каталога (с уточнением для гранулярных групп) и сортируется под
 * профиль: избранное → слабые → база → доступный инвентарь.
 */
import { EXERCISE_CATALOG_FULL } from '../../../core/exercise-catalog';
import type { Exercise } from '../../../core/types';
import { isAxialLoadExercise } from '../../../engines/exercise-selector.engine';
import { GROUP_RU } from './program-types';

export interface QuickAddExercise {
  id: string;
  name: string;
  group?: string;
  type?: string;
  equipment?: string;
  isFavorite?: boolean;
  isWeak?: boolean;
}

interface QuickGroupBucket {
  /** Группы каталога (`EXERCISE_CATALOG_FULL.group`). */
  groups: readonly string[];
  /** Уточнение для гранулярных карточек (по targetMuscle/названию). */
  match?: RegExp;
}

/** Ключ карточки GROUP_RU → группы каталога + уточняющий паттерн. */
export const QUICK_GROUP_BUCKETS: Record<string, QuickGroupBucket> = {
  chest: { groups: ['chest'] },
  back: { groups: ['back'] },
  legs: { groups: ['legs', 'calves'] },
  shoulders: { groups: ['shoulders'] },
  arms: { groups: ['arms', 'triceps'] },
  core: { groups: ['core'] },
  quads: { groups: ['legs'], match: /квадрицепс|quad|прямая мышца бедра/i },
  hamstrings: {
    groups: ['legs'],
    match: /бицепс бедр|задн[а-яё]* (поверхност|цеп)|hamstring|сгибани[а-яё]* ног|полусухож/i,
  },
  glutes: { groups: ['legs'], match: /ягодиц|glute/i },
  calves: { groups: ['legs', 'calves'], match: /икронож|камбаловид|голен|calves|нос(к|очк)/i },
  delt_front: { groups: ['shoulders'], match: /передн[а-яё]*.*дельт|дельтовидн[а-яё]*\s*\(передн|front delt/i },
  delt_mid: {
    groups: ['shoulders'],
    match: /средн[а-яё]*.*дельт|дельтовидн[а-яё]*\s*\((средн|латеральн)|side delt|lateral/i,
  },
  delt_rear: { groups: ['shoulders'], match: /задн[а-яё]*.*дельт|дельтовидн[а-яё]*\s*\(задн|rear delt/i },
  biceps: { groups: ['arms'], match: /бицепс|bicep|плечелуч|brachial/i },
  triceps: { groups: ['arms', 'triceps'], match: /трицепс|tricep/i },
  abs: { groups: ['core'] },
  traps: { groups: ['back', 'shoulders'], match: /трапец|trap/i },
  forearms: { groups: ['arms'], match: /предплеч|запяст|кист|forearm|wrist|grip/i },
  full: { groups: [] }, // «Общее» — весь каталог
};

/** Пул упражнений каталога для карточки группы (непустой для любой группы из GROUP_RU). */
export function catalogPoolForQuickGroup(key: string): Exercise[] {
  const bucket = QUICK_GROUP_BUCKETS[key];
  if (!bucket) return [];
  const base = bucket.groups.length
    ? EXERCISE_CATALOG_FULL.filter((e) => bucket.groups.includes(e.group ?? ''))
    : EXERCISE_CATALOG_FULL.slice();
  if (bucket.match && base.length > 0) {
    const refined = base.filter((e) => bucket.match!.test(`${e.targetMuscle ?? ''} ${e.name ?? ''}`));
    if (refined.length > 0) return refined;
  }
  if (base.length > 0) return base;
  // Страховка: группа известна, но по фильтру пусто — отдаём каталог, чтобы карточка не была пустой.
  return EXERCISE_CATALOG_FULL.slice();
}

/** Строки быстрого добавления под профиль (избранное → слабые → база → инвентарь). */
export function quickAddExercisesForGroup(
  key: string,
  prof?: {
    favoriteExercises?: string[];
    excludedExercises?: string[];
    weakPoints?: string[];
    equipment?: string[];
    avoidAxialLoad?: boolean;
  } | null,
): QuickAddExercise[] {
  const pool = catalogPoolForQuickGroup(key);
  if (pool.length === 0) return [];
  const favs = new Set(prof?.favoriteExercises ?? []);
  const weak = new Set(prof?.weakPoints ?? []);
  const excluded = new Set(prof?.excludedExercises ?? []);
  const equipment = new Set((prof?.equipment ?? []).map((e) => String(e).toLowerCase()));
  const avoidAxial = !!prof?.avoidAxialLoad;
  const rows = pool
    .filter((e) => !excluded.has(e.id) && !excluded.has(e.name))
    .filter((e) => !avoidAxial || !isAxialLoadExercise(e))
    .map((e, idx) => {
      const eqRaw = (e as { equipment?: unknown }).equipment;
      const eqList = Array.isArray(eqRaw)
        ? eqRaw.map((x) => String(x).toLowerCase())
        : eqRaw
          ? [String(eqRaw).toLowerCase()]
          : [];
      const equipmentText = eqList.length ? eqList.join('/') : '—';
      const eqMatch = equipment.size === 0 || eqList.some((x) => equipment.has(x));
      return {
        id: e.id,
        name: e.name,
        group: e.group,
        type: e.type,
        equipment: equipmentText,
        isFavorite: favs.has(e.id),
        isWeak: weak.has(e.group ?? '') || weak.has(key),
        order: idx,
        eqMatch,
      };
    })
    .sort(
      (a, b) =>
        Number(b.isFavorite) - Number(a.isFavorite) ||
        Number(b.isWeak) - Number(a.isWeak) ||
        Number(b.type === 'compound') - Number(a.type === 'compound') ||
        Number(b.eqMatch) - Number(a.eqMatch) ||
        a.order - b.order,
    )
    .map(({ order: _order, eqMatch: _eqMatch, ...row }) => row);
  return rows;
}

/** Все ключи карточек быстрого добавления (из GROUP_RU). */
export const QUICK_ADD_GROUP_KEYS = Object.keys(GROUP_RU);
