/**
 * manual-quality.engine.ts — оценка качества ББ/PL-программы (score 0-100).
 * F4.2: вынесено из manual-constructor.engine.ts.
 * Фаза 1 PRO: effective объём (direct + indirect 0.45/0.35/0.4), per-head дельты, session caps, недельный бюджет.
 */
import type { UserProgram, UserWeek } from '../user-program/user-program.types';
import { getVolumeLandmarks, normLevel } from '../volume-landmarks.engine';
import { analyzeManualVolume } from './manual-volume.engine';
import { checkSessionCap, rirProfileCheck } from '../quality-score-v2.engine';
import { volumeRegimeOf } from '../bb/bb-ped-profile';
import { peptideMrvMultOf } from '../bb/bb-ped-adaptation.engine';

export interface PlanQualityResult {
  score: number;
  grade: string;
  perMuscle: Array<{
    muscle: string;
    peakSets: number;
    avgSets: number;
    status: 'over' | 'high' | 'ok' | 'low';
    mrv: number;
    mav: number;
    mev: number;
    effectivePeak?: number;
    directPeak?: number;
  }>;
  issues: string[];
  /** Дополнительные PRO-метрики (weeklyBudget / session caps) */
  proMeta?: {
    weeklyBudget: number;
    sessionLimits: { weeklyWorkingSets: number; maxWorkingSets: number; maxExercises: number };
    weeklyIssues: string[];
  };
}

