/**
 * arm-validator.engine.ts — валидация арм-плана (как bb-validator).
 */
import type { ArmPlan, ArmValidationResult } from './arm-types';
import { getArmLandmarks } from './arm-volume-landmarks.engine';
import { sessionLimitsForArm } from './arm-volume.engine';
import {
  checkHumerusGuard,
  checkWristBalance,
  checkUCLGuard,
  checkShoulderGuard,
  checkTendonGuard,
} from './arm-injury-guard.engine';
import { checkAntagonistPlan } from './arm-antagonist.engine';
import { getArmCycle } from './arm-cycle-library.engine';
import { getArmPattern } from './arm-split-patterns';
// PRO-5: blocked-уровень + каденс делоадов (valid не меняют — старые контракты целы)
import { axisScoreOf, checkHookCap } from './arm-pro5-safety.engine';
import { foreignPoolWarnings } from './arm-pro5-core.engine';
import { armInjuryVolumeFactor, mobilityBlockReason } from './arm-injury-guard.engine';
import { checkCocGates } from './arm-pro5-coc-gate.engine';
import { deloadEnforcement } from './arm-pro5-ux.engine';
import { armWorkSetsMismatches } from './arm-sets-integrity.engine';

export function validateArmPlan(plan: ArmPlan, level?: string): ArmValidationResult {
  const lvl = level || plan.level || 'intermediate';
  const errors: string[] = [];
  const warnings: string[] = [];
  const mrvOverflow: Array<{ muscle: string; sets: number; mrv: number }> = [];

  // PRO-5: safety-постчеки ПЕРВЫМИ — критичное видно в гейтах до объёмной мелочи
  // (те же чистые функции, что в билдере: структура + снапшот входов).
  try {
    const snap = (plan.inputSnapshot as any) || {};
    const tech = String(plan.technique || 'balanced');
    if (tech === 'hook' || snap.hookCapSets != null) {
      const cap = Number(snap.hookCapSets) || 12;
      for (const line of checkHookCap(plan.weeks as any, cap)) warnings.push(line);
    }
  } catch {
    /* опционально */
  }
  try {
    const snap = (plan.inputSnapshot as any) || {};
    if (snap.axisCheck?.coldNoWarmup && snap.warmupDone !== true)
      warnings.push('Холод без разминки: блок 10–15 мин (кисть/локоть/плечо) обязателен перед столом.');
  } catch {
    /* опционально */
  }
  try {
    // CoC-гейты: структурные повторы («краш без экстензоров») не дублируем по неделям.
    const seenCoc = new Set<string>();
    for (const wk of plan.weeks)
      for (const line of checkCocGates(wk as any, wk.week)) {
        const key = line.replace(/^Н\d+\s*/, '');
        if (seenCoc.has(key)) continue;
        seenCoc.add(key);
        warnings.push(line);
      }
  } catch {
    /* опционально */
  }
  try {
    for (const line of foreignPoolWarnings(plan.weeks as any)) warnings.push(line);
  } catch {
    /* опционально */
  }
  for (const line of plan.safetyWarnings || []) {
    if (
      /нет безопасного упражнения|исключено травмой|ограничен|эффективный объём|кондиционирование сухожилий/.test(
        line,
      ) &&
      !warnings.includes(line)
    )
      warnings.push(line);
  }
  for (const line of armWorkSetsMismatches(plan)) errors.push(`workSets mismatch: ${line}`);

  for (const wk of plan.weeks) {
    // session cap — канон лимитов (armlifting 5/6, armwrestling 6/7), а не «>10».
    // Превышение канона — предупреждение (инъекции диагностики исторически
    // добавляют до 8 упражнений); грубое >10 остаётся ошибкой.
    const lightWeek = wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking';
    for (const sess of wk.sessions) {
      const limit = sessionLimitsForArm({
        level: lvl,
        discipline: plan.discipline,
        sessionTag: sess.sessionTag,
        coveragePriority: !!(plan.inputSnapshot as any)?.coveragePriority,
      });
      if (sess.exercises.length > limit.maxExercises)
        warnings.push(
          `Н${wk.week} ${sess.sessionTag}: упражнений ${sess.exercises.length} > лимита ${limit.maxExercises}`,
        );
      if (sess.exercises.length > 10)
        errors.push(`Н${wk.week} ${sess.sessionTag}: упражнений ${sess.exercises.length} >10`);
      for (const ex of sess.exercises) {
        if (ex.sets > 6) warnings.push(`Н${wk.week} ${ex.muscle}: ${ex.sets} сетов >6`);
        if (ex.rir < 0 || ex.rir > 5) errors.push(`Н${wk.week} ${ex.name}: RIR ${ex.rir} вне 0..5`);
      }
    }
    // weekly MRV
    const weekly: Record<string, number> = {};
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) weekly[ex.muscle] = (weekly[ex.muscle] || 0) + ex.sets;
    for (const [mus, sets] of Object.entries(weekly)) {
      const mrv = plan.mrvByMuscle?.[mus] || getArmLandmarks(lvl, mus).mrv;
      if (sets > mrv) {
        mrvOverflow.push({ muscle: mus, sets, mrv });
        warnings.push(`Н${wk.week} ${mus}: ${sets} > MRV ${mrv}`);
      }
      const mev = getArmLandmarks(lvl, mus).mev;
      // Делод/тейпер/пик намеренно ниже MEV — это цель, а не дефицит стимула.
      // Минимум недели = MEV × weekMult: иначе heavy/stress-недели вечно
      // «мало стимула» даже при точном плане (weekMult — это цель недели).
      const wkScaleRaw = Number((wk as any).weekMult);
      const wkScale = Number.isFinite(wkScaleRaw) && wkScaleRaw > 0 ? wkScaleRaw : 1;
      const weekFloor = Math.floor(mev * wkScale);
      if (!lightWeek && sets > 0 && sets < weekFloor)
        warnings.push(`Н${wk.week} ${mus}: ${sets} < MEV ${mev}×${wkScale.toFixed(2)} = ${weekFloor} — мало стимула`);
    }
    // table ratio
    const tableS = wk.sessions.filter((s) => s.tableTime).length;
    const ratio = tableS / Math.max(1, wk.sessions.length);
    if (plan.discipline === 'armwrestling' && ratio < 0.3 && wk.sessions.length >= 3) {
      warnings.push(`Н${wk.week}: table time ${(ratio * 100).toFixed(0)}% <30% — для армрестлинга мало стола`);
    }
    // PRO F: radial/fingers должны встречаться (Praxis топ-3 + containment)
    if (plan.discipline === 'armwrestling') {
      const hasRadial = wk.sessions.some((s) => s.exercises.some((e) => e.muscle === 'radial_deviators'));
      const hasContain = wk.sessions.some((s) =>
        s.exercises.some((e) => e.muscle === 'thumb' || e.muscle === 'risers'),
      );
      if (!hasRadial) warnings.push(`Н${wk.week}: нет radial_deviators — добавить лучевое отведение (Praxis топ-3)`);
      if (!hasContain) warnings.push(`Н${wk.week}: нет thumb/risers — добавить containment`);
    }
    // PRO E/H: side в тейпере — только техника минимум
    if (wk.taper) {
      let sideSets = 0;
      for (const sess of wk.sessions)
        for (const ex of sess.exercises) if (ex.muscle === 'side_pressure') sideSets += ex.sets;
      if (sideSets > 2) warnings.push(`Н${wk.week}: taper + side_pressure ${sideSets} >2 — оставить только технику`);
    }
  }

  const humerusWarnings = checkHumerusGuard(plan);
  warnings.push(...humerusWarnings);
  const balanceWarnings = checkWristBalance(plan);
  warnings.push(...balanceWarnings);
  const uclWarnings = checkUCLGuard(plan as any);
  warnings.push(...uclWarnings);
  const shoulderWarnings = checkShoulderGuard(plan as any);
  warnings.push(...shoulderWarnings);
  const tendonWarnings = checkTendonGuard(plan as any);
  warnings.push(...tendonWarnings);
  // Антагонисты (только warnings — valid не меняется, существующие планы целы)
  try {
    const weekly: Record<number, Record<string, number>> = {};
    for (const wk of plan.weeks) {
      const vol: Record<string, number> = {};
      for (const sess of wk.sessions) for (const ex of sess.exercises) vol[ex.muscle] = (vol[ex.muscle] || 0) + ex.sets;
      weekly[wk.week] = vol;
    }
    const ant = checkAntagonistPlan(weekly);
    warnings.push(...ant.warnings);
  } catch {
    /* опционально */
  }
  // Цикл↔сплит (только при cycleId; только warnings — valid не меняется)
  try {
    const cid = String((plan.inputSnapshot as any)?.cycleId || '');
    const pid = String((plan.inputSnapshot as any)?.patternId || '');
    const c = cid ? getArmCycle(cid) : undefined;
    const p = pid ? getArmPattern(pid) : undefined;
    if (c && p) {
      const splitPerWeek = (p.sessionsPerRotation * 7) / Math.max(1, p.rotationDays);
      if (Math.abs(splitPerWeek - c.daysPerWeek) >= 2)
        warnings.push(
          `Цикл ${c.name} (${c.daysPerWeek}×/нед) vs сплит ${p.name} (~${splitPerWeek.toFixed(1)}×/нед) — частота различается ≥2, проверьте восстановление.`,
        );
      const tableSess = plan.weeks[0]?.sessions.filter((s) => s.tableTime).length || 0;
      if (c.tablePerWeek > 0 && tableSess < c.tablePerWeek)
        warnings.push(
          `Цикл ${c.name} просит стол ${c.tablePerWeek}×/нед, в плане ${tableSess} — добавьте TableTech (Кузнецов VIII).`,
        );
    }
  } catch {
    /* опционально */
  }
  // valid — как было: только mrvOverflow + errors (tendon/ucl/shoulder — warnings, не invalid, иначе сломаем существующие планы)
  const valid = errors.length === 0 && mrvOverflow.length === 0;
  // PRO-5: blocked — критичные safety-блоки отдельным каналом (valid не меняют).
  const blocked: string[] = [];
  try {
    const snap = (plan.inputSnapshot as any) || {};
    for (const wk of plan.weeks) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (armInjuryVolumeFactor(snap.injuries, ex.muscle) <= 0)
            blocked.push(`Н${wk.week} ${ex.name}: упражнение закрыто травмой.`);
          const mobility = mobilityBlockReason(ex, snap.mobilityRestrictions);
          if (mobility) blocked.push(`Н${wk.week} ${ex.name}: ограничение мобильности ${mobility}.`);
        }
      }
    }
  } catch {
    /* опционально */
  }
  try {
    const ax = (plan.inputSnapshot as any)?.axisCheck;
    if (ax && axisScoreOf(ax) >= 3) {
      // Билдер уже переводит side в технику при high-оси. Блокировать экспорт
      // готового безопасного плана нельзя — блок только если тяжёлый side реально остался.
      const sideMax = plan.weeks.some((wk) =>
        wk.sessions.some((sess) =>
          sess.exercises.some(
            (ex) =>
              ex.muscle === 'side_pressure' &&
              (String((ex as any).character || '') === 'тяж' || Number((ex as any).rir ?? 3) < 2),
          ),
        ),
      );
      if (sideMax) blocked.push(`Ось high (флагов: ${axisScoreOf(ax)}): side_pressure только техника, макс запрещён.`);
      else warnings.push('Ось high: side переведён в технику/изометрию — силового максимума в плане нет.');
    }
  } catch {
    /* опционально */
  }
  try {
    for (const wk of plan.weeks) {
      let sideSets = 0;
      for (const sess of wk.sessions)
        for (const ex of sess.exercises) if (ex.muscle === 'side_pressure') sideSets += ex.sets;
      if (sideSets > 9)
        blocked.push(`Н${wk.week}: side_pressure ${sideSets} > cap 9 — humerus-блок, срезать до техники.`);
    }
  } catch {
    /* опционально */
  }
  // PRO-5 P5: каденс делоадов (каждые 4; masters 50+ — каждые 3).
  try {
    const phases: Record<number, string> = {};
    for (const wk of plan.weeks) phases[wk.week] = wk.deload ? 'deload' : String(wk.phase || '');
    const age = Number((plan.inputSnapshot as any)?.ageYears ?? 30);
    for (const line of deloadEnforcement(phases, plan.weeks.length, age >= 50)) warnings.push(line);
  } catch {
    /* опционально */
  }
  return {
    valid,
    errors,
    warnings,
    blocked,
    status:
      blocked.length > 0 || errors.length > 0 || mrvOverflow.length > 0
        ? 'blocked'
        : warnings.length > 0
          ? 'warning'
          : 'ok',
    mrvOverflow,
    humerusWarnings,
    balanceWarnings,
    tendonWarnings: [...tendonWarnings, ...uclWarnings, ...shoulderWarnings],
  };
}
