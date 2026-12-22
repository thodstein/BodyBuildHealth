/**
 * combat-presets.ts — C-P2-5: пресеты оборудования, инвентаря и методик для
 * конструктора единоборств (паритет с BB-auto).
 *
 * ЧЕСТНОСТЬ.
 *  • Пресеты оборудования задают только список снарядов в семантике
 *    `combat-equipment.ts`: пустой список `[]` и `'other'` означают «доступно
 *    всё», поэтому минимальные наборы НЕ кодируются пустым массивом или
 *    `['other']`. «Свой вес + резинки» выражается явным `['band']`: класс
 *    `bodyweight` доступен всегда, остальные классы отсекаются.
 *  • Пресеты плит/гантелей/гирь — это шаг веса снаряда для округления, НЕ
 *    норматив и не рекомендация нагрузки (`COMBAT_PRESET_NOTE`).
 *  • Пресеты методик меняют только планировочные поля `CombatInput`
 *    (methodology/dupMode/intensityTech/periodization/conditioning/volume/
 *    progression/deload/maxSessionMinutes); они не трогают дисциплину, цель,
 *    уровень, травмы и весогонку и не являются медицинской рекомендацией.
 */
import type { CombatInput } from './combat.types';
import { normalizeCombatInventory, type CombatInventory } from './combat-inventory';

/** Честная оговорка для UI: пресет — удобный старт, а не норматив. */
export const COMBAT_PRESET_NOTE =
  'Пресеты — это шаг веса снаряда, не норматив; методические пресеты — планировочный ориентир, а не медицинская рекомендация.';

/** id снарядов, которые понимает конструктор (`EQUIP_RU` / чипы UI). */
export const COMBAT_PRESET_EQUIPMENT_IDS = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'sled',
  'kettlebell',
  'band',
  'other',
] as const;

export interface CombatEquipmentPreset {
  id: string;
  label: string;
  desc: string;
  equipment: string[];
}

export interface CombatPlatePreset {
  id: string;
  label: string;
  desc: string;
  inventory: CombatInventory;
}

export interface CombatMethodPreset {
  id: string;
  label: string;
  desc: string;
  patch: Partial<CombatInput>;
}

export const COMBAT_EQUIPMENT_PRESETS: CombatEquipmentPreset[] = [
  {
    id: 'full_gym',
    label: 'Полный зал',
    desc: 'Штанга, гантели, тренажёры, блоки, санки, гири, резинки и спецснаряд — как есть.',
    equipment: [...COMBAT_PRESET_EQUIPMENT_IDS],
  },
  {
    id: 'home_dumbbell',
    label: 'Дом: гантели',
    desc: 'Гантели, резинки и свой вес; без штанги, тренажёров, блоков, саней и гирь.',
    equipment: ['dumbbell', 'band'],
  },
  {
    id: 'garage_barbell',
    label: 'Гараж: штанга',
    desc: 'Штанга, гантели и резинки; без тренажёров, блоков/каната, саней, гирь и спецснаряда.',
    equipment: ['barbell', 'dumbbell', 'band'],
  },
  {
    id: 'bodyweight_band',
    label: 'Свой вес + резинки',
    desc: 'Только свой вес и резинки (класс band); свободных весов, тренажёров и блоков нет.',
    equipment: ['band'],
  },
  {
    id: 'travel_minimal',
    label: 'Минимум в поездке',
    desc: 'Отель/поездка: свой вес + резинки; без зала и свободных весов.',
    equipment: ['band'],
  },
];

export const COMBAT_PLATE_PRESETS: CombatPlatePreset[] = [
  {
    id: 'standard_gym',
    label: 'Стандартный зал',
    desc: 'Гриф 20 кг, блины 25/20/15/10/5/2.5/1.25 кг, гантели 5–40 кг, гири 8/16/24/32 кг. Шаг веса снаряда, не норматив.',
    inventory: {
      barWeight: 20,
      platePairs: { '25': 2, '20': 2, '15': 2, '10': 2, '5': 2, '2.5': 2, '1.25': 2 },
      dbSteps: [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40],
      kbWeights: [8, 16, 24, 32],
    },
  },
  {
    id: 'home_small',
    label: 'Небольшой домашний набор',
    desc: 'Гриф 20 кг и блины 10/5/2.5 кг; поправьте под реальный инвентарь. Шаг веса снаряда, не норматив.',
    inventory: {
      barWeight: 20,
      platePairs: { '10': 2, '5': 2, '2.5': 2 },
    },
  },
  {
    id: 'dumbbell_set',
    label: 'Набор гантелей',
    desc: 'Гантели с шагом 2.5 кг от 5 до 40 кг; подставьте реальные веса. Шаг веса снаряда, не норматив.',
    inventory: {
      dbSteps: [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40],
    },
  },
  {
    id: 'kettlebell_set',
    label: 'Набор гирь',
    desc: 'Гири 8/16/24/32 кг (канон движка); подставьте реальные веса. Шаг веса снаряда, не норматив.',
    inventory: {
      kbWeights: [8, 16, 24, 32],
    },
  },
];

