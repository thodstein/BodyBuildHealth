/**
 * arm-mev-calibration.engine.ts — калибровка базового MEV по факту подходов.
 *
 * Вход — строки `ArmSetFeedbackRow` (контур «план ↔ факт», `arm-set-feedback`).
 * Выход — по каждой канонической арм-мышце: счётчики статусов факта и
 * предлагаемая поправка базового MEV (±1 сет). Чистый детерминированный
 * модуль: без Date.now / Math.random / storage / UI.
 *
 * Правила и пороги — практика/эвристика, НЕ медицинская норма:
 *  - строка учитывается, если у неё есть каноническая арм-мышца и статус
 *    ahead / on_track / behind / missed (`no_data` и битые строки пропускаются);
 *  - чтобы менять MEV, мышце нужно ≥ minRows (по умолчанию 2) факт-строк;
 *  - большинство ahead (ahead ≥ minRows и ahead > behind + missed + on_track) → MEV +1 сет;
 *  - большинство behind/missed (behind + missed ≥ minRows и > ahead + on_track) → MEV −1 сет;
 *  - иначе — MEV без изменений;
 *  - mevBase/mevSuggested — из `ARM_VOLUME_LANDMARKS_DB` (`getArmLandmarks`),
 *    предложение ограничено коридором [0; MRV] (защитный кламп: при текущих
 *    лендмарксах mrv ≥ mev + 4, поэтому шаг ±1 до границ не достаёт).
 */
import type { ArmSetFeedbackRow } from './arm-set-feedback.engine';
import { canonicalizeArmMuscle } from './arm-tendon-sets.engine';
import { getArmLandmarks } from './arm-volume-landmarks.engine';
import { normLevel } from '../volume-landmarks.engine';
import { ARM_MUSCLES, type ArmMuscle } from './arm-types';

export type ArmMevCalibrationStatus = 'raised' | 'kept' | 'lowered' | 'no_data';

export interface ArmMevCalibrationRow {
  muscle: string;
  /** Число учтённых факт-строк мышцы (статусы ahead/on_track/behind/missed). */
  rows: number;
  ahead: number;
  behind: number;
  missed: number;
  onTrack: number;
  status: ArmMevCalibrationStatus;
  deltaSets: number;
  mevBase?: number;
  mevSuggested?: number;
  note: string;
}

export interface ArmMevCalibrationResult {
  perMuscle: ArmMevCalibrationRow[];
  summary: string[];
  rationale: string[];
}

export interface ArmMevCalibrationOptions {
  /** Минимум факт-строк мышцы для пересмотра MEV (по умолчанию 2). */
  minRows?: number;
  /** Уровень для `getArmLandmarks` (по умолчанию intermediate — как normLevel). */
  level?: string;
}

const DEFAULT_MIN_ROWS = 2;
const HEURISTIC_LABEL = 'практика/эвристика, не медицинская норма';

export const ARM_MEV_CALIBRATION_LABEL = HEURISTIC_LABEL;

type DataStatus = 'ahead' | 'on_track' | 'behind' | 'missed';

interface MuscleBucket {
  muscle: ArmMuscle;
  rows: number;
  ahead: number;
  behind: number;
  missed: number;
  onTrack: number;
}

function isDataStatus(value: unknown): value is DataStatus {
  return value === 'ahead' || value === 'on_track' || value === 'behind' || value === 'missed';
}

function parseMinRows(opts: ArmMevCalibrationOptions | null | undefined): number {
  if (!opts || typeof opts !== 'object') return DEFAULT_MIN_ROWS;
  const raw = Number((opts as ArmMevCalibrationOptions).minRows);
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : DEFAULT_MIN_ROWS;
}

function baseRationale(level: string, minRows: number): string[] {
  return [
    `Калибровка MEV по факту подходов — ${HEURISTIC_LABEL}.`,
    `Правило большинства: нужно ≥${minRows} факт-строк на мышцу; ahead ≥ ${minRows} и ahead > behind+missed+on_track → +1 сет, behind+missed ≥ ${minRows} и > ahead+on_track → -1 сет, иначе без изменений (${HEURISTIC_LABEL}).`,
    `mevBase/MRV — ARM_VOLUME_LANDMARKS_DB (getArmLandmarks, уровень ${level}); mevSuggested ограничен [0; MRV] (эвристика).`,
  ];
}

function emptyCalibration(rationale: string[]): ArmMevCalibrationResult {
  return {
    perMuscle: [],
    summary: ['Нет данных факта для калибровки MEV'],
    rationale,
  };
}

/**
 * Калибрует базовый MEV мышц по строкам «план ↔ факт» (`ArmSetFeedbackRow`).
 *
 * Детерминированно (порядок результата — канон `ARM_MUSCLES`) и безопасно для
 * null/битых строк: непонятные мышцы/статусы пропускаются, нет валидных
 * факт-строк — честный пустой результат. Пустой/битый вход не бросает.
 */
