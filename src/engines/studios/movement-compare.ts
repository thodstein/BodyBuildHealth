/**
 * movement-compare.ts — JT W12 (SX-05): сравнение сессий «Движения» «до/после».
 *
 * Чистый движок: дельты метрик между двумя сессиями; направление — только как знак
 * (без вердикта «лучше/хуже» для углов, где это неоднозначно). Нет данных → null.
 */
import type { MovementSession } from './movement-store';

export type CompareDir = 'up' | 'down' | 'same' | 'none';

export interface CompareMetric {
  key: string;
  labelRu: string;
  labelEn: string;
  unit: string;
  a: number | null;
  b: number | null;
  /** b − a (null, если нет одного из значений). */
  delta: number | null;
  dir: CompareDir;
  /** true — рост метрики обычно желателен (повторы, ROM); false — снижение (асимметрия, наклон). */
  higherIsBetter: boolean | null;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function metric(
  key: string,
  labelRu: string,
  labelEn: string,
  unit: string,
  a: number | null,
  b: number | null,
  higherIsBetter: boolean | null,
): CompareMetric {
  if (a == null || b == null) {
    return { key, labelRu, labelEn, unit, a, b, delta: null, dir: 'none', higherIsBetter };
  }
  const raw = b - a;
  const delta = Math.round(raw * 100) / 100;
  const dir: CompareDir = Math.abs(delta) < 1e-9 ? 'same' : delta > 0 ? 'up' : 'down';
  return { key, labelRu, labelEn, unit, a, b, delta, dir, higherIsBetter };
}

/** Сравнение метрик двух сессий (b — более поздняя). */
export function compareMovementSessions(a: MovementSession, b: MovementSession): CompareMetric[] {
  const sa = a.summary as Record<string, unknown>;
  const sb = b.summary as Record<string, unknown>;
  const symOf = (s: Record<string, unknown>): number | null => {
    const sym = s.symmetry as { kneeDeltaDeg?: unknown } | undefined;
    return sym ? num(sym.kneeDeltaDeg) : null;
  };
  return [
    metric('kneeMinDeg', 'Мин. угол колена', 'Min knee angle', '°', num(sa.kneeMinDeg), num(sb.kneeMinDeg), null),
    metric('kneeRomDeg', 'ROM колена', 'Knee ROM', '°', num(sa.kneeRomDeg), num(sb.kneeRomDeg), true),
    metric(
      'trunkLeanMaxDeg',
      'Наклон туловища макс.',
      'Max trunk lean',
      '°',
      num(sa.trunkLeanMaxDeg),
      num(sb.trunkLeanMaxDeg),
      false,
    ),
    metric('symmetry', 'Асимметрия колен L/R', 'Knee L/R asymmetry', '°', symOf(sa), symOf(sb), false),
    metric('repCount', 'Повторы', 'Reps', '', num(sa.repCount), num(sb.repCount), true),
    metric(
      'cadenceStepsPerMin',
      'Каденс, шагов/мин',
      'Cadence, steps/min',
      '',
      num(sa.cadenceStepsPerMin),
      num(sb.cadenceStepsPerMin),
      null,
    ),
    metric('meanTempo', 'Темп (конц./эксц.)', 'Tempo (con/ecc)', '', num(sa.meanTempo), num(sb.meanTempo), null),
  ];
}

export function compareHasAnyDelta(metrics: CompareMetric[]): boolean {
  return metrics.some((m) => m.delta != null);
}
