/**
 * strength-sport-finalize.engine.ts — финальные проверки/баланс.
 * Аналог bb-finalize: капы, баланс, недели делода, outside-конфликты.
 */

import type { StrengthSportPlan } from './strength-sport.types';
import { sessionLimitsFor, validateSync } from './strength-sport-limits';
import { outsideVolumeMultiplier } from '../outside-load.engine';
import { validateContestPassports } from './strength-sport-passport.engine';
import { auditVolumeAndIntensity } from './strength-sport-ta-volume-audit.engine';
import { buildStrongmanMockFromWeek } from './strength-sport-sm-mock.engine';
import { hasSpecialtyEquipment, usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';
import { recomputeAllWeekTotals, recomputeWeekTotals } from './strength-sport-aggregates';
import { evaluateExerciseSafetyForProfile, type StrengthSportGateProfile } from './strength-sport-program-gates.engine';
import { computeWeeklyAxialLoad, weeklyAxialWarning } from './strength-sport-finalize-week';
import {
  balanceWarnings,
  cardioRecommendationWarning,
  contestPointsPreviewWarning,
  jointJsiWarnings,
  mixedGripWarnings,
  vbtLossWarning,
  volumeComboWarning,
} from './strength-sport-finalize-advisories';
import {
  applyBicepsPrehab,
  applyConditioningPro,
  applyCorePrehab,
  applyGripPrehab,
  applyQlMandate,
  type FinalizePrehabContext,
} from './strength-sport-finalize-prehab';
import { enforceWeekMrvAndWarnings, syncRepLabels } from './strength-sport-finalize-mrv';

export {
  SINCLAIR_2528,
  SINCLAIR_2024,
  SINCLAIR_2017,
  SINCLAIR,
  ROBI_COEFF,
  calcSinclair,
  calcRobi,
  getIWFCategory,
  getIWFCategoryForAge,
} from './strength-sport-classification.engine';
export { buildStrengthSportReport } from './strength-sport-report.engine';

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

  // Объём per-lift vs landmarks (зальный) — P0-4 расширение (MRV enforce вынесен в mrv-модуль)
  for (const wk of plan.weeksData) {
    if (wk.deload) continue;
    const mrvRes = enforceWeekMrvAndWarnings(wk, {
      mode: plan.mode,
      level: plan.level,
      faithfulCycle,
    });
    warnings.push(...mrvRes.warnings);
    const m1 = mrvRes.metrics;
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
    const { axialSets, axialLoad } = computeWeeklyAxialLoad(wk);
    const axWarn = weeklyAxialWarning({
      mode: plan.mode,
      week: wk.week,
      axialSets,
      axialLoad,
      carryMeters,
      stoneLifts,
    });
    if (axWarn && !warnings.includes(axWarn)) warnings.push(axWarn);
    const prehabCtx: FinalizePrehabContext = {
      lim,
      faithfulCycle,
      mode: plan.mode,
      hasSpecEquip,
      hasDumbbellEquip,
      bodyweight: (plan.inputSnapshot as any)?.bodyweight as number | undefined,
      canInjectFinalize,
      canInjectFinalizeSafeOnly,
      hasOutsideMetrics: !!plan.outsideMetrics,
      gripSets,
      axialSets,
      carryMeters,
      stoneLifts,
      existingWarnings: warnings,
    };
    // Grip prehab auto — резка accessory как combat face_pull, без maxSets блока.
    warnings.push(...applyGripPrehab(wk, prehabCtx));
    // Core prehab 45с plank auto при axial 12
    warnings.push(...applyCorePrehab(wk, prehabCtx));
    // P2: Joint JSI — тяжёлые йок/лог >2.2×BW риск поясницы/плеча + бицепс риск на камне/покрышке
    const bwAny = prehabCtx.bodyweight;
    warnings.push(...jointJsiWarnings({ wk, bodyweight: bwAny }));
    warnings.push(
      ...mixedGripWarnings({
        wk,
        bodyweight: bwAny,
        deadliftGrip: plan.inputSnapshot?.deadliftGrip,
      }),
    );
    warnings.push(...applyBicepsPrehab(wk, prehabCtx));
    // QL mandate pro: если йок/фермер heavy — suitcase carry + side plank auto-inject.
    warnings.push(...applyQlMandate(wk, prehabCtx));
    // Conditioning PRO: стронг 1-2/нед вне зала кондиция — рекомендация всегда,
    // реальная инъекция — ТОЛЬКО если билдер не сделал отдельный cond_day.
    warnings.push(...applyConditioningPro(wk, prehabCtx));
    // Contest points preview PRO — также на последней недельной (даже если deload — берём предпоследнюю)
    const cpWarn = contestPointsPreviewWarning(plan, wk.week);
    if (cpWarn && !warnings.some((w) => w.includes('Прогноз очков'))) warnings.push(cpWarn);
    // P1 VBT — потеря скорости >20% (если передана)
    const vLoss = (plan.inputSnapshot as any)?.velocityLossPct as number | undefined;
    const vbtWarn = vbtLossWarning({ week: wk.week, velocityLossPct: vLoss });
    if (vbtWarn) warnings.push(vbtWarn);
    // Full volume комбо: outside high + ACWR dangerous + VBT 30%
    const outM2 = out ? outsideVolumeMultiplier(out as any) : 1;
    const acwr2 = (plan.inputSnapshot as any)?.acwr as any;
    const comboWarn = volumeComboWarning({
      week: wk.week,
      outsideMultiplier: outM2,
      acwrZone: acwr2?.zone,
      velocityLossPct: vLoss,
    });
    if (comboWarn) warnings.push(comboWarn);
    // P2 cardio для ТА — 1× zone2 30 мин для восстановления
    const cardioWarn = cardioRecommendationWarning({
      mode: plan.mode,
      week: wk.week,
      hasOutsideMetrics: !!plan.outsideMetrics,
      cardioSuggested: (plan.inputSnapshot as any)?.cardioSuggested,
      liftsSnatch,
      liftsClean,
    });
    if (cardioWarn) warnings.push(cardioWarn);
    // баланс push/pull — только для wl/hybrid; для strongman отдельно overhead vs carry?
    const rowPullSets = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['row_bar', 'row_db', 'pullup'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    warnings.push(
      ...balanceWarnings({
        mode: plan.mode,
        week: wk.week,
        liftsOverhead,
        liftsPull,
        rowPullSets,
        carrySets,
        carryMeters,
        stoneLifts,
      }),
    );
    // P1: подписи `reps` синхронизированы с фактом ПОСЛЕ всех резок/инъекций недели
    // (carry «3×20м» при 2 сетах после MRV-enforce = вранье подписи).
    // Faithful — не трогаем подписи источника.
    if (!faithfulCycle) syncRepLabels(wk);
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
