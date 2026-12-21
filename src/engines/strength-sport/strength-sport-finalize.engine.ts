/**
 * strength-sport-finalize.engine.ts — финальные проверки/баланс.
 * Аналог bb-finalize: капы, баланс, недели делода, outside-конфликты.
 */
import type { StrengthSportPlan } from './strength-sport.types';
import { ruCount, RU_SESSIONS, RU_SETS } from '../ru-plural';
import { getWL, getStrong } from './strength-sport-volume';
import { sessionLimitsFor, validateSync } from './strength-sport-limits';
import { calcDOTS, calcWilks } from '../pl-points.engine';
import { outsideVolumeMultiplier } from '../outside-load.engine';
import { validateContestPassports } from './strength-sport-passport.engine';
import { auditVolumeAndIntensity } from './strength-sport-ta-volume-audit.engine';
import { calcGAMX } from './strength-sport-gamx.engine';
import { buildStrongmanMockFromWeek } from './strength-sport-sm-mock.engine';
import { getExerciseMeta, hasSpecialtyEquipment, usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';
import { recomputeAllWeekTotals, recomputeWeekTotals } from './strength-sport-aggregates';
import { formatPlanSourceText } from './strength-sport-plan-source.engine';
import { evaluateExerciseSafetyForProfile, type StrengthSportGateProfile } from './strength-sport-program-gates.engine';

// Sinclair: текущий цикл 01.01.2025-31.12.2028 (M. Poretti, Rev 1.0, 03.03.2025) —
// это те же константы, что в strength-sport-ta-progress.engine.ts (один канон).
// 2021-2024 и 2017 оставлены только для сравнения/истории. С 22.04.2026 IWF
// официально ведёт GAMX + Robi; Sinclair — привычная метрика сравнения, не «текущий
// официальный» показатель.
export const SINCLAIR_2528 = {
  male: { A: 0.700767819, b: 201.159 },
  female: { A: 0.674107991, b: 163.918 },
};
export const SINCLAIR_2024 = {
  male: { A: 0.722762521, b: 193.609 },
  female: { A: 0.787004341, b: 153.757 },
};
export const SINCLAIR_2017 = {
  male: { A: 0.75194503, b: 175.508 },
  female: { A: 0.783497476, b: 153.655 },
};
export const SINCLAIR = SINCLAIR_2528;
// Robi points (IWF) — A_m 1000, B_m, C_m для сравнения
export const ROBI_COEFF = {
  male: { A: 1000, B: 1.038, C: 0.009 },
  female: { A: 1000, B: 0.829, C: 0.011 },
};
export function calcSinclair(total: number, bw: number, sex: string, use2024 = false): number {
  if (total <= 0 || bw <= 0) return 0;
  const s = (use2024 ? SINCLAIR_2024 : SINCLAIR_2528)[sex === 'female' ? 'female' : 'male'];
  if (bw > s.b) return Math.round(total); // IWF: выше b коэффициент = 1
  const log = Math.log10(bw / s.b);
  const coeff = Math.pow(10, s.A * log * log);
  return Math.round(total * coeff);
}
/**
 * @deprecated НЕ официальная формула IWF Robi: это custom/simplified оценка
 * A * total / (B*BW + C*BW^2) только для сравнения. Официальные Robi points
 * считает IWF по своим таблицам/коэффициентам; не выдавать это число за них
 * и не использовать в отчётах.
 */
export function calcRobi(total: number, bw: number, sex: string): number {
  if (total <= 0 || bw <= 0) return 0;
  // Custom simplified (не IWF Robi): A * total / (B*BW + C*BW^2) — только сравнение
  const c = sex === 'female' ? ROBI_COEFF.female : ROBI_COEFF.male;
  const denom = c.B * bw + c.C * bw * bw;
  return Math.round((c.A * total) / denom);
}
export function getIWFCategory(bw: number, sex: string): string {
  // IWF senior/junior категории с 01.08.2026 (TCRR 2025 §1.2.1-1.2.2; IWF «Bodyweight
  // categories for LA28», 03.11.2025): M 60/65/70/75/85/95/110/+110,
  // W 49/53/57/61/69/77/86/+86. Набор 60/65/71/79/88/94/110 действовал
  // 01.06.2025-31.07.2026 и устарел.
  const catsM = [60, 65, 70, 75, 85, 95, 110];
  const catsF = [49, 53, 57, 61, 69, 77, 86];
  const cats = sex === 'female' ? catsF : catsM;
  for (const c of cats) if (bw <= c) return `${c}`;
  return `+${cats[cats.length - 1]}`;
}

/**
 * Категория с учётом youth 13-17 (IWF TCRR 2025 §1.2.3-1.2.4):
 * M 55/60/65/70/75/85/95/+95; W 45/49/53/57/61/69/77/+77.
 * Взрослые/юниоры — обычная шкала getIWFCategory.
 */
export function getIWFCategoryForAge(bw: number, sex: string, age?: number | null): string {
  const a = Number(age);
  if (Number.isFinite(a) && a >= 13 && a <= 17) {
    const cats = sex === 'female' ? [45, 49, 53, 57, 61, 69, 77] : [55, 60, 65, 70, 75, 85, 95];
    for (const c of cats) if (bw <= c) return `${c}`;
    return `+${cats[cats.length - 1]}`;
  }
  return getIWFCategory(bw, sex);
}
export interface FinalizeOptions {
  outsideLoad?: any;
}

export function finalizeStrengthSportPlan(plan: StrengthSportPlan, opts?: FinalizeOptions): StrengthSportPlan {
  // Волна 16 (P2-2): финализатор продолжает снимок предупреждений сборки
  // (buildWarnings), а не живую validation после refreshStrengthSportDerived.
  // Для старых планов без снимка — fallback на validation.warnings как раньше.
  const baseWarnings = plan.buildWarnings ?? plan.validation?.warnings ?? [];
  const warnings = [...baseWarnings];
  const errors = [...(plan.validation?.errors || [])];
  // Дословный режим (cycleMode=faithful) обещает раскладку источника: не режем
  // её финализатором. Раньше «faithful» всё равно ужимался до 50% среднего на
  // делоде и до cap 5 сетов на упражнение (8x5 приседа в ss-ta-general-8 → 5x5).
  const faithfulCycle = (plan.inputSnapshot as any)?.cycleMode === 'faithful';

  // P0-1 (PED-LAYER §4.3): ПЭД-контекст не расширяет лимиты сессии (onCourse не передаётся).
  const lim = sessionLimitsFor(plan.level, plan.inputSnapshot?.trainingYears);
  // Спецснаряды плана — единая семантика pool/builder (`hasSpecialtyEquipment`:
  // пустой/undefined equipment = доступно всё; 'other'/'specialty'/алиасы = есть).
  // Инъекции саней/покрышки/мешка ниже без них не делаем: иначе в план без
  // оборудования попадали спец-упражнения с захардкоженным весом.
  const hasSpecEquip = hasSpecialtyEquipment(plan.inputSnapshot?.equipment);
  // Гантельный аксессуар (hammer curl 12 кг): доступен при пустом/undefined
  // equipment («ограничений нет»), явном 'dumbbell' (алиасы db/dumbbells) или
  // спецснарядах ('other'/алиасы, как в pool/builder). В строгом barbell-only
  // наборе гантелей нет — инъекцию не делаем и accessory ради неё не режем.
  const eqRaw = plan.inputSnapshot?.equipment;
  const hasDumbbellEquip =
    !Array.isArray(eqRaw) ||
    eqRaw.length === 0 ||
    hasSpecEquip ||
    eqRaw.some((raw) => {
      const token = String(raw ?? '')
        .trim()
        .toLowerCase();
      return token === 'dumbbell' || token === 'db' || token === 'dumbbells';
    });
  // P1/P2 (ревью): prehab/кондиция-инъекции финализатора не должны возвращать
  // исключённые/запрещённые профилем упражнения (excluded/травма/мобильность/инвентарь).
  const finalizeGateProfile: StrengthSportGateProfile = {
    excludedExercises: (plan.inputSnapshot as any)?.excludedExercises,
    injuries: (plan.inputSnapshot as any)?.injuries,
    mobilityRestrictions: (plan.inputSnapshot as any)?.mobilityRestrictions,
    equipment: plan.inputSnapshot?.equipment,
    level: plan.level as any,
    age: (plan.inputSnapshot as any)?.age,
    sex: (plan.inputSnapshot as any)?.sex,
    avoidAxialLoad: (plan.inputSnapshot as any)?.avoidAxialLoad,
  };
  const canInjectFinalize = (id: string) => evaluateExerciseSafetyForProfile(id, finalizeGateProfile).allowed;
  // Для hammer curl доступность гантелей/спецснарядов уже проверена hasDumbbellEquip
  // (пустой/other/dumbbell — да, строгий barbell-only — нет); здесь только safety профиля.
  const finalizeSafetyOnlyProfile: StrengthSportGateProfile = { ...finalizeGateProfile, equipment: undefined };
  const canInjectFinalizeSafeOnly = (id: string) =>
    evaluateExerciseSafetyForProfile(id, finalizeSafetyOnlyProfile).allowed;
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions) {
      // P0-9: per-exercise cap enforce
      for (const ex of sess.exercises) {
        if (!faithfulCycle && ex.sets > lim.perExerciseCap) {
          warnings.push(
            `Нед ${wk.week} ${sess.sessionTag} ${ex.name}: ${ex.sets} > cap ${lim.perExerciseCap} — срезано.`,
          );
          ex.sets = lim.perExerciseCap;
          ex.workSets = ex.workSets.slice(0, lim.perExerciseCap);
        }
        // Faithful: раскладку источника не трогаем; расхождения только предупреждаем.
        if (!faithfulCycle && ex.workSets.length !== ex.sets) {
          if (ex.workSets.length > ex.sets) {
            // Лишние сеты (deload/кап) — просто отрезаем.
            ex.workSets = ex.workSets.slice(0, ex.sets);
          } else if (ex.workSets.length > 0) {
            // Раньше сюда добивались синтетические сеты (reps 3, RIR 2), и план
            // печатал подходы, которых нет в раскладке. Теперь честно: sets = факт.
            warnings.push(
              `Нед ${wk.week} ${sess.sessionTag} ${ex.name}: sets ${ex.sets} > workSets ${ex.workSets.length} — sets синхронизированы по факту (без синтетики).`,
            );
            ex.sets = ex.workSets.length;
          } else {
            warnings.push(`Нед ${wk.week} ${sess.sessionTag} ${ex.name}: нет ни одного workSet — упражнение снято.`);
            ex.sets = 0;
          }
        }
      }
      // P0-9: enforce maxSets — режем accessory первыми
      let totalSets = sess.exercises.reduce((a, e) => a + e.sets, 0);
      if (!faithfulCycle && totalSets > lim.maxSets) {
        warnings.push(
          `Нед ${wk.week} ${sess.sessionTag}: ${totalSets} сетов > лимита ${lim.maxSets} — срезано по accessory.`,
        );
        // сортируем по приоритету: accessory с конца, но не трогаем последнюю primary если это единственная
        const priFirst = [...sess.exercises].sort((a, b) => (a.role === 'primary' ? -1 : 1));
        // фактически режем с конца accessory
        for (let i = sess.exercises.length - 1; i >= 0 && totalSets > lim.maxSets; i--) {
          const ex = sess.exercises[i];
          if (
            ex.role === 'accessory' ||
            sess.exercises.filter((e) => e.role === 'primary').length > 1 ||
            ex.role !== 'primary'
          ) {
            if (ex.sets > 2) {
              ex.sets -= 1;
              ex.workSets = ex.workSets.slice(0, ex.sets);
              totalSets -= 1;
            }
          }
        }
        // если всё ещё превышает — режем любые с 3+ до 2
        for (let i = sess.exercises.length - 1; i >= 0 && totalSets > lim.maxSets; i--) {
          const ex = sess.exercises[i];
          if (ex.sets > 2) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            totalSets -= 1;
          }
        }
      }
      // P0-9: enforce maxExercises — убираем лишние accessory
      if (!faithfulCycle && sess.exercises.length > lim.maxExercises) {
        warnings.push(
          `Нед ${wk.week} ${sess.sessionTag}: ${sess.exercises.length} упр > лимита ${lim.maxExercises} — убраны лишние accessory.`,
        );
        // сохраняем primary, удаляем последние accessory
        const keep: typeof sess.exercises = [];
        const remove: typeof sess.exercises = [];
        for (const ex of sess.exercises) {
          if (ex.role === 'primary' || keep.length < lim.maxExercises) keep.push(ex);
          else remove.push(ex);
        }
        // если всё ещё много — срезаем с конца keep accessory (совместимость без findLastIndex)
        while (keep.length > lim.maxExercises) {
          let idx = -1;
          for (let i = keep.length - 1; i >= 0; i--)
            if ((keep[i] as any).role === 'accessory') {
              idx = i;
              break;
            }
          if (idx >= 0) keep.splice(idx, 1);
          else keep.pop();
        }
        sess.exercises = keep;
      }
    }
  }
  // После резок первых проходов (cap/maxSets/maxExercises) суммы недель должны
  // быть фактическими — на них опирается проверка делода ниже.
  if (!faithfulCycle) recomputeAllWeekTotals(plan.weeksData);
  const syncErrs = validateSync(plan);
  for (const e of syncErrs) warnings.push(e);
  // passport validation for strongman contest (implement weight/step, height, tacky)
  if (plan.mode === 'strongman' && (plan.inputSnapshot as any)?.contest) {
    try {
      const pr = validateContestPassports((plan.inputSnapshot as any).contest);
      for (const w of pr.warnings) warnings.push(`Паспорт: ${w}`);
      for (const e of pr.errors) errors.push(`Паспорт: ${e}`);
    } catch {}
  }

  // outside highDays конфликт: тяж ноги накануне high вне зала → soft warning (+ P0-8: учитываем squat_day/deadlift_day/strength_day/event_day тяж)
  const out = opts?.outsideLoad || plan.inputSnapshot?.outsideLoad;
  const highDays: number[] = Array.isArray(out?.highIntensityDays) ? out.highIntensityDays : [];
  if (highDays.length) {
    for (const wk of plan.weeksData) {
      for (const sess of wk.sessions) {
        const dayIdx = sess.day - 1; // 0-6
        const tomorrow = (dayIdx + 1) % 7;
        const isLegHeavy =
          sess.sessionTag === 'squat_day' ||
          sess.sessionTag === 'deadlift_day' ||
          sess.sessionTag === 'strength_day' ||
          sess.sessionTag === 'event_day';
        if (isLegHeavy && highDays.includes(tomorrow)) {
          warnings.push(
            `Нед ${wk.week} день ${sess.day} (${sess.sessionTag}) — тяж ноги/ивенты за день до внезальной высокой нагрузки (день ${tomorrow + 1}). Рекомендуем сдвинуть.`,
          );
        }
      }
    }
  }

  // Deload — Helms: объём делода 45-50% среднего — enforce до 50% если перебор.
  // База сравнения — рабочие (не делод и не тейпер) недели: тейпер сам по себе
  // лёгкий, и включение его в среднее занижало базу так, что корректный делод
  // (31 сет при 52 в накоплении) объявлялся «> 60% среднего 48».
  for (const wk of plan.weeksData) {
    if (wk.deload && !faithfulCycle) {
      const baseWeeks = plan.weeksData.filter((w) => !w.deload && !w.taper && (w.totalSets || 0) > 0);
      const avg = baseWeeks.length ? baseWeeks.reduce((s, w) => s + (w.totalSets || 0), 0) / baseWeeks.length : 0;
      if (avg > 0 && (wk.totalSets || 0) > avg * 0.6 + 0.5) {
        warnings.push(
          `Делод нед ${wk.week}: объём ${wk.totalSets} > 60% рабочей недели (${Math.round(avg)}) — делод должен быть легче (Helms 45-50%).`,
        );
      }
      // enforce: если делод >50% среднего — режем accessory до 50%
      const target = Math.round(avg * 0.5);
      if (avg > 0 && (wk.totalSets || 0) > target) {
        let cur = wk.totalSets || 0;
        for (const sess of wk.sessions) {
          for (let i = sess.exercises.length - 1; i >= 0 && cur > target; i--) {
            const ex = sess.exercises[i];
            if (ex.sets > 2) {
              ex.sets -= 1;
              ex.workSets = ex.workSets.slice(0, ex.sets);
              cur -= 1;
            }
          }
        }
        recomputeWeekTotals(wk);
      }
    }
  }

  // Объём per-lift vs landmarks (зальный) — P0-4 расширение
  const CARRY_DIST: Record<string, number> = {
    yoke_walk: 20,
    farmers_walk_heavy: 40,
    frame_carry: 20,
    husafell_carry: 40,
    conan_wheel: 30,
    shield_carry: 20,
    duck_walk: 20,
    truck_pull: 20,
    arm_over_arm: 20,
    zercher_carry: 20,
    sled_push_sprint: 25,
    sled_push: 20,
    tire_flip: 15,
    sandbag_shoulder: 15,
    sandbag_carry: 30,
    sandbag_load: 0,
    sandbag_over_bar: 0,
    keg_toss: 0,
    keg_over_bar: 0,
    car_deadlift_18: 0,
    car_deadlift_side: 0,
  };
  const carryIds = [
    'farmers_walk_heavy',
    'yoke_walk',
    'frame_carry',
    'husafell_carry',
    'conan_wheel',
    'shield_carry',
    'duck_walk',
    'truck_pull',
    'arm_over_arm',
    'zercher_carry',
    'sled_push_sprint',
    'tire_flip',
    'sandbag_shoulder',
    'sandbag_carry',
    'sandbag_over_bar',
    'sled_push',
    'sled_drag',
  ];
  // Камни = loading_race (Winwood: загрузка/через планку/на плечо).
  // P1: `circus_db_medley` здесь был ошибкой — это overhead-ивент (гантели-лестница,
  // жим), он уже считается в liftsOverhead. Двойной счёт завышал «камни» примерно
  // на 16 подъёмов и давал ложный перебор MRV каждую неделю.
  const stoneIds = [
    'atlas_stone_load',
    'atlas_stone_over_bar',
    'natural_stone_shoulder',
    'stone_lift',
    'sandbag_shoulder',
    'sandbag_load',
    'sandbag_over_bar',
    'tire_flip',
    'keg_toss',
    'keg_over_bar',
    'keg_load',
  ];
  const holdIds = ['conan_wheel', 'shield_carry', 'sandbag_carry'];
  const dragIds = ['truck_pull', 'arm_over_arm', 'sled_drag', 'sled_push'];
  const gripIds = [
    'farmers_walk_heavy',
    'yoke_walk',
    'frame_carry',
    'husafell_carry',
    'zercher_carry',
    'sandbag_carry',
    'conan_wheel',
    'shield_carry',
  ];
  // PRO: метрики считаются ПОСЛЕ enforce (раньше warning печатался на значениях
  // ДО резки и врал: «385м > MRV 380» при уже разрезанном плане) — метрика и
  // подпись теперь описывают один и тот же план.
  const measureWeek = (wk: any) => ({
    liftsSnatch: wk.sessions
      .flatMap((s: any) =>
        s.exercises.filter((e: any) =>
          [
            'snatch',
            'hang_snatch',
            'power_snatch',
            'muscle_snatch',
            'deficit_snatch',
            'block_snatch',
            'pause_snatch',
            'high_hang_snatch',
          ].includes(e.id),
        ),
      )
      .reduce((a: number, e: any) => a + e.workSets.reduce((x: number, s: any) => x + s.reps, 0), 0),
    liftsClean: wk.sessions
      .flatMap((s: any) =>
        s.exercises.filter((e: any) =>
          ['clean_and_jerk', 'hang_clean', 'power_clean', 'muscle_clean', 'push_jerk', 'split_jerk'].includes(e.id),
        ),
      )
      .reduce((a: number, e: any) => a + e.workSets.reduce((x: number, s: any) => x + s.reps, 0), 0),
    liftsSquat: wk.sessions
      .flatMap((s: any) =>
        s.exercises.filter((e: any) =>
          ['back_squat', 'front_squat', 'squat', 'hack_squat', 'front_squat_clean_grip', 'overhead_squat_v2'].includes(
            e.id,
          ),
        ),
      )
      .reduce((a: number, e: any) => a + e.sets, 0),
    liftsPull: wk.sessions
      .flatMap((s: any) =>
        s.exercises.filter((e: any) =>
          ['snatch_pull', 'clean_pull', 'rdl', 'deadlift', 'sumo_dl', 'axle_deadlift'].includes(e.id),
        ),
      )
      .reduce((a: number, e: any) => a + e.sets, 0),
    liftsOverhead: wk.sessions
      .flatMap((s: any) =>
        s.exercises.filter((e: any) =>
          [
            'log_press',
            'axle_press',
            'push_press',
            'ohp',
            'circus_db_press',
            'push_jerk',
            'split_jerk',
            'db_press',
            'bench_bar',
          ].includes(e.id),
        ),
      )
      .reduce((a: number, e: any) => a + e.sets, 0),
    carrySets: wk.sessions
      .flatMap((s: any) => s.exercises.filter((e: any) => carryIds.includes(e.id)))
      .reduce((a: number, e: any) => a + e.sets, 0),
    carryMeters: wk.sessions
      .flatMap((s: any) => s.exercises.filter((e: any) => carryIds.includes(e.id)))
      .reduce((a: number, e: any) => {
        const d = (e.workSets[0] as any)?.distanceM ?? CARRY_DIST[e.id] ?? 20;
        return a + e.sets * d;
      }, 0),
    stoneLifts: wk.sessions
      .flatMap((s: any) => s.exercises.filter((e: any) => stoneIds.includes(e.id)))
      .reduce((a: number, e: any) => a + e.workSets.reduce((x: number, s: any) => x + s.reps, 0), 0),
    holdSets: wk.sessions
      .flatMap((s: any) => s.exercises.filter((e: any) => holdIds.includes(e.id)))
      .reduce((a: number, e: any) => a + e.sets, 0),
    dragMeters: wk.sessions
      .flatMap((s: any) => s.exercises.filter((e: any) => dragIds.includes(e.id)))
      .reduce((a: number, e: any) => {
        const d = (e.workSets[0] as any)?.distanceM ?? 20;
        return a + e.sets * d;
      }, 0),
    gripSets: wk.sessions
      .flatMap((s: any) => s.exercises.filter((e: any) => gripIds.includes(e.id)))
      .reduce((a: number, e: any) => a + e.sets, 0),
  });
  for (const wk of plan.weeksData) {
    if (wk.deload) continue;
    const lvl = plan.level;
    const lmS = getWL(lvl, 'snatch');
    const lmC = getWL(lvl, 'cleanJerk');
    const lmSq = plan.mode === 'strongman' ? getStrong(lvl, 'squat') : getWL(lvl, 'squat');
    const lmPull = getWL(lvl, 'pull');
    const lmPress = plan.mode === 'strongman' ? getStrong(lvl, 'overhead') : getWL(lvl, 'press');
    const lmCarry = getStrong(lvl, 'carry');
    const lmStone = getStrong(lvl, 'stone');
    const lmGrip = getStrong(lvl, 'grip');
    const lmHold = getStrong(lvl, 'hold');
    const lmDrag = getStrong(lvl, 'drag');
    // PRO enforce: если перебор > MRV — режем accessory до MRV (как BB normalizeWeekMrv)
    const enforceCategory = (ids: string[], current: number, mrv: number, isLifts: boolean) => {
      if (faithfulCycle) return; // дословный цикл: раскладку источника не режем (только предупреждаем)
      if (current <= mrv) return;
      let over = current - mrv;
      for (const sess of wk.sessions) {
        for (let i = sess.exercises.length - 1; i >= 0 && over > 0; i--) {
          const ex = sess.exercises[i];
          if (!ids.includes(ex.id)) continue;
          if (
            ex.role !== 'accessory' &&
            sess.exercises.filter((e) => ids.includes(e.id) && e.role === 'primary').length <= 1
          )
            continue;
          if (isLifts) {
            // lifts — уменьшаем reps на 1 на сет (снижает lifts на sets)
            for (const ws of ex.workSets) {
              if (ws.reps > 1) {
                ws.reps -= 1;
                over -= 1;
                if (over <= 0) break;
              }
            }
            ex.reps = `${ex.workSets[0]?.reps || 1}-${ex.workSets[0]?.reps || 1}`;
            // P1: если повторы уже на полу 1, но перебор остался — снимаем сеты
            // (иначе «камни 24 > MRV 22» оставалось в плане после enforce).
            while (over > 0 && ex.sets > 2) {
              ex.sets -= 1;
              ex.workSets = ex.workSets.slice(0, ex.sets);
              over -= 1;
              ex.reps = `${ex.workSets[0]?.reps || 1}-${ex.workSets[0]?.reps || 1}`;
            }
          } else {
            if (ex.sets > 2) {
              ex.sets -= 1;
              ex.workSets = ex.workSets.slice(0, ex.sets);
              over -= 1;
            }
            // P1: если резать сеты больше некуда (всё на полу 2), но перебор
            // остался — режем reps этих подходов (для lifts-категорий это
            // единственный доступный рычаг). Иначе MRV превышается молча
            // (наблюдалось: неделя 3 «камни 24 > MRV 22» после enforce).
            while (over > 0 && ex.sets <= 2) {
              let cut = false;
              for (const ws of ex.workSets) {
                if (ws.reps > 1) {
                  ws.reps -= 1;
                  over -= 1;
                  cut = true;
                  if (over <= 0) break;
                }
              }
              if (!cut) break;
              const rs = ex.workSets.map((s) => s.reps);
              ex.reps = `${Math.min(...rs)}-${Math.max(...rs)}`;
            }
          }
        }
      }
      recomputeWeekTotals(wk);
    };
    // P1-честность: любая резка sets/distance/reps обязана обновить подпись `reps`
    // упражнения — иначе подпись мышц (carry «3×20м» при 2 сетах) врёт факту.
    const syncRepLabels = () => {
      for (const sess of wk.sessions)
        for (const ex of sess.exercises) {
          const ws0: any = ex.workSets?.[0];
          if (ws0 && ws0.distanceM) {
            ex.reps = `${ex.sets}×${ws0.distanceM}м`;
          } else if (ex.workSets?.length) {
            // подпись из фактических повторов (первый→последний)
            const rs = ex.workSets.map((s: any) => s.reps).filter((r: any) => Number.isFinite(r));
            if (rs.length && rs.every((r: number) => r > 0)) {
              const lo = Math.min(...rs),
                hi = Math.max(...rs);
              ex.reps = lo === hi ? String(lo) : `${lo}-${hi}`;
            }
          }
        }
    };
    // Метрики до резки — на них решает enforce (сравниваем с MRV).
    let m0 = measureWeek(wk);
    if (lmSq && m0.liftsSquat > lmSq.mrv)
      enforceCategory(
        [
          'back_squat',
          'front_squat',
          'squat',
          'hack_squat',
          'front_squat_clean_grip',
          'overhead_squat_v2',
          'pause_squat',
          'tempo_squat',
        ],
        m0.liftsSquat,
        lmSq.mrv,
        false,
      );
    if (lmPull && m0.liftsPull > lmPull.mrv)
      enforceCategory(
        [
          'snatch_pull',
          'clean_pull',
          'rdl',
          'deadlift',
          'sumo_dl',
          'axle_deadlift',
          'car_deadlift_18',
          'car_deadlift_side',
          'deadlift_max',
          'deficit_pull',
          'pause_pull',
        ],
        m0.liftsPull,
        lmPull.mrv,
        false,
      );
    if (lmPress && m0.liftsOverhead > lmPress.mrv)
      enforceCategory(
        [
          'log_press',
          'axle_press',
          'viking_press',
          'push_press',
          'ohp',
          'circus_db_press',
          'circus_db_medley',
          'push_jerk',
          'split_jerk',
          'db_press',
          'bench_bar',
          'pin_press',
        ],
        m0.liftsOverhead,
        lmPress.mrv,
        false,
      );
    // Камни: раньше был ТОЛЬКО warning без enforce (перебор каждый план не лечился).
    if (lmStone && m0.stoneLifts > lmStone.mrv) enforceCategory(stoneIds, m0.stoneLifts, lmStone.mrv, true);
    if (lmS && m0.liftsSnatch > lmS.mrv)
      enforceCategory(
        [
          'snatch',
          'hang_snatch',
          'power_snatch',
          'muscle_snatch',
          'deficit_snatch',
          'block_snatch',
          'pause_snatch',
          'high_hang_snatch',
        ],
        m0.liftsSnatch,
        lmS.mrv,
        true,
      );
    if (lmC && m0.liftsClean > lmC.mrv)
      enforceCategory(
        [
          'clean_and_jerk',
          'hang_clean',
          'power_clean',
          'muscle_clean',
          'push_jerk',
          'split_jerk',
          'clean_pull',
          'deficit_clean',
          'block_clean',
          'pause_clean',
        ],
        m0.liftsClean,
        lmC.mrv,
        true,
      );
    // Carry: единицы — МЕТРЫ (как warning). Раньше передавались СЕТЫ против mrv/25 —
    // при переборе метров enforce резал не то и не до конца.
    if (!faithfulCycle && lmCarry && m0.carryMeters > lmCarry.mrv) {
      let overM = m0.carryMeters - lmCarry.mrv;
      for (const sess of wk.sessions) {
        for (let i = sess.exercises.length - 1; i >= 0 && overM > 0; i--) {
          const ex = sess.exercises[i];
          if (!carryIds.includes(ex.id)) continue;
          if (
            ex.role !== 'accessory' &&
            sess.exercises.filter((e) => carryIds.includes(e.id) && e.role === 'primary').length <= 1
          )
            continue;
          const d = (ex.workSets[0] as any)?.distanceM ?? CARRY_DIST[ex.id] ?? 20;
          // сначала режем длину подхода, потом сеты — как на реальном делоде
          while (overM > 0 && (ex.workSets[0] as any)?.distanceM && (ex.workSets[0] as any).distanceM > 10) {
            (ex.workSets[0] as any).distanceM = Math.max(10, (ex.workSets[0] as any).distanceM - 10);
            overM -= 10;
          }
          if (ex.sets > 2 && overM > 0) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            overM -= d;
          }
        }
      }
      recomputeWeekTotals(wk);
    }
    if (lmGrip && m0.gripSets > lmGrip.mrv)
      enforceCategory(
        [
          'farmers_walk_heavy',
          'yoke_walk',
          'frame_carry',
          'husafell_carry',
          'zercher_carry',
          'sandbag_carry',
          'conan_wheel',
          'shield_carry',
        ],
        m0.gripSets,
        lmGrip.mrv,
        false,
      );
    if (lmHold && m0.holdSets > lmHold.mrv)
      enforceCategory(['conan_wheel', 'shield_carry'], m0.holdSets, lmHold.mrv, false);
    if (lmDrag && m0.dragMeters > lmDrag.mrv)
      enforceCategory(
        ['truck_pull', 'arm_over_arm', 'sled_drag', 'sled_push'],
        Math.round(m0.dragMeters / 20),
        lmDrag.mrv,
        false,
      );
    // PRO-честность: перебор печатается ПОСЛЕ резки, по фактическому плану.
    // Раньше warning считался на значениях ДО enforce и врал числами.
    const m1 = measureWeek(wk);
    if (lmS && m1.liftsSnatch > lmS.mrv)
      warnings.push(
        `Нед ${wk.week}: рывок ${m1.liftsSnatch} подъёмов > MRV ${lmS.mrv} — перебор (среда не даёт срезать).`,
      );
    if (lmC && m1.liftsClean > lmC.mrv)
      warnings.push(`Нед ${wk.week}: толчок ${m1.liftsClean} подъёмов > MRV ${lmC.mrv}.`);
    // MEV — ориентир рабочей фазы. В тейпере/пике объём сознательно ниже MEV:
    // раньше финальная неделя плана получала «рывок 20 < MEV 25 — недобор объёма».
    const mevPhaseOk = !wk.taper && ['accumulation', 'intensification', 'integration'].includes(String(wk.phase));
    if (lmS && mevPhaseOk && m1.liftsSnatch < lmS.mev && plan.mode !== 'strongman')
      warnings.push(`Нед ${wk.week}: рывок ${m1.liftsSnatch} < MEV ${lmS.mev} — недобор объёма.`);
    if (lmSq && m1.liftsSquat > lmSq.mrv)
      warnings.push(`Нед ${wk.week}: присед ${m1.liftsSquat} сетов > MRV ${lmSq.mrv}.`);
    if (lmPull && m1.liftsPull > lmPull.mrv)
      warnings.push(`Нед ${wk.week}: тяги ${m1.liftsPull} сетов > MRV ${lmPull.mrv}.`);
    if (lmPress && m1.liftsOverhead > lmPress.mrv)
      warnings.push(`Нед ${wk.week}: жим/лог ${m1.liftsOverhead} сетов > MRV ${lmPress.mrv}.`);
    if (lmCarry && m1.carryMeters > lmCarry.mrv)
      warnings.push(`Нед ${wk.week}: переноски ${m1.carryMeters}м > MRV ${lmCarry.mrv}м.`);
    if (lmStone && m1.stoneLifts > lmStone.mrv)
      warnings.push(`Нед ${wk.week}: камни ${m1.stoneLifts} подъёмов > MRV ${lmStone.mrv}.`);
    if (lmGrip && m1.gripSets > lmGrip.mrv)
      warnings.push(`Нед ${wk.week}: хват ${m1.gripSets} сетов > MRV ${lmGrip.mrv} — перебор (фермер+йок+рама).`);
    if (lmHold && m1.holdSets > lmHold.mrv)
      warnings.push(`Нед ${wk.week}: удержания ${m1.holdSets} сетов > MRV ${lmHold.mrv} (Конана/щит).`);
    if (lmDrag && m1.dragMeters > lmDrag.mrv)
      warnings.push(`Нед ${wk.week}: тяга ${m1.dragMeters}м > MRV ${lmDrag.mrv}м (трак/сани).`);
    // Показатели для остальных проверок недели — по фактическому плану (после резки)
    const carryMeters = m1.carryMeters;
    const stoneLifts = m1.stoneLifts;
    const gripSets = m1.gripSets;
    const liftsSnatch = m1.liftsSnatch;
    const liftsClean = m1.liftsClean;
    const liftsOverhead = m1.liftsOverhead;
    const liftsPull = m1.liftsPull;
    const carrySets = m1.carrySets;
    // Weekly axial load score (High axial: yoke, stone, squat, dead) — Winwood
    // QL mandate: yoke/frame heavy → suitcase 1× + side plank if missing (McGill QL)
    const maxYokeAll = Math.max(
      0,
      ...wk.sessions.flatMap((s) =>
        s.exercises
          .filter((e) => ['yoke_walk', 'frame_carry', 'conan_wheel', 'shield_carry'].includes(e.id))
          .flatMap((e) => e.workSets.map((ws) => ws.weight)),
      ),
    );
    const maxStoneAll = Math.max(
      0,
      ...wk.sessions.flatMap((s) =>
        s.exercises
          .filter((e) =>
            [
              'atlas_stone_load',
              'atlas_stone_over_bar',
              'natural_stone_shoulder',
              'sandbag_load',
              'sandbag_over_bar',
              'stone_lift',
            ].includes(e.id),
          )
          .flatMap((e) => e.workSets.map((ws) => ws.weight)),
      ),
    );
    const axialSets = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) =>
          [
            'yoke_walk',
            'frame_carry',
            'conan_wheel',
            'shield_carry',
            'atlas_stone_load',
            'atlas_stone_over_bar',
            'natural_stone_shoulder',
            'sandbag_load',
            'sandbag_over_bar',
            'back_squat',
            'deadlift',
            'car_deadlift_18',
            'car_deadlift_side',
            'truck_pull',
          ].includes(e.id),
        ),
      )
      .reduce((a, e) => a + e.sets, 0);
    // P2: дифференцированная компрессия — yoke 1.5×, stone 1.3×, squat 1.2×, farmers 1.0× (показывает разницу yoke 350×2 vs farmers 140×6)
    let axialLoad = 0;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        const w = ex.workSets[0]?.weight || ex.weight || 0;
        const s = ex.sets;
        let k = 1;
        if (['yoke_walk', 'frame_carry', 'conan_wheel'].includes(ex.id)) k = 1.5;
        else if (['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'stone_lift'].includes(ex.id))
          k = 1.3;
        else if (['back_squat', 'front_squat', 'squat'].includes(ex.id)) k = 1.2;
        else if (['farmers_walk_heavy', 'husafell_carry', 'sandbag_carry'].includes(ex.id)) k = 1.0;
        axialLoad += w * s * k;
      }
    axialLoad = Math.round(axialLoad);
    if (axialSets >= 12 && (carryMeters > 300 || stoneLifts > 18 || axialLoad > 3500)) {
      // Текст зависит от режима: в ТА-плане не может быть «йока» и «камней»,
      // раньше предупреждение печаталось одной строкой для всех режимов.
      const axWarn =
        plan.mode === 'weightlifting'
          ? `Нед ${wk.week}: осевая нагрузка ${axialSets} сетов (присед/тяга) · load ${axialLoad} — высокая компрессия, добавьте кор 2× и +1 отдых.`
          : `Нед ${wk.week}: осевая ${axialSets} сетов + ${carryMeters}м + ${stoneLifts} камней · load ${axialLoad} (yoke 1.5×) — высокая компрессия, добавьте кор 2× и +1 отдых.`;
      if (!warnings.includes(axWarn)) warnings.push(axWarn);
    }
    // Grip prehab auto — резка accessory как combat face_pull, без maxSets блока.
    // Волна 17 (ревью): без спецснарядов не инжектим plate_pinch (вес 5) / вис — хват-сеты
    // приходят только из спец-ивентов; при отсутствии снарядов авто-инъекция не честна.
    if (
      !faithfulCycle &&
      hasSpecEquip &&
      gripSets > 12 &&
      plan.mode === 'strongman' &&
      canInjectFinalize('plate_pinch') &&
      canInjectFinalize('dead_hang')
    ) {
      const hasGripPrehab = wk.sessions.some((s) =>
        s.exercises.some(
          (e) => e.id.includes('wrist') || e.id.includes('hang') || e.id.includes('pinch') || e.id.includes('plank'),
        ),
      );
      if (!hasGripPrehab) {
        warnings.push(`Нед ${wk.week}: хват ${gripSets} сетов — добавлен prehab plate_pinch 2×15 + dead_hang 2×30с.`);
        let target = [...wk.sessions].sort(
          (a, b) => a.exercises.reduce((x, e) => x + e.sets, 0) - b.exercises.reduce((x, e) => x + e.sets, 0),
        )[0];
        if (target) {
          // освобождаем место под 4 сета как combat: режем accessory с конца
          let curSets = wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
          while (curSets + 4 > lim.maxSets) {
            let cut = false;
            for (let si = wk.sessions.length - 1; si >= 0 && curSets + 4 > lim.maxSets; si--) {
              const sess = wk.sessions[si];
              for (let ei = sess.exercises.length - 1; ei >= 0 && curSets + 4 > lim.maxSets; ei--) {
                const ex = sess.exercises[ei];
                if (ex.role === 'accessory' && ex.sets > 2) {
                  ex.sets -= 1;
                  ex.workSets = ex.workSets.slice(0, ex.sets);
                  curSets -= 1;
                  cut = true;
                }
              }
            }
            if (!cut) break;
          }
          while (target.exercises.length + 2 > lim.maxExercises) {
            let idx = -1;
            for (let i = target.exercises.length - 1; i >= 0; i--)
              if ((target.exercises[i] as any).role === 'accessory') {
                idx = i;
                break;
              }
            if (idx >= 0) target.exercises.splice(idx, 1);
            else target.exercises.pop();
          }
          const injectGrip = (id: string, name: string, reps: string, weight: number) =>
            ({
              id,
              name,
              group: 'arms',
              pattern: 'carry',
              role: 'accessory' as const,
              character: 'памп' as const,
              sets: 2,
              reps,
              rir: 2,
              weight,
              workSets: [
                { reps: 15, rir: 2, weight, pct: 60, tempo: '2-0-1-0', restSeconds: 60 },
                { reps: 15, rir: 2, weight, pct: 60, tempo: '2-0-1-0', restSeconds: 60 },
              ],
              tempo: '2-0-1-0',
              restSeconds: 60,
              isCompetitionLift: false,
              comment: 'Prehab хват (auto)',
            }) as any;
          target.exercises.push(injectGrip('plate_pinch', 'Щипковый хват блинов', '15', 5));
          target.exercises.push({
            id: 'dead_hang',
            name: 'Вис на турнике',
            group: 'back',
            pattern: 'carry',
            role: 'accessory',
            character: 'памп',
            sets: 2,
            reps: '30с',
            rir: 2,
            weight: 0,
            workSets: [
              { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 60 } as any,
              { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 60 } as any,
            ],
            tempo: '1-0-1-0',
            restSeconds: 60,
            isCompetitionLift: false,
            comment: 'Prehab хват вис',
          } as any);
          recomputeWeekTotals(wk);
        }
      }
    }
    // Core prehab 45с plank auto при axial 12
    if (
      !faithfulCycle &&
      axialSets >= 12 &&
      (carryMeters > 300 || stoneLifts > 18) &&
      plan.mode === 'strongman' &&
      canInjectFinalize('plank')
    ) {
      const hasCore = wk.sessions.some((s) =>
        s.exercises.some(
          (e) =>
            e.id.includes('plank') || e.id.includes('deadbug') || e.id.includes('ab_') || e.id.includes('side_plank'),
        ),
      );
      if (!hasCore) {
        let targetCore = [...wk.sessions].sort(
          (a, b) => a.exercises.reduce((x, e) => x + e.sets, 0) - b.exercises.reduce((x, e) => x + e.sets, 0),
        )[0];
        if (targetCore) {
          let curSetsC = wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
          while (curSetsC + 2 > lim.maxSets) {
            let cut = false;
            for (let si = wk.sessions.length - 1; si >= 0 && curSetsC + 2 > lim.maxSets; si--) {
              const sess = wk.sessions[si];
              for (let ei = sess.exercises.length - 1; ei >= 0 && curSetsC + 2 > lim.maxSets; ei--) {
                const ex = sess.exercises[ei];
                if ((ex as any).role === 'accessory' && ex.sets > 2) {
                  ex.sets -= 1;
                  ex.workSets = ex.workSets.slice(0, ex.sets);
                  curSetsC -= 1;
                  cut = true;
                }
              }
            }
            if (!cut) break;
          }
          while (targetCore.exercises.length + 1 > lim.maxExercises) {
            let idx = -1;
            for (let i = targetCore.exercises.length - 1; i >= 0; i--)
              if ((targetCore.exercises[i] as any).role === 'accessory') {
                idx = i;
                break;
              }
            if (idx >= 0) targetCore.exercises.splice(idx, 1);
            else targetCore.exercises.pop();
          }
          targetCore.exercises.push({
            id: 'plank',
            name: 'Планка',
            group: 'core',
            pattern: 'carry',
            role: 'accessory',
            character: 'памп',
            sets: 2,
            reps: '45с',
            rir: 2,
            weight: 0,
            workSets: [
              { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 45 } as any,
              { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 45 } as any,
            ],
            tempo: '1-0-1-0',
            restSeconds: 45,
            isCompetitionLift: false,
            comment: 'Prehab кор (axial) 45с',
          } as any);
          recomputeWeekTotals(wk);
        }
      }
    }
    // P2: Joint JSI — тяжёлые йок/лог >2.2×BW риск поясницы/плеча + бицепс риск на камне/покрышке
    const bwAny = (plan.inputSnapshot as any)?.bodyweight as number | undefined;
    if (typeof bwAny === 'number' && bwAny > 0) {
      const maxYoke = Math.max(
        0,
        ...wk.sessions.flatMap((s) =>
          s.exercises
            .filter((e) => ['yoke_walk', 'frame_carry', 'conan_wheel'].includes(e.id))
            .flatMap((e) => e.workSets.map((ws) => ws.weight)),
        ),
      );
      const maxLog = Math.max(
        0,
        ...wk.sessions.flatMap((s) =>
          s.exercises
            .filter((e) => ['log_press', 'viking_press', 'circus_db_press', 'circus_db_medley'].includes(e.id))
            .flatMap((e) => e.workSets.map((ws) => ws.weight)),
        ),
      );
      const maxStone = Math.max(
        0,
        ...wk.sessions.flatMap((s) =>
          s.exercises
            .filter((e) =>
              ['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'stone_lift'].includes(e.id),
            )
            .flatMap((e) => e.workSets.map((ws) => ws.weight)),
        ),
      );
      if (maxYoke > bwAny * 2.5)
        warnings.push(
          `Нед ${wk.week}: йок ${maxYoke}кг >2.5×BW — высокий стресс поясницы/колен, добавьте кор и +отдых.`,
        );
      if (maxLog > bwAny * 0.9)
        warnings.push(
          `Нед ${wk.week}: лог ${maxLog}кг ~${Math.round((maxLog / bwAny) * 100)}% BW — контроль плеча, добавьте стабилизацию.`,
        );
      if (maxStone > bwAny * 1.2)
        warnings.push(`Нед ${wk.week}: камень ${maxStone}кг >1.2×BW — поясница, используйте пояс и технику.`);
      // Biceps distal tear risk: mixed grip deadlift, stone lap, tire flip (Winwood 11% biceps) auto-inject hammer
      const hasBicepsRisk = wk.sessions.some((s) =>
        s.exercises.some((e) =>
          ['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'tire_flip'].includes(e.id),
        ),
      );
      // P2: mixed grip deadlift → hook/straps (Heazlewood 2025) — если есть тяга + камень/покрышка
      const hasDeadlift = wk.sessions.some((s) =>
        s.exercises.some((e) =>
          ['deadlift', 'sumo_dl', 'axle_deadlift', 'car_deadlift_18', 'car_deadlift_side', 'deadlift_max'].includes(
            e.id,
          ),
        ),
      );
      if (hasDeadlift && hasBicepsRisk) {
        // Честность: раньше строка «mixed grip тяга» печаталась всем, включая
        // тех, кто выбрал overhand/лямки или не выбирал хват вообще.
        const gripChoice = plan.inputSnapshot?.deadliftGrip;
        if (gripChoice === 'mixed') {
          warnings.push(
            `Нед ${wk.week}: mixed grip тяга — используйте hook grip / лямки (Heazlewood 2025 distal biceps, supination → разрыв).`,
          );
        } else if (!gripChoice) {
          warnings.push(
            `Нед ${wk.week}: если тянете разнохватом — hook grip / лямки (Heazlewood 2025: супинация + тяга → риск дистального бицепса).`,
          );
        }
      }
      if (!faithfulCycle && hasBicepsRisk) {
        // P1-честность: строка теперь только если prehab РЕАЛЬНО добавлен
        // (раньше «добавлен hammer curl» печаталась всегда, даже когда hammer
        // уже был в плане и инъекции не происходило).
        const hasHammer = wk.sessions.some((s) =>
          s.exercises.some((e) => e.id.includes('hammer') || e.id.includes('bicep') || e.id.includes('curl')),
        );
        if (!hasHammer) {
          if (!hasDumbbellEquip) {
            // В строгом barbell-only наборе гантелей нет: захардкоженный hammer
            // 12 кг не инжектим и accessory под него не режем — только честная строка.
            warnings.push(
              `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — prehab hammer curl пропущен: нет гантелей; добавьте альтернативу вручную.`,
            );
          } else if (!canInjectFinalizeSafeOnly('hammer_curl')) {
            warnings.push(
              `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — prehab hammer curl пропущен: упражнение исключено/ограничено профилем.`,
            );
          } else {
            let targetBi = [...wk.sessions].sort(
              (a, b) => a.exercises.reduce((x, e) => x + e.sets, 0) - b.exercises.reduce((x, e) => x + e.sets, 0),
            )[0];
            let injected = false;
            if (targetBi) {
              let curBi = wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
              while (curBi + 2 > lim.maxSets) {
                let cut = false;
                for (let si = wk.sessions.length - 1; si >= 0 && curBi + 2 > lim.maxSets; si--) {
                  const sess = wk.sessions[si];
                  for (let ei = sess.exercises.length - 1; ei >= 0 && curBi + 2 > lim.maxSets; ei--) {
                    const ex = sess.exercises[ei];
                    if ((ex as any).role === 'accessory' && ex.sets > 2) {
                      ex.sets -= 1;
                      ex.workSets = ex.workSets.slice(0, ex.sets);
                      curBi -= 1;
                      cut = true;
                    }
                  }
                }
                if (!cut) break;
              }
              while (targetBi.exercises.length + 1 > lim.maxExercises) {
                let idx = -1;
                for (let i = targetBi.exercises.length - 1; i >= 0; i--)
                  if ((targetBi.exercises[i] as any).role === 'accessory') {
                    idx = i;
                    break;
                  }
                if (idx >= 0) targetBi.exercises.splice(idx, 1);
                else targetBi.exercises.pop();
              }
              if (targetBi.exercises.length + 1 <= lim.maxExercises) {
                targetBi.exercises.push({
                  id: 'hammer_curl',
                  name: getExerciseMeta('hammer_curl')?.name || 'Молотки (нейтральный хват)',
                  group: 'arms',
                  pattern: 'carry',
                  role: 'accessory',
                  character: 'памп',
                  sets: 2,
                  reps: '12',
                  rir: 2,
                  weight: 12,
                  workSets: [
                    { reps: 12, rir: 2, weight: 12, pct: 60, tempo: '2-0-1-0', restSeconds: 60 } as any,
                    { reps: 12, rir: 2, weight: 12, pct: 60, tempo: '2-0-1-0', restSeconds: 60 } as any,
                  ],
                  tempo: '2-0-1-0',
                  restSeconds: 60,
                  isCompetitionLift: false,
                  comment: 'Biceps prehab hammer 2×12',
                } as any);
                recomputeWeekTotals(wk);
                injected = true;
              }
            }
            warnings.push(
              injected
                ? `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — добавлен hammer curl 2×12, без супинации, lap 2с.`
                : `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — hammer curl не влез в лимиты сессии; добавьте вручную 2×12 без супинации.`,
            );
          }
        }
      }
    }
    // QL mandate pro: если йок/фермер heavy — suitcase carry + side plank auto-inject.
    // Без спецснарядов ветку пропускаем: инъекция — это sandbag_carry с весом 32,
    // которого в зале без спецоборудования нет.
    if (
      !faithfulCycle &&
      hasSpecEquip &&
      plan.mode === 'strongman' &&
      (carryMeters > 200 || axialSets >= 10) &&
      canInjectFinalize('sandbag_carry')
    ) {
      const hasQl = wk.sessions.some((s) =>
        s.exercises.some(
          (e) =>
            e.id.includes('suitcase') ||
            e.id.includes('side_plank') ||
            e.id.includes('plank_side') ||
            e.id.includes('sandbag_carry'),
        ),
      );
      if (!hasQl) {
        // auto-inject suitcase carry как accessory (если бюджет позволяет).
        // P1-честность: раньше подпись обещала «suitcase + side plank», а
        // в план уезжал только suitcase — side plank не добавлялся никогда.
        // Теперь подпись = факту (что реально вставилось), а side plank —
        // рекомендация без фантома.
        let targetQl = [...wk.sessions].sort(
          (a, b) => a.exercises.reduce((x, e) => x + e.sets, 0) - b.exercises.reduce((x, e) => x + e.sets, 0),
        )[0];
        let injected = false;
        if (targetQl) {
          let curQl = wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
          while (curQl + 2 > lim.maxSets) {
            let cut = false;
            for (let si = wk.sessions.length - 1; si >= 0 && curQl + 2 > lim.maxSets; si--) {
              const sess = wk.sessions[si];
              for (let ei = sess.exercises.length - 1; ei >= 0 && curQl + 2 > lim.maxSets; ei--) {
                const ex = sess.exercises[ei];
                if ((ex as any).role === 'accessory' && ex.sets > 2) {
                  ex.sets -= 1;
                  ex.workSets = ex.workSets.slice(0, ex.sets);
                  curQl -= 1;
                  cut = true;
                }
              }
            }
            if (!cut) break;
          }
          while (targetQl.exercises.length + 1 > lim.maxExercises) {
            let idx = -1;
            for (let i = targetQl.exercises.length - 1; i >= 0; i--)
              if ((targetQl.exercises[i] as any).role === 'accessory') {
                idx = i;
                break;
              }
            if (idx >= 0) targetQl.exercises.splice(idx, 1);
            else targetQl.exercises.pop();
          }
          if (targetQl.exercises.length + 1 <= lim.maxExercises) {
            targetQl.exercises.push({
              id: 'sandbag_carry',
              name: getExerciseMeta('sandbag_carry')?.name || 'Перенос мешка',
              group: 'back',
              pattern: 'carry',
              role: 'accessory',
              character: 'памп',
              sets: 2,
              reps: '2×20м',
              rir: 2,
              weight: 32,
              workSets: [
                { reps: 1, rir: 2, weight: 32, pct: 60, tempo: '1-0-1-0', restSeconds: 60, distanceM: 20 } as any,
                { reps: 1, rir: 2, weight: 32, pct: 60, tempo: '1-0-1-0', restSeconds: 60, distanceM: 20 } as any,
              ],
              tempo: '1-0-1-0',
              restSeconds: 60,
              isCompetitionLift: false,
              comment: 'QL prehab: перенос мешка одной рукой 2×20м; id sandbag_carry; 32 кг — дефолт инъекции, не % ПМ',
            } as any);
            recomputeWeekTotals(wk);
            injected = true;
          }
        }
        if (wk.week % 2 === 1) {
          warnings.push(
            injected
              ? `Нед ${wk.week}: QL — вставлен перенос мешка (id sandbag_carry, одной рукой) 2×20м, 32 кг — дефолт инъекции, не % ПМ (McGill yoke QL compensation) + совет: side plank 2×30с.`
              : `Нед ${wk.week}: QL — перенос мешка (id sandbag_carry) не влез в лимиты сессии; совет: side plank 2×30с + перенос мешка 2×20м вручную.`,
          );
        }
      }
    }
    // Conditioning PRO: стронг 1-2/нед вне зала кондиция — рекомендация всегда,
    // реальная инъекция — ТОЛЬКО если билдер не сделал отдельный cond_day
    // (иначе кондиция дублировалась: и cond_day, и элемент внутри сессии).
    if (!faithfulCycle && plan.mode === 'strongman' && !plan.outsideMetrics) {
      const condNote = `Кондиция: ${['alactic 8×10с/50с', 'lactic 5×60с/90с', 'aerobic Zone2 30′'][wk.week % 3]} — по фазе`;
      if (wk.week === 1 && !warnings.some((w) => w.includes('Кондиция'))) warnings.push(condNote);
      const hasCondDay = wk.sessions.some((s) => s.sessionTag === 'cond_day');
      // Инъекция саней/покрышки — только при спецснарядах. Без них честнее не
      // вставлять спец-упражнение с захардкоженным весом 40 кг: кондиция уже
      // дана рекомендацией condNote выше (и отдельным cond_day, если builder его
      // создал с bodyweight-фолбэком box_jump).
      if (hasSpecEquip && wk.week % 2 === 0 && !hasCondDay) {
        const hasCond = wk.sessions.some((s) =>
          s.exercises.some((e) => e.id.includes('sled') || e.id.includes('tire') || e.id.includes('sprint')),
        );
        if (!hasCond && (wk.totalSets || 0) + 2 <= lim.maxSets) {
          const condId = wk.week % 4 === 0 ? 'sled_push_sprint' : wk.week % 4 === 2 ? 'tire_flip' : 'sled_drag';
          const condName = getExerciseMeta(condId)?.name || condId;
          if (!canInjectFinalize(condId)) {
            warnings.push(
              `Нед ${wk.week}: кондиция ${condNote.split(':')[1]?.trim()} — ${condName} пропущен: ограничение профиля`,
            );
          } else {
            const target = [...wk.sessions].sort(
              (a, b) => a.exercises.reduce((x, e) => x + e.sets, 0) - b.exercises.reduce((x, e) => x + e.sets, 0),
            )[0];
            if (target && target.exercises.length + 1 <= lim.maxExercises) {
              target.exercises.push({
                id: condId,
                name: condName,
                group: 'legs',
                pattern: 'carry',
                role: 'accessory' as const,
                character: 'памп' as const,
                sets: 2,
                reps: condId === 'tire_flip' ? '3' : '20м',
                rir: 2,
                weight: condId === 'tire_flip' ? 0 : 40,
                workSets: [
                  {
                    reps: condId === 'tire_flip' ? 3 : 1,
                    rir: 2,
                    weight: condId === 'tire_flip' ? 0 : 40,
                    pct: 60,
                    tempo: '1-0-1-0',
                    restSeconds: 60,
                    distanceM: condId === 'tire_flip' ? 0 : 20,
                  } as any,
                  {
                    reps: condId === 'tire_flip' ? 3 : 1,
                    rir: 2,
                    weight: condId === 'tire_flip' ? 0 : 40,
                    pct: 60,
                    tempo: '1-0-1-0',
                    restSeconds: 60,
                    distanceM: condId === 'tire_flip' ? 0 : 20,
                  } as any,
                ],
                tempo: '1-0-1-0',
                restSeconds: 60,
                isCompetitionLift: false,
                comment: `Кондиция ${condNote.split(':')[1]?.trim().slice(0, 20)} (auto)`,
              } as any);
              recomputeWeekTotals(wk);
              warnings.push(
                `Нед ${wk.week}: кондиция ${condNote.split(':')[1]?.trim()} — добавлен ${condName} 2× (auto)`,
              );
            } else {
              warnings.push(`Нед ${wk.week}: кондиция ${condNote.split(':')[1]?.trim()} — не влез в лимиты сессии`);
            }
          }
        }
      }
    }
    // Contest points preview PRO — также на последней недельной (даже если deload — берём предпоследнюю)
    const contestAny = (plan.inputSnapshot as any)?.contest as
      { events: { id: string; weight?: number; distanceM?: number }[] } | undefined;
    const isLastRelevant =
      wk.week === plan.weeksData.length ||
      wk.week === Math.max(...plan.weeksData.filter((w) => !w.deload).map((w) => w.week), 0);
    if (contestAny?.events?.length && isLastRelevant) {
      const wm: any = plan.workMax || {};
      const getPm = (id: string) => {
        if (id === 'yoke_walk') return wm.yokeWalk || wm.deadlift || 180;
        if (['farmers_walk_heavy', 'frame_carry', 'husafell_carry', 'conan_wheel', 'shield_carry'].includes(id))
          return wm.farmersWalk || wm.deadlift || 140;
        if (
          [
            'atlas_stone_load',
            'atlas_stone_over_bar',
            'natural_stone_shoulder',
            'sandbag_load',
            'sandbag_over_bar',
          ].includes(id)
        )
          return wm.atlasStone || 100;
        if (['log_press', 'axle_press', 'viking_press', 'circus_db_press'].includes(id))
          return wm.logPress || wm.overheadPress || 60;
        if (['car_deadlift_18', 'car_deadlift_side', 'deadlift_max', 'axle_deadlift'].includes(id))
          return wm.deadlift || 140;
        // Покрышка/сани — свой снаряд, а не generic 100 кг: прогноз очков
        // иначе считался от выдуманной базы. Фолбэки — как в basePmFor:
        // покрышка 100 (присед), сани 120 (становая).
        if (id === 'tire_flip') return wm.tire || wm.backSquat || 100;
        if (id.startsWith('sled')) return wm.sled || wm.deadlift || 120;
        return 100;
      };
      const rows = contestAny.events.map((e: any) => {
        const pm = getPm(e.id);
        const target = e.weight || pm;
        const ratio = target ? pm / target : 1;
        let place = 5;
        if (ratio >= 1.0) place = 1;
        else if (ratio >= 0.95) place = 2;
        else if (ratio >= 0.9) place = 3;
        else if (ratio >= 0.85) place = 4;
        const pts = Math.max(1, 10 - place + 1);
        return { id: e.id, target, pm, ratio: Math.round(ratio * 100), place, pts };
      });
      const totalPts = rows.reduce((a: any, r: any) => a + r.pts, 0);
      if (!warnings.some((w) => w.includes('Прогноз очков')))
        warnings.push(
          `Прогноз очков контеста (10 атлетов): ${rows.map((r: any) => `${r.id} ${r.pts}pts place${r.place} ${r.ratio}%`).join(' · ')} → total ${totalPts}pts`,
        );
    }
    // P1 VBT — потеря скорости >20% (если передана)
    const vLoss = (plan.inputSnapshot as any)?.velocityLossPct as number | undefined;
    if (typeof vLoss === 'number' && vLoss > 20) {
      warnings.push(`Нед ${wk.week}: VBT потеря ${vLoss}% >20% — снизьте объём 10%, +1 RIR (усталость ЦНС).`);
    }
    // Full volume комбо: outside high + ACWR dangerous + VBT 30%
    const outM2 = out ? outsideVolumeMultiplier(out as any) : 1;
    const acwr2 = (plan.inputSnapshot as any)?.acwr as any;
    if (outM2 < 0.75 && acwr2?.zone === 'dangerous' && typeof vLoss === 'number' && vLoss >= 30) {
      warnings.push(
        `Нед ${wk.week}: комбо outside×${outM2.toFixed(2)} + ACWR dangerous + VBT ${vLoss}% — полный объём ×${(outM2 * 0.6 * 0.9).toFixed(2)}, RIR+3.`,
      );
    }
    // P2 cardio для ТА — 1× zone2 30 мин для восстановления
    if (
      plan.mode === 'weightlifting' &&
      !plan.outsideMetrics &&
      wk.week === 1 &&
      !(plan.inputSnapshot as any)?.cardioSuggested
    ) {
      // soft рекомендация — не каждый план, только первая неделя
      if (liftsSnatch + liftsClean > 60)
        warnings.push(
          `Рекомендация: 1×/нед zone2 25-30 мин для активного восстановления (не мешает ТА, улучшает лактат).`,
        );
    }
    // баланс push/pull — только для wl/hybrid; для strongman отдельно overhead vs carry?
    const push = liftsOverhead;
    const pull =
      liftsPull +
      wk.sessions
        .flatMap((s) => s.exercises.filter((e) => ['row_bar', 'row_db', 'pullup'].includes(e.id)))
        .reduce((a, e) => a + e.sets, 0);
    // Баланс push/pull — зальный ориентир гибрида (жимы vs тяги). В ТА/стронге
    // классика и ивенты не делятся на push/pull: предупреждение было шумом каждую неделю.
    if (push > 0 && pull > 0 && plan.mode === 'hybrid') {
      const ratio = push / Math.max(1, pull);
      if (ratio > 1.8 || ratio < 0.55)
        warnings.push(
          `Нед ${wk.week}: дисбаланс push ${push} / pull ${pull} = ${ratio.toFixed(2)} — выровняйте тяги/жимы.`,
        );
    }
    if (plan.mode === 'strongman' && carryMeters > 0 && stoneLifts > 0) {
      // стронг: carry vs stone баланс soft check
      if (carrySets > stoneLifts * 2)
        warnings.push(
          `Нед ${wk.week}: перекос в переноски ${carrySets} сетов vs камни ${stoneLifts} — добавьте камни.`,
        );
    }
    // P1: подписи `reps` синхронизированы с фактом ПОСЛЕ всех резок/инъекций недели
    // (carry «3×20м» при 2 сетах после MRV-enforce = вранье подписи).
    // Faithful — не трогаем подписи источника.
    if (!faithfulCycle) syncRepLabels();
  }

  // Недельные суммы обязаны совпадать с фактическими workSets после всех
  // резок/инъекций финализатора (раньше totalTonnage оставался от исходной
  // раскладки). Faithful не мутирует план — пересчёт не нужен.
  // TP-A-02/P1: excludedExercises никогда не остаётся в плане после инъекций.
  const excludedFinalLower = new Set(
    (plan.inputSnapshot?.excludedExercises || [])
      .map((s) =>
        String(s ?? '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean),
  );
  let removedExcluded = 0;
  if (excludedFinalLower.size) {
    for (const wk of plan.weeksData) {
      for (const sess of wk.sessions) {
        const before = sess.exercises.length;
        sess.exercises = sess.exercises.filter((e) => !excludedFinalLower.has(String(e.id).trim().toLowerCase()));
        removedExcluded += before - sess.exercises.length;
      }
    }
  }
  if (removedExcluded > 0) {
    warnings.push(`Исключённые упражнения удалены после финализации: ${removedExcluded} (excludedExercises).`);
  }
  if (!faithfulCycle || removedExcluded > 0) recomputeAllWeekTotals(plan.weeksData);

  // Аудит объёма — ПОСЛЕ всех резок финализатора, иначе карточка показывает
  // объём, которого в плане уже нет.
  try {
    plan.volumeAudit = auditVolumeAndIntensity(plan);
  } catch {
    /* аудит необязателен */
  }
  // Стронг-mock: карточка обязана описывать ФИНАЛЬНУЮ mock-неделю, а не
  // pre-finalize раскладку (adapt-резки/DUP меняют сеты). Проекция без week
  // (fallback по ПМ) не пересобирается — у неё нет недели-источника.
  if (plan.strongmanMock?.week) {
    const wk = plan.weeksData.find((w) => w.week === plan.strongmanMock!.week);
    const refreshed = buildStrongmanMockFromWeek(wk, plan.workMax, plan.strongmanMock.strategy);
    plan.strongmanMock = refreshed;
  }
  const finalWarnings = [...new Set(warnings)];
  plan.validation = { ok: errors.length === 0, warnings: finalWarnings, errors };
  // Волна 16 (P2-2): buildWarnings обновляется вместе с validation (мерж без дублей).
  // Волна 21 (B-8): финализатор обновил снимок — флаг «устарел после ручных правок» сбрасываем.
  plan.buildWarnings = finalWarnings.length ? finalWarnings : undefined;
  plan.buildWarningsStale = undefined;
  plan.rationale = [...plan.rationale, ...warnings.map((w) => `⚠ ${w}`)];
  // Placeholder-ПМ — после всех правок финализатора (удалённые/добавленные сеты
  // меняют фактический набор упражнений), на возвращаемом плане.
  const placeholderKeys = usedPlaceholderKeysForPlan(plan.weeksData, plan.workMax);
  plan.usedPlaceholderWorkMax = placeholderKeys.length ? placeholderKeys : undefined;
  return plan;
}

export function buildStrengthSportReport(plan: StrengthSportPlan): string {
  const lines: string[] = [];
  const sexRu = (s?: string) => (s === 'female' ? 'жен' : s === 'male' ? 'муж' : s || '');
  lines.push(`Силовой экстрим/ТА: ${plan.mode} · ${plan.goal} · ${plan.level} · ${plan.weeks} нед · ${plan.patternId}`);
  // Волна 2A (TP-C-10): происхождение плана; legacy без source → «Происхождение не записано (старый план)».
  lines.push(formatPlanSourceText(plan.source));
  if (plan.inputSnapshot?.focus)
    lines.push(
      `Фокус: ${plan.inputSnapshot.focus} · Методика: ${plan.inputSnapshot.methodology || 'compound_first'} · DUP: ${plan.inputSnapshot.dupMode || 'off'} · Техника: ${plan.inputSnapshot.intensityTech || 'none'}`,
    );
  // P1/P3: Wilks/DOTS/IPF GL + Sinclair для ТА + IWF категория + Masters
  const bw = (plan.inputSnapshot as any)?.bodyweight as number | undefined;
  const age = (plan.inputSnapshot as any)?.age as number | undefined;
  const sex = (plan.inputSnapshot as any)?.sex as string | undefined;
  if (typeof bw === 'number' && bw > 30) {
    const wm = plan.workMax || {};
    let total = 0;
    if (plan.mode === 'weightlifting') total = (wm.snatch || 0) + (wm.cleanJerk || wm.clean || 0);
    else if (plan.mode === 'strongman')
      total = (wm.deadlift || 0) + (wm.logPress || wm.overheadPress || 0) + (wm.backSquat || 0);
    else total = (wm.snatch || 0) + (wm.cleanJerk || 0) + (wm.backSquat || 0);
    if (total > 0) {
      if (plan.mode === 'weightlifting') {
        const dots = calcDOTS(bw, total);
        const wilks = calcWilks(bw, total);
        const sinclair = calcSinclair(total, bw, sex || 'male');
        const gamx = calcGAMX(total, bw, sex || 'male');
        const cat = getIWFCategoryForAge(bw, sex || 'male', age);
        // Sinclair/GAMX здесь — по ПМ плана, не по заявкам: подпись «ПМ» снимает
        // расхождение с карточкой попыток, где очки считаются от тотала заявок.
        lines.push(
          `Вес: ${bw}кг ${sexRu(sex)} кат. ${cat} · Тотал ~${total}кг · Sinclair ${sinclair} (ПМ) · GAMX ${gamx ?? '—'} · DOTS ${dots} · Wilks ${wilks}`,
        );
      } else {
        // DOTS/Wilks/IPF GL — пауэрлифтерские метрики от SBD-тотала. У стронга/гибрида
        // тут сумма ПМ разных ивентов, а не соревновательный тотал: очки не считаем.
        lines.push(
          `Вес: ${bw}кг ${sexRu(sex)} · Сумма ПМ ~${total}кг (не соревновательный тотал) · DOTS/Wilks/IPF GL — не применимо (метрики пауэрлифтинга)`,
        );
      }
    }
  }
  // Masters: Q-Masters считается IMWA, а не Sinclair; тейпер/частота — ориентиры
  // практики (Huebner 2022, Winwood 2026), а не медицинское предписание.
  if (plan.masters) {
    lines.push(
      `Masters ${plan.masters.ageGroup}: Q-Masters — IMWA (не Sinclair); практика 3-4 сессии/нед; тейпер 5-9 дней, объём −40-45% (Winwood 2026)`,
    );
  }
  if (plan.mockMeet)
    lines.push(
      `Mock-старт: рывок ${plan.mockMeet.snatch.join('/')} · толчок ${plan.mockMeet.cleanJerk.join('/')} · тотал ${plan.mockMeet.total}кг (симуляция 3+3, 1 кг, 20-кг правило)`,
    );
  if (plan.strongmanMock) {
    const ev = plan.strongmanMock.events.map((e) => {
      if (e.kind === 'max' && e.attempts?.length) return `${e.label} ${e.attempts.join('/')}`;
      if (e.kind === 'ladder' && e.ladder?.length) return `${e.label} ${e.ladder.join('→')}`;
      if (e.kind === 'medley' && e.medley)
        return `${e.label} (${e.medley.events.map((x) => `${x.id} ${x.weight}кг`).join(' → ')})`;
      const reps = e.reps && e.reps > 1 ? `×${e.reps}` : '';
      return `${e.label} ${e.weight ?? '—'}${reps}`;
    });
    lines.push(
      `Mock-старт (стронг): ${ev.join(' · ')} · сумма ${plan.strongmanMock.totalLoadKg}кг (${
        plan.strongmanMock.week
          ? `симуляция ивентов по факту mock-недели ${plan.strongmanMock.week}`
          : 'проекция по ПМ: mock-недели с фактическими весами нет'
      }, не IWF)`,
    );
  }
  lines.push(
    `Сеты/нед: ${plan.weeksData.map((w) => `Н${w.week}:${w.totalSets}${w.deload ? ' (делод)' : ''}`).join(' | ')}`,
  );
  lines.push(
    `Тоннаж/нед: ${plan.weeksData.map((w) => `Н${w.week}:${Math.round((w.totalTonnage || 0) / 1000)}т`).join(' | ')}`,
  );
  // heatmap per lift
  for (const wk of plan.weeksData) {
    const sn = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) => ['snatch', 'hang_snatch', 'power_snatch', 'muscle_snatch'].includes(e.id)),
      )
      .reduce((a, e) => a + e.workSets.reduce((x, s) => x + s.reps, 0), 0);
    const sq = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['back_squat', 'front_squat', 'squat', 'hack_squat'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    lines.push(
      `Нед ${wk.week} ${wk.phase}: рывок ${sn} подъёмов, присед ${ruCount(sq, RU_SETS)}, ${ruCount(wk.sessions.length, RU_SESSIONS)}`,
    );
  }
  if (plan.outsideMetrics)
    lines.push(
      `Вне зала: ${plan.outsideMetrics.weeklyLoad} load → ×${plan.outsideMetrics.volumeMultiplier} (${plan.outsideMetrics.interference}) ${plan.outsideMetrics.rationale.join(' | ')}`,
    );
  lines.push(`Rationale: ${plan.rationale.slice(0, 5).join(' | ')}`);
  if (plan.validation?.warnings.length)
    lines.push(
      `Предупреждения (${plan.validation.warnings.length}): ${plan.validation.warnings.slice(0, 5).join(' | ')}`,
    );
  if (plan.validation && !plan.validation.ok) lines.push(`Ошибки: ${plan.validation.errors.join(' | ')}`);
  return lines.join('\n');
}
