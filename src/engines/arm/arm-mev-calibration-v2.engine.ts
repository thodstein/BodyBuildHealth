/**
 * arm-mev-calibration-v2.engine.ts — ARM-R16: 3-сигнальный протокол MEV
 * (pump / soreness / performance) + инференс из дневниковых строк.
 * Результат совместим с ArmMevCalibrationResult (arm-mev-calibration.engine).
 */
import type { ArmMevCalibrationResult, ArmMevCalibrationRow } from './arm-mev-calibration.engine';
import { calibrateArmMevFromFact } from './arm-mev-calibration.engine';
import type { ArmSetFeedbackRow } from './arm-set-feedback.engine';
import { getArmLandmarks } from './arm-volume-landmarks.engine';
import { ARM_MUSCLES } from './arm-types';

export interface ArmMevSignalRow {
  muscle: string;
  /** Насос 0–5 (5 = сильный памп, 0 = отсутствует). */
  pump?: number;
  /** Болезненность/крепатура 0–5 (5 = сильная). */
  soreness?: number;
  /** Работоспособность 0–5 (5 = выше обычного, 0 = провал). */
  performance?: number;
}

export interface ArmMevV2Input {
  signals?: ArmMevSignalRow[];
  diaryRows?: ArmSetFeedbackRow[];
  level?: string;
}

const clamp05 = (n: any): number | null => {
  const x = Number(n);
  if (!Number.isFinite(x)) return null;
  return Math.max(0, Math.min(5, x));
};

/**
 * Эвристика (не валидированная клиническая шкала):
 *  - soreness ≥4 или performance ≤1 → MEV −1 (объём выше переносимости);
 *  - pump ≤1 и soreness ≤2 и performance ≥4 → MEV +1 (стимул недостаточен);
 *  - иначе MEV без изменений.
 * При наличии diaryRows объединяется с существующим калибровочным выводом (большинство голосов).
 */
export function calibrateArmMevV2(input: ArmMevV2Input): ArmMevCalibrationResult {
  const level = String(input?.level || 'intermediate');
  const byMuscle = new Map<string, { pump: number[]; soreness: number[]; perf: number[] }>();
  for (const row of Array.isArray(input?.signals) ? input.signals : []) {
    if (!row || typeof row.muscle !== 'string') continue;
    const m = row.muscle;
    const b = byMuscle.get(m) || { pump: [], soreness: [], perf: [] };
    const p = clamp05(row.pump);
    const s = clamp05(row.soreness);
    const f = clamp05(row.performance);
    if (p != null) b.pump.push(p);
    if (s != null) b.soreness.push(s);
    if (f != null) b.perf.push(f);
    byMuscle.set(m, b);
  }
  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  const signRows = new Map<string, 'raise' | 'lower' | 'keep'>();
  for (const [m, b] of byMuscle) {
    const pump = avg(b.pump);
    const soreness = avg(b.soreness);
    const perf = avg(b.perf);
    if ((soreness != null && soreness >= 4) || (perf != null && perf <= 1)) signRows.set(m, 'lower');
    else if (pump != null && pump <= 1 && (soreness == null || soreness <= 2) && perf != null && perf >= 4)
      signRows.set(m, 'raise');
    else if (pump != null || soreness != null || perf != null) signRows.set(m, 'keep');
  }

  const diary = input?.diaryRows?.length ? calibrateArmMevFromFact(input.diaryRows, { level }) : null;
  const diaryBy = new Map<string, ArmMevCalibrationRow>();
  for (const r of diary?.perMuscle || []) diaryBy.set(r.muscle, r);

  const perMuscle: ArmMevCalibrationRow[] = [];
  for (const m of ARM_MUSCLES) {
    const lm = getArmLandmarks(level, m);
    const s = signRows.get(m);
    const d = diaryBy.get(m);
    let delta = 0;
    let status: ArmMevCalibrationRow['status'] = 'no_data';
    const notes: string[] = [];
    if (s === 'lower') {
      delta = -1;
      status = 'lowered';
      notes.push('сигналы: высокая болезненность/низкая работоспособность → MEV −1');
    } else if (s === 'raise') {
      delta = 1;
      status = 'raised';
      notes.push('сигналы: низкий памп + хорошая работоспособность → MEV +1');
    } else if (d && d.status !== 'no_data') {
      status = d.status;
      delta = d.deltaSets;
      notes.push(`дневник: ${d.status} (${d.deltaSets >= 0 ? '+' : ''}${d.deltaSets})`);
    } else if (s === 'keep') {
      status = 'kept';
      notes.push('сигналы в равновесии → MEV без изменений');
    }
    if (s && d && d.status !== 'no_data' && d.deltaSets !== 0 && s !== 'keep') {
      // согласование: оба голоса, но безопасный приоритет — снижение при расхождении
      const signDelta = s === 'raise' ? 1 : -1;
      if (signDelta !== d.deltaSets) {
        delta = -1;
        status = 'lowered';
        notes.push('расхождение сигналов и дневника → консервативно MEV −1');
      }
    }
    const mevSuggested = Math.max(0, Math.min(lm.mrv, lm.mev + delta));
    perMuscle.push({
      muscle: m,
      rows: s ? 1 : d?.rows || 0,
      ahead: d?.ahead || 0,
      behind: d?.behind || 0,
      missed: d?.missed || 0,
      onTrack: d?.onTrack || 0,
      status,
      deltaSets: delta,
      mevBase: lm.mev,
      mevSuggested,
      note: notes.join('; ') || 'нет данных',
    });
  }

  const summary = perMuscle
    .filter((r) => r.status === 'raised' || r.status === 'lowered')
    .map((r) => `${r.muscle}: MEV ${r.mevBase}→${r.mevSuggested} (${r.status})`);
  return {
    perMuscle,
    summary: summary.length ? summary : ['3-сигнальная калибровка: изменений нет'],
    rationale: [
      'MEV-калибровка v2 (3 сигнала: pump/soreness/performance) — эвристика/практика, не медицинская шкала.',
      ...(diary ? ['Дневниковые строки объединены с сигналами (консервативное согласование).'] : []),
    ],
  };
}
