/**
 * arm-adaptive-taper.engine.ts — адаптивный тейпер для арм-пика.
 *
 * Рекомендует режим/длину/множители тейпера по готовности (`ArmReadinessResult`),
 * ACWR (`armAcwrZoneFor` — те же пороги 1.3/1.5, что в `arm-acwr` /
 * `arm-readiness`), окну до старта (`weeksUntilMeet`) и базовой длине
 * (`baseWeeks`, 1..4 как в `buildArmTaperCurve`). Чистый детерминированный
 * модуль: без Date.now / Math.random / storage / UI; пустой/битый вход безопасен.
 *
 * Все множители и правила — практика/эвристика, НЕ медицинская норма:
 *  - standard/extended: объём ×1, интенсивность ×1 (extended +1 неделя);
 *  - deload (yellow / зелёный + ACWR danger): объём ×0.85, интенсивность ×0.95
 *    (0.85 — мягкий срез авторегуляции/цель yellow readiness; 0.95 — reduced
 *    intensity из практики bb-auto-regulation);
 *  - hold (red без elevated ACWR): объём ×0.5, интенсивность ×0.6
 *    (0.5 — жёсткий срез arm-diary-autoreg pain≥7; 0.6 — делоад-интенсивность);
 *  - red + elevated ACWR → усиленный deload: объём ×0.6 (пресет делода
 *    arm-taper 0.6), интенсивность ×0.7 (консервативная эвристика).
 */
import { armAcwrZoneFor, type ArmAcwrZone } from './arm-acwr.engine';
import type { ArmReadinessResult, ArmReadinessStatus } from './arm-readiness.engine';

export type ArmAdaptiveTaperMode = 'standard' | 'deload' | 'hold' | 'extended';

export interface ArmAdaptiveTaperInput {
  readiness?: ArmReadinessResult | null;
  acwr?: number | null;
  weeksUntilMeet?: number | null;
  baseWeeks?: number | null;
}

export interface ArmAdaptiveTaperResult {
  mode: ArmAdaptiveTaperMode;
  weeks: number;
  volumeMult: number;
  intensityMult: number;
  notes: string[];
  rationale: string[];
}

/** Множители — практика/эвристика (не медицинская норма), см. шапку модуля. */
export const ARM_ADAPTIVE_TAPER_MULTIPLIERS = {
  standard: { volumeMult: 1, intensityMult: 1 },
  extended: { volumeMult: 1, intensityMult: 1 },
  deload: { volumeMult: 0.85, intensityMult: 0.95 },
  deloadStrong: { volumeMult: 0.6, intensityMult: 0.7 },
  hold: { volumeMult: 0.5, intensityMult: 0.6 },
} as const;

