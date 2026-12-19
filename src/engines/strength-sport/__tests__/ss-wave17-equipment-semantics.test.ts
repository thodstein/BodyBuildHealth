/**
 * ss-wave17-equipment-semantics.test.ts — волна 17 (P2-2 / P3-10):
 *  - единая семантика спецснарядов: hasSpecialtyEquipment('other' + legacy-алиасы);
 *  - профиль «В поездке / минимум» — честный минимум без 'other';
 *  - legacy-оборудование (specialty/sled/kettlebell/…) нормализуется к канону 'other',
 *    gymProfileMatchesEquipment сравнивает канонические наборы точно;
 *  - pool/builder используют одну семантику: specialty/other дают одинаковый пул/план,
 *    без спецснарядов стронг-ивенты заменяются фолбэком и помечаются предупреждением.
 */
import { describe, it, expect } from 'vitest';
import {
  BUILTIN_GYM_PROFILES,
  SS_EQUIPMENT_VALUES,
  normalizeGymEquipment,
  gymProfileMatchesEquipment,
  equipmentForGymProfile,
  upsertGymProfile,
  gymProfilesForDisplay,
} from '../strength-sport-gym-profiles.engine';
import {
  POOL_BY_TAG,
  SS_SPECIALTY_EQUIPMENT,
  filterPool,
  hasSpecialtyEquipment,
  isStrong,
  resolveStrengthSportWeight,
} from '../strength-sport-pool.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';

const WM = {
  backSquat: 160,
  frontSquat: 135,
  deadlift: 190,
  snatch: 90,
  cleanJerk: 110,
  overheadPress: 70,
  yokeWalk: 250,
  farmersWalk: 150,
  atlasStone: 110,
};

const STRONGMAN_BASE: any = {
  mode: 'strongman',
  goal: 'strength',
  level: 'intermediate',
  weeks: 2,
  daysPerWeek: 3,
  workMax: { ...WM },
};

// Спец-ивенты/снаряды, которым нужны йок/камни/лог/сани/мешок/покрышка и т.п.
const HARD_SPECIALTY_IDS = new Set([
  'log_press',
  'axle_press',
  'viking_press',
  'circus_db_press',
  'circus_db_medley',
  'yoke_walk',
  'frame_carry',
  'husafell_carry',
  'conan_wheel',
  'shield_carry',
  'duck_walk',
  'atlas_stone_load',
  'atlas_stone_over_bar',
  'natural_stone_shoulder',
  'stone_lift',
  'sandbag_load',
  'sandbag_over_bar',
  'sandbag_shoulder',
  'sandbag_carry',
  'keg_toss',
  'keg_over_bar',
  'keg_load',
  'tire_flip',
  'truck_pull',
  'arm_over_arm',
  'car_deadlift_18',
  'car_deadlift_side',
  'sled_push_sprint',
  'sled_drag',
  'sled_push',
]);

describe('Волна 17: hasSpecialtyEquipment — единая семантика спецснарядов', () => {
  it("только обычные снаряды → false; 'other' и legacy-алиасы → true", () => {
    expect(hasSpecialtyEquipment(['barbell'])).toBe(false);
    expect(hasSpecialtyEquipment(['dumbbell'])).toBe(false);
    expect(hasSpecialtyEquipment(['barbell', 'dumbbell', 'machine', 'cable'])).toBe(false);

    expect(hasSpecialtyEquipment(['dumbbell', 'other'])).toBe(true);
    expect(hasSpecialtyEquipment(['barbell', 'specialty'])).toBe(true);
    expect(hasSpecialtyEquipment(['other'])).toBe(true);
    expect(hasSpecialtyEquipment([' SPECIALTY '])).toBe(true);
    expect(hasSpecialtyEquipment(['OTHER'])).toBe(true);

    // Все токены спецснарядов перечислены явно (не берутся из той же константы,
    // иначе проверка тавтологична); константа сверяется с этим списком как регресс-набор.
    const SPECIALTY_TOKENS = [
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
    ];
    for (const token of SPECIALTY_TOKENS) {
      expect(hasSpecialtyEquipment([token]), token).toBe(true);
    }
    expect([...SS_SPECIALTY_EQUIPMENT].sort()).toEqual([...SPECIALTY_TOKENS].sort());
  });

  it('пустой/null/undefined список = ограничений нет (доступно всё) → true', () => {
    expect(hasSpecialtyEquipment([])).toBe(true);
    expect(hasSpecialtyEquipment(null)).toBe(true);
    expect(hasSpecialtyEquipment(undefined)).toBe(true);
  });
});

