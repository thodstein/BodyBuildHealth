/**
 * bb-metrics.engine.ts — гипертрофо-метрики BB-плана (Этап BB8).
 * Дополняет lms-metrics (Тоннаж/КПШ/интенсивность) специфичными для гипертрофии:
 * объём на мышцу/ротация, баланс тяж/памп, средний RIR, proximity-to-failure,
 * проверка против MEV/MAV/MRV (volume-landmarks).
 */
import type { BBPlan } from './bb-builder.engine';
import { getVolumeLandmarks, normLevel, volumeStatusOf } from '../volume-landmarks.engine';
import { aggregateBBVolume, normalizeBBMuscle } from './bb-volume.engine';

export interface BBMuscleVolume {
  muscle: string;
  totalSets: number;
  directSets: number;
  effectiveSets: number;
  fatigueWeightedSets: number;
  тяжSets: number;
  пампSets: number;
  лёгSets: number;
  hardSets: number; // P1-3: сеты с RIR<1 (до отказа)
  avgRir: number;
  frequencyPerRotation: number;
  mev: number;
  mav: number;
  mrv: number;
  status: 'below_mev' | 'optimal' | 'approaching_mrv' | 'exceeding_mrv';
}

export interface BBPlanMetrics {
  perMuscle: BBMuscleVolume[];
  totalSets: number;
  тяжPct: number; // доля тяж-сетов
  пампPct: number;
  avgRir: number;
  hardSets: number; // P1-3: всего hard-сетов (RIR<1) за пик-неделю
  hardSetWarning: string | null; // P1-3: предупреждение если превышен кап
  sessionsPerRotation: number;
  mrvMultiplier: number; // применённый PED-множитель (1.0 = натурал)
}