export function computePlanQualityFor(
  program: UserProgram,
  level: string,
  opts?: {
    onCourse?: boolean;
    peds?: string[];
    pedDoses?: Record<string, number>;
    courseIntensity?: string;
    labMult?: number;
    division?: 'bb' | 'pl';
    trainingYears?: number;
    enableV2?: boolean;
  },
): PlanQualityResult {
  const BASE_MUSCLES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'] as const;
  // Попытка PRO-анализа effective (bb/hybrid). Fallback — direct старый путь.
  let peakEffective: Record<string, number> = {};
  let avgEffective: Record<string, number> = {};
  let peakDirect: Record<string, number> = {};
  let proIssues: string[] = [];
  let weeklyBudget = 0;
  let sessionLimits = { weeklyWorkingSets: 0, maxWorkingSets: 0, maxExercises: 0 };
  let hasPro = false;
  try {
    // ARM/COMBAT-программы считаем по тем же неделям, что и ББ: структура UserWeek одна,
    // иначе quality/budget считались бы по пустым данным.
    if (program.bb || program.arm || program.combat || program.hybrid?.bbWeeks) {
      const ana = analyzeManualVolume(program, level, {
        onCourse: opts?.onCourse,
        peds: opts?.peds,
        pedDoses: opts?.pedDoses,
        courseIntensity: opts?.courseIntensity,
        labMrvMultiplier: opts?.labMult,
        trainingYears: opts?.trainingYears,
      });
      peakEffective = ana.peakEffective;
      avgEffective = ana.avgEffective;
      peakDirect = ana.peakDirect;
      // issues с кодами → строки
      proIssues = ana.issues.map((i) => `⚠ ${i.message}`);
      weeklyBudget = ana.weeklyBudget;
      sessionLimits = ana.sessionLimits;
      hasPro = true;
    }
  } catch {
    /* fallback */
  }

  const weeklySetsByMuscle: Record<string, number[]> = {};
  for (const m of BASE_MUSCLES) weeklySetsByMuscle[m] = [];

  // BB/ARM/COMBAT: peak week — fallback direct если PRO не посчитался
  const directWeeks: UserWeek[] | undefined = program.bb?.weeks ?? program.arm?.weeks ?? program.combat?.weeks;
  if (!hasPro && directWeeks) {
    for (const w of directWeeks) {
      const weekSets: Record<string, number> = {};
      for (const s of w.sessions ?? []) {
        for (const b of s.blocks ?? []) {
          const mu = (b.muscle || '').toLowerCase();
          if (!mu) continue;
          weekSets[mu] = (weekSets[mu] || 0) + (b.sets?.length || 0);
        }
      }
      for (const [mu, sets] of Object.entries(weekSets)) {
        if (!weeklySetsByMuscle[mu]) weeklySetsByMuscle[mu] = [];
        weeklySetsByMuscle[mu].push(sets);
      }
    }
  }

  // PL custom: если BB-тела нет
  const peakSetsByMuscle: Record<string, number> = {};
  const avgSetsByMuscle: Record<string, number> = {};
  if (!hasPro) {
    for (const [mu, weeks] of Object.entries(weeklySetsByMuscle)) {
      peakSetsByMuscle[mu] = Math.max(...weeks, 0);
      avgSetsByMuscle[mu] = weeks.length ? Math.round(weeks.reduce((a, b) => a + b, 0) / weeks.length) : 0;
    }
  } else {
    // PRO: per-head + effective
    for (const k of new Set([...Object.keys(peakEffective), ...Object.keys(peakDirect)])) {
      // aggregate 'shoulders' пропускаем если есть per-head дельты
      if (k === 'shoulders' && (peakEffective['delt_front'] || peakEffective['delt_mid'] || peakEffective['delt_rear']))
        continue;
      if (k === 'arms' && (peakEffective['biceps'] || peakEffective['triceps'])) continue;
      if (k === 'legs' && (peakEffective['quads'] || peakEffective['hamstrings'])) continue;
      peakSetsByMuscle[k] = Math.round(peakEffective[k] || peakDirect[k] || 0);
      avgSetsByMuscle[k] = Math.round(avgEffective[k] || 0);
    }
  }
  const setsByMuscle: Record<string, number> = peakSetsByMuscle;
  if (!hasPro && Object.values(setsByMuscle).every((v) => v === 0) && program.pl?.customWeeks) {
    for (const m of BASE_MUSCLES) weeklySetsByMuscle[m] = [];
    for (const w of program.pl.customWeeks) {
      const weekSets: Record<string, number> = {};
      for (const d of w.days ?? []) {
        for (const ex of d.exercises ?? []) {
          const mu = (ex.muscle || ex.lift || '').toLowerCase();
          if (!mu) continue;
          weekSets[mu] = (weekSets[mu] || 0) + (ex.sets?.reduce((s, st) => s + (st.sets || 1), 0) || 0);
        }
      }
      for (const [mu, sets] of Object.entries(weekSets)) {
        if (!weeklySetsByMuscle[mu]) weeklySetsByMuscle[mu] = [];
        weeklySetsByMuscle[mu].push(sets);
      }
    }
    for (const [mu, weeks] of Object.entries(weeklySetsByMuscle)) {
      setsByMuscle[mu] = Math.max(...weeks, 0);
    }
  }

  const perMuscle: PlanQualityResult['perMuscle'] = [];
  const issues: string[] = [];
  let totalScore = 100;
  const courseIntensity = opts?.courseIntensity ?? 'moderate';
  // Проход 17: режим — то же правило, что у бюджета/капов. Пептиды (MGF/IGF-1)
  // растят MRV своей кривой (×1.13–1.24), а не курс-множителем ×1.2.
  const regime = volumeRegimeOf({ peds: opts?.peds, pedDoses: opts?.pedDoses, onCourse: opts?.onCourse });
  const peptideMult = regime === 'peptides' ? peptideMrvMultOf(opts?.peds || [], opts?.pedDoses, courseIntensity) : 1;
  const labMult = opts?.labMult ?? 1;
  const division =
    opts?.division || (program.meta.direction === 'pl' ? 'pl' : program.meta.direction === 'bb' ? 'bb' : undefined);
  const isPL = division === 'pl' || (!division && !!program.pl?.customWeeks && !program.bb && !program.arm);

  for (const [muscle, peak] of Object.entries(setsByMuscle)) {
    const lm = getVolumeLandmarks(level, muscle);
    if (!lm) continue;
    let mrv = lm.mrv;
    let mav = lm.mav;
    let mev = lm.mev;
    // Множители курса/пептидов/лаборатории применяем ТОЛЬКО к MAV/MRV:
    // это потолки переносимости. MEV — минимальный стимул роста, он не должен
    // падать от фармы или анализов, поэтому его не масштабируем.
    if (regime === 'course') {
      // Эвристика (Barsuhn 2025, PMID 39665246: +30–60% объёма без прироста):
      // множители снижены до 1.15/1.10/1.05.
      const courseMult = courseIntensity === 'heavy' ? 1.15 : courseIntensity === 'mild' ? 1.05 : 1.1;
      mrv = Math.round(mrv * courseMult);
      mav = Math.round(mav * courseMult);
    } else if (peptideMult > 1) {
      // Пептидный тир: своя дозо-кривая (потолок 1.4), а не курс-множитель.
      mrv = Math.round(mrv * peptideMult);
      mav = Math.round(mav * peptideMult);
    }
    if (labMult < 1) {
      mrv = Math.round(mrv * labMult);
      mav = Math.round(mav * labMult);
    }
    // Пол MEV для крупных групп (низ диапазонов 4–6 / 6–8 / 8–10), чтобы
    // множители не «отменяли» минимальный стимул. Малые мышцы и delt_front
    // (MEV 0–4) не поднимаем: их MEV ниже общего пола физиологичен.
    const MEV_FLOOR_BY_LEVEL: Record<string, number> = { beginner: 4, intermediate: 6, advanced: 8, enhanced: 8 };
    const MAJOR_MUSCLES = new Set(['chest', 'back', 'legs', 'quads', 'hamstrings', 'shoulders', 'glutes']);
    if (mev > 0 && MAJOR_MUSCLES.has(muscle)) {
      mev = Math.max(mev, MEV_FLOOR_BY_LEVEL[normLevel(level)] ?? 6);
    }
    const avg = avgSetsByMuscle[muscle] ?? peak;
    const effPeak = hasPro ? (peakEffective[muscle] ?? peak) : peak;
    // Для статуса используем effective пик если есть (учитывает indirect), иначе direct
    const statusPeak = hasPro ? Math.round(effPeak) : peak;
    let status: 'over' | 'high' | 'ok' | 'low';
    if (statusPeak > mrv) {
      status = 'over';
      totalScore -= 8;
      issues.push(
        `⚠ ${muscle}: пик ${statusPeak} выше верхнего эвристического ориентира MRV (${mrv})${hasPro ? ' (effective)' : ''} — проверьте восстановление; это не диагноз перетрена`,
      );
    } else if (!isPL && avg < mev) {
      // ББ: недогруз по среднему — Schoenfeld 2019 (PMID 30558493: частота при равном объёме).
      status = 'low';
      totalScore -= 3;
      issues.push(`⬇ ${muscle}: средний ${avg} < MEV (${mev}) — недогруз`);
    } else if (isPL && avg < Math.round(mev * 0.5)) {
      status = 'low';
      totalScore -= 1;
      issues.push(`⬇ ${muscle}: средний ${avg} < 50% MEV (${mev}) — критический недогруз`);
    } else if (statusPeak >= mav) {
      status = 'high';
      totalScore -= isPL ? 1 : 2;
    } else {
      status = 'ok';
    }
    perMuscle.push({
      muscle,
      peakSets: statusPeak,
      avgSets: avg,
      status,
      mrv,
      mav,
      mev,
      effectivePeak: hasPro ? Math.round(effPeak) : undefined,
      directPeak: hasPro ? Math.round(peakDirect[muscle] || peak) : undefined,
    });
  }
  // PRO-доп. issues (weeklyBudget / session caps) — добавляем как info/warning но не дублируемMRV
  if (hasPro && proIssues.length) {
    for (const msg of proIssues) {
      if (!issues.includes(msg)) issues.push(msg);
    }
  }
  // Quality Hub PRO V2 (только при enableV2 — иначе байт-в-байт старое поведение):
  // session-кап по фактическим сессиям + RIR-профиль из блоков ББ-недель.
  if (opts?.enableV2 && (program.bb || program.hybrid?.bbWeeks)) {
    try {
      const v2 = qualityV2ForBBProgram(program, level);
      for (const m of v2.sessionCaps) {
        if (!issues.includes(m)) issues.push(m);
        totalScore -= 2;
      }
      for (const m of v2.rir) {
        if (!issues.includes(m)) issues.push(m);
        totalScore -= m.startsWith('🔴') ? 5 : 2;
      }
      totalScore = Math.max(0, totalScore);
    } catch {
      /* V2 — advisory, не роняем базовый скор */
    }
  }
  if (perMuscle.length === 0) {
    issues.push('⚠ Программа пуста — добавьте упражнения');
    totalScore = 0;
  }
  totalScore = Math.max(0, Math.min(100, totalScore));
  const grade = totalScore >= 90 ? '🟢 A' : totalScore >= 75 ? '🟡 B' : totalScore >= 50 ? '🟠 C' : '🔴 D';
  const proMeta = hasPro ? { weeklyBudget, sessionLimits, weeklyIssues: proIssues } : undefined;
  return { score: totalScore, grade, perMuscle, issues, proMeta };
}