export const COMBAT_METHOD_PRESETS: CombatMethodPreset[] = [
  {
    id: 'power_base',
    label: 'База силы и мощности',
    desc: 'Компаунд-фёрст, ATR, MAV, линейная рампа, обычная прогрессия и делод; без DUP и спецтехник. Планировочный ориентир.',
    patch: {
      methodology: 'compound_first',
      dupMode: 'off',
      intensityTech: 'none',
      periodizationModel: 'atr_10',
      volumeGoal: 'mav',
      volumeRamp: 'linear',
      volumeWave: 'off',
      progressionStrategy: 'standard',
      deloadType: 'standard',
      conditioningMode: 'auto',
      maxSessionMinutes: null,
    },
  },
  {
    id: 'fight_camp',
    label: 'Кэмп к бою',
    desc: 'Кэмп-раскладка 8 недель, авто-кондиция, мини-делод и стандартная прогрессия; дату боя и весогонку задаёт пользователь.',
    patch: {
      periodizationModel: 'camp_8',
      conditioningMode: 'auto',
      deloadType: 'mini',
      progressionStrategy: 'standard',
      maxSessionMinutes: null,
    },
  },
  {
    id: 'minimal_time',
    label: 'Минимум времени',
    desc: 'Короткие сессии: кондиция в зале выключена, MEV-объём, без рампы/волны, лимит 45 мин, двойная прогрессия.',
    patch: {
      conditioningMode: 'off',
      volumeGoal: 'mev',
      volumeRamp: 'off',
      volumeWave: 'off',
      maxSessionMinutes: 45,
      progressionStrategy: 'double',
    },
  },
  {
    id: 'grappling_strength',
    label: 'Сила для грэпплинга',
    desc: 'Тяжёлые/лёгкие дни, MAV, линейная рампа и памп-делод; цель и дисциплину не меняет.',
    patch: {
      dupMode: 'heavy_light',
      volumeGoal: 'mav',
      volumeRamp: 'linear',
      deloadType: 'pump',
      maxSessionMinutes: null,
    },
  },
  {
    id: 'striking_speed',
    label: 'Скорость для ударных',
    desc: 'Power-endurance DUP, без спецтехник, алактатная кондиция и недельная волна объёма; цель и дисциплину не меняет.',
    patch: {
      dupMode: 'power_endurance',
      intensityTech: 'none',
      conditioningMode: 'alactic',
      volumeWave: 'weekly',
      maxSessionMinutes: null,
    },
  },
];

/** Допустимые значения методических полей `CombatInput` (для валидатора). */
const METHOD_PATCH_VALUES: Record<string, readonly unknown[]> = {
  methodology: ['compound_first', 'pre_exhaust', 'post_exhaust'],
  dupMode: ['off', 'power_endurance', 'heavy_light', 'conjugate'],
  intensityTech: ['none', 'rest_pause', 'myo_reps', 'cluster', 'contrast'],
  periodizationModel: ['atr_10', 'linear_12', 'conjugate', 'camp_8', 'linear'],
  conditioningMode: ['auto', 'off', 'alactic', 'lactic', 'aerobic'],
  volumeGoal: ['mev', 'mav', 'mrv'],
  volumeRamp: ['off', 'linear', 'step'],
  volumeWave: ['off', 'weekly', 'biweekly'],
  progressionStrategy: ['standard', 'double', 'wave', 'block'],
  deloadType: ['standard', 'pump', 'neural', 'full_rest', 'mini'],
};
const METHOD_PATCH_KEYS = new Set([...Object.keys(METHOD_PATCH_VALUES), 'maxSessionMinutes']);
const EQUIPMENT_ID_SET = new Set<string>(COMBAT_PRESET_EQUIPMENT_IDS);

function copyInventory(inv: CombatInventory): CombatInventory {
  const out: CombatInventory = { ...inv };
  if (inv.platePairs) out.platePairs = { ...inv.platePairs };
  if (inv.dbSteps) out.dbSteps = [...inv.dbSteps];
  if (inv.kbWeights) out.kbWeights = [...inv.kbWeights];
  if (inv.bands) out.bands = [...inv.bands];
  return out;
}

export function listCombatEquipmentPresets(): CombatEquipmentPreset[] {
  return COMBAT_EQUIPMENT_PRESETS.map((p) => ({ ...p, equipment: [...p.equipment] }));
}

/** Найти пресет оборудования; неизвестный id → null (ошибку не выдумываем). */
export function applyCombatEquipmentPreset(id?: string | null): { ok: boolean; equipment: string[] } | null {
  const preset = COMBAT_EQUIPMENT_PRESETS.find((p) => p.id === String(id));
  if (!preset) return null;
  return { ok: true, equipment: [...preset.equipment] };
}

