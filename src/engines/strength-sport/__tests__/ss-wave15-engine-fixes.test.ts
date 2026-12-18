/**
 * ss-wave15-engine-fixes.test.ts — волна 15 (WS-E2b): исправления движков ТА/стронга:
 * единый lookup каталога в коррекциях (side_plank→plank_side, FULL, equipment-массивы),
 * травмы в заменах (единый hard-предикат), замена упражнения (лестница/классика/bodyweight),
 * оборудование пула, тейпер >2 недель, MVT-фильтр точек, честный POSE_STATUS_NOTE,
 * canonicalPlanLogs (planId/boolean/битая неделя).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXERCISE_CATALOG_FULL, getExerciseByIdFull } from '../../../core/exercise-catalog';
import { allWLWeakPoints, WL_WEAKPOINT_CORRECTION } from '../strength-sport-weakpoint';
import { SM_BIOMECH, SM_WEAKPOINT_CORRECTION } from '../strength-sport-sm-biomechanics.engine';
import {
  SM_CORRECTIVES,
  SM_CORR_EXID,
  SM_CORR_EXID_BY_ID,
  exIdForSMCorrective,
  smCatalogLookup,
} from '../strength-sport-sm-corrective.engine';
import { SM_FALLBACK_BY_WP } from '../strength-sport-sm-correction-rank.engine';
import { POOL_BY_TAG, filterPool, equipmentPrimarySS, getExerciseMeta } from '../strength-sport-pool.engine';
import { isHardInjurySS, filterByInjury } from '../strength-sport-selection';
import { replaceExerciseInPlan, suggestExerciseAlternatives } from '../strength-sport-exercise-replace.engine';
import { injectSMWeakPoints } from '../strength-sport-sm-injection.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { checkStrengthSportPlanLive } from '../strength-sport-plan-validate.engine';
import { isBodyweightExerciseSS } from '../strength-sport-load-model';
import { resolveTaperPlan, TORO_TAPER, WINWOOD_TAPER, WL_TAPER } from '../strength-sport-taper.engine';
import { individualMVT } from '../strength-sport-ta-mvt.engine';
import { POSE_STATUS_NOTE } from '../strength-sport-pose.engine';
import { wlAttemptRationale, buildWLMeetPlan } from '../strength-sport-attempts.engine';
import { canonicalPlanLogs, buildWeekProgress } from '../strength-sport-plan-history.engine';
import type { StrengthSportExercise, StrengthSportPlan, StrengthSportSet } from '../strength-sport.types';

describe('Волна 15: единый lookup каталога в коррекциях (P1/P2)', () => {
  it('все id WL_WEAKPOINT_CORRECTION резолвятся через EXERCISE_CATALOG_FULL', () => {
    for (const wp of allWLWeakPoints()) {
      for (const id of WL_WEAKPOINT_CORRECTION[wp] || []) {
        expect(getExerciseByIdFull(id), `${wp}/${id}`).toBeTruthy();
      }
    }
  });

  it('SM_FALLBACK_BY_WP / SM_CORR_EXID / SM_CORR_EXID_BY_ID / SM_CORRECTIVES резолвятся в FULL', () => {
    expect(SM_FALLBACK_BY_WP.yoke_turn).toBe('plank_side');
    expect(getExerciseByIdFull('side_plank')).toBeUndefined();
    for (const [wp, id] of Object.entries(SM_FALLBACK_BY_WP)) {
      expect(getExerciseByIdFull(id), `fallback ${wp} → ${id}`).toBeTruthy();
    }
    for (const [wp, byKind] of Object.entries(SM_CORR_EXID)) {
      for (const [kind, id] of Object.entries(byKind)) {
        expect(getExerciseByIdFull(id), `SM_CORR_EXID ${wp}/${kind} → ${id}`).toBeTruthy();
      }
    }
    for (const [cid, id] of Object.entries(SM_CORR_EXID_BY_ID)) {
      expect(getExerciseByIdFull(id), `SM_CORR_EXID_BY_ID ${cid} → ${id}`).toBeTruthy();
    }
    for (const c of SM_CORRECTIVES) {
      expect(getExerciseByIdFull(exIdForSMCorrective(c)), `exId ${c.id}`).toBeTruthy();
    }
  });

  it('SM_WEAKPOINT_CORRECTION: id в скобках (snake_case) резолвятся в FULL', () => {
    const KNOWN_CORR_IDS = new Set<string>([
      ...allWLWeakPoints().flatMap((wp) => WL_WEAKPOINT_CORRECTION[wp] || []),
      ...Object.values(SM_FALLBACK_BY_WP),
      ...Object.values(SM_CORR_EXID).flatMap((byKind) => Object.values(byKind)),
      ...Object.values(SM_CORR_EXID_BY_ID),
    ]);
    let checked = 0;
    for (const [wp, list] of Object.entries(SM_WEAKPOINT_CORRECTION)) {
      for (const raw of list) {
        const m = String(raw).match(/\(([a-z][a-z0-9_]+)\)/);
        if (!m) continue;
        checked++;
        // Реальные id в скобках (snake_case или известные односложные id); служебные
        // пометки вроде (tacky)/(lap) не являются id каталога.
        if (!KNOWN_CORR_IDS.has(m[1]) && !m[1].includes('_')) continue;
        expect(getExerciseByIdFull(m[1]), `${wp}: ${raw}`).toBeTruthy();
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('equipment нормализуется: массив/строка → первичный токен в нижнем регистре', () => {
    expect(equipmentPrimarySS(['barbell', 'dumbbell'])).toBe('barbell');
    expect(equipmentPrimarySS('Barbell')).toBe('barbell');
    expect(equipmentPrimarySS(undefined)).toBe('barbell');
    const arrEx = EXERCISE_CATALOG_FULL.find((e) => Array.isArray((e as any).equipment));
    expect(arrEx).toBeTruthy();
    expect(typeof equipmentPrimarySS((arrEx as any).equipment)).toBe('string');
    // getExerciseMeta не отдаёт «barbell,dumbbell» и знает паттерны коррекций
    const arrId = arrEx!.id;
    expect(getExerciseMeta(arrId)?.equipment).not.toContain(',');
    expect(getExerciseMeta('jerk_dip')).toMatchObject({ group: 'legs', pattern: 'squat' });
    expect(getExerciseMeta('plank_side')).toMatchObject({ group: 'core', pattern: 'core' });
  });

  it('smCatalogLookup читает FULL (SS supplement) и нормализует equipment', () => {
    const farmersHeavy = smCatalogLookup('farmers_walk_heavy');
    expect(farmersHeavy.name).toContain('Фермер');
    expect(farmersHeavy.equipment).toBe('other');
    expect(smCatalogLookup('plank_side').equipment).toBe('bodyweight');
    expect(smCatalogLookup('sled_push_sprint').equipment).toBe('plate');
    expect(smCatalogLookup('nope_xyz_15')).toEqual({});
  });

  it('инъекция SM берёт name/group/pattern/equipment из метаданных (не эвристики подстрок)', () => {
    const fakePlan = (): StrengthSportPlan =>
      ({
        level: 'intermediate',
        rationale: [],
        workMax: {},
        weeksData: [
          {
            week: 1,
            deload: false,
            totalSets: 0,
            sessions: [{ week: 1, day: 1, sessionTag: 'event_day', exercises: [] }],
          },
        ],
      }) as any;
    const jd = injectSMWeakPoints(fakePlan(), ['log_dip'] as any, { workMax: {} });
    expect(jd.injected).toBe(1);
    const jdEx = jd.plan.weeksData[0].sessions[0].exercises.find((e) => e.id === 'jerk_dip') as any;
    expect(jdEx).toBeTruthy();
    expect(jdEx.pattern).toBe('squat'); // было hinge
    expect(jdEx.group).toBe('legs');
    expect(jdEx.equipment).toBe('barbell');
    expect(jdEx.name).not.toContain('Толчковый дип'); // не bio.corrections[0]

    const pl = injectSMWeakPoints(fakePlan(), ['stone_off_floor'] as any, {
      workMax: {},
      preferredCorr: { stone_off_floor: 'sm_stone_off_floor_mobfat' },
    });
    expect(pl.injected).toBe(1);
    const plEx = pl.plan.weeksData[0].sessions[0].exercises.find((e) => e.id === 'plank_side') as any;
    expect(plEx).toBeTruthy();
    expect(plEx.pattern).toBe('core'); // было hinge
    expect(plEx.group).toBe('core');
    expect(plEx.equipment).toBe('bodyweight');
  });

  it('мёртвые side-effect импорты supplement удалены из инъекций', () => {
    for (const f of [
      'src/engines/strength-sport/strength-sport-ta-injection.engine.ts',
      'src/engines/strength-sport/strength-sport-sm-injection.engine.ts',
    ]) {
      const src = readFileSync(resolve(process.cwd(), f), 'utf8');
      expect(src, f).not.toContain("import '../../core/exercise-catalog-ta-supplement'");
    }
  });

  it('счётчики-комментарии соответствуют библиотекам', () => {
    const sup = readFileSync(resolve(process.cwd(), 'src/core/exercise-catalog-ta-supplement.ts'), 'utf8');
    expect(sup).toContain('TA_CATALOG_SUPPLEMENT — 58 записей');
    const smc = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-sm-corrective.engine.ts'),
      'utf8',
    );
    expect(SM_CORRECTIVES.length).toBe(96);
    expect(smc).toContain('библиотека 96 записей');
    expect(smc).toContain('96 записей: 16 фаз');
    expect(smc).not.toContain('все 56');
    const smBio = SM_BIOMECH.log_dip;
    expect(smBio.corrections.length).toBeGreaterThan(0);
  });
});

describe('Волна 15: SM-инъекция bodyweight-коррекции (P2)', () => {
  it('plank_side: weight 0 / pct 0, без warmup; live-валидация не ругается на внешнюю нагрузку', () => {
    expect(isBodyweightExerciseSS('plank_side')).toBe(true);
    const basePlan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 4,
      workMax: {
        backSquat: 160,
        deadlift: 200,
        overheadPress: 80,
        logPress: 90,
        yokeWalk: 240,
        farmersWalk: 140,
        atlasStone: 120,
      },
      equipment: ['barbell', 'other'],
      conditioningDay: false,
    } as any);
    const r = injectSMWeakPoints(basePlan, ['yoke_turn'] as any, {});
    expect(r.injected).toBeGreaterThan(0);
    const plank = r.plan.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'plank_side') as any;
    expect(plank).toBeTruthy();
    expect(plank.weight).toBe(0);
    expect(plank.warmupSets?.length ?? 0).toBe(0);
    for (const ws of plank.workSets) {
      expect(ws.weight).toBe(0);
      expect(ws.pct).toBe(0);
    }
    const v = checkStrengthSportPlanLive(r.plan);
    expect(
      v.warnings.some((w) => w.includes('bodyweight-упражнение')),
      JSON.stringify(v.warnings),
    ).toBe(false);
  });
});

describe('Волна 15: травмы в заменах (P1 safety)', () => {
  const BACK_SQUAT = { id: 'back_squat', name: 'Присед со штангой', group: 'legs', pattern: 'squat' };

  it('isHardInjurySS: exclude:true / type/mode exclude / severity high / строка-маркер', () => {
    expect(isHardInjurySS({ location: 'knee', exclude: true })).toBe(true);
    expect(isHardInjurySS({ location: 'knee', type: 'exclude' })).toBe(true);
    expect(isHardInjurySS({ location: 'knee', mode: 'exclude' })).toBe(true);
    expect(isHardInjurySS({ location: 'knee', severity: 'high' })).toBe(true);
    expect(isHardInjurySS({ location: 'knee', severity: 'HIGH' })).toBe(true);
    expect(isHardInjurySS('исключить колено')).toBe(true);
    expect(isHardInjurySS('exclude knee')).toBe(true);
    expect(isHardInjurySS('⛔ knee')).toBe(true);
    // строка-локация — мягкая
    expect(isHardInjurySS('knee')).toBe(false);
    expect(isHardInjurySS({ location: 'knee', exclude: false })).toBe(false);
    expect(isHardInjurySS({ location: 'knee', severity: 'low' })).toBe(false);
  });

  it('filterByInjury: severity high и mode exclude — жёсткие; строка knee — нет', () => {
    expect(filterByInjury(['back_squat', 'ohp'], [{ location: 'knee', severity: 'high' }])).toEqual(['ohp']);
    expect(filterByInjury(['back_squat', 'ohp'], [{ location: 'knee', mode: 'exclude' }])).toEqual(['ohp']);
    expect(filterByInjury(['back_squat', 'ohp'], ['knee'])).toEqual(['back_squat', 'ohp']);
  });

  it('suggestExerciseAlternatives: severity high/mode exclude отсекают, строка knee — soft warning', () => {
    for (const inj of [
      { location: 'knee', severity: 'high' },
      { location: 'knee', mode: 'exclude' },
      { location: 'knee', type: 'exclude' },
      { location: 'knee', exclude: true },
    ]) {
      const alts = suggestExerciseAlternatives(BACK_SQUAT, { injuries: [inj as any] });
      const ids = alts.map((a) => a.id);
      expect(ids, JSON.stringify(inj)).not.toContain('front_squat');
      expect(ids, JSON.stringify(inj)).not.toContain('hack_squat');
      expect(alts.some((a) => a.pattern === 'squat' || a.pattern === 'lunge')).toBe(false);
    }
    // Строка-локация больше НЕ hard-исключение: кандидат остаётся с предупреждением.
    const soft = suggestExerciseAlternatives(BACK_SQUAT, { injuries: ['knee'] });
    expect(soft.map((a) => a.id)).toContain('front_squat');
    const front = soft.find((a) => a.id === 'front_squat')!;
    expect(`${front.note ?? ''} ${front.reason ?? ''}`).toMatch(/проверьте травму/i);
    expect(`${front.note ?? ''} ${front.reason ?? ''}`).toContain('knee');
  });
});

function set(reps: number, rir: number, weight: number, pct?: number): StrengthSportSet {
  return { reps, rir, weight, ...(pct != null ? { pct } : {}) } as StrengthSportSet;
}

function planWithExercise(ex: Partial<StrengthSportExercise> = {}, workMax: any = {}): StrengthSportPlan {
  const exercise: StrengthSportExercise = {
    id: 'back_squat',
    name: 'Присед со штангой',
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: 3,
    reps: '3-5',
    rir: 2,
    weight: 70,
    workSets: [
      { ...set(3, 3, 70, 70), dupLabel: 'тяж' } as any,
      { ...set(4, 2, 80, 80), dupLabel: 'сред' } as any,
      { ...set(5, 1, 90, 90), dupLabel: 'лёг' } as any,
    ],
    comment: 'Opener 90% 1×1',
    isCompetitionLift: false,
    ...ex,
  };
  return {
    id: 'plan-wave15',
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    workMax,
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            week: 1,
            day: 1,
            sessionTag: 'strength_day',
            character: 'тяж',
            exercises: [exercise],
          },
        ],
      },
    ],
    inputSnapshot: { mode: 'strongman', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 1, workMax },
  } as any;
}

describe('Волна 15: replaceExerciseInPlan (P2)', () => {
  it('лестница: weight = max(workSets.weight), sync reps/rir/sets, старые comment/dupLabel не наследуются', () => {
    const plan = planWithExercise({ id: 'front_squat', name: 'Фронтальный присед' }, { backSquat: 100 });
    const res = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'front_squat' },
      { id: 'back_squat', name: 'Присед со штангой' },
    );
    expect(res.ok).toBe(true);
    const next = res.plan!.weeksData[0].sessions[0].exercises[0];
    expect(next.id).toBe('back_squat');
    expect(next.workSets.map((s) => s.weight)).toEqual([70, 80, 90]);
    expect(next.weight).toBe(90); // не первый сет 70
    expect(next.weight).toBe(Math.max(...next.workSets.map((s) => Number(s.weight))));
    expect(next.sets).toBe(3);
    expect(next.reps).toBe('3-5');
    expect(next.rir).toBe(1);
    for (const ws of next.workSets) expect((ws as any).dupLabel).toBeUndefined();
    expect(next.comment).toBeUndefined();
  });

  it('классика ↔ аксессуар: isCompetitionLift по новому id; смена роли даёт warning', () => {
    const plan = planWithExercise(
      {
        id: 'snatch',
        name: 'Рывок',
        group: 'legs',
        pattern: 'hinge',
        role: 'primary',
        isCompetitionLift: true,
        workSets: [set(3, 2, 80, 80)],
        sets: 1,
        reps: '3',
        weight: 80,
      },
      { snatch: 100, backSquat: 160, cleanJerk: 120 },
    );
    const toAccessory = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'snatch' },
      { id: 'back_squat', name: 'Присед со штангой', pattern: 'squat', role: 'accessory' },
    );
    expect(toAccessory.ok).toBe(true);
    const acc = toAccessory.plan!.weeksData[0].sessions[0].exercises[0];
    expect(acc.id).toBe('back_squat');
    expect(acc.isCompetitionLift).toBe(false);
    expect(acc.role).toBe('accessory');
    expect(toAccessory.warnings.some((w) => w.includes('Замена на другой паттерн'))).toBe(true);
    expect(toAccessory.warnings.some((w) => w.includes('роль'))).toBe(true);

    const backToClassic = replaceExerciseInPlan(
      toAccessory.plan!,
      { week: 1, day: 1, exerciseId: 'back_squat' },
      { id: 'clean_and_jerk', name: 'Толчок классический' },
    );
    expect(backToClassic.ok).toBe(true);
    const classic = backToClassic.plan!.weeksData[0].sessions[0].exercises[0];
    expect(classic.id).toBe('clean_and_jerk');
    expect(classic.isCompetitionLift).toBe(true);
  });

  it('bodyweight: вес 0, pct очищен, reps/rir синхронизированы, isCompetitionLift false', () => {
    const plan = planWithExercise({}, {});
    const res = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'back_squat' },
      { id: 'pullup', name: 'Подтягивания', group: 'back', pattern: 'vertical_pull' },
    );
    expect(res.ok).toBe(true);
    expect(res.warnings.some((w) => /ПМ|placeholder|не найден/i.test(w))).toBe(false);
    const next = res.plan!.weeksData[0].sessions[0].exercises[0];
    expect(next.id).toBe('pullup');
    expect(next.weight).toBe(0);
    expect(next.isCompetitionLift).toBe(false);
    expect(next.reps).toBe('3-5');
    expect(next.rir).toBe(1);
    for (const ws of next.workSets) {
      expect(ws.weight).toBe(0);
      expect((ws as any).pct).toBeUndefined();
      expect((ws as any).dupLabel).toBeUndefined();
    }
  });

  it('P3: bodyweight pullup (pct 0) → back_squat с реальным ПМ: вес не пересчитан, есть честный warning', () => {
    const plan = planWithExercise(
      {
        id: 'pullup',
        name: 'Подтягивания',
        group: 'back',
        pattern: 'vertical_pull',
        weight: 0,
        workSets: [{ ...set(8, 2, 0, 0) } as any, { ...set(8, 2, 0, 0) } as any],
      },
      { backSquat: 100 },
    );
    const res = replaceExerciseInPlan(
      plan,
      { week: 1, day: 1, exerciseId: 'pullup' },
      { id: 'back_squat', name: 'Присед со штангой' },
    );
    expect(res.ok).toBe(true);
    expect(res.warnings.some((w) => /вес не пересчитан/i.test(w) && /% ПМ/i.test(w))).toBe(true);
    const next = res.plan!.weeksData[0].sessions[0].exercises[0];
    expect(next.id).toBe('back_squat');
    for (const ws of next.workSets) expect(ws.weight).toBe(0);
  });
});

describe('Волна 15: оборудование пула (P2)', () => {
  const base = (extra: Record<string, unknown> = {}) =>
    ({
      mode: 'strongman',
      goal: 'strength',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 4,
      workMax: {},
      ...extra,
    }) as any;

  it('equipment [barbell] режет machine/dumbbell/cable среди не-стронг кандидатов', () => {
    const squat = filterPool(POOL_BY_TAG.squat_day, base({ equipment: ['barbell'] }));
    expect(squat).toContain('front_squat');
    expect(squat).not.toContain('hack_squat');
    expect(squat).not.toContain('leg_press');
    expect(squat).not.toContain('bulgarian_split');
    expect(squat).not.toContain('calf_raise');

    const pull = filterPool(POOL_BY_TAG.pull_day, base({ equipment: ['barbell'] }));
    expect(pull).toContain('deadlift');
    expect(pull).not.toContain('row_db');

    const acc = filterPool(POOL_BY_TAG.accessory_day, base({ equipment: ['barbell'] }));
    expect(acc).not.toContain('db_press');
    expect(acc).not.toContain('row_db');
    expect(acc).not.toContain('face_pull');
    expect(acc).not.toContain('lateral_raise');
    expect(acc).toContain('ohp');
  });

  it('barbell+other: спецснаряд/стронг остаётся, чужие гантели/машины режутся', () => {
    const overhead = filterPool(POOL_BY_TAG.overhead_day, base({ equipment: ['barbell', 'other'] }));
    expect(overhead).toContain('ohp');
    expect(overhead).toContain('log_press');
    expect(overhead).not.toContain('db_press');
    const squat = filterPool(POOL_BY_TAG.squat_day, base({ equipment: ['barbell', 'other'] }));
    expect(squat).not.toContain('hack_squat');
    expect(squat).not.toContain('bulgarian_split');
  });

  it('пустой/отсутствующий equipment — без фильтра (поведение сохранено)', () => {
    for (const equipment of [undefined, []] as any[]) {
      const squat = filterPool(POOL_BY_TAG.squat_day, base({ equipment }));
      expect(squat).toContain('hack_squat');
      expect(squat).toContain('leg_press');
      expect(squat).toContain('bulgarian_split');
    }
  });

  it('bodyweight и неизвестный id доступны всегда, strongman-логика не сломана', () => {
    const pool = filterPool(
      ['plank_side', 'pullup', 'unknown_custom_x', 'back_squat'],
      base({ equipment: ['barbell'] }),
    );
    expect(pool).toContain('plank_side');
    expect(pool).toContain('pullup');
    expect(pool).toContain('unknown_custom_x');
    expect(pool).toContain('back_squat');
    // strongman-фолбэк без спецснарядов: yoke_walk → sandbag_carry/фермер-фолбэк остаётся
    const event = filterPool(POOL_BY_TAG.event_day, base({ equipment: ['barbell'], level: 'advanced' }));
    expect(event.length).toBeGreaterThan(0);
  });

  it('P1: equipment [dumbbell]/[machine]/[cable]/[other] не опустошает пул (fallback без equipment-фильтра)', () => {
    const tags = Object.keys(POOL_BY_TAG);
    for (const equipment of [['dumbbell'], ['machine'], ['cable'], ['other']]) {
      for (const tag of tags) {
        const pool = filterPool(POOL_BY_TAG[tag], base({ equipment }));
        expect(pool.length, `${tag} / ${equipment.join('+')}`).toBeGreaterThan(0);
      }
    }
    // На ТА-пуле без штанги срабатывает безопасный откат к кандидатам без equipment-фильтра.
    const snatch = filterPool(POOL_BY_TAG.snatch_day, base({ mode: 'weightlifting', equipment: ['dumbbell'] }));
    expect(snatch).toContain('snatch');
    // Safety-гейт при этом сохраняется: травма плеча по-прежнему убирает рывок.
    const shoulder = filterPool(
      POOL_BY_TAG.snatch_day,
      base({ mode: 'weightlifting', equipment: ['dumbbell'], injuries: [{ location: 'shoulder', exclude: true }] }),
    );
    expect(shoulder).not.toContain('snatch');
    expect(shoulder.length).toBeGreaterThan(0);
  });

  it('P1: buildStrengthSportPlan (weightlifting/hybrid) с equipment создаёт сессии с упражнениями', () => {
    for (const mode of ['weightlifting', 'hybrid'] as const) {
      for (const equipment of [['dumbbell'], ['machine'], ['cable'], ['other']]) {
        const plan = buildStrengthSportPlan({
          mode,
          goal: 'strength',
          level: 'intermediate',
          weeks: 2,
          daysPerWeek: 3,
          workMax: { snatch: 100, cleanJerk: 120, backSquat: 160, deadlift: 180, overheadPress: 70 },
          equipment,
        } as any);
        const sessions = plan.weeksData.flatMap((w) => w.sessions);
        expect(sessions.length, `${mode}/${equipment.join('+')}`).toBeGreaterThan(0);
        for (const s of sessions) {
          expect(s.exercises.length, `${mode}/${equipment.join('+')} ${s.sessionTag} нед ${s.week}`).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('Волна 15: мелкие баги движков (P2)', () => {
  it('resolveTaperPlan: weekFromEnd > 2 — нейтральная неделя, W-1/W-2 не тронуты', () => {
    for (const mode of ['strongman', 'weightlifting']) {
      for (const wfe of [3, 4, 5]) {
        const p = resolveTaperPlan(mode, wfe);
        expect(p.weekFromEnd, `${mode}/${wfe}`).toBe(wfe);
        expect(p.volumeMult).toBe(1);
        expect(p.intensityPctMult).toBe(1);
        expect(p.assistance).toBe('normal');
        expect(p.heavyEvents).toEqual([]);
      }
    }
    expect(resolveTaperPlan('strongman', 1)).toBe(WINWOOD_TAPER[1]);
    expect(resolveTaperPlan('strongman', 2)).toBe(WINWOOD_TAPER[2]);
    expect(resolveTaperPlan('weightlifting', 1)).toBe(WL_TAPER[1]);
    expect(resolveTaperPlan('weightlifting', 2)).toBe(WL_TAPER[2]);
    expect(resolveTaperPlan('strongman', 1, 'toro4').volumeMult).toBe(TORO_TAPER.volumeMult);
    expect(resolveTaperPlan('strongman', 4, 'toro4').volumeMult).toBe(1);
  });

  it('individualMVT фильтрует undefined/NaN точки до Math.max (нет «макс NaN%»)', () => {
    const baseProfile: any = {
      lift: 'snatch',
      slope: -3,
      intercept: 3.3,
      r2: 0.99,
      count: 4,
      createdAt: '2026-12-19',
      valid: true,
    };
    const withBad = {
      ...baseProfile,
      points: [
        { pct: 0.5, velocity: 2.7 },
        { pct: undefined, velocity: 1.9 },
        { pct: Number.NaN, velocity: 1.7 },
        { pct: 0.9, velocity: undefined },
      ],
    };
    const m = individualMVT(withBad)!;
    expect(m.maxMeasuredPct).toBe(0.5);
    expect(m.hasHeavyPoint).toBe(false);
    expect(m.reason).not.toContain('NaN');

    const heavy = individualMVT({
      ...withBad,
      points: [...withBad.points, { pct: 0.9, velocity: 1.55 }],
    })!;
    expect(heavy.maxMeasuredPct).toBe(0.9);
    expect(heavy.hasHeavyPoint).toBe(true);
    expect(heavy.reason).not.toContain('NaN');

    const none = individualMVT({ ...baseProfile, points: [{ pct: Number.NaN, velocity: 1 }] })!;
    expect(none.maxMeasuredPct).toBeNull();
    expect(none.reason).not.toContain('NaN');
  });

  it('POSE_STATUS_NOTE честный: офлайн-углы, CDN для модели, не диагноз/не измерение', () => {
    expect(POSE_STATUS_NOTE).toMatch(/Эксперимент/);
    expect(POSE_STATUS_NOTE).toMatch(/ориентир/);
    expect(POSE_STATUS_NOTE).toMatch(/не диагноз/);
    expect(POSE_STATUS_NOTE).toMatch(/офлайн/);
    expect(POSE_STATUS_NOTE).toMatch(/сети\/CDN/);
    expect(POSE_STATUS_NOTE).toMatch(/не измерение/);
    expect(POSE_STATUS_NOTE).not.toMatch(/без сети/);
    expect(POSE_STATUS_NOTE).not.toMatch(/on-device/);
    const src = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-pose.engine.ts'),
      'utf8',
    );
    expect(src).toMatch(/@deprecated[\s\S]{0,200}ensureTasksVision/);
    expect(src).toMatch(/@deprecated[\s\S]{0,200}ensurePoseModel/);
  });

  it('wlAttemptRationale работает (неиспользуемая pct удалена)', () => {
    const meet = buildWLMeetPlan(100, 120, 'balanced');
    expect(meet).toBeTruthy();
    const lines = wlAttemptRationale(meet);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toContain('Стратегия');
    expect(wlAttemptRationale(null)[0]).toContain('Нет данных');
  });
});

describe('Волна 15: canonicalPlanLogs (planId/boolean/битая неделя)', () => {
  const mk = (id: string, over: Record<string, unknown> = {}) =>
    ({
      id,
      planId: 'plan-wave15',
      date: '2026-12-19',
      week: 1,
      day: 1,
      exerciseId: 'snatch',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      actualWeightKg: 80,
      actualReps: 3,
      made: true,
      ts: 100,
      ...over,
    }) as any;

  it('непустой planId: String(item.planId ?? "") === String(plan.id) (числовой/строковый)', () => {
    const logs = [
      mk('num', { planId: 123 }),
      mk('str', { planId: '123' }),
      mk('other', { planId: 'p1' }),
      mk('none', { planId: undefined }),
    ];
    // 123 и '123' — один и тот же слот после строкового сравнения; равенство ts → побеждает поздняя позиция.
    const forNum = canonicalPlanLogs({ id: 123 } as any, logs);
    expect(forNum.map((x) => x.id)).toEqual(['str']);
    const forStr = canonicalPlanLogs({ id: '123' } as any, logs);
    expect(forStr.map((x) => x.id)).toEqual(['str']);
    // без planId запись не матчится к непустому id
    expect(canonicalPlanLogs({ id: '123' } as any, [logs[3]])).toEqual([]);
  });

  it('пустой/отсутствующий id плана: строгая семантика item.planId === plan?.id', () => {
    const a = mk('undef', { planId: undefined });
    const b = mk('empty', { planId: '' });
    const c = mk('null', { planId: null });
    const d = mk('p1', { planId: 'p1' });
    const all = [a, b, c, d];
    expect(canonicalPlanLogs({ id: '' } as any, all)).toEqual([b]);
    expect(canonicalPlanLogs({} as any, all)).toEqual([a]);
    // plan == null/undefined — как sessionLogAnalytics(null): фильтра по плану нет (дедуп по слоту:
    // a/b/c делят planId '' → побеждает поздняя c; d с planId 'p1' отдельно).
    expect(canonicalPlanLogs(null, all).map((x) => x.id)).toEqual(['null', 'p1']);
    expect(canonicalPlanLogs(undefined, all).map((x) => x.id)).toEqual(['null', 'p1']);
    // логи разных планов не смешиваются
    expect(canonicalPlanLogs({ id: '' } as any, [mk('x', { planId: 'p1' }), mk('y', { planId: 'p2' })])).toEqual([]);
  });

  it('boolean не считается числовой нагрузкой (true ≠ 1)', () => {
    const plan = { id: 'plan-wave15' } as any;
    const boolLoad = mk('bool-load', { actualWeightKg: true, ts: 999 });
    const valid = mk('valid', { actualWeightKg: 80, actualReps: 3, ts: 10 });
    const res = canonicalPlanLogs(plan, [boolLoad, valid]);
    expect(res.map((x) => x.id)).toEqual(['valid']); // валидная нагрузка важнее boolean с большим ts

    const progress = buildWeekProgress(
      { id: 'plan-wave15', weeksData: [{ week: 1, phase: 'a', sessions: [] }] } as any,
      [mk('bool-only', { actualWeightKg: true, actualReps: 5, ts: 1 })],
    );
    expect(progress[0].doneSets).toBe(1);
    expect(progress[0].tonnageDoneKg).toBe(0);
  });

  it('невалидная неделя не склеивает разные записи в один ...|NaN|... ключ', () => {
    const plan = { id: 'plan-wave15' } as any;
    const logs = [
      mk('u1', { week: undefined, actualWeightKg: 70, ts: 1 }),
      mk('u2', { week: undefined, actualWeightKg: 80, ts: 2 }),
      mk('n1', { week: Number.NaN, actualWeightKg: 90, ts: 3 }),
      mk('s1', { week: 'abc', actualWeightKg: 100, ts: 4 }),
    ];
    const res = canonicalPlanLogs(plan, logs);
    expect(res.map((x) => x.id)).toEqual(['u1', 'u2', 'n1', 's1']);
    // детерминизм
    expect(canonicalPlanLogs(plan, logs).map((x) => x.id)).toEqual(['u1', 'u2', 'n1', 's1']);
  });
});
