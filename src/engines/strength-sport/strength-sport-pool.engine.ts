/**
 * strength-sport-pool.engine.ts — пулы и фильтрация для ТА/стронга (вынос из builder)
 * Содержит POOL_BY_TAG, OLY/STRONG sets, STRONG_FALLBACK BFS, filterPool, gentleFactor, basePmFor, getExerciseMeta
 * Изолировано — не трогает BB/LMS
 */
import { filterByTier, filterByInjury } from './strength-sport-selection';
import { filterByMobility, isAxialLoadExerciseSS } from './strength-sport-mobility';
import { getExerciseByIdFull as getExerciseById } from '../../core/exercise-catalog';
import { EXERCISE_ALIAS_MAP } from '../../data/lms-cycles/exercise-alias-map';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { pmForWeek } from './strength-sport-progression';
import { STRONG_FALLBACK_COEFF, isCarry } from './strength-sport-event-types';
import type { StrengthSportExercise, StrengthSportInput, StrengthSportWeek } from './strength-sport.types';

export const POOL_BY_TAG: Record<string, string[]> = {
  snatch_day: [
    'snatch',
    'hang_snatch',
    'power_snatch',
    'muscle_snatch',
    'high_hang_snatch',
    'deficit_snatch',
    'block_snatch',
    'pause_snatch',
    'snatch_pull',
    'pause_pull',
    'overhead_squat_v2',
    'snatch_balance',
    'back_squat',
    'front_squat',
  ],
  clean_day: [
    'clean_and_jerk',
    'hang_clean',
    'power_clean',
    'muscle_clean',
    'deficit_clean',
    'block_clean',
    'low_block_clean',
    'pause_clean',
    'push_jerk',
    'split_jerk',
    'pause_jerk',
    'push_press',
    'jerk_recovery',
    'behind_neck_jerk',
    'front_squat_clean_grip',
    'front_squat',
  ],
  strength_day: [
    'squat',
    'front_squat',
    'back_squat',
    'pause_squat',
    'tempo_squat',
    'deadlift',
    'sumo_dl',
    'rdl',
    'bench_bar',
    'db_press',
    'ohp',
    'pin_press',
  ],
  technique_day: [
    'hang_snatch',
    'hang_clean',
    'high_hang_snatch',
    'muscle_snatch',
    'muscle_clean',
    'snatch_balance',
    'jerk_dip',
    'overhead_squat_v2',
    'pause_snatch',
    'pause_clean',
    'pause_jerk',
  ],
  pull_day: ['snatch_pull', 'clean_pull', 'pause_pull', 'deficit_pull', 'rdl', 'deadlift', 'row_bar', 'pullup'],
  accessory_day: [
    'db_press',
    'ohp',
    'lateral_raise',
    'face_pull',
    'row_db',
    'hip_thrust',
    'pause_squat',
    'tempo_squat',
  ],
  overhead_day: [
    'log_press',
    'axle_press',
    'circus_db_press',
    'circus_db_medley',
    'viking_press',
    'ohp',
    'push_press',
    'db_press',
    'push_jerk',
    'pause_jerk',
    'jerk_recovery',
    'behind_neck_jerk',
    'pin_press',
  ],
  deadlift_day: [
    'deadlift',
    'sumo_dl',
    'axle_deadlift',
    'car_deadlift_18',
    'car_deadlift_side',
    'deadlift_max',
    'rdl',
    'deficit_pull',
    'farmers_walk_heavy',
    'yoke_walk',
    'frame_carry',
    'conan_wheel',
  ],
  squat_day: [
    'squat',
    'front_squat',
    'pause_squat',
    'tempo_squat',
    'hack_squat',
    'leg_press',
    'bulgarian_split',
    'calf_raise',
    'overhead_squat_v2',
    'duck_walk',
  ],
  event_day: [
    'farmers_walk_heavy',
    'yoke_walk',
    'frame_carry',
    'husafell_carry',
    'conan_wheel',
    'shield_carry',
    'duck_walk',
    'atlas_stone_load',
    'atlas_stone_over_bar',
    'natural_stone_shoulder',
    'sandbag_load',
    'sandbag_over_bar',
    'sandbag_shoulder',
    'keg_toss',
    'keg_over_bar',
    'zercher_carry',
    'tire_flip',
    'sled_push_sprint',
    'truck_pull',
    'arm_over_arm',
    'car_deadlift_18',
    'car_deadlift_side',
    'axle_press',
    'viking_press',
    'circus_db_medley',
  ],
  oly_day: [
    'snatch',
    'clean_and_jerk',
    'high_hang_snatch',
    'snatch_pull',
    'clean_pull',
    'front_squat',
    'pause_snatch',
    'pause_clean',
    'pause_jerk',
  ],
};

export const OLY_IDS = new Set([
  'snatch',
  'hang_snatch',
  'power_snatch',
  'high_hang_snatch',
  'muscle_snatch',
  'deficit_snatch',
  'block_snatch',
  'pause_snatch',
  'clean_and_jerk',
  'hang_clean',
  'power_clean',
  'muscle_clean',
  'deficit_clean',
  'block_clean',
  'low_block_clean',
  'pause_clean',
  'push_jerk',
  'split_jerk',
  'pause_jerk',
  'snatch_pull',
  'clean_pull',
  'pause_pull',
  'deficit_pull',
  'snatch_balance',
  'overhead_squat_v2',
  'jerk_dip',
  'jerk_recovery',
  'behind_neck_jerk',
  'pause_squat',
  'tempo_squat',
]);
export const STRONG_IDS = new Set([
  'log_press',
  'axle_press',
  'viking_press',
  'yoke_walk',
  'farmers_walk_heavy',
  'frame_carry',
  'husafell_carry',
  'conan_wheel',
  'shield_carry',
  'duck_walk',
  'atlas_stone_load',
  'atlas_stone_over_bar',
  'natural_stone_shoulder',
  'sandbag_load',
  'sandbag_over_bar',
  'sandbag_shoulder',
  'keg_toss',
  'keg_over_bar',
  'keg_load',
  'axle_deadlift',
  'car_deadlift_18',
  'car_deadlift_side',
  'deadlift_max',
  'circus_db_press',
  'circus_db_medley',
  'tire_flip',
  'stone_lift',
  'zercher_carry',
  'sled_push_sprint',
  'sandbag_carry',
  'truck_pull',
  'arm_over_arm',
]);

export function isOly(id: string): boolean {
  return OLY_IDS.has(id);
}
export function isStrong(id: string): boolean {
  return STRONG_IDS.has(id);
}

export const STRONG_FALLBACK: Record<string, string> = {
  log_press: 'push_press',
  axle_press: 'push_press',
  viking_press: 'push_press',
  yoke_walk: 'farmers_walk_heavy',
  frame_carry: 'farmers_walk_heavy',
  husafell_carry: 'sandbag_carry',
  conan_wheel: 'sandbag_carry',
  shield_carry: 'sandbag_carry',
  duck_walk: 'farmers_walk_heavy',
  truck_pull: 'sled_drag',
  arm_over_arm: 'sled_drag',
  farmers_walk_heavy: 'deadlift',
  atlas_stone_load: 'sandbag_load',
  atlas_stone_over_bar: 'sandbag_load',
  natural_stone_shoulder: 'sandbag_shoulder',
  sandbag_load: 'deadlift',
  sandbag_over_bar: 'sandbag_load',
  sandbag_shoulder: 'rdl',
  keg_toss: 'sandbag_shoulder',
  keg_over_bar: 'sandbag_shoulder',
  keg_load: 'sandbag_shoulder',
  axle_deadlift: 'deadlift',
  car_deadlift_18: 'deadlift',
  car_deadlift_side: 'deadlift',
  deadlift_max: 'deadlift',
  circus_db_press: 'db_press',
  circus_db_medley: 'db_press',
  tire_flip: 'deadlift',
  zercher_carry: 'farmers_walk_heavy',
  sandbag_carry: 'farmers_walk_heavy',
  sled_drag: 'farmers_walk_heavy',
  sled_push: 'farmers_walk_heavy',
};

/**
 * Токены, означающие спецснаряды (йок/камни/лог/сани/покрышка/гиря/диски…).
 * Канонический чип UI — `'other'` («Прочее (спецснаряды…)»); legacy-алиасы
 * (`specialty`/`sled`/`kettlebell`/`plate`/`band`/`suspension`/`smith`/`rope`/`strongman`)
 * трактуются так же. Единая семантика для pool и builder.
 */
export const SS_SPECIALTY_EQUIPMENT: ReadonlySet<string> = new Set([
  'other',
  'specialty',
  'strongman',
  'plate',
  'kettlebell',
  'band',
  'suspension',
  'smith',
  'rope',
  'sled',
]);

/**
 * Доступны ли спецснаряды в наборе оборудования.
 * Пустой/null/undefined список — ограничений нет («доступно всё», как в UI) → true.
 * `'other'` или legacy-алиас спецснаряда → true; только обычные снаряды → false.
 */
export function hasSpecialtyEquipment(eq: readonly string[] | null | undefined): boolean {
  if (!Array.isArray(eq) || eq.length === 0) return true;
  for (const raw of eq) {
    const t = String(raw ?? '')
      .trim()
      .toLowerCase();
    if (SS_SPECIALTY_EQUIPMENT.has(t)) return true;
  }
  return false;
}

