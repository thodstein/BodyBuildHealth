/**
 * pl-vbt-loop.engine.ts — VBT замкнутый контур для PL (Фаза 6, п.7).
 *
 * ЧТО БЫЛО: VBT в плеере только кричал «потеря скорости 24 % — заканчивайте сет»,
 * но следующий подход всё равно шёл по плану. То есть скорость измерялась, а
 * решение оставалось за человеком, который в зале не считает.
 *
 * ЧТО ЗДЕСЬ: скорость сделанных подходов → рекомендация для СЛЕДУЮЩЕГО подхода
 * (вес и «держать/легче/тяжелее»). Рекомендация никогда не применяется молча —
 * пользователь видит её и нажимает «Применить».
 *
 * ЖЁСТКИЕ ПРАВИЛА (их и держат тесты):
 *  • без записанной скорости И веса пересчёт невозможен — возвращаем no-data,
 *    а не «средние по больнице»;
 *  • одного подхода мало для тренда → hold и честная пометка low confidence;
 *  • вслед за падением скорости вес НИКОГДА не растёт;
 *  • за одно решение вес меняется не больше чем на один шаг диска (2.5 кг,
 *    для лёгких весов < 40 кг — 1 кг);
 *  • «быстрее зоны» ≠ «можно больше»: если скорость между подходами уже падает
 *    (> 3 %), увеличения не будет.
 *
 * ЧЕСТНОСТЬ ЧИСЕЛ: зоны и пороги — справочные ориентиры приложения
 * (Gonzalez-Badillo / Pareja-Blanco), а не персональный замер. Персональный
 * профиль — калибровка LVP (vbt.engine.calibrateLVP), здесь он не подменяется.
 */
import {
  INTENT_ZONES,
  thresholdForIntent,
  velocityLossZone,
  type VBTIntent,
  type VelocityLossThreshold,
} from '../pro/vbt.engine';

/** V-04: качество Velocity Loss для решения ('ok' — принимать, 'low'/'unknown' — игнорировать VL). */
export type VbtVlQuality = 'ok' | 'low' | 'unknown';

/**
 * V-04: порог detectionRate для пригодности Velocity Loss — тот же quality-gate V-01,
 * что в `cv-pipeline` (предупреждение при detectionRate < 0.7; ориентир velocity-lift).
 */
export const VBT_VL_MIN_DETECTION_RATE = 0.7;

export interface VBTSetSample {
  /** Вес подхода, кг (факт, если записан; иначе план). */
  weight: number;
  /** Повторы, если известны — для подписи. */
  reps?: number;
  /** Средняя скорость подхода, м/с (MCV/MPV). */
  velocity: number;
  /** V-04: качество Velocity Loss подхода; 'low'/'unknown' → VL не используется в решении. */
  vlQuality?: VbtVlQuality;
  /** V-04: доля кадров с детекцией трека (0..1, `trackQuality.detectionRate`); порог — `VBT_VL_MIN_DETECTION_RATE`. */
  detectionRate?: number;
}

/** V-04: качество Velocity Loss подхода, полученное из видео-разбора (хаб/плеер). */
export interface VideoVbtQuality {
  vlQuality: VbtVlQuality;
  /** Доля кадров с треком грифа (0..1), если измерима. */
  detectionRate?: number;
}

function clampRate(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : undefined;
}

/**
 * V-04: качество VL из полей результата видео-разбора (`vlQuality` / `trackQuality.detectionRate`).
 * Явный `vlQuality` приоритетнее detectionRate; нет данных о качестве → null (ручной ввод = ok).
 */
export function vbtQualityFromVideo(
  input: { vlQuality?: VbtVlQuality | null; detectionRate?: number | null } | null | undefined,
): VideoVbtQuality | null {
  if (!input || typeof input !== 'object') return null;
  const rate = clampRate(input.detectionRate);
  if (input.vlQuality === 'ok' || input.vlQuality === 'low' || input.vlQuality === 'unknown') {
    return rate != null ? { vlQuality: input.vlQuality, detectionRate: rate } : { vlQuality: input.vlQuality };
  }
  if (rate == null) return null;
  return { vlQuality: rate >= VBT_VL_MIN_DETECTION_RATE ? 'ok' : 'low', detectionRate: rate };
}

