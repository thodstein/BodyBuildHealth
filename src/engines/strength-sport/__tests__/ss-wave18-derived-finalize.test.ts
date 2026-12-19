/**
 * ss-wave18-derived-finalize.test.ts — волна 18 (ТА/стронг), движковые фиксы:
 *  - P2/P3: проекционные mockMeet/strongmanMock без нужных ПМ честно гаснут
 *    (stale веса/warnings/rationale не остаются), при новом ПМ пересчитаны,
 *    при неизменном ПМ объект не пересоздаётся; forecast/wlMeetPlan не stale;
 *    rationale не-массив не роняет refresh; buildSSCyclePlan не залипает
 *    mockMeetWarnings;
 *  - P3: инъекция hammer_curl (12 кг) в finalize — только при доступных гантелях
 *    (dumbbell/other/specialty/пустой equipment), в barbell-only — пропуск без
 *    резки accessory и честный warning; bodyweight-plank не гейтится.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { SS_TA_COMPLETE_12 } from '../../../data/ss-cycles/ss-ta-complete-12';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import type { StrengthSportExercise, StrengthSportPlan, StrengthSportWeek } from '../strength-sport.types';

const TA_WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
};

const SM_WM = {
  logPress: 100,
  overheadPress: 70,
  deadlift: 250,
  axleDeadlift: 260,
  yokeWalk: 300,
  farmersWalk: 140,
  atlasStone: 150,
  circusDbPress: 60,
};

function makeProjectedTaPlan(): StrengthSportPlan {
  const plan = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'peaking',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 4,
    workMax: { ...TA_WM },
    competitionDate: '2026-12-20',
    startDate: '2026-10-25',
    equipment: ['barbell', 'other'],
  } as any);
  expect(plan.mockMeet).toBeTruthy();
  expect(plan.mockMeet!.week).toBeUndefined();
  return plan;
}

function makeProjectedSmPlan(): StrengthSportPlan {
  const plan = buildStrengthSportPlan({
    mode: 'strongman',
    goal: 'peaking',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 4,
    workMax: { ...SM_WM },
    competitionDate: '2027-01-15',
    equipment: ['barbell', 'other'],
  } as any);
  expect(plan.strongmanMock).toBeTruthy();
  expect(plan.strongmanMock!.week).toBeUndefined();
  return plan;
}

// ───────────────────────────── derived: проекционные mock-карточки ─────────────────────────────

describe('Волна 18: derived — проекционные mock-карточки не виснут при обнулённых ПМ', () => {
  it('mockMeet (проекция): обнулённые snatch/cleanJerk → карточка null, stale warnings/rationale убраны, чужие строки целы, forecast/wlMeetPlan не stale', () => {
    const plan = makeProjectedTaPlan();
    expect(plan.forecast).toBeTruthy();
    expect(plan.wlMeetPlan).toBeTruthy();
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт к '))).toBe(true);
    plan.rationale.push('чужой rationale');
    plan.mockMeetWarnings = ['STALE_MOCK_WARN'];

    plan.workMax = { snatch: 0, cleanJerk: 0 } as any;
    refreshStrengthSportDerived(plan);

    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetWarnings).toBeUndefined();
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт к '))).toBe(false);
    expect(plan.rationale).toContain('чужой rationale');
    // Производные, зависевшие от обнулённых ПМ, тоже не остаются старыми.
    expect(plan.forecast).toBeUndefined();
    expect(plan.wlMeetPlan ?? null).toBeNull();
  });

  it('mockMeet (проекция): новый ПМ → пересчитано от нового ПМ; неизменный ПМ → объект не пересоздаётся', () => {
    const plan = makeProjectedTaPlan();
    const before = plan.mockMeet!;

    // Без изменений ПМ проекция совпадает — ссылка на объект сохраняется.
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBe(before);

    plan.workMax = { ...plan.workMax, snatch: 100, cleanJerk: 125 };
    refreshStrengthSportDerived(plan);

    const expected = buildMockMeet(plan.workMax, before.strategy, plan.inputSnapshot?.entryTotalKg)!;
    const after = plan.mockMeet!;
    expect(after).toBeTruthy();
    expect(after).not.toBe(before);
    expect(after.week).toBeUndefined();
    expect(after.snatch).toEqual(expected.snatch);
    expect(after.cleanJerk).toEqual(expected.cleanJerk);
    expect(after.total).toBe(expected.total);
    expect(after.snatch[0]).toBeGreaterThan(before.snatch[0]);
    expect(plan.mockMeetWarnings).toEqual(after.warnings.length ? after.warnings : undefined);
  });

  it('strongmanMock (проекция): обнулённые ПМ → карточка null, rationale симуляции убрана, чужие строки целы; новый ПМ пересчитан; неизменный — та же ссылка', () => {
    const plan = makeProjectedSmPlan();
    const before = plan.strongmanMock!;
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт (стронг)'))).toBe(true);

    // Без изменений ПМ — объект не пересоздаётся.
    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock).toBe(before);

    // Новый ПМ → веса проекции пересчитаны, заметка сохранена.
    const noteBefore = before.note;
    const newWm: Record<string, number> = {};
    for (const [k, v] of Object.entries(plan.workMax)) {
      if (typeof v === 'number' && v > 0) newWm[k] = v * 1.2;
    }
    plan.workMax = { ...plan.workMax, ...newWm };
    refreshStrengthSportDerived(plan);
    const after = plan.strongmanMock!;
    expect(after).toBeTruthy();
    expect(after).not.toBe(before);
    expect(after.week).toBeUndefined();
    expect(after.totalLoadKg).toBeGreaterThan(before.totalLoadKg);
    expect(after.note).toBe(noteBefore);

    // Все силовые ПМ обнулены → проекция честно гаснет.
    const fresh = makeProjectedSmPlan();
    fresh.rationale.push('чужой rationale');
    fresh.workMax = {} as any;
    refreshStrengthSportDerived(fresh);
    expect(fresh.strongmanMock ?? null).toBeNull();
    expect(fresh.rationale.some((r) => r.startsWith('🏁 Mock-старт (стронг)'))).toBe(false);
    expect(fresh.rationale).toContain('чужой rationale');
  });

  it('после обнуления ПМ повторный refresh не падает и не создаёт карточку заново', () => {
    const pt = makeProjectedTaPlan();
    pt.workMax = { snatch: 0, cleanJerk: 0 } as any;
    refreshStrengthSportDerived(pt);
    expect(pt.mockMeet ?? null).toBeNull();
    refreshStrengthSportDerived(pt);
    expect(pt.mockMeet ?? null).toBeNull();

    const ps = makeProjectedSmPlan();
    ps.workMax = {} as any;
    refreshStrengthSportDerived(ps);
    expect(ps.strongmanMock ?? null).toBeNull();
    refreshStrengthSportDerived(ps);
    expect(ps.strongmanMock ?? null).toBeNull();
  });

  it('rationale не-массив: refresh не падает (явная mock-неделя + проекция)', () => {
    const explicit = buildSSCyclePlan(
      SS_TA_COMP_12,
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 12,
        daysPerWeek: 5,
        workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
        equipment: ['barbell', 'other'],
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(explicit.mockMeet).toBeTruthy();
    (explicit as any).rationale = 'не массив';
    expect(() => refreshStrengthSportDerived(explicit)).not.toThrow();
    expect(explicit.mockMeet).toBeTruthy();

    const projected = makeProjectedTaPlan();
    (projected as any).rationale = null;
    projected.workMax = { snatch: 0, cleanJerk: 0 } as any;
    expect(() => refreshStrengthSportDerived(projected)).not.toThrow();
    expect(projected.mockMeet ?? null).toBeNull();
  });
});

describe('Волна 18: buildSSCyclePlan — mockMeetWarnings = фактические warnings нового mockMeet', () => {
  const cycleInput = (over: Record<string, any> = {}) =>
    ({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 12,
      daysPerWeek: 5,
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
      equipment: ['barbell', 'other'],
      ...over,
    }) as any;

  for (const [id, tpl] of [
    ['ss-ta-comp-12', SS_TA_COMP_12],
    ['ss-ta-complete-12', SS_TA_COMPLETE_12],
  ] as const) {
    it(`${id}: пустые warnings карточки → mockMeetWarnings undefined, непустые → равны warnings`, () => {
      let sawEmpty = false;
      let sawWarnings = false;
      for (const over of [{}, { contestStrategy: 'aggressive' }, { entryTotalKg: 220 }]) {
        const plan = buildSSCyclePlan(tpl, cycleInput(over), { cycleMode: 'faithful' });
        expect(plan.mockMeet, JSON.stringify(over)).toBeTruthy();
        const w = plan.mockMeet!.warnings;
        if (w.length) {
          sawWarnings = true;
          expect(plan.mockMeetWarnings, JSON.stringify(over)).toEqual(w);
        } else {
          sawEmpty = true;
          expect(plan.mockMeetWarnings, JSON.stringify(over)).toBeUndefined();
        }
      }
      // Покрыты оба сценария: карточка без warnings и карточка с warnings.
      expect(sawEmpty).toBe(true);
      expect(sawWarnings).toBe(true);
    });
  }

  it('инвариант: mockMeetWarnings не тащит прошлые warnings при пустых warnings карточки', () => {
    const plan = buildSSCyclePlan(SS_TA_COMP_12, cycleInput(), { cycleMode: 'faithful' });
    expect(plan.mockMeet).toBeTruthy();
    // Инвариант: поле не тащит прошлые warnings, если у нового mockMeet их нет.
    if (!plan.mockMeet!.warnings.length) expect(plan.mockMeetWarnings).toBeUndefined();
    else expect(plan.mockMeetWarnings).toEqual(plan.mockMeet!.warnings);
  });
});

// ───────────────────────────── finalize: hammer_curl equipment gate ─────────────────────────────

function mkFinalizeEx(id: string, name: string, sets: number, role: 'primary' | 'accessory' = 'primary') {
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role,
    character: 'тяж',
    sets,
    reps: '3',
    rir: 2,
    weight: 100,
    workSets: Array.from({ length: sets }, () => ({ weight: 100, reps: 3, rir: 2, pct: 70 })),
    warmupSets: [],
  } as any;
}

/**
 * Синтетический strongman-план с biceps-триггером (камень в нед 1):
 * сессия ровно на лимите 24 сета (intermediate maxSets=24) — если hammer_curl
 * инжектится, финализатор режет accessory ради 2 сетов; если пропущен — резы нет.
 */
