/**
 * arm-pain-monitor.engine.ts — 24/48ч боль-мониторинг протокола нагрузки ARM
 * (паритет с BB `bb-pain-monitor.engine.ts`, без новых порогов).
 *
 * Источник правила — тот же, что в BB-движке: Silbernagel pain-monitoring model
 * (AJSM 2007; JOSPT 2015; PMC9528703): боль ≤5/10 во время допустима, но на
 * следующее утро должна быть <5; ночная/резкая боль — стоп-нагрузка. Пороги
 * переиспользованы из `bb-pain-monitor.engine.ts` (5/10 и <5 утром), новых
 * медицинских чисел здесь нет.
 *
 * 24/48ч-контур ARM:
 *  - `painBefore` — боль до тренировки (утро/24 ч после прошлой сессии);
 *  - `painDuring` — боль во время/сразу после нагрузки;
 *  - `painNextMorning` — боль на следующее утро (48 ч).
 *
 * Это правило прогрессии нагрузки, НЕ диагноз и НЕ лечение: стойкая боль
 * 2–3 нед — маршрут к врачу. Чистые детерминированные функции: без Date /
 * Math.random / storage / UI.
 */

/** День замера: тренировка, отдых или утренний/вечерний контроль. */
export type ArmPainDay = 'training' | 'rest' | 'morning' | 'evening' | 'next_morning';

export type ArmPainVerdict = 'ok' | 'caution' | 'deload' | 'stop' | 'no_data';

/**
 * Пороги — из BB `bb-pain-monitor.engine.ts` (Silbernagel PMM): во время ≤5/10
 * допустимо, на утро <5 (значит ≥5 — нарушение правила). Шкала 0–10.
 */
export const ARM_PAIN_MONITOR_THRESHOLDS = {
  duringOkMax: 5,
  morningOkBelow: 5,
  scaleMax: 10,
} as const;

export const ARM_PAIN_MONITOR_DISCLAIMER =
  'Правило прогрессии нагрузки (Silbernagel, как в BB pain-monitor): ≤5/10 во время и <5 на следующее утро; это не диагноз и не лечение — при стойкой боли 2–3 нед к врачу';

export interface ArmPainMonitorInput {
  /** Боль до тренировки (утро/24 ч после прошлой), 0–10. */
  painBefore?: number | null;
  /** Боль во время/сразу после нагрузки, 0–10. */
  painDuring?: number | null;
  /** Боль на следующее утро (48 ч), 0–10. */
  painNextMorning?: number | null;
  day?: ArmPainDay | string | null;
  /** Шкала замера (по умолчанию 10 = 0–10); значения приводятся к 0–10. */
  painScale?: number | null;
  /** Ночная боль — красный флаг BB (стоп-нагрузка). */
  nightPain?: boolean;
  /** Резкая боль — красный флаг BB (стоп-нагрузка). */
  sharp?: boolean;
}

export interface ArmPainMonitorResult {
  verdict: ArmPainVerdict;
  /** Можно ли тренироваться сегодня (с учётом вердикта и дня отдыха). */
  shouldTrain: boolean;
  nextStep: string;
  reasons: string[];
  recommendation: string;
}

function numOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function fmt(n: number): string {
  return String(Math.round(n * 10) / 10);
}

const NO_DATA_RECOMMENDATION =
  'Данных боли нет — правило не применено; заполнить боль до/во время/на утро (0–10). ' +
  ARM_PAIN_MONITOR_DISCLAIMER +
  '.';

/**
 * Вердикт по 24/48ч боли (детерминированно). Пороги и формулировки — из BB
 * pain-monitor (Silbernagel PMM): во время >5 → снизить; утро ≥5 → снизить;
 * ночная/резкая боль → стоп; «во время» не замерено → удержать (caution);
 * иначе ok. Пустой вход → no_data (не выдумываем «зелёный»).
 */