/**
 * V-04: качество VL из кадров видео-плеера подхода (`PoseMetrics.frames`).
 * detectionRate = доля кадров с треком грифа (`barNorm`); порог — `VBT_VL_MIN_DETECTION_RATE`.
 * Кадров нет → `unknown` (скорость из видео без измеримого качества: VL не учитываем).
 */
export function vbtQualityFromVideoFrames(
  frames: ReadonlyArray<{ barNorm?: unknown } | null | undefined> | null | undefined,
): VideoVbtQuality {
  if (!Array.isArray(frames) || frames.length === 0) return { vlQuality: 'unknown' };
  let tracked = 0;
  for (const f of frames) {
    if (f && f.barNorm != null) tracked += 1;
  }
  const rate = Math.round((tracked / frames.length) * 1000) / 1000;
  return { vlQuality: rate >= VBT_VL_MIN_DETECTION_RATE ? 'ok' : 'low', detectionRate: rate };
}

export type VBTAdviceAction = 'no-data' | 'hold' | 'decrease' | 'increase';

export interface VBTNextSetAdvice {
  action: VBTAdviceAction;
  /** Рекомендуемый вес следующего подхода; null — данных недостаточно. */
  nextWeight: number | null;
  /** Изменение к плану следующего подхода, кг (0 — без изменений). */
  deltaKg: number;
  /** Падение скорости от первого записанного подхода к последнему, %. */
  dropPct: number;
  /** Порог потери скорости под текущий интент, %. */
  thresholdPct: VelocityLossThreshold;
  /** Справочная зона скорости интента, м/с. */
  zone: { min: number; max: number; ideal: number };
  /** Что произошло — одной строкой, готово для UI. */
  reason: string;
  /** Насколько данным можно верить (сколько подходов со скоростью). */
  confidence: 'none' | 'low' | 'ok';
  /** Сколько подходов использовано. */
  usedSets: number;
  /** V-04: фактическое качество Velocity Loss для решения. */
  vlQuality: VbtVlQuality;
  /** V-04: Velocity Loss проигнорирован в решении (качество low/unknown; dropPct остаётся справочно). */
  vlIgnored: boolean;
  /** V-04: пояснение к качеству VL (для UI); отсутствует, когда VL принят с явным качеством 'ok'. */
  vlQualityNote?: string;
  /** Что пересчёт НЕ делает — для UI. */
  notes: string[];
}

const roundToPlate = (kg: number): number => Math.round(kg / 2.5) * 2.5;
const roundTo = (kg: number, step: number): number => Math.round(kg / step) * step;

/** Шаг веса как в остальном плеере: тяжёлые снаряды — 2.5 кг, лёгкие — 1 кг. */
export function vbtWeightStep(plannedWeight: number): number {
  return plannedWeight >= 40 ? 2.5 : 1;
}

const NOTES: string[] = [
  'Считаем по средней скорости штанги (MCV/MPV). Пиковая скорость завышена — пересчёт пик→средняя делается отдельно, в карточке скорости.',
  'Зоны и порог потери скорости — справочные ориентиры приложения (Gonzalez-Badillo / Pareja-Blanco), а не ваш персональный замер. Персональный профиль — калибровка LVP.',
  'Скорость без веса подхода не используется: без веса пересчёт веса был бы угадыванием.',
  'Velocity Loss используется в решении только при качестве трекинга ok (detectionRate ≥ 0.7 или явный флаг vlQuality=ok); при low/unknown он игнорируется, зоны скорости остаются.',
];