export function filterPool(ids: string[], input: StrengthSportInput): string[] {
  let out = [...ids];
  if (input.excludedExercises?.length) {
    const excl = new Set(input.excludedExercises.map((s) => s.toLowerCase()));
    out = out.filter((id) => !excl.has(id.toLowerCase()));
  }
  const eq = (input.equipment || []).map((s) => String(s).toLowerCase()).filter(Boolean);
  const eqSet = new Set(eq);
  const hasOther = hasSpecialtyEquipment(eq);
  // Травма/мобильность — жёсткий safety-гейт: упражнение, исключённое им, не
  // возвращается fallback-ом. Раньше пустой пул «добивался» через beforeInjury,
  // то есть ровно исключёнными движениями (жим стоя при ограничении плеча).
  const injuries = input.injuries as any;
  const mob = input.mobilityRestrictions;
  const avoidAxial = !!(input as any).avoidAxialLoad;
  const applySafety = (pool: string[]): string[] => {
    let p = filterByInjury(pool, injuries);
    p = filterByMobility(p, mob);
    return p;
  };
  const preferNonAxial = (pool: string[]): string[] => {
    if (!avoidAxial) return pool;
    const nonAxial = pool.filter((id) => !isAxialLoadExerciseSS(id));
    return nonAxial.length > 0 ? nonAxial : pool.slice(0, 2); // всё осевое — как раньше
  };
  // P2 (волна 15): непустой список оборудования фильтрует кандидатов по реальному
  // снаряду (getExerciseByIdFull/SS_EX_META), а не только стронг-фолбэк.
  // bodyweight доступен всегда; barbell — только при явном 'barbell';
  // спецснаряды (канон 'other' + legacy-алиасы, см. hasSpecialtyEquipment) —
  // только при наличии спецснаряда в наборе; неизвестный/пустой снаряд не
  // отбрасываем. Применяется ПОСЛЕ стронг-фолбэка (чтобы не путать пустой
  // из-за оборудования пул с пустым пулом tier).
  const equipmentAllows = (id: string): boolean => {
    if (eq.length === 0) return true;
    // Спецснаряды есть → стронг-кандидаты доступны как раньше. Без спецснарядов
    // стронг-ивенты идут через фолбэк пула: пропускаем только канонический
    // фолбэк-перенос «фермер», остальные стронг-id проверяются по реальному
    // снаряду каталога (сани/мешок/бочка/утиная — спецснаряды → отсекаются).
    if (isStrong(id) && (hasOther || id === 'farmers_walk_heavy')) return true;
    let rawEq: unknown = '';
    try {
      const hit = getExerciseById(id);
      if (!hit && !Object.prototype.hasOwnProperty.call(SS_EX_META, id)) return true;
      rawEq = hit ? (hit as any).equipment : getExerciseMeta(id)?.equipment;
    } catch {
      rawEq = '';
    }
    const rawEmpty = rawEq == null || (Array.isArray(rawEq) ? rawEq.length === 0 : String(rawEq).trim() === '');
    if (rawEmpty) return true; // неизвестный/пустой снаряд не отбрасываем
    const equipment = equipmentPrimarySS(rawEq);
    if (!equipment || equipment === 'unknown' || equipment === 'universal' || equipment === 'bodyweight') return true;
    if (equipment === 'barbell') return eqSet.has('barbell');
    if (SS_SPECIALTY_EQUIPMENT.has(equipment)) return hasOther;
    if (['dumbbell', 'machine', 'cable'].includes(equipment)) return eqSet.has(equipment);
    return true; // неизвестное оборудование не отбрасываем
  };
  const beforeTier = [...out];
  out = filterByTier(out, input.level, input.allowExotic, hasOther);
  if (!hasOther) {
    const strongSet = new Set(Object.keys(STRONG_FALLBACK));
    const isCarryOrig = (id: string) =>
      [
        'yoke_walk',
        'farmers_walk_heavy',
        'frame_carry',
        'husafell_carry',
        'zercher_carry',
        'sandbag_carry',
        'sled_push_sprint',
        'conan_wheel',
        'shield_carry',
        'duck_walk',
        'truck_pull',
        'arm_over_arm',
        'sled_drag',
        'sled_push',
      ].includes(id);
    const resolveFallback = (id: string, visited = new Set<string>()): string | null => {
      if (isCarryOrig(id)) return 'farmers_walk_heavy';
      let cur = STRONG_FALLBACK[id];
      while (cur && !visited.has(cur)) {
        visited.add(cur);
        if (!strongSet.has(cur)) return cur;
        if (isCarryOrig(cur)) return 'farmers_walk_heavy';
        const nxt = STRONG_FALLBACK[cur];
        if (nxt && !visited.has(nxt)) cur = nxt;
        else return cur;
      }
      return cur || null;
    };
    const hadCarryBefore = beforeTier.some(isCarryOrig);
    for (const orig of beforeTier)
      if (!out.includes(orig)) {
        const fb = resolveFallback(orig);
        if (fb && !out.includes(fb)) out.push(fb);
      }
    if (hadCarryBefore && !out.some(isCarryOrig)) {
      if (!out.includes('farmers_walk_heavy')) out.push('farmers_walk_heavy');
    }
    if (out.length === 0) out = ['back_squat', 'deadlift', 'ohp'].slice(0, 3);
  }
  const equipped = eq.length > 0 ? out.filter(equipmentAllows) : out;
  const equippedBeforeTier = eq.length > 0 ? beforeTier.filter(equipmentAllows) : beforeTier;
  const safe = preferNonAxial(applySafety(equipped));
  if (safe.length > 0) return safe;
  // Пул опустел после safety-фильтров. Возврат beforeInjury нарушил бы
  // инвариант (это ровно исключённые травмой движения). Ослабляем только
  // tier/equipment (софт-ограничения), а safety применяем повторно.
  const relaxed = preferNonAxial(applySafety(equippedBeforeTier));
  if (relaxed.length > 0) return relaxed;
  // P1 (волна 15): equipment-фильтр не должен оставлять сессию без упражнений,
  // когда под выбранный снаряд в пуле ничего нет (ТА/гибрид + dumbbell/machine/
  // cable/other, где почти все кандидаты — штанга/стронг). Откатываемся к
  // кандидатам без equipment-фильтра (сначала tier-пул out со стронг-фолбэком,
  // затем beforeTier), safety-гейт (травмы/мобильность) применяем повторно.
  if (eq.length > 0) {
    const noEquipment = preferNonAxial(applySafety(out));
    if (noEquipment.length > 0) return noEquipment;
    return preferNonAxial(applySafety(beforeTier));
  }
  return [];
}

export function gentleFactor(id: string, injuries: any[] | undefined): number {
  if (!injuries || injuries.length === 0) return 1;
  const txt = JSON.stringify(injuries).toLowerCase();
  const knee = txt.includes('knee') || txt.includes('колен');
  const back = txt.includes('back') || txt.includes('спин') || txt.includes('поясн');
  const shoulder = txt.includes('shoulder') || txt.includes('плеч');
  const wrist = txt.includes('wrist') || txt.includes('запяст');
  if (
    knee &&
    [
      'back_squat',
      'front_squat',
      'hack_squat',
      'bulgarian_split',
      'squat',
      'overhead_squat_v2',
      'snatch_balance',
      'car_deadlift_18',
      'car_deadlift_side',
      'conan_wheel',
      'shield_carry',
      'duck_walk',
      'truck_pull',
    ].includes(id)
  )
    return 0.6;
  if (
    back &&
    [
      'deadlift',
      'sumo_dl',
      'axle_deadlift',
      'car_deadlift_18',
      'car_deadlift_side',
      'deadlift_max',
      'yoke_walk',
      'frame_carry',
      'husafell_carry',
      'conan_wheel',
      'shield_carry',
      'truck_pull',
      'arm_over_arm',
      'atlas_stone_load',
      'atlas_stone_over_bar',
      'natural_stone_shoulder',
      'sandbag_load',
      'sandbag_over_bar',
      'sandbag_shoulder',
      'keg_toss',
      'keg_over_bar',
      'snatch_pull',
      'clean_pull',
    ].includes(id)
  )
    return 0.6;
  if (
    shoulder &&
    [
      'snatch',
      'log_press',
      'axle_press',
      'viking_press',
      'push_jerk',
      'split_jerk',
      'overhead_squat_v2',
      'ohp',
      'push_press',
      'circus_db_press',
      'circus_db_medley',
      'keg_toss',
      'conan_wheel',
    ].includes(id)
  )
    return 0.65;
  if (wrist && ['clean_and_jerk', 'front_squat_clean_grip', 'hang_clean', 'truck_pull', 'arm_over_arm'].includes(id))
    return 0.7;
  return 1;
}

interface BasePmResolution {
  pm: number;
  /** Ключ workMax, по которому сработал placeholder-фолбэк; null — реальный ПМ (или расчёт от него). */
  fallbackKey: string | null;
}