export function calibrateArmMevFromFact(
  rows: ArmSetFeedbackRow[] | null | undefined,
  opts?: ArmMevCalibrationOptions | null,
): ArmMevCalibrationResult {
  const minRows = parseMinRows(opts);
  const levelRaw =
    opts && typeof opts === 'object' && typeof (opts as ArmMevCalibrationOptions).level === 'string'
      ? String((opts as ArmMevCalibrationOptions).level)
      : 'intermediate';
  const level = normLevel(levelRaw);
  const rationale = baseRationale(level, minRows);

  const buckets = new Map<ArmMuscle, MuscleBucket>();
  const list: unknown[] = Array.isArray(rows) ? rows : [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const muscle = canonicalizeArmMuscle((raw as any).muscle);
    if (!muscle || !(ARM_MUSCLES as readonly string[]).includes(muscle)) continue;
    const status = (raw as any).status;
    if (!isDataStatus(status)) continue; // no_data и неизвестные статусы пропускаются
    let bucket = buckets.get(muscle);
    if (!bucket) {
      bucket = { muscle, rows: 0, ahead: 0, behind: 0, missed: 0, onTrack: 0 };
      buckets.set(muscle, bucket);
    }
    bucket.rows += 1;
    if (status === 'ahead') bucket.ahead += 1;
    else if (status === 'behind') bucket.behind += 1;
    else if (status === 'missed') bucket.missed += 1;
    else bucket.onTrack += 1;
  }

  if (buckets.size === 0) return emptyCalibration(rationale);

  const ordered = [...buckets.values()].sort((a, b) => {
    const ia = ARM_MUSCLES.indexOf(a.muscle);
    const ib = ARM_MUSCLES.indexOf(b.muscle);
    if (ia !== ib) return ia - ib;
    return a.muscle < b.muscle ? -1 : a.muscle > b.muscle ? 1 : 0;
  });

  const perMuscle: ArmMevCalibrationRow[] = [];
  const summary: string[] = [];

  for (const bucket of ordered) {
    const lm = getArmLandmarks(level, bucket.muscle);
    const mevBase = Math.max(0, Math.round(lm.mev));
    const mrv = Math.max(0, Math.round(lm.mrv));

    let status: ArmMevCalibrationStatus = 'kept';
    let deltaSets = 0;
    let reason: string;

    if (bucket.rows < minRows) {
      reason = `недостаточно факт-строк: ${bucket.rows} < минимума ${minRows}`;
    } else if (bucket.ahead >= minRows && bucket.ahead > bucket.behind + bucket.missed + bucket.onTrack) {
      status = 'raised';
      deltaSets = 1;
      reason = `факт опережает план: ahead ${bucket.ahead} из ${bucket.rows} > behind+missed+on_track ${bucket.behind + bucket.missed + bucket.onTrack}`;
    } else if (
      bucket.behind + bucket.missed >= minRows &&
      bucket.behind + bucket.missed > bucket.ahead + bucket.onTrack
    ) {
      status = 'lowered';
      deltaSets = -1;
      reason = `факт отстаёт/пропуски: behind+missed ${bucket.behind + bucket.missed} из ${bucket.rows} > ahead+on_track ${bucket.ahead + bucket.onTrack}`;
    } else {
      reason = `правило большинства не выполнено (ahead ${bucket.ahead}, behind ${bucket.behind}, missed ${bucket.missed}, on_track ${bucket.onTrack})`;
    }

    const rawSuggested = mevBase + deltaSets;
    // Защитный кламп [0; MRV]: при текущих ARM_VOLUME_LANDMARKS_DB mrv ≥ mev+4,
    // шаг ±1 до границ не достаёт; кламп оставлен на случай смены лендмарксов.
    const cappedHigh = rawSuggested > mrv;
    const mevSuggested = Math.max(0, Math.min(mrv, rawSuggested));
    const capNote = cappedHigh ? `; предложение ограничено MRV ${mrv}` : '';
    const floorNote = rawSuggested < 0 ? '; пол 0 (MEV не может быть отрицательным)' : '';
    const note = `${reason}${capNote}${floorNote} — MEV ${mevBase}→${mevSuggested} (${HEURISTIC_LABEL}).`;

    if (status === 'raised') {
      summary.push(`Калибровка MEV: ${bucket.muscle} +1 сет (факт опережает план)`);
    } else if (status === 'lowered') {
      summary.push(`Калибровка MEV: ${bucket.muscle} -1 сет (факт отстаёт/пропуски — снизить базовый MEV)`);
    } else {
      summary.push(
        `Калибровка MEV: ${bucket.muscle} без изменений (${
          bucket.rows < minRows ? 'мало факт-строк' : 'правило большинства не выполнено'
        })`,
      );
    }

    perMuscle.push({
      muscle: bucket.muscle,
      rows: bucket.rows,
      ahead: bucket.ahead,
      behind: bucket.behind,
      missed: bucket.missed,
      onTrack: bucket.onTrack,
      status,
      deltaSets,
      mevBase,
      mevSuggested,
      note,
    });
  }

  return { perMuscle, summary, rationale };
}
