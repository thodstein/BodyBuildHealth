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

function arrayOf<T = any>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function objectArrayOf<T = any>(value: unknown): T[] {
  return arrayOf<T>(value).filter((item) => item && typeof item === 'object');
}

export function validateArmPlan(plan: ArmPlan, level?: string): ArmValidationResult {
  const p: any = plan && typeof plan === 'object' ? plan : {};
  const weeks = objectArrayOf<any>(p.weeks);
  const sessionsOf = (wk: any): any[] => objectArrayOf<any>(wk?.sessions);
  const exercisesOf = (sess: any): any[] => objectArrayOf<any>(sess?.exercises);
  const lvl = level || p.level || 'intermediate';
  const errors: string[] = [];
  const warnings: string[] = [];
  const mrvOverflow: Array<{ muscle: string; sets: number; mrv: number }> = [];

  // PRO-5: safety-постчеки ПЕРВЫМИ — критичное видно в гейтах до объёмной мелочи
  // (те же чистые функции, что в билдере: структура + снапшот входов).
  try {
    const snap = (p.inputSnapshot as any) || {};
    const tech = String(p.technique || 'balanced');
    if (tech === 'hook' || snap.hookCapSets != null) {
      const cap = Number(snap.hookCapSets) || 12;
      for (const line of checkHookCap(weeks as any, cap)) warnings.push(line);
    }
  } catch {
    /* опционально */
  }
  try {
    const snap = (p.inputSnapshot as any) || {};
    if (snap.axisCheck?.coldNoWarmup && snap.warmupDone !== true)
      warnings.push('Холод без разминки: блок 10–15 мин (кисть/локоть/плечо) обязателен перед столом.');
  } catch {
    /* опционально */
  }
  try {
    // CoC-гейты: структурные повторы («краш без экстензоров») не дублируем по неделям.
    const seenCoc = new Set<string>();
    for (const wk of weeks)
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
    for (const line of foreignPoolWarnings(weeks as any)) warnings.push(line);
  } catch {
    /* опционально */
  }
  for (const line of Array.isArray(p.safetyWarnings) ? p.safetyWarnings : []) {
    if (typeof line !== 'string') continue;
    if (
      /нет безопасного упражнения|исключено травмой|ограничен|эффективный объём|кондиционирование сухожилий/.test(
        line,
      ) &&
      !warnings.includes(line)
    )
      warnings.push(line);
  }
  try {
    for (const line of armWorkSetsMismatches(p)) errors.push(`workSets mismatch: ${line}`);
  } catch {
    /* битый план (weeks/sessions/exercises не массивы) не должен ронять валидатор */
  }

  for (const wk of weeks) {
    // session cap — канон лимитов (armlifting 5/6, armwrestling 6/7), а не «>10».
    // Превышение канона — предупреждение (инъекции диагностики исторически
    // добавляют до 8 упражнений); грубое >10 остаётся ошибкой.
    const lightWeek = wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking';
    const sessions = sessionsOf(wk);
    for (const sess of sessions) {
      const limit = sessionLimitsForArm({
        level: lvl,
        discipline: p.discipline,
        sessionTag: sess.sessionTag,
        coveragePriority: !!(p.inputSnapshot as any)?.coveragePriority,
      });
      const exercises = exercisesOf(sess);
      if (exercises.length > limit.maxExercises)
        warnings.push(`Н${wk.week} ${sess.sessionTag}: упражнений ${exercises.length} > лимита ${limit.maxExercises}`);
      if (exercises.length > 10) errors.push(`Н${wk.week} ${sess.sessionTag}: упражнений ${exercises.length} >10`);
      for (const ex of exercises) {
        if (ex.sets > 6) warnings.push(`Н${wk.week} ${ex.muscle}: ${ex.sets} сетов >6`);
        if (ex.rir < 0 || ex.rir > 5) errors.push(`Н${wk.week} ${ex.name}: RIR ${ex.rir} вне 0..5`);
      }
    }
    // weekly MRV
    const weekly: Record<string, number> = {};
    for (const sess of sessions)
      for (const ex of exercisesOf(sess)) weekly[ex.muscle] = (weekly[ex.muscle] || 0) + (Number(ex.sets) || 0);
    for (const [mus, sets] of Object.entries(weekly)) {
      const mrv = p.mrvByMuscle?.[mus] || getArmLandmarks(lvl, mus).mrv;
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
    const tableS = sessions.filter((s: any) => s.tableTime).length;
    const ratio = tableS / Math.max(1, sessions.length);
    if (p.discipline === 'armwrestling' && ratio < 0.3 && sessions.length >= 3) {
      warnings.push(`Н${wk.week}: table time ${(ratio * 100).toFixed(0)}% <30% — для армрестлинга мало стола`);
    }
    // PRO F: radial/fingers должны встречаться (Praxis топ-3 + containment)
    if (p.discipline === 'armwrestling') {
      const hasRadial = sessions.some((s: any) => exercisesOf(s).some((e: any) => e.muscle === 'radial_deviators'));
      const hasContain = sessions.some((s: any) =>
        exercisesOf(s).some((e: any) => e.muscle === 'thumb' || e.muscle === 'risers'),
      );
      if (!hasRadial) warnings.push(`Н${wk.week}: нет radial_deviators — добавить лучевое отведение (Praxis топ-3)`);
      if (!hasContain) warnings.push(`Н${wk.week}: нет thumb/risers — добавить containment`);
    }
    // PRO E/H: side в тейпере — только техника минимум
    if (wk.taper) {
      let sideSets = 0;
      for (const sess of sessions)
        for (const ex of exercisesOf(sess)) if (ex.muscle === 'side_pressure') sideSets += Number(ex.sets) || 0;
      if (sideSets > 2) warnings.push(`Н${wk.week}: taper + side_pressure ${sideSets} >2 — оставить только технику`);
    }
  }

  const safeWarnings = (fn: () => string[]): string[] => {
    try {
      return fn();
    } catch {
      return [];
    }
  };
  const humerusWarnings = safeWarnings(() => checkHumerusGuard(p));
  warnings.push(...humerusWarnings);
  const balanceWarnings = safeWarnings(() => checkWristBalance(p));
  warnings.push(...balanceWarnings);
  const uclWarnings = safeWarnings(() => checkUCLGuard(p as any));
  warnings.push(...uclWarnings);
  const shoulderWarnings = safeWarnings(() => checkShoulderGuard(p as any));
  warnings.push(...shoulderWarnings);
  const tendonWarnings = safeWarnings(() => checkTendonGuard(p as any));
  warnings.push(...tendonWarnings);
  // Антагонисты (только warnings — valid не меняется, существующие планы целы)
  try {
    const weekly: Record<number, Record<string, number>> = {};
    for (const wk of weeks) {
      const vol: Record<string, number> = {};
      for (const sess of sessionsOf(wk))
        for (const ex of exercisesOf(sess)) vol[ex.muscle] = (vol[ex.muscle] || 0) + (Number(ex.sets) || 0);
      weekly[wk.week] = vol;
    }
    const ant = checkAntagonistPlan(weekly);
    warnings.push(...ant.warnings);
  } catch {
    /* опционально */
  }
  // Цикл↔сплит (только при cycleId; только warnings — valid не меняется)
  try {
    const cid = String((p.inputSnapshot as any)?.cycleId || '');
    const pid = String((p.inputSnapshot as any)?.patternId || '');
    const c = cid ? getArmCycle(cid) : undefined;
    const pattern = pid ? getArmPattern(pid) : undefined;
    if (c && pattern) {
      const splitPerWeek = (pattern.sessionsPerRotation * 7) / Math.max(1, pattern.rotationDays);
      if (Math.abs(splitPerWeek - c.daysPerWeek) >= 2)
        warnings.push(
          `Цикл ${c.name} (${c.daysPerWeek}×/нед) vs сплит ${pattern.name} (~${splitPerWeek.toFixed(1)}×/нед) — частота различается ≥2, проверьте восстановление.`,
        );
      const tableSess = sessionsOf(weeks[0]).filter((s: any) => s.tableTime).length || 0;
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
    const snap = (p.inputSnapshot as any) || {};
    for (const wk of weeks) {
      for (const sess of sessionsOf(wk)) {
        for (const ex of exercisesOf(sess)) {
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
    const ax = (p.inputSnapshot as any)?.axisCheck;
    if (ax && axisScoreOf(ax) >= 3) {
      // Билдер уже переводит side в технику при high-оси. Блокировать экспорт
      // готового безопасного плана нельзя — блок только если тяжёлый side реально остался.
      const sideMax = weeks.some((wk: any) =>
        sessionsOf(wk).some((sess: any) =>
          exercisesOf(sess).some(
            (ex: any) =>
              ex.muscle === 'side_pressure' &&
              (String((ex as any).character || '') === 'тяж' || Number((ex as any).rir ?? 3) < 2),
          ),
        ),
      );
      if (sideMax)
        blocked.push(
          `Ось: высокий риск (флагов: ${axisScoreOf(ax)}): боковое давление — только техника, максимум запрещён.`,
        );
      else warnings.push('Ось: высокий риск: боковое переведено в технику/изометрию — силового максимума в плане нет.');
    }
  } catch {
    /* опционально */
  }
  try {
    for (const wk of weeks) {
      let sideSets = 0;
      for (const sess of sessionsOf(wk))
        for (const ex of exercisesOf(sess)) if (ex.muscle === 'side_pressure') sideSets += Number(ex.sets) || 0;
      if (sideSets > 9)
        blocked.push(`Н${wk.week}: side_pressure ${sideSets} > cap 9 — humerus-блок, срезать до техники.`);
    }
  } catch {
    /* опционально */
  }
  // PRO-5 P5: каденс делоадов (каждые 4; masters 50+ — каждые 3).
  try {
    const phases: Record<number, string> = {};
    for (const wk of weeks) phases[wk.week] = wk.deload ? 'deload' : String(wk.phase || '');
    const age = Number((p.inputSnapshot as any)?.ageYears ?? 30);
    for (const line of deloadEnforcement(phases, weeks.length, age >= 50)) warnings.push(line);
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