export function calcBBPlanMetrics(plan: BBPlan, mrvMultiplier?: number): BBPlanMetrics {
  const mult = mrvMultiplier ?? 1.0;
  const level = normLevel(plan.level || (plan as any).level || 'intermediate');
  const agg: Record<
    string,
    { total: number; тяж: number; памп: number; лёг: number; hard: number; rirSum: number; rirN: number; freq: number }
  > = {};
  // fix H: метрики считаем по ПИКОВОЙ неделе (макс объёма), а не по первой (где RIR ещё высокий)
  const weekIdx = plan.weeks.reduce(
    (best, w, i) => {
      const exs = w.sessions.flatMap((s) => s.exercises);
      // effectiveSets более точен для пика (pump неделя может иметь больше сетов но меньше effective)
      const ts = exs.reduce((s, e) => {
        // fallback к total если effective не посчитан
        const eff = (e as any).effectiveSets ?? e.sets;
        return s + (Number.isFinite(eff) ? eff : e.sets);
      }, 0);
      return ts > best.ts ? { ts, i } : best;
    },
    { ts: -1, i: 0 },
  ).i;
  const sessions = (weekIdx >= 0 ? plan.weeks[weekIdx] : plan.weeks[0])?.sessions || [];
  const shoulderHead = (ex: any): string => {
    if (ex.muscle !== 'shoulders') return normalizeBBMuscle(ex.muscle);
    const nm = String(ex.name || '').toLowerCase();
    if (/задн|rear|обратн|лиц.*тяга|face.*pull/i.test(nm)) return 'delt_rear';
    if (/жим|press|армей|overhead|военный/i.test(nm) && !/мах|lateral|отведен/i.test(nm)) return 'delt_front';
    if (/мах|lateral|отведен|raise|подъем/i.test(nm)) return 'delt_mid';
    return 'delt_mid';
  };
  for (const s of sessions) {
    for (const ex of s.exercises) {
      const m = shoulderHead(ex);
      const a = agg[m] || (agg[m] = { total: 0, тяж: 0, памп: 0, лёг: 0, hard: 0, rirSum: 0, rirN: 0, freq: 0 });
      a.total += ex.sets;
      if (ex.character === 'тяж') a.тяж += ex.sets;
      else if (ex.character === 'памп') a.памп += ex.sets;
      else a.лёг += ex.sets;
      // P1-3: hard-сеты (RIR<1 = до отказа) — NaN защита
      if (Number.isFinite(ex.rir) && ex.rir < 1) a.hard += ex.sets;
      if (Number.isFinite(ex.rir) && Number.isFinite(ex.sets)) {
        a.rirSum += ex.rir * ex.sets;
        a.rirN += ex.sets;
      }
    }
  }
  const effectiveByMuscle = aggregateBBVolume(sessions);
  // P2-3: частота — среднее число сессий на мышцу за ВСЕ недели (не только пик-неделя).
  // Раньше: только по пик-неделе → для bro_5 (1×/нед) частота=1 всегда, для PPL (2×/нед) =2.
  // Теперь: агрегируем по всем неделям, делим на число недель → реальная частота/нед.
  // Важно: для front/rear дельт частота учитывает и indirect (жимы → delt_front, тяги → delt_rear).
  const freqMapAll: Record<string, number> = {};
  const totalWeeks = plan.weeks.length || 1;
  for (const w of plan.weeks) {
    for (const s of w.sessions) {
      const directMuscles = new Set(s.exercises.map((ex) => shoulderHead(ex as any)));
      // indirect мышцы сессии (через aggregateBBVolume per session)
      const sessEff = aggregateBBVolume([s]);
      const allMusclesInSession = new Set<string>([...directMuscles, ...Object.keys(sessEff)]);
      for (const muscle of allMusclesInSession) freqMapAll[muscle] = (freqMapAll[muscle] || 0) + 1;
    }
  }

  // Объединяем direct (agg) и indirect (effectiveByMuscle) — иначе передняя дельта
  // с косвенной нагрузкой от жимов не попадала в список (агг был только chest).
  const allMuscleKeys = new Set<string>([...Object.keys(agg), ...Object.keys(effectiveByMuscle)]);
  let perMuscle: BBMuscleVolume[] = [...allMuscleKeys].map((muscle) => {
    const a = agg[muscle] || { total: 0, тяж: 0, памп: 0, лёг: 0, hard: 0, rirSum: 0, rirN: 0, freq: 0 };
    const lm = getVolumeLandmarks(level, muscle) || { mev: 0, mav: 0, mrv: 0 };
    const finalLm = plan.volumeLandmarks?.find((row) => row.group === muscle);
    // Сравниваем ровно то значение, что показываем: сумма долей (0.2–0.6 на сет)
    // даёт float-хвосты вида 12.000000000000002, и строгое `> mrv` дало бы «перегруз»
    // на строке «12 эфф · MRV 12».
    const effective = Math.round((effectiveByMuscle[muscle]?.effectiveSets ?? a.total) * 10) / 10;
    const mev = finalLm?.mev ?? Math.round(lm.mev * mult);
    const mav = finalLm?.mav ?? Math.round(lm.mav * mult);
    const mrv = finalLm?.mrv ?? Math.round(lm.mrv * mult);
    const status = volumeStatusOf(effective, { mev, mav, mrv });
    return {
      muscle,
      totalSets: a.total,
      directSets: effectiveByMuscle[muscle]?.directSets ?? a.total,
      effectiveSets: effective,
      fatigueWeightedSets: Math.round((effectiveByMuscle[muscle]?.fatigueWeightedSets ?? a.total) * 10) / 10,
      тяжSets: a.тяж,
      пампSets: a.памп,
      лёгSets: a.лёг,
      hardSets: a.hard,
      avgRir: a.rirN > 0 ? a.rirSum / a.rirN : 0,
      frequencyPerRotation: Math.round(((freqMapAll[muscle] || 0) / totalWeeks) * 10) / 10,
      mev,
      mav,
      mrv,
      status,
    };
  });
  // Корректировка плеч: косвенная shoulders (от жимов/тяг) распределяется по головкам,
  // иначе передняя дельта всегда 0, а shoulders-generic дублирует per-head.
  // Фикс: гарантируем наличие головок даже если прямых сетов нет, и показываем дробь честно (direct vs effective).
  const shouldersIdx = perMuscle.findIndex((m) => m.muscle === 'shoulders');
  if (shouldersIdx >= 0) {
    const sh = perMuscle[shouldersIdx];
    const shEff = sh.effectiveSets;
    // ПРИБЛИЖЁННОЕ распределение косвенной плечевой нагрузки: 55% front (жимы),
    // 25% rear (тяги), 20% mid — эвристика для отображения, не измеренные доли.
    const dist: Record<string, number> = { delt_front: 0.55, delt_mid: 0.2, delt_rear: 0.25 };
    // гарантируем наличие головок даже если прямых сетов нет (только indirect)
    for (const head of ['delt_front', 'delt_mid', 'delt_rear'] as const) {
      if (!perMuscle.some((m) => m.muscle === head)) {
        const lm = getVolumeLandmarks(level, head) || { mev: 0, mav: 0, mrv: 0 };
        const finalLm = plan.volumeLandmarks?.find((row) => row.group === head);
        const mev = finalLm?.mev ?? Math.round(lm.mev * mult);
        const mav = finalLm?.mav ?? Math.round(lm.mav * mult);
        const mrv = finalLm?.mrv ?? Math.round(lm.mrv * mult);
        const freq = (freqMapAll['shoulders'] || 0) / totalWeeks;
        perMuscle.push({
          muscle: head,
          totalSets: 0,
          directSets: 0,
          effectiveSets: 0,
          fatigueWeightedSets: 0,
          тяжSets: 0,
          пампSets: 0,
          лёгSets: 0,
          hardSets: 0,
          avgRir: 0,
          frequencyPerRotation: Math.round(freq * 10) / 10,
          mev,
          mav,
          mrv,
          status: volumeStatusOf(0, { mev, mav, mrv }),
        });
      }
    }
    for (const m of perMuscle) {
      if (dist[m.muscle] != null) {
        const addEff = shEff * dist[m.muscle]!;
        m.effectiveSets = Math.round((m.effectiveSets + addEff) * 10) / 10;
        // direct остаётся честным (0 если только indirect), чтобы дробь показывала 0/5 и бейдж "косвенная"
        if ((freqMapAll['shoulders'] || 0) > 0) {
          m.frequencyPerRotation =
            Math.round(Math.max(m.frequencyPerRotation, (freqMapAll['shoulders'] || 0) / totalWeeks) * 10) / 10;
        }
        m.status = volumeStatusOf(m.effectiveSets, { mev: m.mev, mav: m.mav, mrv: m.mrv });
      }
    }
    perMuscle.splice(shouldersIdx, 1);
  }
  // Гарантируем наличие всех головок даже если shoulders-generic отсутствует (план без жимов/тяг)
  for (const head of ['delt_front', 'delt_mid', 'delt_rear'] as const) {
    if (!perMuscle.some((m) => m.muscle === head)) {
      const lm = getVolumeLandmarks(level, head) || { mev: 0, mav: 0, mrv: 0 };
      const finalLm = plan.volumeLandmarks?.find((row) => row.group === head);
      const mev = finalLm?.mev ?? Math.round(lm.mev * mult);
      const mav = finalLm?.mav ?? Math.round(lm.mav * mult);
      const mrv = finalLm?.mrv ?? Math.round(lm.mrv * mult);
      perMuscle.push({
        muscle: head,
        totalSets: 0,
        directSets: 0,
        effectiveSets: 0,
        fatigueWeightedSets: 0,
        тяжSets: 0,
        пампSets: 0,
        лёгSets: 0,
        hardSets: 0,
        avgRir: 0,
        frequencyPerRotation: 0,
        mev,
        mav,
        mrv,
        status: volumeStatusOf(0, { mev, mav, mrv }),
      });
    }
  }
  const totalSets = perMuscle.reduce((s, m) => s + m.totalSets, 0);
  const тяжSets = perMuscle.reduce((s, m) => s + m.тяжSets, 0);
  const пампSets = perMuscle.reduce((s, m) => s + m.пампSets, 0);
  const hardSets = perMuscle.reduce((s, m) => s + m.hardSets, 0);
  const rirSum = perMuscle.reduce((s, m) => s + m.avgRir * m.totalSets, 0);
  // P1-3: hard-set cap — ЭВРИСТИКА (Helms 2018, Grgic 2021; не РКИ-порог).
  // advanced=10, intermediate=6, beginner=3.
  const hardCap = level === 'advanced' || level === 'enhanced' ? 10 : level === 'intermediate' ? 6 : 3;
  const hardSetWarning =
    hardSets > hardCap
      ? `⚠ Hard-сетов (RIR<1): ${hardSets} > эвристический кап ${hardCap} для уровня ${level}. Проверьте восстановление (Helms 2018; порог не валидирован в РКИ).`
      : null;
  return {
    perMuscle,
    totalSets,
    тяжPct: totalSets > 0 ? тяжSets / totalSets : 0,
    пампPct: totalSets > 0 ? пампSets / totalSets : 0,
    avgRir: totalSets > 0 ? rirSum / totalSets : 0,
    hardSets,
    hardSetWarning,
    sessionsPerRotation: sessions.length,
    mrvMultiplier: mult,
  };
}