function makeBicepsPlan(equipment?: string[]): StrengthSportPlan {
  const weeksData: StrengthSportWeek[] = [1, 2, 3, 4].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    totalSets: 0,
    totalTonnage: 0,
    sessions: [
      {
        day: 1,
        week,
        sessionTag: 'strength_day' as const,
        character: 'тяж' as const,
        exercises:
          week === 1
            ? [
                mkFinalizeEx('back_squat', 'Присед', 2),
                mkFinalizeEx('deadlift', 'Становая', 2),
                mkFinalizeEx('atlas_stone_load', 'Камень', 2),
                mkFinalizeEx('leg_ext', 'Разгибание 1', 5, 'accessory'),
                mkFinalizeEx('leg_ext_2', 'Разгибание 2', 5, 'accessory'),
                mkFinalizeEx('leg_ext_3', 'Разгибание 3', 5, 'accessory'),
                mkFinalizeEx('leg_ext_4', 'Разгибание 4', 3, 'accessory'),
              ]
            : [mkFinalizeEx('back_squat', 'Присед', 2), mkFinalizeEx('deadlift', 'Становая', 2)],
      },
    ],
  }));
  return {
    id: `p-w18-biceps-${equipment ? equipment.join('_') || 'empty' : 'none'}`,
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test',
    weeksData,
    workMax: { backSquat: 140, deadlift: 180, logPress: 100, atlasStone: 120 },
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      bodyweight: 90,
      ...(equipment !== undefined ? { equipment } : {}),
    },
  } as any;
}