/**
 * Quality Hub PRO V2-деривация для ББ-программы (только при enableV2).
 * Session-кап по фактическим сессиям + RIR-профиль из блоков. Чистая, без стора.
 */
function qualityV2ForBBProgram(program: UserProgram, level: string): { sessionCaps: string[]; rir: string[] } {
  const weeks: Array<{ sessions?: Array<{ blocks?: Array<{ muscle?: string; sets?: Array<{ rir?: number }> }> }> }> =
    (program.bb?.weeks as any) || (program.hybrid?.bbWeeks as any) || [];
  const sessionCaps: string[] = [];
  const seenCap = new Set<string>();
  let rirSum = 0;
  let rirSets = 0;
  let rirLE2 = 0;
  let rir0 = 0;
  for (const w of weeks) {
    for (const s of w.sessions || []) {
      const perMuscle: Record<string, number> = {};
      for (const b of s.blocks || []) {
        const mu = (b.muscle || '').toLowerCase();
        if (!mu) continue;
        const n = b.sets?.length || 0;
        perMuscle[mu] = (perMuscle[mu] || 0) + n;
        for (const st of b.sets || []) {
          const rir = Number(st?.rir);
          if (!Number.isFinite(rir)) continue;
          rirSum += rir;
          rirSets += 1;
          if (rir <= 2) rirLE2 += 1;
          if (rir <= 0) rir0 += 1;
        }
      }
      for (const [mu, n] of Object.entries(perMuscle)) {
        const hit = checkSessionCap(mu, n);
        if (hit && !seenCap.has(mu)) {
          seenCap.add(mu);
          sessionCaps.push(`⚠ ${hit.message}`);
        }
      }
    }
  }
  const rir: string[] = [];
  if (rirSets >= 5) {
    for (const r of rirProfileCheck(
      {
        avgRir: Math.round((rirSum / rirSets) * 10) / 10,
        fracRirLE2: Math.round((rirLE2 / rirSets) * 100) / 100,
        fracRir0: Math.round((rir0 / rirSets) * 100) / 100,
        totalSets: rirSets,
      },
      level,
    )) {
      rir.push(`${r.severity === 'critical' ? '🔴' : '⚠'} ${r.message}`);
    }
  }
  return { sessionCaps, rir };
}