export function armPainMonitor(input: ArmPainMonitorInput = {}): ArmPainMonitorResult {
  const src: ArmPainMonitorInput = input && typeof input === 'object' ? input : {};
  const reasons: string[] = [];

  const scaleRaw = numOrNull(src.painScale);
  const scale = scaleRaw != null && scaleRaw > 0 ? scaleRaw : ARM_PAIN_MONITOR_THRESHOLDS.scaleMax;
  // Нечисловые/Infinity/NaN/≤0 значения painScale — честное предупреждение,
  // а не тихое «шкалы нет» (review wave 6).
  if (src.painScale != null && (scaleRaw == null || !(scaleRaw > 0))) {
    reasons.push(`painScale ${String(src.painScale)} некорректен — используется шкала 0–10.`);
  } else if (scaleRaw != null && scale !== ARM_PAIN_MONITOR_THRESHOLDS.scaleMax) {
    reasons.push(`шкала ${fmt(scale)} приведена к 0–10 (пороги BB/Silbernagel заданы в 0–10).`);
  }
  const norm = (v: unknown): number | null => {
    const n = numOrNull(v);
    if (n == null) return null;
    const clamped = Math.max(0, Math.min(scale, n));
    return Math.round((clamped / scale) * 10 * 100) / 100;
  };

  const before = norm(src.painBefore);
  const during = norm(src.painDuring);
  const morning = norm(src.painNextMorning);
  const nightPain = src.nightPain === true;
  const sharp = src.sharp === true;
  const tested = before != null || during != null || morning != null || nightPain || sharp;

  if (!tested) {
    return {
      verdict: 'no_data',
      shouldTrain: false,
      nextStep: 'Заполнить боль до/во время/на утро (0–10) — без замера правило не применяется.',
      reasons: ['Данных боли нет: до/во время/на утро не заполнены — вердикт не выдумывается.', ...reasons],
      recommendation: NO_DATA_RECOMMENDATION,
    };
  }

  if (before != null) reasons.push(`боль до тренировки: ${fmt(before)}/10`);
  if (during != null) reasons.push(`боль во время: ${fmt(during)}/10`);
  if (morning != null) reasons.push(`боль на следующее утро: ${fmt(morning)}/10`);

  const isRestDay = String(src.day || '').toLowerCase() === 'rest';
  const withDay = (step: string): string => (isRestDay ? `День отдыха — тренировки сегодня нет. ${step}` : step);
  if (isRestDay) reasons.push('день отдыха — тренировка сегодня не планируется');

  const respond = (
    verdict: ArmPainVerdict,
    trainsToday: boolean,
    step: string,
    rec: string,
    extraReasons: string[],
  ): ArmPainMonitorResult => ({
    verdict,
    shouldTrain: trainsToday && !isRestDay,
    nextStep: withDay(step),
    reasons: [...reasons, ...extraReasons],
    recommendation: `${rec} ${ARM_PAIN_MONITOR_DISCLAIMER}.`,
  });

  // 1. Красные флаги BB — ночная/резкая боль (стоп-нагрузка до цифр).
  if (nightPain || sharp) {
    const flags = [nightPain ? 'ночная боль' : '', sharp ? 'резкая боль' : ''].filter(Boolean).join(' + ');
    return respond(
      'stop',
      false,
      'Стоп-нагрузка: убрать провоцирующее движение, оставить безболевые варианты; стойкая/ночная/резкая боль — к врачу (это не диагноз).',
      'Стоп-нагрузка: убрать провоцирующее движение, оставить безболевые варианты; ночная/резкая/стойкая боль — к врачу.',
      [`${flags} — красный флаг BB (стоп-нагрузка, не «терпеть»).`],
    );
  }

  // 2. Боль во время >5/10 — красный BB: снизить объём до боли ≤3/10.
  if (during != null && during > ARM_PAIN_MONITOR_THRESHOLDS.duringOkMax) {
    return respond(
      'deload',
      true,
      'Снизить объём/амплитуду/темп до боли ≤3/10, без отказа; перепроверка 3–7 дней; при боли >2 нед — врач.',
      'Снизить объём/амплитуду/темп до боли ≤3/10, без отказа; перепроверка 3–7 дней; при стойкой боли — врач.',
      [
        `боль во время ${fmt(during)}/10 > ${ARM_PAIN_MONITOR_THRESHOLDS.duringOkMax} — красный BB (снизить нагрузку до боли ≤3/10).`,
      ],
    );
  }

  // 3. Боль на следующее утро ≥5/10 — нарушение правила Silbernagel (<5).
  if (morning != null && morning >= ARM_PAIN_MONITOR_THRESHOLDS.morningOkBelow) {
    return respond(
      'deload',
      true,
      'Утро не восстанавливается: срезать объём и вес, сон/питание; перепроверка 3–7 дней.',
      'Утро не восстанавливается: срезать объём и вес, сон/питание; перепроверка 3–7 дней.',
      [
        `боль на утро ${fmt(morning)}/10 ≥ ${ARM_PAIN_MONITOR_THRESHOLDS.morningOkBelow} — красный BB (утро должно быть <5).`,
      ],
    );
  }

  // 4. Боль до тренировки — тот же утренний замер 24ч после прошлой сессии (порог <5).
  if (before != null && before >= ARM_PAIN_MONITOR_THRESHOLDS.morningOkBelow) {
    return respond(
      'deload',
      true,
      'Боль до тренировки ≥5/10: как утро ≥5 в правиле BB — срезать объём и вес; перепроверка 3–7 дней.',
      'Боль до тренировки ≥5/10 трактуется как утренний замер (24ч): срезать объём и вес; перепроверка 3–7 дней.',
      [
        `боль до тренировки ${fmt(before)}/10 ≥ ${ARM_PAIN_MONITOR_THRESHOLDS.morningOkBelow} — трактуется по правилу утра BB (<5).`,
      ],
    );
  }

  // 5. «Во время» не замерено — правило неполное (жёлтый BB).
  if (during == null) {
    return respond(
      'caution',
      true,
      'Удержать объём и вес 3–7 дней (не повышать), замерить боль во время и на утро; затем перепроверка по правилу.',
      'Удержать объём и вес 3–7 дней (не повышать), затем перепроверка по правилу; боль на утро <5 — условие прогрессии.',
      ['«во время» не замерено — правило неполное (жёлтый BB).'],
    );
  }

  // 6. Зелёный BB: во время ≤5/10 (и утро, если замерено, <5; сюда попадаем только с morning <5).
  if (morning == null) {
    reasons.push('утро не замерено — зелёный по BB (днём ≤5), перепроверить утром.');
  }
  return respond(
    'ok',
    true,
    'Можно по плану: прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение.',
    'Нагрузку можно: прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение.',
    [
      `во время ${fmt(during)}/10 ≤ ${ARM_PAIN_MONITOR_THRESHOLDS.duringOkMax} и утро ${morning != null ? `${fmt(morning)}/10 < ${ARM_PAIN_MONITOR_THRESHOLDS.morningOkBelow}` : 'не замерено'} — зелёный BB.`,
    ],
  );
}

const VERDICT_RU: Record<ArmPainVerdict, string> = {
  ok: 'ok (можно)',
  caution: 'caution (удержать)',
  deload: 'deload (снизить)',
  stop: 'stop (стоп-нагрузка)',
  no_data: 'нет данных',
};

/** Компактная строка для UI/экспорта/моста ('' — результата нет). */
export function armPainMonitorNote(result: ArmPainMonitorResult | null | undefined): string {
  if (!result || typeof result !== 'object') return '';
  const verdict = VERDICT_RU[result.verdict] || String(result.verdict || '');
  const reasons =
    Array.isArray(result.reasons) && result.reasons.length ? ` — ${result.reasons.slice(0, 2).join('; ')}` : '';
  return `Боль-мониторинг ARM [${verdict}]: ${result.nextStep}${reasons}`;
}
