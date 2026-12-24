/**
 * cycle-to-plan-parsers.ts — чистые парсеры повторений/процентов/разминки и
 * ББ-фильтр ПЛ/олимпийских движений, вынесенные из `cycle-to-plan.ts`.
 */

import { PCT_FOR_RIR } from '../rir-table';

export interface WorkSetSpec {
  pct: number;
  reps: number;
  rir: number;
  amrap?: boolean;
  restSec?: number;
}

export function replacePLForBB(exName: string, group: string): { name: string; group: string } | null {
  const n = (exName || '').toLowerCase().trim();
  const stripped = n
    .replace(
      /\s+(5\s*\/\s*3\s*\/\s*1|bbb|amrap|размин|warm[- ]?up|тяжел|тяжёл|тяжёлая|тяжелая|средняя|лёгкая|лёг|легк|легкая)(?=\s|$)/g,
      '',
    )
    .replace(/\s*\(.*?\)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const s = stripped || n;

  const isBBPosteriorChain =
    /румынск|rdl|romanian.?deadlift|мёртв.*найк|мёртв.*прям|stiff.?leg|гудмор|good.?morning|гиперэкстенз|обратн.*гипер|reverse.?hyper/i.test(
      s,
    );
  const isDeadliftVariant =
    !isBBPosteriorChain &&
    (/станова|станов/i.test(s) ||
      /^станов/.test(s) ||
      /deadlift|sumo.?deadlift/i.test(s) ||
      (/^(классич|сумо|дефицит|рывков|толчков)/.test(s) && /станова|станов|тяга|deadlift/i.test(s)) ||
      /трап.?гриф|trap.?bar/i.test(s) ||
      /pendlay/i.test(s));
  if (isDeadliftVariant) {
    const g = (group || '').toLowerCase();
    if (g.includes('спин') || g === 'back' || g === 'спина') return { name: 'Тяга штанги в наклоне', group: 'Спина' };
    if (g.includes('бедр') || g.includes('ног') || g === 'legs' || g === 'хамст') {
      return { name: 'Румынская тяга', group: 'Ноги' };
    }
    if (g.includes('верх спины') || g.includes('трапец')) {
      return { name: 'Тяга штанги в наклоне', group: 'Спина' };
    }
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  if (/жим стоя|армейск|ohp|жим над голов|швунг|push.?press|жимовой.?швунг/i.test(s)) {
    return { name: 'Жим гантелей сидя', group: 'Плечи' };
  }
  if (
    n.includes('рывок') ||
    n.includes('толчок') ||
    n.includes('взятие на грудь') ||
    n.includes('подъём на грудь') ||
    n.includes('подъем на грудь') ||
    n.includes('power clean') ||
    n.includes('hang clean') ||
    n.includes('power snatch') ||
    n.includes('clean pull') ||
    n.includes('muscle snatch') ||
    n.includes('power jerk') ||
    n.includes('split jerk') ||
    n.includes('push jerk') ||
    n.includes('clean and jerk') ||
    n.includes('clean & jerk') ||
    n.includes('jerk')
  ) {
    return null;
  }
  if (/пендл|pendlay/i.test(s)) return { name: 'Тяга штанги в наклоне', group: 'Спина' };
  if (/гудмор|good.?morning|наклоны|наклон\s+(?:со|с\s+(?:резин|гант|штанг))/i.test(s)) {
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  if (/rack.?pull|тяга с плинт/i.test(s)) return { name: 'Тяга штанги в наклоне', group: 'Спина' };
  if (/средним хватом|узк|close.?grip|narrow.?grip/i.test(s)) {
    return { name: 'Жим штанги лёжа узким хватом', group: 'Трицепс' };
  }
  if (s === 'жим гантелей' || s === 'жим с гантелями') {
    return { name: 'Жим гантелей лёжа', group: 'Грудь' };
  }
  if (
    n.includes('фермерск') ||
    n.includes('прогулка фермер') ||
    n.includes('farmer walk') ||
    n.includes('прогулка официант') ||
    n.includes('waiter walk') ||
    n.includes('yoke walk') ||
    n.includes('прогулка с коромысл')
  ) {
    return null;
  }
  if (
    n.includes('паллоф') ||
    n.includes('pallof') ||
    n.includes('bird dog') ||
    n.includes('птица-собака') ||
    (n.includes('планк') && !n.includes('боков')) ||
    (n.includes('plank') && !n.includes('side'))
  ) {
    return null;
  }

  const rawN = (exName || '').toLowerCase().trim();
  const isBBPosteriorChainRaw =
    /румынск|rdl|romanian.?deadlift|мёртв.*найк|мёртв.*прям|stiff.?leg|гудмор|good.?morning|гиперэкстенз|обратн.*гипер|reverse.?hyper/i.test(
      rawN,
    );
  const isDeadliftVariantRaw =
    !isBBPosteriorChainRaw &&
    (/станова|станов/i.test(rawN) ||
      /^станов/.test(rawN) ||
      /deadlift|sumo.?deadlift/i.test(rawN) ||
      (/^(классич|сумо|дефицит|рывков|толчков)/.test(rawN) && /станова|станов|тяга|deadlift/i.test(rawN)) ||
      /трап.?гриф|trap.?bar/i.test(rawN) ||
      /pendlay/i.test(rawN));
  if (isDeadliftVariantRaw) {
    const g = (group || '').toLowerCase();
    if (g.includes('спин') || g === 'back' || g === 'спина') return { name: 'Тяга штанги в наклоне', group: 'Спина' };
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  if (/жим стоя|армейск|ohp/i.test(rawN)) return { name: 'Жим гантелей сидя', group: 'Плечи' };
  if (/гудмор|good.?morning|наклоны|наклон\s+(?:со|с\s+(?:резин|гант|штанг))/i.test(rawN)) {
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  return { name: exName, group };
}

export function parseReps(repsStr: string | undefined): number {
  if (!repsStr) return 8;
  const s = String(repsStr).trim();
  if (/^(amrap|max|\d\+)$/i.test(s)) return 5;
  const slash = s.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
  if (slash) return parseInt(slash[1], 10);
  const m = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return Math.round((parseInt(m[1], 10) + parseInt(m[2], 10)) / 2);
  if (/^\d+\+\s*amrap$/i.test(s)) return parseInt(s, 10);
  if (/^\d+\+\d+$/.test(s)) return parseInt(s.split('+')[1], 10);
  const first = s.match(/(\d+)/);
  if (first) return parseInt(first[1], 10);
  return 8;
}

export function parseRepsRange(repsStr: string | undefined): [number, number] {
  if (!repsStr) return [8, 12];
  const s = String(repsStr).trim();
  if (/^(amrap|max|\d\+)$/i.test(s)) return [4, 10];
  const m = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return [parseInt(m[1], 10), parseInt(m[2], 10)];
  const slash = s.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
  if (slash) return [parseInt(slash[3], 10), parseInt(slash[1], 10)];
  const first = s.match(/(\d+)/);
  if (first) {
    const v = parseInt(first[1], 10);
    return [v, v];
  }
  return [8, 12];
}

export function parseWorkSetSpecs(
  ex: {
    name: string;
    sets: number;
    reps: string;
    rpe?: number;
    rir?: number;
    restSec?: number;
    notes?: string;
    progression?: string;
  },
  totalSets: number,
  rirDefault: number,
  intMultWeek: number,
): WorkSetSpec[] {
  const notes = (ex.notes || '') + ' ' + (ex.progression || '');
  const result: WorkSetSpec[] = [];

  const pattern = /(\d+(?:\.\d+)?)\s*%\s*[×x*\-]\s*(\d+)(\+)?/gi;
  const matches: { pct: number; reps: number; amrap: boolean }[] = [];
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(notes)) !== null) {
    matches.push({
      pct: parseFloat(m[1]) / 100,
      reps: parseInt(m[2], 10),
      amrap: !!m[3] || /amrap|max/i.test(notes.slice(m.index, m.index + 40)),
    });
  }
  if (matches.length > 0) {
    for (let i = 0; i < totalSets; i++) {
      const spec = matches[Math.min(i, matches.length - 1)];
      result.push({
        pct: spec.pct,
        reps: spec.reps,
        rir: ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 8)) ?? rirDefault,
        amrap: spec.amrap,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  const rangePattern = /(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*%[^×x*\-]/i;
  const rm = notes.match(rangePattern);
  if (rm) {
    const pctMax = parseFloat(rm[2]) / 100;
    const reps = parseReps(ex.reps);
    for (let i = 0; i < totalSets; i++) {
      result.push({
        pct: pctMax,
        reps,
        rir: ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 7)) ?? rirDefault,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  const simplePct = notes.match(/(\d+(?:\.\d+)?)\s*%\s*(?:tm|1rm|1rm)?\b/i);
  if (simplePct) {
    const pct = parseFloat(simplePct[1]) / 100;
    const reps = parseReps(ex.reps);
    for (let i = 0; i < totalSets; i++) {
      result.push({
        pct,
        reps,
        rir: ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 7)) ?? rirDefault,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  const repsStr = String(ex.reps || '').trim();
  const slashScheme = repsStr.match(/^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/);
  if (slashScheme && totalSets === 3) {
    const repsArr = [parseInt(slashScheme[1], 10), parseInt(slashScheme[2], 10), parseInt(slashScheme[3], 10)];
    const rirFor5 = ex.rir ?? 2;
    const pctFor5 = PCT_FOR_RIR[rirFor5] ?? 0.9;
    const pctProgress = [pctFor5 * 0.78, pctFor5 * 0.86, pctFor5 * 0.94];
    for (let i = 0; i < 3; i++) {
      result.push({
        pct: pctProgress[i],
        reps: repsArr[i],
        rir: Math.max(0, rirFor5 - (i === 2 ? 1 : 0)),
        amrap: i === 2,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  const rir = ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 8)) ?? rirDefault;
  const pctBase = PCT_FOR_RIR[rir] ?? 0.82;
  const pctFinal = Math.max(0.3, Math.min(1.0, pctBase * intMultWeek));
  const reps = parseReps(ex.reps);
  for (let i = 0; i < totalSets; i++) {
    result.push({ pct: pctFinal, reps, rir, restSec: ex.restSec });
  }
  return result;
}

export function parseWarmup(workWeight: number, dayWarmup: string | undefined): { load: number; reps: number }[] {
  const wu: { load: number; reps: number }[] = [];
  if (!dayWarmup || workWeight <= 0) return wu;
  const steps = workWeight <= 60 ? 2 : workWeight <= 100 ? 3 : 4;
  for (let i = 1; i <= steps; i++) {
    const pct = 0.3 + 0.55 * (i / steps);
    wu.push({ load: Math.round(workWeight * pct), reps: Math.max(4, 12 - i * 2) });
  }
  return wu;
}