describe('Волна 17: P3-10 — legacy-оборудование и gymProfileMatchesEquipment', () => {
  it("normalizeGymEquipment: legacy-алиасы → канон 'other', дедуп и порядок SS_EQUIPMENT_VALUES", () => {
    expect(SS_EQUIPMENT_VALUES).toEqual(['barbell', 'dumbbell', 'machine', 'cable', 'other']);
    expect(normalizeGymEquipment(['specialty', 'sled', 'kettlebell', 'plate', 'band'])).toEqual(['other']);
    expect(normalizeGymEquipment(['sled', 'barbell', 'specialty', 'barbell'])).toEqual(['barbell', 'other']);
    expect(normalizeGymEquipment([' OTHER ', 'db', 'dumbbells', 'suspension', 'smith', 'rope'])).toEqual([
      'dumbbell',
      'other',
    ]);
    expect(normalizeGymEquipment(['kettlebell', 'strongman'])).toEqual(['other']);
    // 'bodyweight' — не чип (вес тела доступен всегда), неизвестное отбрасывается.
    expect(normalizeGymEquipment(['bodyweight', 'unknown', 'barbell'])).toEqual(['barbell']);
    // Вход не мутируется.
    const src = ['specialty', 'barbell'];
    normalizeGymEquipment(src);
    expect(src).toEqual(['specialty', 'barbell']);
  });

  it("gymProfileMatchesEquipment: ['barbell'] НЕ матчит ['barbell','specialty']; legacy = канон", () => {
    expect(gymProfileMatchesEquipment({ equipment: ['barbell'] }, ['barbell', 'specialty'])).toBe(false);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell'] }, ['barbell', 'other'])).toBe(false);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell', 'specialty'] }, ['barbell', 'specialty'])).toBe(true);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell', 'specialty'] }, ['barbell', 'other'])).toBe(true);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell', 'sled'] }, ['barbell', 'kettlebell'])).toBe(true);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell', 'other'] }, ['barbell', 'specialty'])).toBe(true);
    // Порядок/дубли/мусор не важны, но спецснаряд — часть набора.
    expect(gymProfileMatchesEquipment({ equipment: ['other', 'barbell'] }, ['barbell', 'barbell', 'specialty'])).toBe(
      true,
    );
    expect(gymProfileMatchesEquipment({ equipment: ['barbell', 'dumbbell'] }, ['dumbbell', 'barbell', 'unknown'])).toBe(
      true,
    );
  });

  it('сохранение/загрузка legacy-профиля не теряет спецснаряды молча', () => {
    const res = upsertGymProfile([], { name: 'Старый зал', equipment: ['barbell', 'specialty'] });
    expect(res.ok).toBe(true);
    expect(res.profile?.equipment).toEqual(['barbell', 'other']);

    const display = gymProfilesForDisplay([{ id: 'gp_legacy_1', name: 'Легаси', equipment: ['sled', 'dumbbell'] }]);
    const legacy = display.find((p) => p.id === 'gp_legacy_1');
    expect(legacy?.equipment).toEqual(['dumbbell', 'other']);
    expect(equipmentForGymProfile({ equipment: ['kettlebell'] })).toEqual(['other']);

    // Профиль только с 'bodyweight' остаётся невалидным (не чип).
    const onlyBw = upsertGymProfile([], { name: 'Только вес тела', equipment: ['bodyweight'] });
    expect(onlyBw.ok).toBe(false);
  });

  it('консистентность с filterPool/builder: specialty = other, без specialty — фолбэк', () => {
    const poolOpts = (equipment: string[]) => ({ ...STRONGMAN_BASE, level: 'advanced', equipment }) as any;
    const withSpecialty = filterPool(POOL_BY_TAG.overhead_day, poolOpts(['barbell', 'specialty']));
    const withOther = filterPool(POOL_BY_TAG.overhead_day, poolOpts(['barbell', 'other']));
    const withSled = filterPool(POOL_BY_TAG.overhead_day, poolOpts(['barbell', 'sled']));
    const withoutSpecialty = filterPool(POOL_BY_TAG.overhead_day, poolOpts(['barbell']));

    expect(withSpecialty).toContain('log_press');
    expect(withOther).toEqual(withSpecialty);
    expect(withSled).toEqual(withSpecialty);
    expect(withoutSpecialty).not.toContain('log_press');
    expect(withoutSpecialty).not.toContain('axle_press');
    expect(withoutSpecialty).toContain('ohp');

    // Вес сильного упражнения: specialty-алиас = 'other', без спецснаряда — коэффициент фолбэка.
    const wSpecialty = resolveStrengthSportWeight(
      'log_press',
      { ...STRONGMAN_BASE, equipment: ['barbell', 'specialty'] },
      80,
      1,
    );
    const wOther = resolveStrengthSportWeight(
      'log_press',
      { ...STRONGMAN_BASE, equipment: ['barbell', 'other'] },
      80,
      1,
    );
    const wBarbell = resolveStrengthSportWeight('log_press', { ...STRONGMAN_BASE, equipment: ['barbell'] }, 80, 1);
    expect(wSpecialty).toBe(wOther);
    expect(wSpecialty).toBeGreaterThan(wBarbell);

    // Builder: specialty и other — одинаковый план и без предупреждения о замене;
    // specialty больше не игнорируется в builder (волна 17).
    const planSpecialty = buildStrengthSportPlan({ ...STRONGMAN_BASE, equipment: ['barbell', 'specialty'] });
    const planOther = buildStrengthSportPlan({ ...STRONGMAN_BASE, equipment: ['barbell', 'other'] });
    const planBarbell = buildStrengthSportPlan({ ...STRONGMAN_BASE, equipment: ['barbell'] });
    expect(JSON.stringify(planSpecialty.weeksData)).toBe(JSON.stringify(planOther.weeksData));
    expect((planSpecialty.buildWarnings || []).some((w: string) => /Нет спец-снарядов/.test(w))).toBe(false);
    expect(planBarbell.buildWarnings || []).toContain(
      'Нет спец-снарядов (лог/йок/камни) — стронг-ивенты заменены на штангу/фермер.',
    );
  });
});

