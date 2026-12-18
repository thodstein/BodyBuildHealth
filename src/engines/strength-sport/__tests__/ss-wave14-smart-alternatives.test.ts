/**
 * ss-wave14-smart-alternatives.test.ts — умные альтернативы замены упражнений (WS-E, волна 14):
 * оборудование/травмы/исключения/bodyweight/лимит, reason/priority и помощь по плану.
 */
import { describe, expect, it } from 'vitest';
import {
  suggestExerciseAlternatives,
  suggestExerciseAlternativesForPlan,
  type ExerciseAlternative,
} from '../strength-sport-exercise-replace.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const BACK_SQUAT = { id: 'back_squat', name: 'Присед со штангой', group: 'legs', pattern: 'squat' };
const OHP = { id: 'ohp', name: 'Армейский жим стоя', group: 'shoulders', pattern: 'vertical_push' };
const ROW_BAR = { id: 'row_bar', name: 'Тяга штанги в наклоне', group: 'back', pattern: 'horizontal_pull' };
const DEADLIFT = { id: 'deadlift', name: 'Становая тяга', group: 'back', pattern: 'hinge' };

function ids(alts: ExerciseAlternative[]): string[] {
  return alts.map((a) => a.id);
}

function makePlan(extra: Record<string, unknown>): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 160, deadlift: 150, overheadPress: 60 },
    ...extra,
  } as any);
}