/** V-04: качество VL подхода: явный флаг → detectionRate → обратная совместимость (без флага = ok). */
function resolveSampleVlQuality(
  sample: VBTSetSample,
  override?: VbtVlQuality,
): { quality: VbtVlQuality; explicit: boolean } {
  if (override === 'ok' || override === 'low' || override === 'unknown') return { quality: override, explicit: true };
  if (sample.vlQuality === 'ok' || sample.vlQuality === 'low' || sample.vlQuality === 'unknown') {
    return { quality: sample.vlQuality, explicit: true };
  }
  if (typeof sample.detectionRate === 'number' && Number.isFinite(sample.detectionRate)) {
    return { quality: sample.detectionRate >= VBT_VL_MIN_DETECTION_RATE ? 'ok' : 'low', explicit: true };
  }
  // Ручной ввод скорости / BarPath PRO без CV-трека флага качества не несут — прежнее поведение.
  return { quality: 'ok', explicit: false };
}

function vlQualityNote(quality: VbtVlQuality, explicit: boolean): string | undefined {
  if (quality === 'low') {
    return `Velocity Loss не используется: качество трекинга низкое (detectionRate < ${VBT_VL_MIN_DETECTION_RATE}) — решение только по зонам скорости.`;
  }
  if (quality === 'unknown') {
    return 'Velocity Loss не используется: качество трекинга неизвестно — решение только по зонам скорости.';
  }
  if (!explicit) {
    return 'Качество Velocity Loss не передано (ручной ввод/без CV-трека) — принято как ok (обратная совместимость).';
  }
  return undefined;
}

/**
 * Рекомендация для следующего подхода по скорости уже сделанных.
 *
 * @param samples            сделанные подходы со скоростью (порядок — как в зале)
 * @param plannedNextWeight  вес следующего подхода по плану
 * @param intent             цель тренировки (сила/гипертрофия/мощность/скорость)
 */
