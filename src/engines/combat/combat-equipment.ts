/**
 * combat-equipment.ts — G8: модель снаряда для единоборств.
 *
 * До G8 оборудование гейтило только кабель (CABLE_REQUIRED_IDS) и санки (SLED_IDS),
 * а штанговые/гантельные/тренажёрные упражнения попадали в план при любом списке
 * снарядов: гантельный зал получал `bench_bar`/`squat`, а вес штанговой базы
 * резался «за отсутствие» саней/кабеля. Здесь — единая карта «id → класс снаряда».
 *
 * Источник классов: `src/core/exercise-catalog.ts` (`equipment` у одноимённых id) —
 * только чтение; для id, которых в каталоге нет (combat-специфичные), класс
 * выведен из названия/техники и прежних списков combat-selection.
 *
 * Семантика допуска (`equipmentAllows`):
 *  • пустой список — доступно всё (канон `hasCable/hasSled`, пусто = всё);
 *  • `'other'` в списке пользователя — доступно всё (EQUIP_RU «Прочее»);
 *  • класс `bodyweight` — всегда (свой вес/стена/изометрия);
 *  • класс `other` — снаряд вне базовых (медбол, блин, кувалда, канат):
 *    требует явный `other` (чип «Прочее»), иначе гантельный зал получал блин,
 *    медбол и канат «за компанию»; пустой список по-прежнему значит «всё»;
 *  • динамика шеи (упряжь/блин/резинка) — класс `band` («постоянное натяжение»):
 *    доступна с `band`/`cable`/`other` (блин/упряжь — чип «Прочее»); в конкретном
 *    гантельном зале её нет, и это честный fallback на изометрию своего веса
 *    (она всегда доступна), а не потеря шеи. Изометрия шеи остаётся `bodyweight`;
 *  • `barbell` / `dumbbell` / `machine` / `sled` / `kettlebell` требуют свой тег
 *    (или `other`) — гиря НЕ заменяется гантелями: kb_swing с гантелью молча
 *    терял бы амплитуду/инерцию маха;
 *  • `cable` требует `cable`/`other`, `band` — `band`/`cable`/`other`: резинки и
 *    блоки — одна семья «постоянного натяжения» (в UI конструктора нет чипа
 *    «резинки», а до G8 резинки уже считались кабелем).
 *
 * Модуль листовой (без импортов): используется селектором, билдером и весами.
 */

export type CombatEquipmentClass =
  'barbell' | 'dumbbell' | 'machine' | 'cable' | 'sled' | 'band' | 'kettlebell' | 'bodyweight' | 'other';

/** Все боевые id (POOL_BY_TAG, CB_STRICT_GROUPS, core/neck/grip-пулы, CB_EX_META)
 *  + замены того же паттерна из каталога (bench_db…farmer_walk). */