describe('Волна 17: P2-2 — «В поездке / минимум» без спецснарядов', () => {
  const travel = BUILTIN_GYM_PROFILES.find((p) => p.id === 'builtin_travel_min')!;

  it("travel-пресет — честный минимум без 'other'", () => {
    expect(travel.name).toBe('В поездке / минимум');
    expect(travel.equipment).toEqual(['dumbbell']);
    expect(travel.equipment).not.toContain('other');
    expect(hasSpecialtyEquipment(travel.equipment)).toBe(false);
  });

  it('travel + strongman: сессии непустые, спец-ивенты заменены/помечены, есть предупреждение', () => {
    const equipment = equipmentForGymProfile(travel);
    const plan = buildStrengthSportPlan({ ...STRONGMAN_BASE, equipment });
    const sessions = plan.weeksData.flatMap((w) => w.sessions);
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) {
      expect(s.exercises.length, `пустая сессия ${s.sessionTag || ''} нед ${s.week}`).toBeGreaterThan(0);
    }

    const exs = sessions.flatMap((s) => s.exercises);
    expect(exs.filter((e) => HARD_SPECIALTY_IDS.has(e.id)).map((e) => e.id)).toEqual([]);
    for (const e of exs.filter((x) => isStrong(x.id))) {
      const fallbackCarry = e.id === 'farmers_walk_heavy';
      const barbellOnly = e.id === 'deadlift_max' || e.id === 'zercher_carry';
      const marked = /замена|без снаряда/i.test(e.comment || '');
      expect(fallbackCarry || barbellOnly || marked, `${e.id} без замены/пометки`).toBe(true);
    }
    expect(plan.buildWarnings || []).toContain(
      'Нет спец-снарядов (лог/йок/камни) — стронг-ивенты заменены на штангу/фермер.',
    );
    // Кондиция без саней/покрышки — не притворяется спецснарядом.
    const ids = exs.map((e) => e.id);
    expect(ids).not.toContain('sled_push_sprint');
    expect(ids).not.toContain('tire_flip');
  });

  it('travel + strongman + контест: недоступные спец-ивенты контеста не инжектятся молча', () => {
    const equipment = equipmentForGymProfile(travel);
    const plan = buildStrengthSportPlan({
      ...STRONGMAN_BASE,
      equipment,
      contest: {
        name: 'Local',
        events: [
          { id: 'yoke_walk', format: 'medley_distance', distanceM: 20 },
          { id: 'farmers_walk_heavy', format: 'carry', distanceM: 40 },
          { id: 'atlas_stone_load', format: 'loading_race' },
        ],
      },
    } as any);
    const sessions = plan.weeksData.flatMap((w) => w.sessions);
    for (const s of sessions) expect(s.exercises.length, s.sessionTag).toBeGreaterThan(0);
    const ids = sessions.flatMap((s) => s.exercises).map((e) => e.id);
    expect(ids).not.toContain('yoke_walk');
    expect(ids).not.toContain('atlas_stone_load');
    expect(ids.filter((id) => HARD_SPECIALTY_IDS.has(id))).toEqual([]);
    expect(plan.buildWarnings || []).toContain(
      'Нет спец-снарядов (лог/йок/камни) — стронг-ивенты заменены на штангу/фермер.',
    );
  });

  it('travel + weightlifting/hybrid: сессии непустые', () => {
    const equipment = equipmentForGymProfile(travel);
    for (const mode of ['weightlifting', 'hybrid'] as const) {
      const plan = buildStrengthSportPlan({ ...STRONGMAN_BASE, mode, equipment });
      const sessions = plan.weeksData.flatMap((w) => w.sessions);
      expect(sessions.length, mode).toBeGreaterThan(0);
      for (const s of sessions) {
        expect(s.exercises.length, `${mode}: пустая сессия ${s.sessionTag || ''} нед ${s.week}`).toBeGreaterThan(0);
      }
    }
  });
});