describe('Волна 14: умные альтернативы замены (WS-E)', () => {
  it('совместимость: один аргумент даёт ≥1 вариант, без self/дублей, детерминированно, с reason/priority', () => {
    const first = suggestExerciseAlternatives(BACK_SQUAT);
    const second = suggestExerciseAlternatives(BACK_SQUAT);
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(first.length).toBeLessThanOrEqual(12);
    const list = ids(first);
    expect(new Set(list).size).toBe(list.length);
    expect(list).not.toContain('back_squat');
    expect(first.map((a) => a.priority)).toEqual(first.map((_, i) => i + 1));
    for (const a of first) {
      expect(a.name.trim().length).toBeGreaterThan(0);
      expect(a.note?.trim().length).toBeGreaterThan(0);
      expect(a.reason?.trim().length).toBeGreaterThan(0);
      expect(a.pattern?.trim().length).toBeGreaterThan(0);
    }
    // Неизвестный id по-прежнему получает базовые варианты.
    const odd = suggestExerciseAlternatives({ id: 'totally_unknown_ex', name: 'X', group: 'none', pattern: 'none' });
    expect(odd.length).toBeGreaterThanOrEqual(1);
    expect(ids(odd)).not.toContain('totally_unknown_ex');
    expect(odd.every((a) => a.reason?.includes('базовый вариант'))).toBe(true);
  });

  it('equipment: без гантелей/машин/троса/спец-инвентаря кандидаты недоступного оборудования отсекаются', () => {
    const all = ids(suggestExerciseAlternatives(BACK_SQUAT));
    expect(all).toContain('hack_squat');
    expect(all).toContain('leg_press');

    const barbell = ids(suggestExerciseAlternatives(BACK_SQUAT, { equipment: ['barbell'] }));
    expect(barbell).toContain('front_squat');
    expect(barbell).not.toContain('hack_squat');
    expect(barbell).not.toContain('leg_press');

    const withMachine = ids(suggestExerciseAlternatives(BACK_SQUAT, { equipment: ['barbell', 'machine'] }));
    expect(withMachine).toEqual(expect.arrayContaining(['front_squat', 'hack_squat', 'leg_press']));

    // Оборудование берётся из подсказок/каталога: гантели → db_press, штанга → push_press, машина → viking_press.
    const db = ids(suggestExerciseAlternatives(OHP, { equipment: ['dumbbell'] }));
    expect(db).toContain('db_press');
    expect(db).not.toContain('push_press');
    expect(db).not.toContain('viking_press');
    expect(db).not.toContain('log_press');

    const barbellOhp = ids(suggestExerciseAlternatives(OHP, { equipment: ['barbell'] }));
    expect(barbellOhp).toContain('push_press');
    expect(barbellOhp).not.toContain('db_press');
    expect(barbellOhp).not.toContain('viking_press');

    const machineOhp = ids(suggestExerciseAlternatives(OHP, { equipment: ['barbell', 'machine'] }));
    expect(machineOhp).toContain('viking_press');
    expect(machineOhp).toContain('push_press');
    expect(machineOhp).not.toContain('db_press');
    expect(machineOhp).not.toContain('log_press');

    // Пустой/null список оборудования = фильтр не задан.
    for (const equipment of [[], null]) {
      const noFilter = ids(suggestExerciseAlternatives(BACK_SQUAT, { equipment }));
      expect(noFilter).toContain('hack_squat');
      expect(noFilter).toContain('leg_press');
    }
  });

  it('excludedExercises: исключает указанные id (без учёта регистра) и применяется к fallback', () => {
    const alts = suggestExerciseAlternatives(BACK_SQUAT, {
      excludedExercises: ['front_squat', 'PAUSE_SQUAT'],
    });
    const list = ids(alts);
    expect(list).not.toContain('front_squat');
    expect(list).not.toContain('pause_squat');
    expect(list).toContain('hack_squat');
    expect(list.length).toBeGreaterThanOrEqual(1);

    const fallback = suggestExerciseAlternatives(
      { id: 'unknown_xyz', name: 'X', group: 'none', pattern: 'none' },
      { excludedExercises: ['back_squat', 'snatch'] },
    );
    expect(ids(fallback)).not.toContain('back_squat');
    expect(ids(fallback)).not.toContain('snatch');
    expect(fallback.length).toBeGreaterThanOrEqual(1);
  });

  it('injuries exclude:true — опасные для колена/плеча/спины кандидаты не предлагаются; строка — мягкая', () => {
    const kneeHard = suggestExerciseAlternatives(BACK_SQUAT, {
      injuries: [{ location: 'knee', exclude: true }],
    });
    const kneeIds = ids(kneeHard);
    for (const risky of [
      'front_squat',
      'hack_squat',
      'leg_press',
      'pause_squat',
      'squat',
      'overhead_squat_v2',
      'bulgarian_split',
    ]) {
      expect(kneeIds, risky).not.toContain(risky);
    }
    expect(kneeHard.some((a) => a.pattern === 'squat' || a.pattern === 'lunge')).toBe(false);
    // Неоднозначные кандидаты (та же группа ног) остаются, но с предупреждением.
    expect(kneeIds.length).toBeGreaterThanOrEqual(1);
    expect(kneeHard.some((a) => /проверьте травму/i.test(`${a.note ?? ''} ${a.reason ?? ''}`))).toBe(true);

    // Строка-локация — мягкая травма (warning), а не exclude:true (волна 15).
    const kneeString = suggestExerciseAlternatives(BACK_SQUAT, { injuries: ['knee'] });
    expect(ids(kneeString)).toContain('front_squat');
    const frontString = kneeString.find((a) => a.id === 'front_squat');
    expect(`${frontString!.note ?? ''} ${frontString!.reason ?? ''}`).toMatch(/проверьте травму/i);

    const shoulder = suggestExerciseAlternatives(OHP, {
      injuries: [{ location: 'shoulder', exclude: true }],
    });
    for (const a of shoulder) {
      expect(a.pattern).not.toBe('vertical_push');
      expect(a.group).not.toBe('shoulders');
    }
    expect(ids(shoulder)).not.toContain('db_press');
    expect(ids(shoulder)).not.toContain('push_press');
    expect(ids(shoulder)).not.toContain('viking_press');

    const back = suggestExerciseAlternatives(DEADLIFT, {
      injuries: [{ location: 'back', exclude: true }],
    });
    expect(back.some((a) => a.pattern === 'hinge')).toBe(false);
  });

  it('травма без exclude не исключает, но помечает предупреждением «проверьте травму»', () => {
    const soft = suggestExerciseAlternatives(BACK_SQUAT, {
      injuries: [{ location: 'knee', exclude: false }],
    });
    const front = soft.find((a) => a.id === 'front_squat');
    expect(front).toBeTruthy();
    expect(`${front!.note ?? ''} ${front!.reason ?? ''}`).toMatch(/проверьте травму/i);
  });

  it('bodyweight: pullup не предлагается при allowBodyweight:false/нулевой capability, понижается без capability', () => {
    const legacy = suggestExerciseAlternatives(ROW_BAR);
    expect(ids(legacy)).toContain('pullup');

    const capZero = suggestExerciseAlternatives(ROW_BAR, { bodyweightCapability: { pullUpsStrict: 0 } });
    expect(ids(capZero)).not.toContain('pullup');

    const capEmpty = suggestExerciseAlternatives(ROW_BAR, { bodyweightCapability: {} });
    expect(ids(capEmpty)).not.toContain('pullup');

    const capOk = suggestExerciseAlternatives(ROW_BAR, { bodyweightCapability: { pullUpsStrict: 5 } });
    const pullOk = capOk.find((a) => a.id === 'pullup');
    expect(pullOk).toBeTruthy();
    expect(pullOk!.priority).toBeLessThanOrEqual(3);
    expect(`${pullOk!.note ?? ''} ${pullOk!.reason ?? ''}`).not.toMatch(/bodyweight/i);

    const noBw = suggestExerciseAlternatives(ROW_BAR, { allowBodyweight: false });
    expect(ids(noBw)).not.toContain('pullup');

    // Нет capability, но есть другие opts: не отбрасываем, а понижаем с предупреждением.
    const demoted = suggestExerciseAlternatives(ROW_BAR, { equipment: ['barbell'] });
    const pullDemoted = demoted.find((a) => a.id === 'pullup');
    expect(pullDemoted).toBeTruthy();
    expect(`${pullDemoted!.note ?? ''} ${pullDemoted!.reason ?? ''}`).toMatch(/bodyweight/i);

    // С подтверждённой capability bodyweight-кандидат не получает предупреждение.
    const confirmed = suggestExerciseAlternatives(ROW_BAR, {
      equipment: ['barbell'],
      bodyweightCapability: { pullUpsStrict: 5 },
    });
    const pullConfirmed = confirmed.find((a) => a.id === 'pullup');
    expect(pullConfirmed).toBeTruthy();
    expect(`${pullConfirmed!.note ?? ''} ${pullConfirmed!.reason ?? ''}`).not.toMatch(/bodyweight/i);
  });

  it('bodyweight из каталога важнее hint-карты: rope_climb (loadModel bodyweight) не считается specialty', () => {
    expect(ids(suggestExerciseAlternatives(ROW_BAR))).toContain('rope_climb');

    // allowBodyweight:false и нулевая capability отсекают rope_climb как bodyweight.
    expect(ids(suggestExerciseAlternatives(ROW_BAR, { allowBodyweight: false }))).not.toContain('rope_climb');
    expect(ids(suggestExerciseAlternatives(ROW_BAR, { bodyweightCapability: { pullUpsStrict: 0 } }))).not.toContain(
      'rope_climb',
    );

    // equipment:['barbell'] не отбрасывает его как спец-снаряд (ему не нужен инвентарь),
    // но без capability он понижается и получает предупреждение как остальные bodyweight.
    const barbell = suggestExerciseAlternatives(ROW_BAR, { equipment: ['barbell'] });
    const ropeInBarbell = barbell.find((a) => a.id === 'rope_climb');
    expect(ropeInBarbell).toBeTruthy();
    expect(`${ropeInBarbell!.note ?? ''} ${ropeInBarbell!.reason ?? ''}`).toMatch(/bodyweight/i);

    // С подтверждённой capability rope_climb остаётся и без bodyweight-предупреждения.
    const confirmed = suggestExerciseAlternatives(ROW_BAR, {
      equipment: ['barbell'],
      bodyweightCapability: { pullUpsStrict: 5 },
    });
    const ropeConfirmed = confirmed.find((a) => a.id === 'rope_climb');
    expect(ropeConfirmed).toBeTruthy();
    expect(`${ropeConfirmed!.note ?? ''} ${ropeConfirmed!.reason ?? ''}`).not.toMatch(/bodyweight/i);
  });

  it('reason/priority: семья/паттерн/группа и запрет чужих плоскостей', () => {
    const squat = suggestExerciseAlternatives(BACK_SQUAT, { max: 6 });
    expect(squat).toHaveLength(6);
    expect(squat.map((a) => a.priority)).toEqual([1, 2, 3, 4, 5, 6]);
    const front = squat.find((a) => a.id === 'front_squat');
    expect(front).toBeTruthy();
    expect(front!.note).toBe('семейство: squat');
    expect(front!.reason).toBe('то же семейство: squat');

    // Группа без общего тега/паттерна.
    const chestOnly = suggestExerciseAlternatives({ id: 'custom_x', name: 'X', group: 'chest', pattern: 'none' });
    const bench = chestOnly.find((a) => a.id === 'bench_bar');
    expect(bench).toBeTruthy();
    expect(bench!.note).toBe('группа: chest');
    expect(bench!.reason).toBe('та же группа: chest');

    // Паттерн без общего тега.
    const isoOnly = suggestExerciseAlternatives({ id: 'custom_iso', name: 'X', group: 'none', pattern: 'isolation' });
    expect(isoOnly.length).toBeGreaterThanOrEqual(1);
    for (const a of isoOnly) {
      expect(a.pattern).toBe('isolation');
      expect(a.note).toContain('паттерн: isolation');
      expect(a.reason).toBe('тот же паттерн: isolation');
    }

    // Forbidden: становая не заменяется тягами/подтягиваниями, тяга — становой; изоляция не заменяет компаунд.
    const deadlift = suggestExerciseAlternatives(DEADLIFT, { max: 24 });
    expect(ids(deadlift)).not.toContain('row_bar');
    expect(ids(deadlift)).not.toContain('row_db');
    expect(ids(deadlift)).not.toContain('pullup');
    expect(deadlift.some((a) => a.pattern === 'horizontal_pull' || a.pattern === 'isolation')).toBe(false);
    expect(deadlift.some((a) => ['rdl', 'sumo_dl', 'snatch_pull'].includes(a.id))).toBe(true);

    const row = suggestExerciseAlternatives(ROW_BAR, { max: 24 });
    expect(ids(row)).not.toContain('deadlift');
    expect(ids(row)).not.toContain('rdl');
    expect(row.some((a) => a.pattern === 'hinge')).toBe(false);

    const squatWide = suggestExerciseAlternatives(BACK_SQUAT, { max: 24 });
    expect(squatWide.some((a) => a.pattern === 'isolation')).toBe(false);
    expect(ids(squatWide)).not.toContain('calf_raise');
    expect(ids(squatWide)).not.toContain('duck_walk');

    const ohp = suggestExerciseAlternatives(OHP, { max: 24 });
    expect(ohp.some((a) => a.pattern === 'horizontal_push')).toBe(false);
    expect(ids(ohp)).not.toContain('lateral_raise');
    expect(ids(ohp)).not.toContain('face_pull');
  });

  it('max: лимит 1..24, дефолт 12, приоритеты последовательные', () => {
    const two = suggestExerciseAlternatives(BACK_SQUAT, { max: 2 });
    expect(two).toHaveLength(2);
    expect(two.map((a) => a.priority)).toEqual([1, 2]);
    expect(suggestExerciseAlternatives(BACK_SQUAT, { max: 0 })).toHaveLength(1);
    expect(suggestExerciseAlternatives(BACK_SQUAT, { max: -5 })).toHaveLength(1);
    const big = suggestExerciseAlternatives(BACK_SQUAT, { max: 999 });
    expect(big.length).toBeLessThanOrEqual(24);
    expect(big.length).toBeGreaterThan(12);
    expect(big.map((a) => a.priority)).toEqual(big.map((_, i) => i + 1));
    expect(suggestExerciseAlternatives(BACK_SQUAT).length).toBeLessThanOrEqual(12);
  });

  it('suggestExerciseAlternativesForPlan: читает inputSnapshot, opts перекрывает, вход не мутируется', () => {
    const plan = makePlan({
      equipment: ['barbell'],
      excludedExercises: ['front_squat'],
    });
    expect(plan.inputSnapshot?.equipment).toEqual(['barbell']);
    const beforePlan = JSON.stringify(plan);
    const beforeEx = JSON.stringify(BACK_SQUAT);

    const alts = suggestExerciseAlternativesForPlan(plan, BACK_SQUAT);
    const list = ids(alts);
    expect(list).not.toContain('front_squat');
    expect(list).not.toContain('hack_squat');
    expect(list).not.toContain('leg_press');
    expect(list).toContain('pause_squat');
    expect(JSON.stringify(plan)).toBe(beforePlan);
    expect(JSON.stringify(BACK_SQUAT)).toBe(beforeEx);

    // Явные opts перекрывают snapshot, opts не мутируются.
    const opts = { equipment: ['barbell', 'machine'], excludedExercises: [] as string[] };
    const beforeOpts = JSON.stringify(opts);
    const override = ids(suggestExerciseAlternativesForPlan(plan, BACK_SQUAT, opts));
    expect(override).toContain('front_squat');
    expect(override).toContain('hack_squat');
    expect(override).toContain('leg_press');
    expect(JSON.stringify(opts)).toBe(beforeOpts);

    // Травмы из snapshot тоже учитываются.
    const kneePlan = makePlan({ equipment: ['barbell', 'other'], injuries: [{ location: 'knee', exclude: true }] });
    const kneeAlts = suggestExerciseAlternativesForPlan(kneePlan, BACK_SQUAT);
    expect(ids(kneeAlts)).not.toContain('front_squat');
    expect(ids(kneeAlts)).not.toContain('hack_squat');
    expect(kneeAlts.some((a) => /проверьте травму/i.test(`${a.note ?? ''} ${a.reason ?? ''}`))).toBe(true);

    // bodyweightCapability из snapshot тоже учитывается.
    const capZeroPlan = makePlan({ equipment: ['barbell'], bodyweightCapability: { pullUpsStrict: 0 } });
    expect(ids(suggestExerciseAlternativesForPlan(capZeroPlan, ROW_BAR))).not.toContain('pullup');
    const capOkPlan = makePlan({ equipment: ['barbell'], bodyweightCapability: { pullUpsStrict: 5 } });
    expect(ids(suggestExerciseAlternativesForPlan(capOkPlan, ROW_BAR))).toContain('pullup');

    // Без snapshot/opts — эквивалент одноаргументного вызова; null-план не падает.
    const legacyIds = ids(suggestExerciseAlternatives(BACK_SQUAT));
    expect(ids(suggestExerciseAlternativesForPlan(null, BACK_SQUAT))).toEqual(legacyIds);
    expect(ids(suggestExerciseAlternativesForPlan(undefined, BACK_SQUAT))).toEqual(legacyIds);
    expect(ids(suggestExerciseAlternativesForPlan({ inputSnapshot: undefined } as any, BACK_SQUAT))).toEqual(legacyIds);
  });
});
