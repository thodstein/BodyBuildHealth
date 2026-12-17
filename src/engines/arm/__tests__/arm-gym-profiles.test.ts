/**
 * arm-gym-profiles.test.ts — wave 10 (ARM): профили оборудования (зал/дом/поездка),
 * сводка доступности плана, детерминированные замены и адаптация недели без мутации.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import {
  ARM_GYM_PROFILES,
  armExerciseAllowedForProfile,
  armGymProfile,
  armGymProfileOrDefault,
  buildArmTravelWeek,
  summarizeArmGymFit,
  type ArmGymProfileId,
} from '../arm-gym-profiles';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-gym-profiles.ts'), 'utf8');

function builtGripPlan(): any {
  const base = buildArmPlan({
    discipline: 'armlifting',
    patternId: 'grip_3_support',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 2,
  });
  return finalizeArmPlan(base, { level: 'intermediate' });
}

function catalogByName(name: string): any {
  return (ARM_EXERCISES as any[]).find((e) => e.name === name) || null;
}

function catalogById(id: string): any {
  return (ARM_EXERCISES as any[]).find((e) => e.id === id) || null;
}

describe('arm-gym-profiles: профили', () => {
  it('3 профиля с ожидаемой формой, токенами и travel-флагом', () => {
    expect(ARM_GYM_PROFILES.length).toBe(3);
    expect(ARM_GYM_PROFILES.map((p) => p.id)).toEqual(['full_gym', 'home_minimal', 'travel']);
    const [full, home, travel] = ARM_GYM_PROFILES;
    expect(full.label).toBe('Полный зал');
    expect(home.label).toBe('Дом/минимум');
    expect(travel.label).toBe('Поездка/отель');
    expect(full.travel).toBe(false);
    expect(home.travel).toBe(false);
    expect(travel.travel).toBe(true);
    for (const p of ARM_GYM_PROFILES) {
      expect(typeof p.description).toBe('string');
      expect(p.description.length).toBeGreaterThan(0);
      expect(Array.isArray(p.equipment)).toBe(true);
      expect(Array.isArray(p.notes)).toBe(true);
      expect(p.notes.length).toBeGreaterThan(0);
    }
    expect(full.equipment).toEqual(
      expect.arrayContaining(['bodyweight', 'band', 'pullup', 'dumbbell', 'barbell', 'cable', 'special']),
    );
    expect(home.equipment).toEqual(expect.arrayContaining(['bodyweight', 'band', 'pullup', 'dumbbell']));
    expect(home.equipment).not.toContain('barbell');
    expect(home.equipment).not.toContain('cable');
    expect(home.equipment).not.toContain('special');
    expect(travel.equipment).toEqual(expect.arrayContaining(['bodyweight', 'band']));
    expect(travel.equipment).not.toContain('dumbbell');
    expect(travel.equipment).not.toContain('pullup');
    expect(travel.equipment).not.toContain('special');
  });

  it('armGymProfile: неизвестный id/proto/пусто → null; orDefault → full_gym', () => {
    expect(armGymProfile('full_gym')?.id).toBe('full_gym');
    expect(armGymProfile('home_minimal')?.id).toBe('home_minimal');
    expect(armGymProfile('travel')?.id).toBe('travel');
    for (const bad of ['', 'nope', '__proto__', 'constructor', 'toString', 'FULL_GYM']) {
      expect(armGymProfile(bad)).toBeNull();
      expect(armGymProfileOrDefault(bad).id).toBe('full_gym');
    }
    expect(armGymProfile(null as any)).toBeNull();
    expect(armGymProfileOrDefault(undefined).id).toBe('full_gym');
    expect(armGymProfileOrDefault('travel').id).toBe('travel');
  });
});

describe('arm-gym-profiles: классификация оборудования', () => {
  it('special/барбелл/блок/гантель/резинка/турник/неизвестное по профилям', () => {
    const allow = (id: string, p: ArmGymProfileId) => armExerciseAllowedForProfile(id, p);
    // special: grip_tool / machine / kettlebell — только полный зал
    for (const id of ['rolling_thunder', 'hub_pinch', 'coc_gripper', 'machine_wrist_curl', 'kettlebell_hold']) {
      expect(allow(id, 'full_gym'), `${id} full`).toBe(true);
      expect(allow(id, 'home_minimal'), `${id} home`).toBe(false);
      expect(allow(id, 'travel'), `${id} travel`).toBe(false);
    }
    // штанга/блок — только полный зал
    for (const id of ['apollon_axle', 'wrist_curl_bb', 'pronation_cable', 'lat_drag_belt']) {
      expect(allow(id, 'full_gym')).toBe(true);
      expect(allow(id, 'home_minimal')).toBe(false);
      expect(allow(id, 'travel')).toBe(false);
    }
    // гантели — зал и дом, но не поездка
    for (const id of ['wrist_curl_db', 'ulnar_dev', 'hammer_curl_thick']) {
      expect(allow(id, 'full_gym')).toBe(true);
      expect(allow(id, 'home_minimal')).toBe(true);
      expect(allow(id, 'travel')).toBe(false);
    }
    // резинка — везде
    for (const id of ['pronation_strap', 'wrist_ext_band', 'finger_containment_band', 'side_press_table']) {
      expect(allow(id, 'full_gym')).toBe(true);
      expect(allow(id, 'home_minimal')).toBe(true);
      expect(allow(id, 'travel')).toBe(true);
    }
    // bodyweight с перекладиной/полотенцем → токен pullup: дом (турник) да, поездка нет
    for (const id of ['towel_pullup', 'bodyweight_dead_hang']) {
      expect(allow(id, 'full_gym')).toBe(true);
      expect(allow(id, 'home_minimal')).toBe(true);
      expect(allow(id, 'travel')).toBe(false);
    }
    // неизвестное упражнение / пустой id → только полный зал
    expect(allow('nope_unknown', 'full_gym')).toBe(true);
    expect(allow('nope_unknown', 'home_minimal')).toBe(false);
    expect(allow('nope_unknown', 'travel')).toBe(false);
    expect(allow('', 'full_gym')).toBe(true);
    expect(allow('', 'travel')).toBe(false);
    // неизвестный профиль трактуется как full_gym
    expect(allow('rolling_thunder', 'weird' as any)).toBe(true);
  });

  it('весь каталог: full_gym разрешает всё; travel — только band; home — без cable/barbell/special', () => {
    for (const ex of ARM_EXERCISES as any[]) {
      expect(armExerciseAllowedForProfile(ex.id, 'full_gym'), `${ex.id} full`).toBe(true);
      const eq = String(ex.equipment || '').toLowerCase();
      expect(armExerciseAllowedForProfile(ex.id, 'travel'), `${ex.id} travel (${eq})`).toBe(eq === 'band');
      const homeOk = eq === 'band' || eq === 'dumbbell' || eq === 'bodyweight';
      expect(armExerciseAllowedForProfile(ex.id, 'home_minimal'), `${ex.id} home (${eq})`).toBe(homeOk);
    }
    const travelCount = (ARM_EXERCISES as any[]).filter((e) => armExerciseAllowedForProfile(e.id, 'travel')).length;
    expect(travelCount).toBeGreaterThan(0);
  });
});

describe('arm-gym-profiles: summarizeArmGymFit', () => {
  it('собранный план: full_gym всё доступно; travel/home — недоступные и валидные замены', () => {
    const plan = builtGripPlan();
    const full = summarizeArmGymFit(plan, 'full_gym');
    expect(full.profileId).toBe('full_gym');
    expect(full.total).toBeGreaterThan(0);
    expect(full.available).toBe(full.total);
    expect(full.unavailable).toEqual([]);
    expect(full.replacements).toEqual([]);

    const travel = summarizeArmGymFit(plan, 'travel');
    const home = summarizeArmGymFit(plan, 'home_minimal');
    expect(travel.total).toBe(full.total);
    expect(home.total).toBe(full.total);
    expect(travel.available).toBeLessThan(full.total);
    expect(travel.unavailable.length).toBe(travel.total - travel.available);
    expect(travel.unavailable.length).toBeGreaterThan(0);
    expect(travel.replacements.length).toBe(travel.unavailable.length);
    expect(home.available).toBeGreaterThanOrEqual(travel.available);
    expect(home.unavailable.length).toBeLessThanOrEqual(travel.unavailable.length);

    // Детерминизм
    expect(JSON.stringify(summarizeArmGymFit(plan, 'travel'))).toBe(JSON.stringify(travel));

    for (const [profileId, summary] of [
      ['travel', travel],
      ['home_minimal', home],
    ] as Array<[ArmGymProfileId, ReturnType<typeof summarizeArmGymFit>]>) {
      summary.unavailable.forEach((u, i) => {
        expect(u.week).toBeGreaterThanOrEqual(1);
        expect(u.exerciseName.length).toBeGreaterThan(0);
        const r = summary.replacements[i];
        expect(r.week).toBe(u.week);
        expect(r.exerciseName).toBe(u.exerciseName);
        expect(typeof r.suggestion).toBe('string');
        if (r.suggestion) {
          const cat = catalogByName(r.suggestion);
          expect(cat, `замена ${r.suggestion} из каталога`).toBeTruthy();
          expect(armExerciseAllowedForProfile(cat.id, profileId), `${r.suggestion} доступна в ${profileId}`).toBe(true);
          expect(cat.name).not.toBe(u.exerciseName);
        }
      });
    }

    // Конкретные детерминированные замены (та же substitutionGroup/мышца)
    const travelKingsmove = travel.replacements.find((r) => r.exerciseName.startsWith('Kingsmove: кисть назад'));
    expect(travelKingsmove?.suggestion).toBe('Разгибание кисти резиной');
    const travelRiser = travel.replacements.find((r) => r.exerciseName === 'Riser lift (Judo belt + pin)');
    expect(travelRiser?.suggestion).toBe('Finger containment (резина)');
    // special-снаряды без доступной замены в поездке → пустое предложение (честно)
    const travelAxle = travel.replacements.find((r) => r.exerciseName.startsWith('Apollon Axle'));
    expect(travelAxle?.suggestion).toBe('');
    const homeWristBelt = home.replacements.find((r) => r.exerciseName === 'Сгибание кисти через ремень (пояс)');
    expect(homeWristBelt?.suggestion).toBe('Сгибание кисти с гантелью');
  });

  it('битый/пустой план → нули без исключений; неизвестное оборудование — только full_gym', () => {
    for (const bad of [null, undefined, {}, { weeks: [] }, { weeks: 'x' }, { weeks: [null, {}, 42] }]) {
      for (const p of ['full_gym', 'home_minimal', 'travel'] as ArmGymProfileId[]) {
        const s = summarizeArmGymFit(bad as any, p);
        expect(s).toEqual({ profileId: p, total: 0, available: 0, unavailable: [], replacements: [] });
      }
    }
    const weird = summarizeArmGymFit(
      { weeks: [{ week: 2, sessions: [null, { exercises: [null, 42, {}, { name: '', exerciseId: '' }] }] }] },
      'travel',
    );
    expect(weird.total).toBe(0);
    expect(weird.available).toBe(0);

    // Упражнение вне каталога: с известным equipment классифицируется, без него — только full_gym.
    const customPlan = {
      weeks: [
        {
          week: 3,
          sessions: [
            {
              exercises: [
                { name: 'Кастом-штанга', exerciseId: 'custom_x', muscle: 'pronators', equipment: 'barbell' },
                { name: 'Кастом-резинка', exerciseId: 'custom_y', muscle: 'pronators', equipment: 'band' },
                { name: 'Кастом-без-снаряда', exerciseId: 'custom_z', muscle: 'pronators' },
              ],
            },
          ],
        },
      ],
    };
    const customTravel = summarizeArmGymFit(customPlan, 'travel');
    expect(customTravel.total).toBe(3);
    expect(customTravel.available).toBe(1);
    expect(customTravel.unavailable.map((u) => u.exerciseName)).toEqual(['Кастом-штанга', 'Кастом-без-снаряда']);
    expect(customTravel.unavailable[0].week).toBe(3);
    expect(customTravel.replacements[0].suggestion).toBe('Пронация ремнем на столе');
    const customFull = summarizeArmGymFit(customPlan, 'full_gym');
    expect(customFull.available).toBe(3);
    expect(customFull.unavailable).toEqual([]);

    // Неизвестный профиль → сводка как full_gym
    const fallbackProfile = summarizeArmGymFit(customPlan, 'unknown' as any);
    expect(fallbackProfile.profileId).toBe('full_gym');
    expect(fallbackProfile.available).toBe(3);
  });
});

describe('arm-gym-profiles: buildArmTravelWeek', () => {
  it('возвращает новую неделю без мутации входа; замены/снятия согласованы со сводкой', () => {
    const plan = builtGripPlan();
    const before = JSON.stringify(plan);
    const summary = summarizeArmGymFit(plan, 'travel');
    const weekUnavailable = summary.unavailable.filter((u) => u.week === 1).length;
    const res = buildArmTravelWeek(plan, 1, 'travel');
    expect(JSON.stringify(plan)).toBe(before);
    expect(res.week).not.toBeNull();
    expect(res.week).not.toBe(plan.weeks[0]);
    expect(JSON.stringify(plan)).toBe(before);
    expect(res.changed).toBeGreaterThan(0);
    expect(res.removed).toBeGreaterThan(0);
    expect(res.changed + res.removed).toBe(weekUnavailable);
    expect(res.notes.length).toBeGreaterThan(0);
    expect(res.notes.join(' ')).toContain('пересчитайте');

    // Детерминизм
    const res2 = buildArmTravelWeek(plan, 1, 'travel');
    expect(JSON.stringify(res2)).toBe(JSON.stringify(res));

    // В адаптированной неделе все оставшиеся упражнения доступны в travel;
    // sets === workSets.length сохранено; у band-замен вес 0.
    const allAfter: any[] = [];
    for (const sess of res.week.sessions || []) {
      for (const ex of sess.exercises || []) {
        allAfter.push(ex);
        const cat = ex.exerciseId ? catalogById(ex.exerciseId) : catalogByName(ex.name);
        if (cat) expect(armExerciseAllowedForProfile(cat.id, 'travel')).toBe(true);
        if (Array.isArray(ex.workSets)) expect(ex.workSets.length).toBe(ex.sets);
        if (ex.loadMode === 'band' || ex.loadMode === 'bodyweight') {
          expect((ex.workSets || []).every((ws: any) => ws.weight === 0)).toBe(true);
        }
      }
    }
    const beforeCount = (plan.weeks[0].sessions || []).reduce((n: number, s: any) => n + (s.exercises || []).length, 0);
    expect(allAfter.length).toBe(beforeCount - res.removed);
    const replaced = allAfter.filter((e) => e.provenanceSource === 'arm-gym-profiles');
    expect(replaced.length).toBe(res.changed);
    for (const ex of replaced) {
      expect(ex.comment).toContain('🔄 Замена по доступному оборудованию');
      expect(ex.provenance).toBe('manual');
      expect(ex.name).not.toBe('—');
    }
    // Мутация результата не трогает исходный план
    res.week.note = 'mutated';
    if (res.week.sessions?.[0]?.exercises?.[0]) res.week.sessions[0].exercises[0].name = 'mutated';
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('sets/повторы/RIR сохраняются при замене; вес обнуляется только для band/bodyweight', () => {
    const plan = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'pronators',
                  name: 'Пронация на блоке (90)',
                  exerciseId: 'pronation_cable',
                  substitutionGroup: 'pronation',
                  character: 'тяж',
                  sets: 3,
                  repsRange: [6, 8],
                  rir: 2,
                  holdSeconds: undefined,
                  workSets: [
                    { weight: 20, reps: 6, rir: 2 },
                    { weight: 20, reps: 6, rir: 2 },
                    { weight: 20, reps: 7, rir: 1 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const before = JSON.stringify(plan);
    const res = buildArmTravelWeek(plan, 1, 'travel');
    expect(res.changed).toBe(1);
    expect(res.removed).toBe(0);
    const ex = res.week.sessions[0].exercises[0];
    expect(ex.exerciseId).toBe('pronation_strap');
    expect(ex.name).toBe('Пронация ремнем на столе');
    expect(ex.muscle).toBe('pronators');
    expect(ex.sets).toBe(3);
    expect(ex.repsRange).toEqual([6, 8]);
    expect(ex.rir).toBe(2);
    expect(ex.workSets.length).toBe(3);
    expect(ex.workSets.map((w: any) => w.reps)).toEqual([6, 6, 7]);
    expect(ex.workSets.every((w: any) => w.weight === 0)).toBe(true);
    expect(ex.workSets.map((w: any) => w.rir)).toEqual([2, 2, 1]);
    expect(ex.loadMode).toBe('band');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('статика не заменяется динамикой и наоборот (класс сохраняется)', () => {
    const staticPlan = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'side_pressure',
                  name: 'Боковое изо-удержание на блоке',
                  exerciseId: 'side_hold_iso_pulley',
                  substitutionGroup: 'side_press',
                  sets: 2,
                  repsRange: [1, 1],
                  rir: 1,
                  isStatic: true,
                  holdSeconds: 10,
                  workSets: [
                    { weight: 25, reps: 1, technique: 'isometric', holdSeconds: 10 },
                    { weight: 25, reps: 1, technique: 'isometric', holdSeconds: 10 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const resStatic = buildArmTravelWeek(staticPlan, 1, 'home_minimal');
    expect(resStatic.changed).toBe(1);
    const exS = resStatic.week.sessions[0].exercises[0];
    const catS = catalogById(exS.exerciseId);
    expect(['side_press_table', 'table_pushdown_iso']).toContain(exS.exerciseId);
    expect(catS).toBeTruthy();
    expect(exS.sets).toBe(2);
    expect(exS.workSets.length).toBe(2);
    expect(exS.workSets[0].reps).toBe(1);
    expect(armExerciseAllowedForProfile(exS.exerciseId, 'home_minimal')).toBe(true);

    const dynamicPlan = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'side_pressure',
                  name: 'Боковое давление на блоке',
                  exerciseId: 'side_press_cable',
                  substitutionGroup: 'side_press',
                  sets: 3,
                  repsRange: [6, 8],
                  rir: 2,
                  workSets: [
                    { weight: 15, reps: 6, rir: 2 },
                    { weight: 15, reps: 6, rir: 2 },
                    { weight: 15, reps: 6, rir: 2 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const resDyn = buildArmTravelWeek(dynamicPlan, 1, 'home_minimal');
    expect(resDyn.changed).toBe(1);
    const exD = resDyn.week.sessions[0].exercises[0];
    expect(['side_press_table', 'table_pushdown_iso']).not.toContain(exD.exerciseId);
    expect(exD.sets).toBe(3);
    expect(exD.workSets.length).toBe(3);
    expect(exD.workSets.every((ws: any) => ws.reps === 6)).toBe(true);
    expect(armExerciseAllowedForProfile(exD.exerciseId, 'home_minimal')).toBe(true);
  });

  it('нет замены → упражнение снимается из сессии; пустая сессия остаётся массивом', () => {
    const plan = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              sessionTag: 'GripHeavy',
              exercises: [
                {
                  muscle: 'grip_support',
                  name: 'Вис на полотенце (хват)',
                  exerciseId: 'bodyweight_dead_hang',
                  sets: 3,
                  repsRange: [1, 1],
                  workSets: [
                    { weight: 0, reps: 1 },
                    { weight: 0, reps: 1 },
                    { weight: 0, reps: 1 },
                  ],
                },
                {
                  muscle: 'grip_support',
                  name: 'Rolling Thunder (вращающаяся ручка)',
                  exerciseId: 'rolling_thunder',
                  sets: 4,
                  repsRange: [5, 5],
                  workSets: [
                    { weight: 40, reps: 5 },
                    { weight: 40, reps: 5 },
                    { weight: 40, reps: 5 },
                    { weight: 40, reps: 5 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const before = JSON.stringify(plan);
    const res = buildArmTravelWeek(plan, 1, 'travel');
    expect(res.changed).toBe(0);
    expect(res.removed).toBe(2);
    expect(res.week.sessions[0].exercises).toEqual([]);
    expect(Array.isArray(res.week.sessions[0].exercises)).toBe(true);
    expect(res.notes.join(' ')).toContain('Снято без замены');
    expect(JSON.stringify(plan)).toBe(before);

    // full_gym не трогает неделю
    const full = buildArmTravelWeek(plan, 1, 'full_gym');
    expect(full.changed).toBe(0);
    expect(full.removed).toBe(0);
    expect(full.week).toEqual(plan.weeks[0]);
    expect(full.week).not.toBe(plan.weeks[0]);
    expect(full.notes.join(' ')).toContain('замен не требуется');
  });

  it('неделя не найдена / битый план / malformed упражнения — безопасно', () => {
    const notFound = { week: null, changed: 0, removed: 0, notes: ['неделя не найдена'] };
    expect(buildArmTravelWeek(null, 1, 'travel')).toEqual(notFound);
    expect(buildArmTravelWeek(undefined, 1, 'travel')).toEqual(notFound);
    expect(buildArmTravelWeek({}, 1, 'travel')).toEqual(notFound);
    expect(buildArmTravelWeek({ weeks: [] }, 1, 'travel')).toEqual(notFound);
    expect(buildArmTravelWeek({ weeks: [{ week: 1, sessions: [] }] }, 2, 'travel')).toEqual(notFound);
    expect(buildArmTravelWeek({ weeks: [{ week: 1, sessions: [] }] }, Number.NaN, 'travel')).toEqual(notFound);
    expect(buildArmTravelWeek({ weeks: [{ week: 1, sessions: [] }] }, 0, 'travel')).toEqual({
      week: null,
      changed: 0,
      removed: 0,
      notes: ['неделя не найдена'],
    });

    // неделя без sessions и с мусором внутри — не падает, мусор сохраняется
    const noSessions = buildArmTravelWeek({ weeks: [{ week: 1 }] }, 1, 'travel');
    expect(noSessions.week).toEqual({ week: 1 });
    expect(noSessions.changed).toBe(0);
    expect(noSessions.removed).toBe(0);
    const garbage = buildArmTravelWeek(
      { weeks: [{ week: 1, sessions: [null, { exercises: [null, 42, 'x', { name: '', exerciseId: '' }] }] }] },
      1,
      'travel',
    );
    expect(garbage.week.sessions[0]).toBeNull();
    expect(garbage.week.sessions[1].exercises).toEqual([null, 42, 'x', { name: '', exerciseId: '' }]);
    expect(garbage.changed).toBe(0);
    expect(garbage.removed).toBe(0);
  });
});

describe('arm-gym-profiles: контракт замены после reviewer wave 10', () => {
  it('динамическое grip-упражнение с holdSeconds:10 (как у билдера) не превращается в изометрию', () => {
    const plan = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'grip_support',
                  name: 'Apollon Axle тяга (2″ = 51 мм)',
                  exerciseId: 'apollon_axle',
                  substitutionGroup: 'grip_support',
                  sets: 3,
                  repsRange: [5, 5],
                  rir: 2,
                  isStatic: false,
                  holdSeconds: 10,
                  workSets: [
                    { weight: 40, reps: 5, rir: 2, holdSeconds: 10, technique: 'none' },
                    { weight: 40, reps: 5, rir: 2, holdSeconds: 10, technique: 'none' },
                    { weight: 40, reps: 5, rir: 2, holdSeconds: 10, technique: 'none' },
                  ],
                  warmupSets: [{ load: 20, reps: 5 }],
                },
              ],
            },
          ],
        },
      ],
    };
    const res = buildArmTravelWeek(plan, 1, 'home_minimal');
    expect(res.changed).toBe(1);
    const ex = res.week.sessions[0].exercises[0];
    expect(ex.exerciseId).not.toBe('apollon_axle');
    expect(armExerciseAllowedForProfile(ex.exerciseId, 'home_minimal')).toBe(true);
    // Класс сохранён: динамика осталась динамикой (reps не 1, не isometric).
    expect(ex.isStatic).toBe(false);
    expect(ex.repsRange).toEqual([5, 5]);
    expect(ex.workSets.every((ws: any) => ws.reps === 5)).toBe(true);
    expect(ex.workSets.every((ws: any) => ws.technique !== 'isometric')).toBe(true);
    // Замена на тело/резину: веса обнулены, старые разминочные кг сняты.
    if (ex.equipment === 'bodyweight' || ex.equipment === 'band') {
      expect(ex.workSets.every((ws: any) => ws.weight === 0)).toBe(true);
      expect(ex.warmupSets).toBeUndefined();
    }
    expect(ex.sets).toBe(ex.workSets.length);
  });

  it('замена на статику получает контракт билдера (isStatic/reps 1/isometric/holdSeconds) и без warmupSets', () => {
    const plan = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                {
                  muscle: 'side_pressure',
                  name: 'Боковое изо-удержание на блоке',
                  exerciseId: 'side_hold_iso_pulley',
                  substitutionGroup: 'side_press',
                  sets: 2,
                  repsRange: [1, 1],
                  rir: 1,
                  isStatic: true,
                  holdSeconds: 10,
                  warmupSets: [{ load: 15, reps: 3 }],
                  workSets: [
                    { weight: 25, reps: 1, technique: 'isometric', holdSeconds: 10 },
                    { weight: 25, reps: 1, technique: 'isometric', holdSeconds: 10 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const res = buildArmTravelWeek(plan, 1, 'home_minimal');
    expect(res.changed).toBe(1);
    const ex = res.week.sessions[0].exercises[0];
    const cat = catalogById(ex.exerciseId);
    expect(cat).toBeTruthy();
    expect(ex.isStatic).toBe(true);
    expect(ex.repsRange).toEqual([1, 1]);
    expect(ex.workSets.length).toBe(2);
    expect(ex.sets).toBe(ex.workSets.length);
    expect(ex.workSets.every((ws: any) => ws.reps === 1 && ws.technique === 'isometric')).toBe(true);
    expect(ex.workSets.every((ws: any) => Number(ws.holdSeconds) > 0)).toBe(true);
    expect(ex.holdSeconds).toBeGreaterThan(0);
    expect(ex.warmupSets).toBeUndefined();
    // isTable пересчитан по каталогу замены (как в билдере), не унаследован.
    const sg = String(cat.substitutionGroup || '');
    const expectTable =
      sg.includes('pronation') ||
      sg.includes('supination') ||
      sg === 'cup_iso' ||
      cat.id.includes('hook') ||
      cat.id.includes('lat_drag') ||
      sg === 'rising' ||
      cat.id.includes('table');
    expect(ex.isTable).toBe(expectTable);
  });

  it('прототипные ключи из битого JSON не протекают в клон недели', () => {
    const parsed = JSON.parse('{"week":1,"sessions":[],"__proto__":{"polluted":true}}');
    const res = buildArmTravelWeek({ weeks: [parsed] }, 1, 'full_gym');
    expect(res.week).toBeTruthy();
    expect(Object.prototype.hasOwnProperty.call(res.week, '__proto__')).toBe(false);
    expect(({} as any).polluted).toBeUndefined();
    expect((res.week as any).polluted).toBeUndefined();
  });
});

describe('arm-gym-profiles: source-guard', () => {
  it('чистый детерминированный модуль: без Date/random/storage/UI', () => {
    const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/Math\.random/);
    expect(code).not.toMatch(/\bDate\b/);
    expect(code).not.toMatch(/performance\.now/);
    expect(code).not.toMatch(/localStorage/);
    expect(code).not.toMatch(/window\./);
    expect(SRC).toContain("from '../../core/exercise-catalog-arm'");
    expect(SRC).toContain("from './arm-exercise-quality'");
  });
});