/** Найти пресет плит/инвентаря; возвращает нормализованную копию или null. */
export function applyCombatPlatePreset(id?: string | null): CombatInventory | null {
  const preset = COMBAT_PLATE_PRESETS.find((p) => p.id === String(id));
  if (!preset) return null;
  return normalizeCombatInventory(copyInventory(preset.inventory));
}

/** Найти методический пресет; возвращает копию patch или null. */
export function applyCombatMethodPreset(id?: string | null): { ok: boolean; patch: Partial<CombatInput> } | null {
  const preset = COMBAT_METHOD_PRESETS.find((p) => p.id === String(id));
  if (!preset) return null;
  return { ok: true, patch: { ...preset.patch } };
}

/**
 * Проверка каталога пресетов: уникальные id, непустые подписи, корректные
 * значения снарядов/инвентаря/методик. Возвращает список ошибок ([] — ок).
 */
export function validateCombatPresets(): string[] {
  const errs: string[] = [];
  const all = [
    ...COMBAT_EQUIPMENT_PRESETS.map((p) => ({ p, kind: 'equipment' })),
    ...COMBAT_PLATE_PRESETS.map((p) => ({ p, kind: 'plate' })),
    ...COMBAT_METHOD_PRESETS.map((p) => ({ p, kind: 'method' })),
  ];
  const seenIds = new Set<string>();
  for (const { p, kind } of all) {
    const id = String(p?.id || '');
    if (!id) errs.push(`${kind}: пустой id`);
    else if (!/^[a-z][a-z0-9_]*$/.test(id)) errs.push(`${id}: недопустимый id`);
    if (seenIds.has(id)) errs.push(`${id}: дубль id`);
    seenIds.add(id);
    if (!String(p?.label || '').trim()) errs.push(`${id}: пустая подпись`);
    if (!String(p?.desc || '').trim()) errs.push(`${id}: пустое описание`);
  }

  for (const p of COMBAT_EQUIPMENT_PRESETS) {
    if (!Array.isArray(p.equipment) || p.equipment.length === 0) {
      // [] в equipmentAllows значит «доступно всё» — пресет не должен быть пустым.
      errs.push(`${p.id}: пустой список снарядов (пусто = всё, не минимум)`);
      continue;
    }
    const seen = new Set<string>();
    for (const eq of p.equipment) {
      if (!EQUIPMENT_ID_SET.has(eq)) errs.push(`${p.id}: неизвестный снаряд ${eq}`);
      if (seen.has(eq)) errs.push(`${p.id}: дубль снаряда ${eq}`);
      seen.add(eq);
    }
    // 'other' в equipmentAllows открывает всё; пресет с ним обязан перечислить
    // все классы явно, иначе это скрытый «полный зал», а не минимальный набор.
    if (seen.has('other') && seen.size !== COMBAT_PRESET_EQUIPMENT_IDS.length) {
      errs.push(`${p.id}: 'other' открывает всё — перечислите классы явно`);
    }
  }

  for (const p of COMBAT_PLATE_PRESETS) {
    const inv = normalizeCombatInventory(p.inventory);
    if (!inv) {
      errs.push(`${p.id}: инвентарь пустой или не нормализуется`);
      continue;
    }
    if (JSON.stringify(inv) !== JSON.stringify(p.inventory)) {
      errs.push(`${p.id}: инвентарь должен быть уже нормализован`);
    }
  }

  for (const p of COMBAT_METHOD_PRESETS) {
    const patch = p.patch as Record<string, unknown>;
    const keys = Object.keys(patch || {});
    if (keys.length === 0) errs.push(`${p.id}: пустой patch`);
    for (const key of keys) {
      if (!METHOD_PATCH_KEYS.has(key)) {
        errs.push(`${p.id}: поле ${key} не входит в методические поля CombatInput`);
        continue;
      }
      const value = patch[key];
      if (key === 'maxSessionMinutes') {
        if (value !== null && !(typeof value === 'number' && Number.isFinite(value) && value > 0)) {
          errs.push(`${p.id}: maxSessionMinutes должен быть положительным числом или null`);
        }
        continue;
      }
      const allowed = METHOD_PATCH_VALUES[key];
      if (!allowed || !allowed.includes(value)) errs.push(`${p.id}: недопустимое значение ${key}=${String(value)}`);
    }
  }

  return errs;
}

export interface CombatPresetCatalog {
  equipment: CombatEquipmentPreset[];
  plates: CombatPlatePreset[];
  methods: CombatMethodPreset[];
  note: string;
}

/** Каталог для UI: копии пресетов + честная оговорка. */
export function getCombatPresetCatalog(): CombatPresetCatalog {
  return {
    equipment: listCombatEquipmentPresets(),
    plates: COMBAT_PLATE_PRESETS.map((p) => ({ ...p, inventory: copyInventory(p.inventory) })),
    methods: COMBAT_METHOD_PRESETS.map((p) => ({ ...p, patch: { ...p.patch } })),
    note: COMBAT_PRESET_NOTE,
  };
}