function resolveBasePm(id: string, wm: StrengthSportInput['workMax']): BasePmResolution {
  // Санитизация входа: отрицательные/NaN/Infinity ПМ раньше проходили в вес
  // (Math.round(-10 * 0.75 / 2.5) * 2.5 = -7.5). 0 = «нет данных» → фолбэк.
  const raw: any = wm || {};
  const safe: any = {};
  for (const k of Object.keys(raw)) {
    const n = Number(raw[k]);
    safe[k] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  wm = safe as StrengthSportInput['workMax'];
  const pick = (keys: string[], fallback: number, fallbackKey: string): BasePmResolution => {
    for (const k of keys) {
      const v = (wm as any)[k];
      if (v) return { pm: v, fallbackKey: null };
    }
    return { pm: fallback, fallbackKey };
  };
  // Тяги классики считаются от ПМ СВОЕГО движения: в ТА-циклах рывковая тяга
  // задаётся 85-110% от рывка, толчковая — от толчка. Раньше обе уходили в
  // `wm.deadlift`, и при рывке 100 кг план выдавал тягу 185-220 кг (а без
  // введённой становой — 120×pct). Это была ошибка чтения данных цикла:
  // «тяги 90-110% от классики» превращались в «% от становой».
  if (id === 'snatch_pull') return pick(['snatch'], 60, 'snatch');
  if (id === 'clean_pull') return pick(['cleanJerk', 'clean', 'frontSquat'], 80, 'cleanJerk');
  // Безликие тяги (пауза/дефицит) не привязаны к классике — остаются от тяги.
  if (id === 'pause_pull' || id === 'deficit_pull') return pick(['deadlift'], 120, 'deadlift');
  if (
    id.includes('pull') &&
    (id.includes('snatch') || id.includes('clean') || id.includes('deficit') || id.includes('pause'))
  )
    return pick(['deadlift'], 120, 'deadlift');
  // Оверхед-присед — не рывок: при отсутствии ПМ рывка это 70% приседа
  // (OHS/squat ≈ 0.65-0.70, Everett/Zecchin), а не плейсхолдер «рывок 60 кг».
  // Иначе стронгмен без рывка получал OHS 40 кг «из воздуха».
  if (id === 'overhead_squat_v2') {
    if (wm.snatch) return { pm: wm.snatch, fallbackKey: null };
    if (wm.backSquat) return { pm: Math.round((wm.backSquat * 0.7) / 2.5) * 2.5, fallbackKey: null };
    return { pm: 60, fallbackKey: 'snatch' };
  }
  if (
    [
      'snatch',
      'hang_snatch',
      'power_snatch',
      'high_hang_snatch',
      'muscle_snatch',
      'deficit_snatch',
      'block_snatch',
      'pause_snatch',
      'snatch_balance',
    ].includes(id) ||
    id.includes('snatch')
  )
    return pick(['snatch'], 60, 'snatch');
  // front_squat_clean_grip — фронт-присед, а не взятие: раньше он попадал в
  // ветку clean (выше) и считался от толчка, занижая фронт-присед на ~20-25%.
  // front squat имеет СВОЙ ПМ в UI: раньше он игнорировался (брался backSquat),
  // и введённый фронт-присед не влиял ни на один вес плана.
  if (id === 'front_squat' || id === 'front_squat_clean_grip') {
    // Без явного ПМ фронт-приседа — 85% от приседа, а не 100%: фронт всегда легче
    // спины (Everett/Catalyst: front/back ≈ 0.85-0.93). Раньше фронт-присед
    // получал вес как у спины и выглядел переоценённым.
    if (wm.frontSquat) return { pm: wm.frontSquat, fallbackKey: null };
    if (wm.backSquat) return { pm: Math.round((wm.backSquat * 0.85) / 2.5) * 2.5, fallbackKey: null };
    return { pm: 100, fallbackKey: 'frontSquat' };
  }
  if (
    [
      'clean_and_jerk',
      'hang_clean',
      'power_clean',
      'muscle_clean',
      'deficit_clean',
      'block_clean',
      'low_block_clean',
      'pause_clean',
      'push_jerk',
      'split_jerk',
      'pause_jerk',
      'jerk_dip',
      'jerk_recovery',
      'behind_neck_jerk',
    ].includes(id) ||
    id.includes('clean') ||
    id.includes('jerk')
  )
    return pick(['cleanJerk', 'clean', 'frontSquat'], 80, 'cleanJerk');
  if (
    ['squat', 'back_squat', 'hack_squat', 'pause_squat', 'tempo_squat', 'overhead_squat_v2'].includes(id) ||
    id.includes('squat')
  )
    return pick(['backSquat', 'frontSquat'], 100, 'backSquat');
  // Strongman event-specific max (PRO): отдельный ввод, не фоллбэк через deadlift.
  // Порядок важен: ветка `id.includes('deadlift')` ниже иначе перехватывает
  // axle_deadlift/car_deadlift/deadlift_max и игнорирует введённый максимум ивента.
  if (id === 'axle_deadlift') return pick(['axleDeadlift', 'deadlift'], 120, 'axleDeadlift');
  if (id === 'car_deadlift_18' || id === 'car_deadlift_side')
    return pick(['carDeadlift', 'deadlift'], 120, 'carDeadlift');
  if (id === 'deadlift_max') return pick(['deadlift', 'axleDeadlift'], 120, 'deadlift');
  // Лог-жим — свой максимум, а не жим лёжа/overhead: иначе лог 100 кг считался
  // от overheadPress 60 и весь план лога уезжал в 160% ПМ.
  if (id === 'log_press') return pick(['logPress', 'overheadPress', 'bench'], 60, 'logPress');
  if (['deadlift', 'sumo_dl', 'rdl', 'deficit_pull', 'pause_pull'].includes(id) || id.includes('deadlift'))
    return pick(['deadlift'], 120, 'deadlift');
  // Снаряд (покрышка/сани) — свой вес, а не прокси от приседа/становой.
  // Пусто — старый фолбэк (совместимость), но в плане будет честная подпись.
  if (id === 'tire_flip') return pick(['tire', 'backSquat'], 100, 'tire');
  if (id.startsWith('sled')) return pick(['sled', 'deadlift'], 120, 'sled');
  if (id === 'yoke_walk') return pick(['yokeWalk', 'deadlift'], 180, 'yokeWalk');
  if (id === 'frame_carry') return pick(['frameCarry', 'farmersWalk', 'deadlift'], 140, 'frameCarry');
  if (id === 'husafell_carry') return pick(['husafellCarry', 'farmersWalk', 'deadlift'], 140, 'husafellCarry');
  if (
    id === 'farmers_walk_heavy' ||
    id === 'zercher_carry' ||
    id === 'sandbag_carry' ||
    id === 'conan_wheel' ||
    id === 'shield_carry' ||
    id === 'duck_walk'
  )
    return pick(['farmersWalk', 'frameCarry', 'deadlift'], 140, 'farmersWalk');
  if (
    id === 'atlas_stone_load' ||
    id === 'atlas_stone_over_bar' ||
    id === 'natural_stone_shoulder' ||
    id === 'stone_lift'
  )
    return pick(['atlasStone', 'deadlift'], 100, 'atlasStone');
  if (
    id === 'sandbag_shoulder' ||
    id === 'sandbag_load' ||
    id === 'sandbag_over_bar' ||
    id === 'keg_over_bar' ||
    id === 'keg_load'
  )
    return pick(['sandbagLoad', 'atlasStone', 'deadlift'], 100, 'sandbagLoad');
  if (id === 'keg_toss' || id === 'sandbag_toss') return pick(['kegToss', 'atlasStone'], 80, 'kegToss');
  if (id === 'axle_press') return pick(['axlePress', 'logPress', 'overheadPress'], 60, 'axlePress');
  if (id === 'circus_db_press' || id === 'circus_db_medley')
    return pick(['circusDbPress', 'logPress', 'overheadPress'], 60, 'circusDbPress');
  if (id === 'viking_press') return pick(['axlePress', 'logPress', 'overheadPress'], 60, 'axlePress');
  if (id === 'truck_pull' || id === 'arm_over_arm') return pick(['deadlift'], 140, 'deadlift');
  if (id === 'bench_bar') return pick(['bench', 'overheadPress'], 60, 'bench');
  if (
    [
      'ohp',
      'push_press',
      'log_press',
      'circus_db_press',
      'pin_press',
      'jerk_recovery',
      'behind_neck_jerk',
      'pause_jerk',
    ].includes(id) ||
    id.includes('press') ||
    id.includes('jerk') ||
    // оверхед-холды/балансы (коррекции) — жимовая база, а не присед
    id.includes('overhead')
  )
    return pick(['overheadPress', 'bench', 'logPress'], 60, 'overheadPress');
  // Болгарский сплит — гантельный односторонний присед, а не штанга: раньше
  // падал в общий фолбэк wm.backSquat и при приседе 180 кг получал 135 кг
  // (75% сессии от ДВУСТОРОННЕГО ПМ). 45% приседа — суммарный вес двух гантелей.
  if (id === 'bulgarian_split') {
    const sq = wm.backSquat || wm.frontSquat;
    if (sq) return { pm: Math.round((sq * 0.45) / 2.5) * 2.5, fallbackKey: null };
    return { pm: Math.round((100 * 0.45) / 2.5) * 2.5, fallbackKey: 'backSquat' };
  }
  // Щипковый хват блинов — фиксированный лёгкий вес инъекции finalize
  // (injectGrip('plate_pinch', …, 5)), а не доля ПМ приседа.
  if (id === 'plate_pinch') return { pm: 5, fallbackKey: null };
  return pick(['backSquat'], 80, 'backSquat');
}

export function basePmFor(id: string, wm: StrengthSportInput['workMax']): number {
  return resolveBasePm(id, wm).pm;
}

/**
 * Ключ workMax, по которому basePmFor взял placeholder-фолбэк (60/80/100/120),
 * или null, если использован реальный ПМ (включая расчёт от реального ПМ:
 * front_squat от backSquat, OHS 0.7×backSquat, bulgarian_split от приседа).
 */
export function basePmFallbackKey(id: string, wm: StrengthSportInput['workMax']): string | null {
  return resolveBasePm(id, wm).fallbackKey;
}

/**
 * Единый (централизованный) список placeholder-ПМ для фактически используемых
 * в плане упражнений: ключи workMax, по которым веса посчитаны от фолбэк-базы
 * 60/80/100/120, а не от реальных максимумов. Bodyweight-упражнения (вес 0)
 * не учитываются. Используется builder / cycle-to-plan / finalize / derived / storage,
 * чтобы поле `usedPlaceholderWorkMax` и предупреждения не расходились.
 */
export function usedPlaceholderKeysForPlan(
  weeksData: StrengthSportWeek[] | undefined | null,
  workMax: StrengthSportInput['workMax'] | undefined | null,
): string[] {
  const out = new Set<string>();
  const wm = (workMax || {}) as StrengthSportInput['workMax'];
  for (const wk of weeksData || [])
    for (const sess of wk?.sessions || [])
      for (const ex of sess?.exercises || []) {
        if (!ex?.id || isBodyweightExerciseSS(ex.id)) continue;
        // Custom/CSV-упражнения (вне канона SS_EX_META) не считаем placeholder-фолбэком:
        // их веса заданы явно (или шаблоном импорта), а basePmFor для неизвестного id
        // упал бы в дефолт backSquat и дал ложный баннер «демо-веса».
        if (!Object.prototype.hasOwnProperty.call(SS_EX_META, ex.id)) continue;
        const k = basePmFallbackKey(ex.id, wm);
        if (k) out.add(k);
      }
  return [...out].sort();
}

/**
 * Отношение ПМ варианта к ПМ родительского движения (только параметрический
 * билдер: он задаёт ОДИН % на сессию и умножает его на PM упражнения).
 *
 * Без коэффициентов один и тот же % давал физически неверные веса: рывковая
 * тяга выходила ЛЕГЧЕ рывка (75% от рывка вместо 90-110%), а масл-рывок —
 * равен классическому рывку (должен быть 60-70%).
 *
 * Коридоры: G. Everett (Catalyst Athletics, 2013) и Zecchin 2023
 * (PMID 36728004) — сводка в docs/TA-PLANNER-AUDIT-2026-11.md §6.3.
 * Циклы (src/data/ss-cycles) сюда не ходят: там % заданы в данных упражнения.
 */
export const VARIANT_PM_FACTOR: Record<string, number> = {
  // вис / высокий вис
  hang_snatch: 0.95,
  hang_clean: 0.95,
  high_hang_snatch: 0.85,
  // силовые варианты (без полного подседа)
  power_snatch: 0.85,
  power_clean: 0.85,
  power_jerk: 0.85,
  push_jerk: 0.9,
  // «мышцами» — заметно легче классики
  muscle_snatch: 0.6,
  muscle_clean: 0.65,
  // дефицит / блоки / паузы
  deficit_snatch: 0.9,
  deficit_clean: 0.9,
  block_snatch: 0.95,
  block_clean: 0.95,
  low_block_clean: 0.9,
  pause_snatch: 0.9,
  pause_clean: 0.9,
  pause_squat: 0.9,
  tempo_squat: 0.85,
  snatch_balance: 0.95,
  overhead_squat_v2: 0.9,
  // тяги классики — ТЯЖЕЛЕЕ классики (90-110%), а не легче
  snatch_pull: 1.2,
  clean_pull: 1.2,
};

export function variantPmFactor(id: string): number {
  return VARIANT_PM_FACTOR[id] ?? 1;
}

export const SS_EX_META: Record<string, { name: string; group: string; pattern: string }> = {
  snatch: { name: 'Рывок классический', group: 'legs', pattern: 'hinge' },
  hang_snatch: { name: 'Рывок с виса', group: 'legs', pattern: 'hinge' },
  power_snatch: { name: 'Рывок силовой', group: 'legs', pattern: 'hinge' },
  muscle_snatch: { name: 'Масл-рывок', group: 'shoulders', pattern: 'vertical_push' },
  snatch_pull: { name: 'Рывковая тяга', group: 'back', pattern: 'hinge' },
  snatch_balance: { name: 'Рывковый баланс', group: 'legs', pattern: 'squat' },
  overhead_squat_v2: { name: 'Присед оверхед', group: 'legs', pattern: 'squat' },
  back_squat: { name: 'Присед со штангой', group: 'legs', pattern: 'squat' },
  front_squat: { name: 'Фронтальный присед', group: 'legs', pattern: 'squat' },
  front_squat_clean_grip: { name: 'Фронт-присед чистый хват', group: 'legs', pattern: 'squat' },
  clean_and_jerk: { name: 'Толчок классический', group: 'legs', pattern: 'hinge' },
  hang_clean: { name: 'Взятие с виса', group: 'legs', pattern: 'hinge' },
  power_clean: { name: 'Взятие силовое', group: 'legs', pattern: 'hinge' },
  muscle_clean: { name: 'Масл-взятие', group: 'back', pattern: 'hinge' },
  push_jerk: { name: 'Толчковый швунг', group: 'shoulders', pattern: 'vertical_push' },
  split_jerk: { name: 'Толчок в ножницы', group: 'shoulders', pattern: 'vertical_push' },
  push_press: { name: 'Жимовой швунг', group: 'shoulders', pattern: 'vertical_push' },
  clean_pull: { name: 'Толчковая тяга', group: 'back', pattern: 'hinge' },
  jerk_dip: { name: 'Подсед для толчка', group: 'legs', pattern: 'squat' },
  squat: { name: 'Присед', group: 'legs', pattern: 'squat' },
  deadlift: { name: 'Становая', group: 'back', pattern: 'hinge' },
  sumo_dl: { name: 'Сумо тяга', group: 'back', pattern: 'hinge' },
  rdl: { name: 'Румынская тяга', group: 'legs', pattern: 'hinge' },
  bench_bar: { name: 'Жим лёжа', group: 'chest', pattern: 'horizontal_push' },
  ohp: { name: 'Жим стоя', group: 'shoulders', pattern: 'vertical_push' },
  db_press: { name: 'Жим гантелей', group: 'shoulders', pattern: 'vertical_push' },
  row_bar: { name: 'Тяга штанги', group: 'back', pattern: 'horizontal_pull' },
  row_db: { name: 'Тяга гантели', group: 'back', pattern: 'horizontal_pull' },
  pullup: { name: 'Подтягивания', group: 'back', pattern: 'vertical_pull' },
  lateral_raise: { name: 'Махи в стороны', group: 'shoulders', pattern: 'isolation' },
  face_pull: { name: 'Тяга к лицу', group: 'shoulders', pattern: 'isolation' },
  hip_thrust: { name: 'Ягодичный мост', group: 'legs', pattern: 'squat' },
  hack_squat: { name: 'Гакк-присед', group: 'legs', pattern: 'squat' },
  leg_press: { name: 'Жим ногами', group: 'legs', pattern: 'squat' },
  bulgarian_split: { name: 'Болгарский сплит', group: 'legs', pattern: 'lunge' },
  calf_raise: { name: 'Подъёмы на носки', group: 'legs', pattern: 'isolation' },
  log_press: { name: 'Лог-пресс', group: 'shoulders', pattern: 'vertical_push' },
  axle_press: { name: 'Аксель-пресс', group: 'shoulders', pattern: 'vertical_push' },
  viking_press: { name: 'Викинг-пресс', group: 'shoulders', pattern: 'vertical_push' },
  circus_db_press: { name: 'Цирковой жим', group: 'shoulders', pattern: 'vertical_push' },
  circus_db_medley: { name: 'Гантели-лестница', group: 'shoulders', pattern: 'vertical_push' },
  axle_deadlift: { name: 'Становая аксель', group: 'back', pattern: 'hinge' },
  car_deadlift_18: { name: 'Автодедлифт 18″', group: 'back', pattern: 'hinge' },
  car_deadlift_side: { name: 'Автодедлифт боковой', group: 'back', pattern: 'hinge' },
  deadlift_max: { name: 'Тяга макс', group: 'back', pattern: 'hinge' },
  farmers_walk_heavy: { name: 'Фермер тяжёлый', group: 'back', pattern: 'carry' },
  frame_carry: { name: 'Рама', group: 'back', pattern: 'carry' },
  husafell_carry: { name: 'Хусафелл', group: 'back', pattern: 'carry' },
  conan_wheel: { name: 'Колесо Конана', group: 'legs', pattern: 'carry' },
  shield_carry: { name: 'Щит', group: 'legs', pattern: 'carry' },
  duck_walk: { name: 'Утиная походка', group: 'legs', pattern: 'carry' },
  truck_pull: { name: 'Тяга грузовика', group: 'back', pattern: 'carry' },
  arm_over_arm: { name: 'Канат к себе', group: 'back', pattern: 'carry' },
  yoke_walk: { name: 'Йок', group: 'legs', pattern: 'carry' },
  atlas_stone_load: { name: 'Атлас-камень', group: 'legs', pattern: 'hinge' },
  atlas_stone_over_bar: { name: 'Камень через планку', group: 'legs', pattern: 'hinge' },
  natural_stone_shoulder: { name: 'Натуральный камень', group: 'legs', pattern: 'hinge' },
  stone_lift: { name: 'Камень', group: 'legs', pattern: 'hinge' },
  sandbag_shoulder: { name: 'Мешок на плечо', group: 'legs', pattern: 'hinge' },
  sandbag_load: { name: 'Загрузка мешка', group: 'legs', pattern: 'hinge' },
  sandbag_over_bar: { name: 'Мешок через планку', group: 'legs', pattern: 'hinge' },
  sandbag_carry: { name: 'Перенос мешка', group: 'back', pattern: 'carry' },
  keg_toss: { name: 'Бросок бочки', group: 'legs', pattern: 'hinge' },
  keg_over_bar: { name: 'Бочка через планку', group: 'legs', pattern: 'hinge' },
  keg_load: { name: 'Бочка на платформу', group: 'legs', pattern: 'hinge' },
  sandbag_toss: { name: 'Бросок мешка', group: 'legs', pattern: 'hinge' },
  zercher_carry: { name: 'Зерчер', group: 'back', pattern: 'carry' },
  tire_flip: { name: 'Покрышка', group: 'legs', pattern: 'hinge' },
  sled_push_sprint: { name: 'Сани спринт', group: 'legs', pattern: 'carry' },
  sled_drag: { name: 'Тяга саней', group: 'back', pattern: 'carry' },
  sled_push: { name: 'Толкание саней', group: 'legs', pattern: 'carry' },
  deficit_snatch: { name: 'Рывок с дефицита', group: 'legs', pattern: 'hinge' },
  block_snatch: { name: 'Рывок с блоков', group: 'legs', pattern: 'hinge' },
  pause_snatch: { name: 'Рывок с паузой', group: 'legs', pattern: 'hinge' },
  high_hang_snatch: { name: 'Рывок с высокого виса', group: 'legs', pattern: 'hinge' },
  deficit_clean: { name: 'Взятие с дефицита', group: 'legs', pattern: 'hinge' },
  block_clean: { name: 'Взятие с блоков', group: 'legs', pattern: 'hinge' },
  low_block_clean: { name: 'Взятие с низких блоков', group: 'legs', pattern: 'hinge' },
  pause_clean: { name: 'Взятие с паузой', group: 'legs', pattern: 'hinge' },
  pause_squat: { name: 'Присед с паузой', group: 'legs', pattern: 'squat' },
  tempo_squat: { name: 'Присед темповый 3-0-1', group: 'legs', pattern: 'squat' },
  jerk_recovery: { name: 'Восстановление после толчка', group: 'legs', pattern: 'squat' },
  behind_neck_jerk: { name: 'Толчок из-за головы', group: 'shoulders', pattern: 'vertical_push' },
  pause_jerk: { name: 'Толчок с паузой', group: 'shoulders', pattern: 'vertical_push' },
  pause_pull: { name: 'Тяга с паузой', group: 'back', pattern: 'hinge' },
  deficit_pull: { name: 'Тяга с дефицита', group: 'back', pattern: 'hinge' },
  pin_press: { name: 'Жим с пинов', group: 'chest', pattern: 'horizontal_push' },
  // why-only (волна 14): были только в exerciseWhy — getExerciseMeta отдавал generic/unknown.
  good_morning: { name: 'Наклон со штангой (гудморнинг)', group: 'legs', pattern: 'hinge' },
  ohp_seated: { name: 'Жим сидя', group: 'shoulders', pattern: 'vertical_push' },
  db_shrug: { name: 'Шраги с гантелями', group: 'back', pattern: 'isolation' },
  hammer_curl: { name: 'Молотковые сгибания', group: 'arms', pattern: 'isolation' },
  tricep_pushdown: { name: 'Разгибания на блоке', group: 'arms', pattern: 'isolation' },
  rope_climb: { name: 'Лазание по канату', group: 'back', pattern: 'vertical_pull' },
  ab_rollout: { name: 'Роллаут на пресс', group: 'core', pattern: 'core' },
  plank: { name: 'Планка', group: 'core', pattern: 'core' },
  plank_walkout: { name: 'Планка с «шагами»', group: 'core', pattern: 'core' },
  hanging_leg_raise: { name: 'Подъём ног в висе', group: 'core', pattern: 'core' },
  kettlebell_swing: { name: 'Мах гирей', group: 'legs', pattern: 'hinge' },
  box_jump: { name: 'Прыжок на тумбу', group: 'legs', pattern: 'squat' },
  // инъекции финализатора (W1C/C-1): prehab хвата — известные id каталога,
  // а не generic-инструкция.
  plate_pinch: { name: 'Щипковый хват блинов', group: 'arms', pattern: 'carry' },
  dead_hang: { name: 'Вис на турнике', group: 'back', pattern: 'carry' },
  // PAR-7: +20 аксессуаров/прехаба/зальных движений для ТА и стронга.
  front_squat_pause: { name: 'Фронтальный присед с паузой внизу', group: 'legs', pattern: 'squat' },
  clean_deadlift: { name: 'Становая толчковым хватом (clean deadlift)', group: 'back', pattern: 'hinge' },
  snatch_grip_rdl: { name: 'Румынская тяга рывковым хватом', group: 'legs', pattern: 'hinge' },
  clean_high_pull: { name: 'Высокая толчковая тяга', group: 'back', pattern: 'hinge' },
  split_squat: { name: 'Сплит-присед со штангой', group: 'legs', pattern: 'lunge' },
  step_down: { name: 'Зашагивания вниз с тумбы (step-down)', group: 'legs', pattern: 'lunge' },
  glute_ham_raise: { name: 'Сгибание ног на GHD (glute-ham raise)', group: 'legs', pattern: 'isolation' },
  landmine_press_standing: { name: 'Жим лэндмайна стоя одной рукой', group: 'shoulders', pattern: 'vertical_push' },
  renegade_row: { name: 'Тяга ренегата с упором в пол', group: 'back', pattern: 'horizontal_pull' },
  scapular_pullup: { name: 'Лопаточные подтягивания в висе', group: 'back', pattern: 'vertical_pull' },
  reverse_fly: { name: 'Разводка гантелей лёжа на животе (задняя дельта)', group: 'shoulders', pattern: 'isolation' },
  cable_pullover_standing: { name: 'Пуловер на блоке стоя', group: 'back', pattern: 'isolation' },
  hip_abduction_band: { name: 'Отведение бедра с эспандером', group: 'legs', pattern: 'isolation' },
  band_pull_apart_overhead: { name: 'Разведение эспандера над головой', group: 'shoulders', pattern: 'isolation' },
  external_rotation: { name: 'Наружная ротация плеча с гантелью', group: 'shoulders', pattern: 'isolation' },
  toes_to_bar: { name: 'Носки к перекладине (toes-to-bar)', group: 'core', pattern: 'core' },
  overhead_carry: { name: 'Переноска над головой (overhead carry)', group: 'shoulders', pattern: 'carry' },
  front_rack_carry: { name: 'Переноска в фронт-стойке (front rack carry)', group: 'back', pattern: 'carry' },
  farmer_hold: { name: 'Удержание фермерских ручек (farmer hold)', group: 'back', pattern: 'carry' },
  fat_grip_hold: { name: 'Удержание толстого грифа на месте', group: 'arms', pattern: 'carry' },
  // ── TA-дополнения (38 id, каталог FULL: олимпийские варианты и подсобка) ──
  segment_snatch: { name: 'Сегментный рывок', group: 'legs', pattern: 'hinge' },
  slow_pull_snatch: { name: 'Медленный рывок (тяга 3 с)', group: 'legs', pattern: 'hinge' },
  snatch_liftoff: { name: 'Отрыв рывковый до колена', group: 'legs', pattern: 'hinge' },
  tall_snatch: { name: 'Толл-рывок', group: 'legs', pattern: 'hinge' },
  drop_snatch: { name: 'Drop-рывок', group: 'legs', pattern: 'hinge' },
  nofeet_snatch: { name: 'Рывок без отрыва пяток', group: 'legs', pattern: 'hinge' },
  dip_snatch: { name: 'Рывок под бедро (dip)', group: 'legs', pattern: 'hinge' },
  snatch_deadlift: { name: 'Становая рывковым хватом 105%', group: 'back', pattern: 'hinge' },
  hip_snatch: { name: 'Рывок от бедра', group: 'legs', pattern: 'hinge' },
  clean_segment: { name: 'Сегментное взятие', group: 'legs', pattern: 'hinge' },
  high_hang_clean: { name: 'Взятие с высокого виса', group: 'legs', pattern: 'hinge' },
  hang_clean_knee: { name: 'Взятие с виса выше колена', group: 'legs', pattern: 'hinge' },
  tall_clean: { name: 'Толл-взятие', group: 'legs', pattern: 'hinge' },
  front_rack_hold: { name: 'Удержание фронта 8 с', group: 'legs', pattern: 'squat' },
  clean_shrug: { name: 'Шраги толчковые 110%', group: 'back', pattern: 'isolation' },
  push_jerk_pause: { name: 'Швунг толчковый с паузой', group: 'shoulders', pattern: 'vertical_push' },
  double_pause_jerk: { name: 'Толчок с двойной паузой', group: 'shoulders', pattern: 'vertical_push' },
  jerk_balance: { name: 'Толчковый баланс', group: 'shoulders', pattern: 'vertical_push' },
  tall_jerk: { name: 'Толл-толчок', group: 'shoulders', pattern: 'vertical_push' },
  jerk_support: { name: 'Удержание толчка в ножницах', group: 'shoulders', pattern: 'vertical_push' },
  jerk_split_measure: { name: 'Замер ножниц (мел)', group: 'legs', pattern: 'lunge' },
  oh_lunge: { name: 'Выпады над головой', group: 'legs', pattern: 'lunge' },
  split_pause: { name: 'Ножницы с паузой 2 с', group: 'legs', pattern: 'lunge' },
  heaving_balance: { name: 'Хивинг-баланс', group: 'shoulders', pattern: 'vertical_push' },
  snatch_push_press: { name: 'Рывковый швунг-жим', group: 'shoulders', pattern: 'vertical_push' },
  sots_press: { name: 'Соц-жим', group: 'shoulders', pattern: 'vertical_push' },
  overhead_hold: { name: 'Оверхед-холд', group: 'shoulders', pattern: 'isolation' },
  pin_press_high: { name: 'Жим с высоких упоров', group: 'shoulders', pattern: 'vertical_push' },
  z_press: { name: 'Z-жим сидя', group: 'shoulders', pattern: 'vertical_push' },
  single_arm_press: { name: 'Односторонний жим стоя', group: 'shoulders', pattern: 'vertical_push' },
  klokov_press: { name: 'Жим Клокова', group: 'shoulders', pattern: 'vertical_push' },
  tspine_ext: { name: 'Разгибание грудного отдела', group: 'core', pattern: 'core' },
  dead_bug_oh: { name: 'Dead bug с палкой над головой', group: 'core', pattern: 'core' },
  pallof_hold: { name: 'Паллоф-холд', group: 'core', pattern: 'core' },
  pause_below_knee_pull: { name: 'Тяга с паузой у колена (поза старта)', group: 'back', pattern: 'hinge' },
  snatch_pause_knee: { name: 'Рывок с паузой у колена', group: 'legs', pattern: 'hinge' },
  clean_volume_pull: { name: 'Взятие на грудь объёмом (переносимость)', group: 'legs', pattern: 'squat' },
  catch_series_ta: { name: 'Серии приёма (рывок/взятие) в усталости', group: 'legs', pattern: 'squat' },
};

export const SS_TECHNIQUE: Record<string, string> = {
  snatch: 'Рывок: широкий хват, тяга + подрыв + уход в сед, фиксация над головой',
  hang_snatch: 'С виса: контроль спины, взрыв бёдрами',
  power_snatch: 'Без полного седа, скорость',
  muscle_snatch: 'Силой без подседа, малый вес',
  snatch_pull: 'Тяга до груди, без ухода, 90-110% рывка',
  snatch_balance: 'Подсед + жим в сед, баланс',
  overhead_squat_v2: 'Оверхед: штанга над головой, глубокий сед',
  back_squat: 'Гриф на трапециях, глубина ниже параллели',
  front_squat: 'Гриф на груди, вертикальный корпус',
  front_squat_clean_grip: 'Фронт хватом чистого, локти высоко',
  clean_and_jerk: 'Толчок: взятие + толчок в ножницы',
  hang_clean: 'С виса, локти высоко',
  power_clean: 'Силой, без полного седа',
  muscle_clean: 'Силой без подседа, тяга',
  push_jerk: 'Подсед + выталкивание, полуприсед',
  split_jerk: 'Ножницы, фиксация',
  push_press: 'Толчок ногами + жим',
  clean_pull: 'Узкий хват, тяга до груди, 90-110% взятия',
  jerk_dip: 'Подсед 8-12см, вертикально',
  hack_squat: 'Спина прижата, колени по носкам',
  leg_press: 'Стопы на ширине плеч, не блокировать колени',
  bulgarian_split: 'Задняя нога на скамье, корпус вертикально',
  calf_raise: 'Полная амплитуда, пауза вверху',
  log_press: 'Бревно на груди, локти высоко, толчок',
  axle_press: 'Аксель: толстый гриф 50мм, заброс + толчок, без вращения',
  viking_press: 'Викинг: вертикальная машина/рама, жим от груди, кор напряжён',
  circus_db_press: 'Толстая гантель, заброс + толчок одной',
  circus_db_medley: 'Гантели-лестница: 3 веса по 2 повт, быстрый clean',
  axle_deadlift: 'Толстый гриф, двойной хват без лямок',
  car_deadlift_18: 'Автодедлифт 18″: рама-рычаг, квад-доминант, спина вертикально',
  car_deadlift_side: 'Боковой автодедлифт: ручки сбоку, тяга вертикально',
  yoke_walk: 'Кор напряжён, короткие шаги, не округлять. Brace 2с перед стартом',
  farmers_walk_heavy: 'Хват без лямок, грудь вверх. 40м за 60с — темп',
  frame_carry: 'Рама: как фермер тяжёлый, ручки сбоку, стабильность',
  husafell_carry: 'Хусафелл на груди, обхват снизу, ходьба 40м, грудь к снаряду',
  conan_wheel: 'Колесо Конана: обхват на груди, ход по кругу, дыхание',
  shield_carry: 'Щит: прижать к груди, ход 20м, не ронять',
  duck_walk: 'Утиная походка: низкий присед, гуськом 20м, кор напряжён',
  truck_pull: 'Тяга грузовика: канат к себе/упряжь, ноги коротко, 20м/90с',
  arm_over_arm: 'Канат: сидя, перехват к себе, ноги в упор',
  atlas_stone_load: 'Обхват, через колени, мощное разгибание. Lap 2с',
  atlas_stone_over_bar: 'Через планку 140см: lap + взрыв через высоту, подхват',
  natural_stone_shoulder: 'Натуральный камень: неровный хват, на плечо, мощно',
  stone_lift: 'Камень: обхват, подъём через колени',
  sandbag_shoulder: 'Мешок: взрыв на плечо',
  sandbag_load: 'Мешок: через колени на платформу 120-140см, взрыв разгибанием',
  sandbag_over_bar: 'Мешок через планку: ниже чем камень, быстрый lap',
  sandbag_carry: 'Мешок на груди, ходьба 30м, кор напряжён',
  keg_toss: 'Бочка: взрыв бёдрами за спину через 3-4м планку',
  keg_over_bar: 'Бочка через планку 140см: как sandbag_over_bar, легче',
  keg_load: 'Бочка на платформу 100см: обхват, lap + нагрузка',
  zercher_carry: 'Зерчер: штанга в сгибах локтей, кор напряжён',
  tire_flip: 'Покрышка: присед + взрыв + толчок коленом. 60с AMRAP при тапере',
  sled_push_sprint: 'Сани: лёгкий вес, спринт 25м, cap 30с',
  sled_drag: 'Тяга саней: канат, спина прямая, короткие шаги',
  sled_push: 'Толкание саней: упереться, толкать 20м',
  deficit_snatch: 'С дефицита (2-4см): тяга длиннее, контроль спины',
  block_snatch: 'С блоков: старт выше колен, акцент на подрыв',
  pause_snatch: 'Пауза 2с у колен + взрыв, без потери позиции',
  high_hang_snatch: 'Высокий вис 10см выше колен, короткий разгон, скорость',
  deficit_clean: 'С дефицита: глубокая тяга, пятки прижаты',
  block_clean: 'С блоков: мощный подрыв, быстрый уход',
  low_block_clean: 'Низкие блоки 15см: старт с паузой, тяга длиннее',
  pause_clean: 'Пауза у колен 2с, затем взятие',
  pause_squat: 'Пауза 2-3с внизу, без отбива',
  tempo_squat: 'Темп 3-0-1: медленно вниз, без паузы, мощно вверх',
  jerk_recovery: 'Вставание из ножниц с весом над головой',
  behind_neck_jerk: 'Из-за головы: вертикальный толчок, баланс',
  pause_jerk: 'Пауза 2с в подседе перед толчком, синхрон',
  pause_pull: 'Пауза 2с у колен, тяга до груди',
  deficit_pull: 'С дефицита 3-5см, длинная амплитуда',
  pin_press: 'Жим с пинов: старт с груди без импульса, сила',
  deadlift: 'Нейтральная спина, гриф по ногам',
  sumo_dl: 'Сумо: ноги широко, носки наружу',
  rdl: 'Таз назад, гриф по ногам, растяжение бицепса бедра',
  squat: 'Глубина, колени по носкам',
  bench_bar: 'Лопатки сведены, грудь вверх',
  ohp: 'Кор напряжён, без прогиба',
  db_press: 'Гантели на уровне ушей, сведение вверху',
  row_bar: 'Тяга к низу живота, сведение лопаток',
  row_db: 'Упор, тяга к поясу, разворот',
  pullup: 'Тяга грудью к перекладине, без раскачки',
  lateral_raise: 'Махи до уровня плеч, мизинец вверх',
  face_pull: 'Трос к лицу, разворот кистей',
  hip_thrust: 'Таз вверх, пауза 2с, без переразгиба',
  // why-only/стронг (волна 14): техника была только в EXTRA_TECHNIQUE/WHY —
  // переносим в единый SS_TECHNIQUE, чтобы все известные id имели технику в пуле.
  ab_rollout: 'Роллаут: колени с пола, корпус жёсткий, без прогиба',
  box_jump: 'Прыжок на тумбу: замах, мягкое приземление',
  db_shrug: 'Шраги: плечи вверх без вращения',
  deadlift_max: 'Тяга макс: разминка до рабочего, техника до отказа',
  good_morning: 'Гудморнинг: таз назад, спина нейтральная',
  hammer_curl: 'Молотки: локти у корпуса, без махов',
  hanging_leg_raise: 'Подъём ног: без раскачки, за счёт пресса',
  kettlebell_swing: 'Мах гирей: хип-хиндж, взрыв бёдрами',
  ohp_seated: 'Жим сидя: спина прижата, без прогиба',
  plank: 'Планка: прямая линия, таз не провисает',
  plank_walkout: 'Планка-выходы: шаги без провиса',
  rope_climb: 'Канат: работа ног, хват ногами',
  sandbag_toss: 'Бросок мешка: взрыв бёдрами, не руками',
  tricep_pushdown: 'Трицепс: локти у корпуса, полная амплитуда',
  plate_pinch: 'Щипковый хват блинов: два блина между большим и остальными пальцами, удержание, сила хвата',
  dead_hang:
    'Вис на турнике: хват чуть шире плеч, плечи активны, корпус расслаблен — декомпрессия и растяжка широчайших',
  // PAR-7: техника 20 новых аксессуаров/прехаба (≥2 шага через запятую, без PMID/доз).
  front_squat_pause:
    'Фронтальный присед с паузой: гриф на груди, локти высоко, пауза 2 с внизу без отбива, встаньте мощно через всю стопу',
  clean_deadlift:
    'Становая толчковым хватом: хват на ширине плеч, спина нейтральная, тяга до линии таза без подрыва, контроль возврата',
  snatch_grip_rdl:
    'Румынская тяга рывковым хватом: широкий хват, таз назад, гриф по ногам, растяжение задней цепи, вверх без переразгиба',
  clean_high_pull:
    'Высокая толчковая тяга: старт как во взятии, мощное разгибание ног и таза, гриф к груди с высокими локтями',
  split_squat:
    'Сплит-присед: стопы в разножке, корпус вертикально, опуститесь под контролем, встаньте через переднюю стопу',
  step_down:
    'Зашагивания вниз: медленно опустите ведущую ногу с тумбы, колено по носку, коснитесь пола и вернитесь вверх',
  glute_ham_raise:
    'Сгибание ног на GHD: зафиксируйте стопы, опускайтесь за счёт бицепса бедра, разгибайте таз и колени до вертикали',
  landmine_press_standing:
    'Жим лэндмайна стоя: гриф в одной руке у плеча, кор напряжён, выжмите вверх и чуть вперёд, верните под контролем',
  renegade_row:
    'Тяга ренегата: упор в пол, корпус жёсткий, тяните гантель к поясу, таз не вращать, верните под контролем',
  scapular_pullup:
    'Лопаточные подтягивания: вис на прямых руках, сведите и опустите лопатки, тянитесь грудью вверх без сгиба локтей',
  reverse_fly:
    'Разводка лёжа на животе: лёгкие гантели, лопатки сведены, разведите руки в стороны за счёт задней дельты, без махов',
  cable_pullover_standing:
    'Пуловер на блоке стоя: трос сверху, руки почти прямые, тяните к бёдрам, растяжение широчайших, корпус неподвижен',
  hip_abduction_band:
    'Отведение бедра с эспандером: эспандер над коленями, таз нейтральный, разведите колени под контролем, без наклона корпуса',
  band_pull_apart_overhead:
    'Разведение эспандера над головой: держите ленту широким хватом, разведите руки вверх и в стороны, лопатки вместе',
  external_rotation:
    'Наружная ротация плеча: локоть у корпуса под 90°, гантель вращайте наружу, плечо не поднимать, верните под контролем',
  toes_to_bar:
    'Носки к перекладине: вис на прямых руках, поднимите прямые ноги к перекладине, без раскачки, опустите под контролем',
  overhead_carry:
    'Переноска над головой: снаряд зафиксирован на прямой руке, кор напряжён, идите короткими шагами, без прогиба',
  front_rack_carry:
    'Переноска в фронт-стойке: снаряды на плечах, локти высоко, кор напряжён, шаг короткий, без наклона вперёд',
  farmer_hold:
    'Удержание фермерских ручек: возьмите снаряд, расправьте плечи, кор напряжён, держите ровно без раскачивания',
  fat_grip_hold:
    'Удержание толстого грифа: захватите гриф всей кистью, плечи опущены, держите статически, большой палец обхватывает',
  // ── TA-дополнения (38 id): техника из каталога FULL ──
  segment_snatch:
    'Выполните рывок по сегментам: сначала отрыв от пола до колена, затем от колена до подрыва. В каждом сегменте сделайте короткую остановку и сохраните позицию. Завершите движение взрывным подрывом и уходом под штангу.',
  slow_pull_snatch:
    'Начните рывок с пола и ведите штангу медленно до уровня колен, сохраняя спину нейтральной. Только после колен добавьте взрыв и уйдите под штангу. Не форсируйте скорость в первой тяге — работает контроль позиции.',
  snatch_liftoff:
    'Поставьте штангу в стартовую позицию рывка и оторвите её от пола до уровня колена. Следите, чтобы колени шли под гриф, а спина оставалась под одним углом. Медленно верните штангу на пол, сохраняя позицию и не расслабляя кор.',
  tall_snatch:
    'Возьмите штангу в высокий вис, не выполняйте тягу с пола. Сделайте короткий подрыв бёдрами и сразу уйдите под штангу в сед, опуская стопы точно под гриф. Держите плечи над штангой и не теряйте равновесие.',
  drop_snatch:
    'Встаньте со штангой над головой в устойчивой стойке. Отпустите её и мгновенно уйдите в сед, опуская стопы под гриф и принимая штангу над головой. Не выполняйте тягу с пола — работает только скорость ухода.',
  nofeet_snatch:
    'Выполните рывок без перестановки стоп: держите стопы приклеенными к полу. Сделайте вертикальный драйв ногами и уйдите под штангу, сохраняя баланс на середине стопы. Не подпрыгивайте и не отрывайте пятки.',
  dip_snatch:
    'Из положения с подседом возьмите штангу, держа плечи над грифом. Толкните ногами вертикально вверх, без удара бёдрами. Быстро уйдите под штангу и поймайте её над головой в устойчивом положении.',
  snatch_deadlift: 'Рывковая становая до колен: спина одним углом, гриф на голенях',
  hip_snatch:
    'Начните рывок со штангой на уровне бедра, в высоком старте. Сделайте вертикальный финиш и сразу поднимайте локти вверх, уходя под штангу. Не отклоняйтесь назад и держите баланс на всей стопе.',
  clean_segment:
    'Выполните взятие на грудь по сегментам: отрыв до колена, затем от колена до подрыва. Останавливайтесь в каждом сегменте на короткую паузу, сохраняя колени под грифом. Завершите движение взрывным подрывом и приёмом на грудь.',
  high_hang_clean:
    'Возьмите штангу в высокий вис и быстро подорвите её бёдрами. Локти выстреливают вверх и вокруг, а штанга встречает плечи в уверенной стойке. Не отбивайте гриф о плечи и не наклоняйтесь вперёд.',
  hang_clean_knee: 'Взятие с виса от колена: гриф скользит по бёдрам, локти выстрелом вверх и вокруг',
  tall_clean:
    'Возьмите штангу в высокий вис и выполните быстрый подъём без тяги с пола. Поднимите локти вверх, одновременно уходя ногами под гриф. Поймайте штангу на грудь в устойчивой стойке, не теряя равновесия.',
  front_rack_hold:
    'Возьмите штангу на грудь в фронт-стойку, локти высоко, грудь вверх. Удерживайте положение заданное время, сохраняя вертикальный корпус и напряжённый кор. Не заваливайтесь назад и не теряйте хват.',
  clean_shrug: 'Шраги толчковые: после полного выпрямления плечи к ушам, руки прямые',
  push_jerk_pause:
    'Поднимите штангу на грудь и сделайте подсед. Задержитесь в нижней точке на короткую паузу, сохраняя вертикальный корпус. Затем резко вытолкните штангу вверх, пробивая её головой под гриф, и зафиксируйте над головой.',
  double_pause_jerk:
    'Выполните толчок с двумя паузами: короткая остановка в подседе и вторая в ножницах. В паузах проверьте крен и устойчивость базы, не расслабляя кор. Затем вытолкните штангу вверх и уверенно зафиксируйте.',
  jerk_balance: 'Толчковый баланс: ножницы без dip, ноги поровну вперёд/назад, таз и плечи под грифом',
  tall_jerk:
    'Возьмите штангу на плечи и выполните короткий панч ногами. Руки пробивают гриф вверх, а ноги помогают импульсом. Поймайте штангу над головой в устойчивой стойке без глубокого подседа.',
  jerk_support:
    'Зафиксируйте штангу над головой в ножницах или полуседе. Удерживайте её неподвижно, сохраняя жёсткий кор и прямые плечи. При сходе делайте короткие шаги, не позволяя грифу смещаться.',
  jerk_split_measure:
    'Встаньте в положение ножниц без штанги или с лёгким весом. Отметьте мелом положение передней и задней стопы так, чтобы база была примерно одинаковой вперёд и назад. Проверьте, что таз и плечи находятся под грифом, и запомните стойку.',
  oh_lunge:
    'Поднимите штангу над головой и зафиксируйте руки на прямой. Сделайте шаг вперёд и опуститесь в выпад, сохраняя гриф неподвижно над головой. Вернитесь вверх и повторите другой ногой без потери контроля.',
  split_pause:
    'Сделайте шаг вперёд и опуститесь в ножницы. Задержитесь в нижней точке на паузу, проверяя устойчивую базу и положение таза. Поднимитесь сразу вверх без дожима и без наклона корпуса.',
  heaving_balance:
    'Возьмите штангу на плечи, сделайте подсед и вытолкните её вверх. Поймайте гриф над головой, помогая ногами дожать его из седа. Зафиксируйте положение, не теряя баланса и не прогибаясь.',
  snatch_push_press:
    'Возьмите штангу рывковым хватом на грудь или плечи. Сделайте короткий подсед, резко вытолкните гриф вверх и дожмите без ножниц. Зафиксируйте штангу над головой, удерживая корпус вертикально.',
  sots_press:
    'Опуститесь в глубокий сед со штангой на плечах. Сохраняя корпус строго вертикально, выжмите штангу вверх над головой. Опустите её на плечи и вернитесь вверх без потери контроля коленей.',
  overhead_hold: 'Удержание оверхеда: изометрия плеча, лопатки вместе, рёбра вниз',
  pin_press_high: 'Жим с высоких упоров: без инерции, локти под грифом, дожим до жёсткого локаута',
  z_press: 'Z-жим сидя с пола: ноги прямые, корпус вертикально, рёбра вниз без переразгибания',
  single_arm_press: 'Жим гантели одной рукой стоя: корпус квадрат, дожим строго вверх без крена',
  klokov_press:
    'Возьмите штангу широким хватом и положите её за голову на плечи. Сведите лопатки и выжмите штангу вверх по прямой, не разводя локти в стороны. Опустите гриф контролируемо за голову, сохраняя корпус вертикально.',
  tspine_ext: 'Разгибание грудного отдела на валике: валик под лопатками, руки над головой, поясница не участвует',
  dead_bug_oh:
    'Лягте на спину, палку или гантель поднимите над грудью на прямые руки. Прижмите поясницу к полу и опустите одну ногу, удерживая палку неподвижно. На выдохе верните ногу и повторите другой, не отрывая поясницу.',
  pallof_hold:
    'Встаньте боком к блоку и возьмите рукоятку двумя руками перед грудью. Удерживайте корпус квадратом, не давая тросу развернуть вас в сторону. Таз не уводите, дышите ровно и держите напряжение в коре.',
  pause_below_knee_pull:
    'Начните тягу с пола и остановите штангу чуть ниже коленей. Удерживайте позу старта с нейтральной спиной и грифом у ног. Затем продолжите движение вверх мощным разгибанием бёдер, не округляя спину.',
  snatch_pause_knee:
    'Начните рывок с пола и задержите штангу у коленей на паузу. Сохраняйте плечи над грифом, спину нейтральной и вес на всей стопе. После паузы взорвитесь вверх и уйдите в полусед под штангу.',
  clean_volume_pull:
    'Выполняйте взятие на грудь в объёмном режиме с ровной скоростью грифа. Толкайте пол ногами и контролируйте бросок штанги, не теряя спину. Встречайте гриф на плечах мягко, без удара и перегруза.',
  catch_series_ta:
    'Выполняйте серию приёмов рывка или взятия на грудь на усталости. В каждом повторе уходите вниз движением, поднимая локти «через уши» и держа плечо над штангой. Сохраняйте устойчивую стойку и не принимайте штангу на прямые руки.',
};

/**
 * Метаданные упражнения для strength-sport.
 *
 * Приоритет — доменная карта SS_EX_META, а не общий каталог: каталог заполняет
 * пустые movementPattern через derivePattern по группе, и для snatch /
 * clean_and_jerk (group:'legs' без собственного тега) это давало pattern:'squat'.
 * В плане рывок и толчок печатались как «присед», а логика по pattern считала их
 * сквотами. Каталог остаётся источником equipment/technique/loadModel.
 */
/**
 * Первичный снаряд упражнения из каталога (строка или массив после дедупа по
 * имени) в нижнем регистре. Массив (14 записей основного каталога) раньше ломал
 * сравнение `String(eq).toLowerCase()` → «barbell,dumbbell» ложно исключался.
 */
export function equipmentPrimarySS(eq: unknown): string {
  if (Array.isArray(eq)) {
    const first = eq.find((v) => v != null && String(v).trim() !== '');
    return first != null ? String(first).trim().toLowerCase() : 'barbell';
  }
  const s = eq == null ? '' : String(eq).trim();
  return s ? s.toLowerCase() : 'barbell';
}

function primaryEquipment(main: any): string {
  return equipmentPrimarySS(main?.equipment);
}

/**
 * Запись полного каталога для id вне SS_EX_META: прямой id в EXERCISE_CATALOG_FULL
 * (getExerciseByIdFull), затем алиас из EXERCISE_ALIAS_MAP (название/алиас → catalog id).
 * Используется только как источник существующих group/pattern/equipment/name.
 */
function catalogExerciseForMetaSS(id: string): any | null {
  const key = String(id ?? '').trim();
  if (!key) return null;
  try {
    const direct = (getExerciseById as any)(key);
    if (direct) return direct;
  } catch {
    /* нет записи в каталоге */
  }
  try {
    const aliasTarget = EXERCISE_ALIAS_MAP[key.toLowerCase()] || EXERCISE_ALIAS_MAP[key];
    if (aliasTarget && aliasTarget !== key) {
      const byAlias = (getExerciseById as any)(aliasTarget);
      if (byAlias) return byAlias;
    }
  } catch {
    /* алиас не разрешился */
  }
  return null;
}

export function getExerciseMeta(
  id: string,
): { name: string; group: string; pattern: string; equipment: string; technique?: string } | null {
  const m = SS_EX_META[id];
  const main: any = catalogExerciseForMetaSS(id);
  if (m) {
    return {
      name: main?.name || m.name,
      group: m.group,
      pattern: m.pattern,
      equipment: primaryEquipment(main),
      technique: SS_TECHNIQUE[id] || main?.technique,
    };
  }
  if (main) {
    return {
      name: main.name || id,
      group: main.group || 'legs',
      pattern: main.movementPattern || (main as any).pattern || 'unknown',
      equipment: primaryEquipment(main),
      technique: SS_TECHNIQUE[id] || main.technique,
    };
  }
  return { name: id, group: 'legs', pattern: 'unknown', equipment: 'barbell', technique: SS_TECHNIQUE[id] };
}

export interface StrengthSportWeightOpts {
  /** Цикл: basePmFor/ex.base × ex.baseMult × tmFactor (без variantPmFactor builder). */
  cycle?: boolean;
  /** faithful-цикл: без недельной прогрессии pmForWeek. */
  faithful?: boolean;
  tmFactor?: number;
  /** ex.base из шаблона цикла (ключ workMax) и ex.baseMult. */
  base?: string;
  baseMult?: number;
}

/**
 * Единый чистый резолвер веса упражнения (builder + замена упражнения).
 * Порядок множителей и округлений = builder:
 *  basePmFor × (variantPmFactor | faithful base/baseMult × tmFactor) × недельная
 *  прогрессия → 2.5 кг → STRONG_FALLBACK_COEFF без спец-снарядов → 2.5 кг →
 *  female-коэффициенты → 2.5 кг → gentleFactor травм → 2.5 кг.
 * faithful-цикл идёт без pmForWeek (дословно), с tmFactor из meta цикла.
 */
export function resolveStrengthSportWeight(
  id: string,
  input: StrengthSportInput,
  pct: number,
  week: number,
  opts?: StrengthSportWeightOpts,
): number {
  if (isBodyweightExerciseSS(id)) return 0;
  if (!Number.isFinite(pct) || !(pct > 0)) return 0;
  const wm = input.workMax || {};
  let pm: number;
  if (opts?.cycle) {
    let base: number;
    if (opts.base && Number((wm as any)[opts.base]) > 0) base = Number((wm as any)[opts.base]);
    else base = basePmFor(id, wm);
    if (opts.baseMult) base = base * opts.baseMult;
    base = base * (opts.tmFactor ?? 1);
    if (opts.faithful) {
      pm = base;
    } else {
      const progressed = pmForWeek(base, week, input, id);
      pm = Number.isFinite(progressed) && progressed > 0 ? progressed : base;
    }
  } else {
    const base = basePmFor(id, wm) * variantPmFactor(id);
    const progressed = pmForWeek(base, week, input, id);
    pm = Number.isFinite(progressed) && progressed > 0 ? progressed : base;
  }
  if (!(pm > 0)) return 0;
  let w = Math.round((pm * pct) / 2.5) * 2.5;
  const hasOther = hasSpecialtyEquipment(input.equipment);
  if (!hasOther && isStrong(id)) {
    const coeff = (STRONG_FALLBACK_COEFF as any)[id] ?? 0.85;
    w = Math.round((w * coeff) / 2.5) * 2.5;
  }
  if ((input as any).sex === 'female') {
    if (id.includes('press') || id.includes('ohp') || id.includes('log') || id === 'bench_bar')
      w = Math.round((w * 0.88) / 2.5) * 2.5;
    else if (
      isCarry(id) ||
      id.includes('farmers') ||
      id.includes('yoke') ||
      id.includes('carry') ||
      id.includes('husafell') ||
      id.includes('frame')
    )
      w = Math.round((w * 0.9) / 2.5) * 2.5;
  }
  const gentle = gentleFactor(id, input.injuries as any);
  if (gentle < 1) w = Math.round((w * gentle) / 2.5) * 2.5;
  return w;
}

export interface StrongmanMedleyOpts {
  medleyPreview?: { distanceM?: number; timeCapS?: number } | null;
  medleyEvents?: Array<{ id?: string; distanceM?: number; timeCapS?: number }> | null;
  contest?: { events?: Array<{ id?: string; format?: string; implements?: string[] }> } | null;
  /** Цикл: не перетирать уже заданный в шаблоне timeCap дефолтом 180 (прежнее поведение). */
  preserveExistingCaps?: boolean;
}

const MEDLEY_STONE_FINISHERS = [
  'atlas_stone_load',
  'atlas_stone_over_bar',
  'natural_stone_shoulder',
  'sandbag_load',
  'sandbag_over_bar',
  'stone_lift',
  'sandbag_shoulder',
  'keg_toss',
  'keg_over_bar',
];

/**
 * Медли стронга и подписи переносок — единый проход для builder и cycle-to-plan.
 * Порядок: (контест-дистанция/кап уже применены к workSets) → medleyPreview →
 * contest/generic medley cap/rest → medleyEvents → финальные reps переносок и
 * итоговый комментарий `Medley:` / `Contest Medley:` по фактическим сетам.
 */
export function applyStrongmanMedleyOverrides(
  exercises: StrengthSportExercise[],
  opts: StrongmanMedleyOpts = {},
): void {
  if (!Array.isArray(exercises) || exercises.length === 0) return;
  const prevDist = Number(opts.medleyPreview?.distanceM);
  const prevCap = Number(opts.medleyPreview?.timeCapS);
  const medEvents = Array.isArray(opts.medleyEvents)
    ? opts.medleyEvents
        .map((e) => ({
          id: typeof e?.id === 'string' ? e.id : '',
          distanceM: Number(e?.distanceM),
          timeCapS: Number(e?.timeCapS),
        }))
        .filter(
          (e) =>
            e.id &&
            ((Number.isFinite(e.distanceM) && e.distanceM > 0) || (Number.isFinite(e.timeCapS) && e.timeCapS > 0)),
        )
    : [];

  const previewCarry = (c?: StrengthSportExercise) => {
    if (!c) return;
    if (!(prevDist > 0) && !(prevCap > 0)) return;
    c.workSets = (c.workSets || []).map((ws: any) => ({
      ...ws,
      ...(prevDist > 0 ? { distanceM: Math.round(prevDist) } : {}),
      ...(prevCap > 0 ? { timeCapS: Math.round(prevCap) } : {}),
    }));
  };

  const carries = exercises.filter((e) => isCarry(e.id));
  carries.slice(0, 2).forEach(previewCarry);

  const contestEvents = Array.isArray(opts.contest?.events) ? opts.contest!.events! : [];
  const contestMedleyIds: string[] | null = (() => {
    const ceMed = contestEvents.find(
      (e: any) => e?.format === 'medley_distance' && Array.isArray(e?.implements) && e.implements.length >= 2,
    );
    if (ceMed) return ceMed.implements as string[];
    const medContest = contestEvents
      .filter((e: any) => ['medley_distance', 'medley_time'].includes(e?.format) && e?.implements)
      .flatMap((e: any) => e.implements) as string[];
    if (medContest.length >= 2) return medContest.slice(0, 4);
    return null;
  })();

  const defaultCap = prevCap > 0 ? Math.round(prevCap) : 180;
  // Контестный кап конкретного ивента не перетирается дефолтом медли (contest →
  // medleyPreview → medleyEvents): 180 ставится только если капа нет.
  const capForMedleyEx = (ex: StrengthSportExercise): number => {
    if (prevCap > 0) return defaultCap;
    const ce: any = contestEvents.find((e: any) => e?.id === ex.id);
    const cc = Number(ce?.timeCapS);
    if (Number.isFinite(cc) && cc > 0) return Math.round(cc);
    if (opts.preserveExistingCaps) {
      const existing = Number((ex.workSets?.[0] as any)?.timeCapS);
      if (Number.isFinite(existing) && existing > 0) return Math.round(existing);
    }
    return defaultCap;
  };
  let medleyGroup: StrengthSportExercise[] = [];
  let noteKind: 'contest' | 'plain' | null = null;
  let noteTarget: StrengthSportExercise | null = null;
  let noteIds: string[] = [];

  if (contestMedleyIds && contestMedleyIds.length >= 2) {
    const firstMed = exercises.find((e) => e.id === contestMedleyIds[0]);
    if (firstMed) {
      contestMedleyIds.slice(0, 2).forEach((id) => previewCarry(exercises.find((e) => e.id === id)));
      medleyGroup = contestMedleyIds
        .slice(0, 2)
        .map((id) => exercises.find((e) => e.id === id))
        .filter((e): e is StrengthSportExercise => !!e);
      for (const c of medleyGroup) {
        const cap = capForMedleyEx(c);
        c.workSets = (c.workSets || []).map((ws: any) => ({ ...ws, timeCapS: cap, restSeconds: 90 }));
        c.restSeconds = 90;
      }
      noteKind = 'contest';
      noteTarget = firstMed;
      noteIds = contestMedleyIds;
    }
  } else if (carries.length >= 2) {
    const firstTwo = carries.slice(0, 2);
    medleyGroup = firstTwo;
    for (const c of firstTwo) {
      const cap = capForMedleyEx(c);
      c.workSets = (c.workSets || []).map((ws: any) => ({ ...ws, timeCapS: cap, restSeconds: 90 }));
      c.restSeconds = 90;
    }
    noteKind = 'plain';
    noteTarget = firstTwo[0];
    noteIds = firstTwo.map((c) => c.id);
    const stone = exercises.find((e) => MEDLEY_STONE_FINISHERS.includes(e.id));
    if (stone && carries.length === 2) {
      stone.comment = stone.comment ? `${stone.comment} · Medley финишер` : 'Medley финишер';
      stone.workSets = (stone.workSets || []).map((ws: any) => ({ ...ws, timeCapS: 60 }));
    }
  }

  if (medEvents.length) {
    for (const ev of medEvents) {
      const ex = exercises.find((e) => e.id === ev.id);
      if (!ex) continue;
      if (Number.isFinite(ev.distanceM) && ev.distanceM > 0) {
        const dist = Math.round(ev.distanceM);
        ex.workSets = (ex.workSets || []).map((ws: any) => ({ ...ws, distanceM: dist }));
      }
      if (Number.isFinite(ev.timeCapS) && ev.timeCapS > 0) {
        const cap = Math.round(ev.timeCapS);
        ex.workSets = (ex.workSets || []).map((ws: any) => ({ ...ws, timeCapS: cap }));
      }
    }
  }

  // Подпись/репсы переносок — по финальным workSets (после всех overrides).
  for (const ex of exercises) {
    if (!isCarry(ex.id)) continue;
    const distRaw = (ex.workSets?.[0] as any)?.distanceM;
    const dist = Number.isFinite(Number(distRaw)) && Number(distRaw) > 0 ? Math.round(Number(distRaw)) : 20;
    ex.reps = `${ex.sets}×${dist}м`;
  }

  if (noteKind && noteTarget) {
    const names = noteIds.map((id) => exercises.find((e) => e.id === id)?.name || id).join(' → ');
    const totalDist = noteIds.reduce((a, id) => {
      const dm = Number((exercises.find((e) => e.id === id)?.workSets?.[0] as any)?.distanceM ?? 20);
      return a + (Number.isFinite(dm) && dm > 0 ? dm : 20);
    }, 0);
    let cap = defaultCap;
    if (medleyGroup.length) {
      const caps = medleyGroup
        .flatMap((e) => (e.workSets || []).map((ws: any) => Number(ws.timeCapS)))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (caps.length) cap = Math.max(...caps);
    }
    const note = `${noteKind === 'contest' ? 'Contest Medley' : 'Medley'}: ${names} ${totalDist}м (90с переход, cap ${cap}с)`;
    noteTarget.comment = noteTarget.comment ? `${noteTarget.comment} · ${note}` : note;
  }
}