export const CB_EQUIPMENT: Record<string, CombatEquipmentClass> = {
  // --- жимы/тяги штанга ---
  bench_bar: 'barbell',
  row_bar: 'barbell',
  ohp: 'barbell',
  push_press: 'barbell',
  landmine_press: 'barbell',
  hang_clean: 'barbell',
  high_pull: 'barbell',
  fat_bar_row: 'barbell',
  // --- ноги/таз ---
  squat: 'barbell',
  front_squat: 'barbell',
  zercher_squat: 'barbell',
  rdl: 'barbell',
  trap_bar_dead: 'barbell',
  hip_thrust: 'barbell',
  // болгарский/румынка на одной ноге работают и с гантелью, и со штангой, и своим весом
  bulgarian_split_heavy: 'other',
  single_leg_rdl_combat: 'other',
  cossack_squat: 'bodyweight',
  step_up: 'bodyweight',
  nordic_curl: 'bodyweight',
  glute_ham_raise: 'bodyweight',
  calf_raise: 'machine',
  kb_swing: 'kettlebell',
  // --- прыжковое плио ---
  box_jump: 'bodyweight',
  depth_jump: 'bodyweight',
  broad_jump: 'bodyweight',
  // --- кабель/резинки ---
  face_pull: 'cable',
  pallof_rotation_press: 'cable',
  // канат: в каталоге помечен 'other', но боевой канон (CABLE_REQUIRED_IDS) держал
  // его вместе с кабелем — без троса/блока упражнения нет
  rope_climb: 'cable',
  band_external_rotation: 'band',
  band_pull_apart: 'band',
  // --- санки ---
  sled_push: 'sled',
  sled_pull: 'sled',
  // --- гантели ---
  single_arm_row: 'dumbbell',
  suitcase_carry: 'dumbbell',
  farmer_carry: 'dumbbell',
  // --- блин/медбол/инвентарь ---
  plate_pinch: 'other',
  wrist_roller: 'other',
  wrist_flexion: 'other',
  wrist_extension: 'other',
  ytw_raise: 'other',
  med_ball_throw: 'other',
  med_ball_slam: 'other',
  med_ball_rot_throw: 'other',
  sledge_hammer: 'other',
  battle_rope: 'other',
  // --- свои вес / подтягивания ---
  pullup: 'bodyweight',
  gi_grip_pullup: 'bodyweight',
  towel_pullup: 'bodyweight',
  deadbug: 'bodyweight',
  hollow_hold: 'bodyweight',
  side_plank: 'bodyweight',
  ab_wheel: 'bodyweight',
  copenhagen_plank: 'bodyweight',
  // --- шея: динамика — упряжь/блин/резинка = семья band (band/cable/other),
  // изометрия — свой вес и доступна в любом зале ---
  neck_harness_ext: 'band',
  neck_harness_rotation: 'band',
  neck_lateral_flex: 'band',
  neck_flexion: 'band',
  neck_rotation: 'band',
  neck_bridge_wrestler: 'bodyweight',
  neck_isometric_front: 'bodyweight',
  neck_isometric_back: 'bodyweight',
  neck_isometric_side: 'bodyweight',
  neck_band_rotation_isometric: 'bodyweight',
  neck_eccentric_flexion: 'bodyweight',
  // --- ротация/лэндмайн ---
  landmine_rotation: 'barbell',
  landmine_180: 'barbell',

  // --- замены того же паттерна (src/core/exercise-catalog.ts, read-only) ---
  bench_db: 'dumbbell', // каталог: chest, dumbbell, horizontal_push
  bench_floor: 'barbell', // каталог: chest, barbell, horizontal_push
  pushup: 'bodyweight', // каталог: chest, bodyweight, horizontal_push
  row_db: 'dumbbell', // каталог: back, dumbbell, horizontal_pull
  row_tbar: 'barbell', // каталог: back, barbell, horizontal_pull
  seated_row: 'cable', // каталог: back, cable, horizontal_pull
  row_inverted: 'bodyweight', // каталог: back, bodyweight, horizontal_pull
  pulldown: 'cable', // каталог: back, cable, vertical_pull
  chinup: 'bodyweight', // каталог: back, bodyweight, vertical_pull
  ohp_seated: 'barbell', // каталог: shoulders, barbell, vertical_push
  db_press: 'dumbbell', // каталог: shoulders, dumbbell, vertical_push
  hack_squat: 'machine', // каталог: legs, machine, squat
  leg_press: 'machine', // каталог: legs, machine, squat
  squat_ssb: 'barbell', // каталог: legs, barbell, squat
  goblet_squat: 'dumbbell', // каталог: legs, dumbbell, squat
  deadlift: 'barbell', // каталог: barbell, hinge
  rdl_db: 'dumbbell', // каталог: legs, dumbbell, hinge
  cable_woodchop: 'cable', // каталог: core, cable, rotation
  pallof_press: 'cable', // каталог: core, cable (анти-ротация)
  farmer_walk: 'dumbbell', // каталог: dumbbell, carry
};

/** Класс снаряда id; неизвестный id — 'other' (доступен при пустом списке
 *  или явном чипе «Прочее»; иначе не гейтится только bodyweight). */
export function cbEquipmentOf(id: string): CombatEquipmentClass {
  return CB_EQUIPMENT[id] ?? 'other';
}

/**
 * Доступен ли id при списке снарядов пользователя.
 * Пустой/отсутствующий список — всё доступно (канон «пусто = всё»).
 */
export function equipmentAllows(id: string, equipment?: string[] | null): boolean {
  const eq = Array.isArray(equipment) ? equipment.map((s) => String(s).toLowerCase().trim()).filter(Boolean) : [];
  if (eq.length === 0) return true;
  if (eq.includes('other')) return true;
  const cls = cbEquipmentOf(id);
  if (cls === 'bodyweight') return true;
  if (cls === 'band') return eq.includes('band') || eq.includes('cable');
  // 'other' сюда приходит явным тегом: ранний `eq.includes('other')` уже вернул true.
  return eq.includes(cls);
}

/** id класса «штанга» (гриф/трэп/лэндмайн). */
export function isBarbellCombatId(id: string): boolean {
  return cbEquipmentOf(id) === 'barbell';
}
/** id класса «кабель» (блок/трос). Резинки — отдельный класс, см. isBandCombatId. */
export function isCableCombatId(id: string): boolean {
  return cbEquipmentOf(id) === 'cable';
}
/** id класса «резинки» (в конструкторе нет чипа — допускаются вместе с кабелем). */
export function isBandCombatId(id: string): boolean {
  return cbEquipmentOf(id) === 'band';
}
/** id класса «санки» (толкание/тяга). */
export function isSledCombatId(id: string): boolean {
  return cbEquipmentOf(id) === 'sled';
}