function allIds(plan: StrengthSportPlan): string[] {
  return plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
}

function allWarnings(plan: StrengthSportPlan): string[] {
  return [...(plan.validation?.warnings || []), ...(plan.buildWarnings || []), ...(plan.rationale || [])];
}

function week1Exercises(plan: StrengthSportPlan): StrengthSportExercise[] {
  return plan.weeksData[0].sessions.flatMap((s) => s.exercises);
}

describe('Волна 18: finalize — hammer_curl только при доступных гантелях (без резки accessory в barbell-only)', () => {
  it('barbell-only: hammer_curl не инжектится, accessory сеты не режутся, честный warning «нет гантелей»', () => {
    const before = makeBicepsPlan(['barbell']);
    const setsBefore = week1Exercises(before)
      .filter((e) => e.id.startsWith('leg_ext'))
      .map((e) => e.sets);
    expect(setsBefore).toEqual([5, 5, 5, 3]);

    const fin = finalizeStrengthSportPlan(before);
    expect(allIds(fin)).not.toContain('hammer_curl');
    expect(allIds(fin)).not.toContain('sandbag_carry');
    const setsAfter = week1Exercises(fin)
      .filter((e) => e.id.startsWith('leg_ext'))
      .map((e) => e.sets);
    expect(setsAfter).toEqual(setsBefore);
    expect(fin.weeksData[0].totalSets).toBe(24);
    const warns = allWarnings(fin);
    expect(warns.some((w) => w.includes('prehab hammer curl пропущен') && w.includes('нет гантелей'))).toBe(true);
    expect(warns.some((w) => w.includes('добавлен hammer curl'))).toBe(false);
  });

  const equipCases: Array<[string, string[] | undefined]> = [
    ['dumbbell', ['barbell', 'dumbbell']],
    ['other', ['barbell', 'other']],
    ['empty', []],
    ['undefined', undefined],
  ];
  for (const [label, equipment] of equipCases) {
    it(`${label}: hammer_curl инжектится как раньше (и место под 2 сета освобождается резкой accessory)`, () => {
      const fin = finalizeStrengthSportPlan(makeBicepsPlan(equipment));
      expect(allIds(fin)).toContain('hammer_curl');
      const hammers = fin.weeksData[0].sessions.flatMap((s) => s.exercises).filter((e) => e.id === 'hammer_curl');
      expect(hammers.length).toBe(1);
      expect(hammers[0].sets).toBe(2);
      expect(hammers[0].workSets[0].weight).toBe(12);
      expect(allWarnings(fin).some((w) => w.includes('добавлен hammer curl'))).toBe(true);
      // Место под 2 сета hammer освобождено резкой accessory (18 → 16 + 2).
      const accessorySets = week1Exercises(fin)
        .filter((e) => e.id.startsWith('leg_ext'))
        .map((e) => e.sets);
      expect(accessorySets.reduce((a, b) => a + b, 0)).toBe(16);
      expect(fin.weeksData[0].totalSets).toBe(24);
    });
  }

  it('bodyweight-планка (вес 0) не гейтится оборудованием: без спецснарядов при axial/carry всё равно инжектится', () => {
    const plan = makeBicepsPlan(['barbell']);
    // Тяжёлые переноски: axialSets >= 12 и carryMeters > 300.
    const sess = plan.weeksData[0].sessions[0];
    const mkCarry = (id: string, name: string, distanceM: number) => ({
      id,
      name,
      group: 'legs',
      pattern: 'carry',
      role: 'primary',
      character: 'тяж',
      sets: 5,
      reps: '1',
      rir: 2,
      weight: 100,
      workSets: Array.from({ length: 5 }, () => ({ weight: 100, reps: 1, rir: 2, pct: 70, distanceM })),
      warmupSets: [],
    });
    sess.exercises = [
      mkFinalizeEx('back_squat', 'Присед', 2),
      mkFinalizeEx('deadlift', 'Становая', 2),
      mkCarry('farmers_walk_heavy', 'Фермер', 40),
      mkCarry('yoke_walk', 'Йок', 20),
      mkCarry('frame_carry', 'Фрейм', 20),
    ];
    const fin = finalizeStrengthSportPlan(plan);
    const plank = week1Exercises(fin).find((e) => e.id === 'plank');
    expect(plank).toBeTruthy();
    expect(plank!.workSets[0].weight).toBe(0);
  });
});