const HEURISTIC_NOTE = 'практика/эвристика, не медицинская норма';
const DEFAULT_BASE_WEEKS = 1;
const MAX_TAPER_WEEKS = 4;

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function clampBaseWeeks(value: unknown): number {
  const n = toFiniteNumber(value);
  if (n === null) return DEFAULT_BASE_WEEKS;
  return Math.max(1, Math.min(MAX_TAPER_WEEKS, Math.round(n)));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/**
 * Адаптивная рекомендация тейпера (режим, недели, множители объёма/интенсивности).
 *
 * Входы: статус готовности (`red`/`yellow`/`green`), ACWR (зона через
 * `armAcwrZoneFor`), недель до старта и базовая длина окна (1..4). Нет данных
 * готовности и ACWR → стандартный тейпер с честной заметкой; есть ACWR без
 * готовности → тейпер по ACWR. Недели до старта меньше окна → окно ужимается
 * (режим и множители готовности/ACWR сохраняются) с заметкой.
 * `standard` всегда имеет множители 1/1. Никогда не бросает; все решения —
 * практика/эвристика, не медицинская норма.
 */
export function buildArmAdaptiveTaper(input: ArmAdaptiveTaperInput | null | undefined = {}): ArmAdaptiveTaperResult {
  const src: any = input && typeof input === 'object' ? input : {};
  const baseWeeks = clampBaseWeeks(src.baseWeeks);

  const readinessRaw = src.readiness && typeof src.readiness === 'object' ? (src.readiness as any).status : undefined;
  const readinessStatus: ArmReadinessStatus =
    readinessRaw === 'red' || readinessRaw === 'yellow' || readinessRaw === 'green' ? readinessRaw : 'unknown';

  const acwrRaw = toFiniteNumber(src.acwr);
  const acwrValue = acwrRaw !== null && acwrRaw > 0 ? acwrRaw : null;
  const acwrZone: ArmAcwrZone = acwrValue !== null ? armAcwrZoneFor(acwrValue) : 'ok';
  const acwrElevated = acwrZone === 'caution' || acwrZone === 'danger';

  const meetRaw = toFiniteNumber(src.weeksUntilMeet);
  const meetValue = meetRaw !== null && meetRaw >= 0 ? meetRaw : null;

  let mode: ArmAdaptiveTaperMode = 'standard';
  let weeks = baseWeeks;
  let volumeMult = 1;
  let intensityMult = 1;
  const notes: string[] = [];
  const drivers: string[] = [];
  const rationale: string[] = [
    `Адаптивный тейпер — ${HEURISTIC_NOTE}; пороги ACWR — armAcwrZoneFor (arm-acwr), статус готовности — arm-readiness.`,
  ];

  if (readinessStatus === 'red') {
    if (acwrElevated) {
      mode = 'deload';
      volumeMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deloadStrong.volumeMult;
      intensityMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deloadStrong.intensityMult;
      drivers.push(`готовность red + ACWR ${formatNum(acwrValue!)} (зона ${acwrZone}) → усиленный deload`);
      notes.push(
        `Готовность красная + ACWR ${formatNum(acwrValue!)} (${acwrZone}) — усиленный делоад-тейпер: объём ×${volumeMult}, интенсивность ×${intensityMult} (${HEURISTIC_NOTE}).`,
      );
    } else {
      mode = 'hold';
      volumeMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.hold.volumeMult;
      intensityMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.hold.intensityMult;
      drivers.push('готовность red → hold (проверить симптомы/восстановление)');
      notes.push(
        `Готовность красная — режим hold: объём ×${volumeMult}, интенсивность ×${intensityMult}, проверить симптомы/восстановление (${HEURISTIC_NOTE}).`,
      );
    }
  } else if (readinessStatus === 'yellow') {
    mode = 'deload';
    volumeMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.volumeMult;
    intensityMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.intensityMult;
    drivers.push(
      `готовность yellow → deload (мягкий срез${
        acwrValue !== null ? `, ACWR ${formatNum(acwrValue)} зона ${acwrZone}` : ''
      })`,
    );
    notes.push(
      `Готовность жёлтая — делоад-тейпер: объём ×${volumeMult}, интенсивность ×${intensityMult} (${HEURISTIC_NOTE}).`,
    );
  } else if (readinessStatus === 'green') {
    if (acwrZone === 'danger') {
      mode = 'deload';
      volumeMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.volumeMult;
      intensityMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.intensityMult;
      drivers.push(`готовность green + ACWR ${formatNum(acwrValue!)} (зона danger) → deload`);
      notes.push(
        `ACWR ${formatNum(acwrValue!)} в зоне danger при зелёной готовности — делоад-тейпер: объём ×${volumeMult}, интенсивность ×${intensityMult} (${HEURISTIC_NOTE}).`,
      );
    } else if (acwrZone === 'caution') {
      mode = 'extended';
      weeks = Math.min(MAX_TAPER_WEEKS, baseWeeks + 1);
      drivers.push(`готовность green + ACWR ${formatNum(acwrValue!)} (зона caution) → extended (+1 неделя)`);
      notes.push(
        `ACWR ${formatNum(acwrValue!)} в зоне caution при зелёной готовности — тейпер растянут: ${baseWeeks}→${weeks} нед (${HEURISTIC_NOTE}).`,
      );
      if (weeks === baseWeeks) {
        notes.push(`Base-окно уже на максимуме ${MAX_TAPER_WEEKS} нед — дополнительная неделя не добавлена.`);
      }
    } else {
      drivers.push(
        acwrValue !== null
          ? `готовность green, ACWR ${formatNum(acwrValue)} (зона ok) → standard`
          : 'готовность green, ACWR нет данных → standard',
      );
      notes.push(
        acwrValue !== null
          ? 'Готовность зелёная, ACWR в норме — стандартный тейпер.'
          : 'Готовность зелёная, ACWR нет данных — стандартный тейпер.',
      );
    }
  } else {
    if (acwrZone === 'danger') {
      mode = 'deload';
      volumeMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.volumeMult;
      intensityMult = ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.intensityMult;
      drivers.push(`готовность неизвестна, ACWR ${formatNum(acwrValue!)} (зона danger) → deload`);
      notes.push(
        `Готовность неизвестна, но ACWR ${formatNum(acwrValue!)} в зоне danger — делоад-тейпер: объём ×${volumeMult}, интенсивность ×${intensityMult} (${HEURISTIC_NOTE}).`,
      );
    } else if (acwrZone === 'caution') {
      mode = 'extended';
      weeks = Math.min(MAX_TAPER_WEEKS, baseWeeks + 1);
      drivers.push(`готовность неизвестна, ACWR ${formatNum(acwrValue!)} (зона caution) → extended (+1 неделя)`);
      notes.push(
        `Готовность неизвестна, ACWR ${formatNum(acwrValue!)} в зоне caution — тейпер растянут: ${baseWeeks}→${weeks} нед (${HEURISTIC_NOTE}).`,
      );
      if (weeks === baseWeeks) {
        notes.push(`Base-окно уже на максимуме ${MAX_TAPER_WEEKS} нед — дополнительная неделя не добавлена.`);
      }
    } else {
      drivers.push(
        acwrValue !== null
          ? `готовность неизвестна, ACWR ${formatNum(acwrValue)} (зона ok) → standard`
          : 'нет данных готовности/ACWR → standard',
      );
      notes.push(
        acwrValue !== null
          ? `нет данных готовности — тейпер по ACWR (зона ${acwrZone})`
          : 'нет данных готовности/ACWR — стандартный тейпер',
      );
    }
  }

  if (meetValue !== null) {
    if (meetValue < weeks) {
      const oldWeeks = weeks;
      const clamped = Math.max(1, meetValue);
      notes.push(
        `до старта ${formatNum(meetValue)} нед — окно ужато с ${oldWeeks} до ${formatNum(clamped)} нед (режим ${mode} и множители готовности/ACWR сохранены).`,
      );
      drivers.push(
        `weeksUntilMeet ${formatNum(meetValue)} < ${oldWeeks} → clamp до ${formatNum(clamped)} нед, режим ${mode} сохранён`,
      );
      weeks = clamped;
    } else {
      notes.push(`До старта ${formatNum(meetValue)} нед — окно тейпера ${weeks} нед помещается.`);
    }
  }

  // Инвариант: standard всегда без срезов (1/1); режимы среза задают множители выше.
  if (mode === 'standard') {
    volumeMult = 1;
    intensityMult = 1;
  }

  notes.push(
    `Итог: режим ${mode}, ${weeks} нед, объём ×${round2(volumeMult)}, интенсивность ×${round2(intensityMult)}.`,
  );
  rationale.push(
    `Входы: готовность ${readinessStatus}; ACWR ${
      acwrValue !== null ? `${formatNum(acwrValue)} (зона ${acwrZone})` : 'нет данных'
    }; недель до старта ${meetValue !== null ? formatNum(meetValue) : 'нет данных'}; baseWeeks ${baseWeeks}.`,
  );
  for (const driver of drivers) rationale.push(`Драйвер: ${driver} (${HEURISTIC_NOTE}).`);
  rationale.push(
    `Итог: mode ${mode}, weeks ${weeks}, volumeMult ${round2(volumeMult)}, intensityMult ${round2(intensityMult)}.`,
  );

  return {
    mode,
    weeks,
    volumeMult: round2(volumeMult),
    intensityMult: round2(intensityMult),
    notes,
    rationale,
  };
}