export function adviseVBTNextSet(input: {
  samples: VBTSetSample[];
  plannedNextWeight: number;
  intent: VBTIntent;
  /** Переопределить порог (по умолчанию — под интент). */
  threshold?: VelocityLossThreshold;
  /** V-04: качество VL для всего решения (переопределяет качество сэмплов). */
  vlQuality?: VbtVlQuality;
}): VBTNextSetAdvice {
  const planned = Number.isFinite(input.plannedNextWeight) ? Math.max(0, input.plannedNextWeight) : 0;
  const zoneDef = INTENT_ZONES[input.intent] ?? INTENT_ZONES.strength;
  const zone = { min: zoneDef.velocity[0], max: zoneDef.velocity[1], ideal: zoneDef.idealVelocity };
  const thresholdPct = input.threshold ?? thresholdForIntent(input.intent);

  const valid = (input.samples ?? []).filter(
    (s) => s && Number.isFinite(s.velocity) && s.velocity > 0 && Number.isFinite(s.weight) && s.weight > 0,
  );

  // V-04: VL принимается только при качестве ok; low/unknown → VL игнорируется в решении (dropPct справочно).
  const qualities = valid.map((s) => resolveSampleVlQuality(s, input.vlQuality));
  const vlQuality: VbtVlQuality = qualities.some((q) => q.quality === 'low')
    ? 'low'
    : qualities.some((q) => q.quality === 'unknown')
      ? 'unknown'
      : valid.length
        ? 'ok'
        : input.vlQuality === 'low' || input.vlQuality === 'unknown'
          ? input.vlQuality
          : 'unknown';
  const anyExplicit = input.vlQuality !== undefined || qualities.some((q) => q.explicit);
  const vlIgnored = vlQuality !== 'ok' || valid.length === 0;
  const qualityNote = vlQualityNote(vlQuality, anyExplicit);

  const base = {
    deltaKg: 0,
    thresholdPct,
    zone,
    usedSets: valid.length,
    vlQuality,
    vlIgnored,
    ...(qualityNote ? { vlQualityNote: qualityNote } : {}),
    notes: NOTES,
  };

  if (valid.length === 0) {
    return {
      ...base,
      action: 'no-data',
      nextWeight: null,
      dropPct: 0,
      confidence: 'none',
      reason: 'Скорость не записана — пересчёт веса невозможен (нужны скорость и вес хотя бы двух подходов).',
    };
  }

  const step = vbtWeightStep(planned || valid[valid.length - 1].weight);
  const bestVelocity = Math.max(...valid.map((s) => s.velocity));
  const lastVelocity = valid[valid.length - 1].velocity;
  const dropPct = bestVelocity > 0 ? Math.round(((bestVelocity - lastVelocity) / bestVelocity) * 1000) / 10 : 0;

  if (valid.length === 1) {
    return {
      ...base,
      action: 'hold',
      nextWeight: planned,
      dropPct,
      confidence: 'low',
      reason: `Пока один подход со скоростью (${lastVelocity} м/с) — тренда нет, держим план ${planned} кг. Нужен второй подход.`,
    };
  }

  const confidence: 'low' | 'ok' = valid.length >= 3 ? 'ok' : 'low';
  const decreaseStep = Math.max(step, roundToPlate(planned * 0.05));
  const vlSuffix = vlIgnored
    ? ` Velocity Loss не используется (качество трекинга ${vlQuality === 'low' ? 'низкое' : 'неизвестно'}).`
    : '';
  const down = (reason: string, kg: number): VBTNextSetAdvice => ({
    ...base,
    action: 'decrease',
    nextWeight: Math.max(0, roundTo(planned - kg, step)),
    deltaKg: -kg,
    dropPct,
    confidence,
    reason,
  });
  const up = (reason: string): VBTNextSetAdvice => ({
    ...base,
    action: 'increase',
    nextWeight: roundTo(planned + step, step),
    deltaKg: step,
    dropPct,
    confidence,
    reason,
  });
  const hold = (reason: string): VBTNextSetAdvice => ({
    ...base,
    action: 'hold',
    nextWeight: planned,
    deltaKg: 0,
    dropPct,
    confidence,
    reason,
  });

  // 1) Порог потери скорости пробит — только вниз (VL учитывается лишь при качестве ok).
  if (!vlIgnored && dropPct >= thresholdPct) {
    return down(
      `Скорость упала на ${dropPct}% — порог ${thresholdPct}% пробит (${velocityLossZone(dropPct)}). Следующий подход легче на ${decreaseStep} кг, повторы не добиваем.`,
      decreaseStep,
    );
  }
  // 2) Усталость ещё до порога, но тренд уже вниз — увеличивать нечего (тоже VL-решение).
  if (!vlIgnored && dropPct > 8) {
    return down(
      `Скорость падает на ${dropPct}% между подходами — это усталость, а не «легко». Следующий подход легче на ${decreaseStep} кг.`,
      decreaseStep,
    );
  }
  // 3) Заметно быстрее зоны при стабильной скорости (подтверждённой VL) — можно шаг вверх.
  if (lastVelocity > zone.max && !vlIgnored && dropPct <= 3) {
    return up(
      `Скорость ${lastVelocity} м/с выше зоны ${zone.min}–${zone.max} м/с при стабильном тренде (−${dropPct}%) — можно ${step} кг сверху, но только один шаг.`,
    );
  }
  // 4) Медленнее зоны — снаряд тяжёлый для цели (зона скорости остаётся метрикой и без VL).
  if (lastVelocity < zone.min) {
    return down(
      `Скорость ${lastVelocity} м/с ниже зоны ${zone.min}–${zone.max} м/с — снаряд тяжёл для цели «${input.intent}». Следующий подход легче на ${decreaseStep} кг.${vlSuffix}`,
      decreaseStep,
    );
  }
  if (vlIgnored) {
    return hold(
      lastVelocity > zone.max
        ? `Скорость ${lastVelocity} м/с выше зоны ${zone.min}–${zone.max} м/с, но Velocity Loss не принимается (качество трекинга ${vlQuality === 'low' ? 'низкое' : 'неизвестно'}) — без подтверждённого тренда вес не повышаем, держим ${planned} кг.`
        : `Скорость ${lastVelocity} м/с в зоне ${zone.min}–${zone.max} м/с, Velocity Loss не используется (качество трекинга ${vlQuality === 'low' ? 'низкое' : 'неизвестно'}) — держим ${planned} кг.`,
    );
  }

  return hold(
    `Скорость ${lastVelocity} м/с в зоне ${zone.min}–${zone.max} м/с, тренд −${dropPct}% — держим ${planned} кг.`,
  );
}
