/**
 * safe-zone.ts — режим «Травмы и суставные ограничения» (ТЗ 7.7): ужесточение
 * безопасных порогов, подсветка опасных фаз и рекомендации в границах реабилитации.
 */
import { clamp } from './kinematics';
import { FULL_BODY_JOINT_IDS } from './full-body';
import type { SimulationCurve, SimulationFrame } from './simulator';
import type { ExerciseBiomechanicsConfig, FullBodyJointKey, MobilityLimits, RehabRestrictions } from './types';

export interface SafeZoneLimits {
  maxShearForceRehabN: number;
  maxCompressionRehabN: number;
  maxKneeFlexionRehabDeg: number;
  maxKneeValgusDeg: number;
  maxHeelLiftCm: number;
  maxPfjRehabN: number;
}

export interface SafeZonePhaseFlag {
  phasePct: number;
  codes: Array<'L4_L5_SHEAR' | 'L4_L5_COMPRESSION' | 'KNEE_FLEXION' | 'KNEE_VALGUS' | 'HEEL_LIFT' | 'PFJ_LOAD'>;
  shearN?: number;
  compressionN?: number;
  kneeFlexionDeg?: number;
  kneeValgusDeg?: number;
  heelLiftCm?: number;
  pfjN?: number;
  message: string;
}

/** Унифицированный сэмпл фазы (симулятор или видео-телеметрия) для проверки Safe Zone. */
export interface SafeZoneSample {
  phasePct: number;
  shearN: number;
  compressionN: number;
  kneeFlexionDeg: number;
  pfjN: number;
  /** Фронтальная варус/вальгус-проекция (из CV); отсутствует в сагиттальном симуляторе. */
  kneeValgusDeg?: number;
  /** Подъём пятки, см (из CV); отсутствует в симуляторе. */
  heelLiftCm?: number;
}

export interface SafeZoneEvaluation {
  active: boolean;
  zones: RehabRestrictions['zones'];
  limits: SafeZoneLimits;
  flags: SafeZonePhaseFlag[];
  worstPhase: SafeZonePhaseFlag | null;
  passed: boolean;
  message: string;
  advice: string[];
}

export const DEFAULT_SAFE_ZONE_LIMITS: SafeZoneLimits = {
  maxShearForceRehabN: 1200,
  maxCompressionRehabN: 6000,
  maxKneeFlexionRehabDeg: 95,
  maxKneeValgusDeg: 5,
  maxHeelLiftCm: 1.5,
  maxPfjRehabN: 3500,
};

/** Применяет пользовательские лимиты и ужесточение по активным зонам патологий к базе. */
function applyRehabRestrictionsToLimits(base: SafeZoneLimits, restrictions?: RehabRestrictions | null): SafeZoneLimits {
  if (!restrictions) return base;
  const limits = { ...base };
  if (restrictions.maxShearForceRehabN != null)
    limits.maxShearForceRehabN = Math.min(
      limits.maxShearForceRehabN,
      clamp(restrictions.maxShearForceRehabN, 400, 1800),
    );
  if (restrictions.maxCompressionRehabN != null)
    // Как и остальные пользовательские лимиты, не ослабляет базу (Math.min): зажим 1500–8000 и ужесточение.
    limits.maxCompressionRehabN = Math.min(
      limits.maxCompressionRehabN,
      clamp(restrictions.maxCompressionRehabN, 1500, 8000),
    );
  if (restrictions.maxKneeFlexionRehabDeg != null)
    limits.maxKneeFlexionRehabDeg = Math.min(
      limits.maxKneeFlexionRehabDeg,
      clamp(restrictions.maxKneeFlexionRehabDeg, 40, 120),
    );
  const zones = new Set(restrictions.zones ?? []);
  if (zones.has('L4_L5') || zones.has('L5_S1')) {
    limits.maxShearForceRehabN = Math.min(limits.maxShearForceRehabN, 1200);
    limits.maxCompressionRehabN = Math.min(limits.maxCompressionRehabN, 5500);
  }
  if (zones.has('PATELLOFEMORAL')) {
    limits.maxKneeFlexionRehabDeg = Math.min(limits.maxKneeFlexionRehabDeg, 95);
    limits.maxPfjRehabN = Math.min(limits.maxPfjRehabN, 3000);
  }
  if (zones.has('KNEE')) {
    limits.maxKneeFlexionRehabDeg = Math.min(limits.maxKneeFlexionRehabDeg, 100);
    limits.maxPfjRehabN = Math.min(limits.maxPfjRehabN, 3500);
  }
  return limits;
}

/** Ужесточает лимиты по активным зонам патологий. */
export function resolveSafeZoneLimits(
  exercise: ExerciseBiomechanicsConfig,
  restrictions?: RehabRestrictions | null,
): SafeZoneLimits {
  const base: SafeZoneLimits = {
    ...DEFAULT_SAFE_ZONE_LIMITS,
    maxShearForceRehabN: exercise.rehab_safe_limits.max_shear_force_rehab_newtons,
    maxKneeFlexionRehabDeg: exercise.rehab_safe_limits.max_knee_flexion_rehab_deg,
  };
  return applyRehabRestrictionsToLimits(base, restrictions);
}

/** Ядро оценки Safe Zone по унифицированным сэмплам (симулятор + CV-телеметрия). */
export function evaluateSafeZoneSamples(
  samples: SafeZoneSample[],
  limits: SafeZoneLimits,
  active: boolean,
  zones: RehabRestrictions['zones'],
): SafeZoneEvaluation {
  const flags: SafeZonePhaseFlag[] = [];
  if (active) {
    for (const f of samples) {
      const codes: SafeZonePhaseFlag['codes'] = [];
      const shear = f.shearN;
      const comp = f.compressionN;
      const kneeFlex = f.kneeFlexionDeg;
      const pfj = f.pfjN;
      if (shear > limits.maxShearForceRehabN) codes.push('L4_L5_SHEAR');
      if (comp > limits.maxCompressionRehabN) codes.push('L4_L5_COMPRESSION');
      if (kneeFlex > limits.maxKneeFlexionRehabDeg) codes.push('KNEE_FLEXION');
      if (typeof f.kneeValgusDeg === 'number' && f.kneeValgusDeg > limits.maxKneeValgusDeg) codes.push('KNEE_VALGUS');
      if (typeof f.heelLiftCm === 'number' && f.heelLiftCm > limits.maxHeelLiftCm) codes.push('HEEL_LIFT');
      if (pfj > limits.maxPfjRehabN) codes.push('PFJ_LOAD');
      if (codes.length) {
        const messages: string[] = [];
        if (codes.includes('L4_L5_SHEAR'))
          messages.push(`сдвиг L4–L5 ${Math.round(shear)} Н > ${limits.maxShearForceRehabN} Н`);
        if (codes.includes('L4_L5_COMPRESSION'))
          messages.push(`компрессия L4–L5 ${Math.round(comp)} Н > ${limits.maxCompressionRehabN} Н`);
        if (codes.includes('KNEE_FLEXION'))
          messages.push(`сгибание колена ${Math.round(kneeFlex)}° > ${limits.maxKneeFlexionRehabDeg}°`);
        if (codes.includes('KNEE_VALGUS'))
          messages.push(`вальгус колена ${Math.round(f.kneeValgusDeg!)}° > ${limits.maxKneeValgusDeg}°`);
        if (codes.includes('HEEL_LIFT'))
          messages.push(`подъём пятки ${f.heelLiftCm!.toFixed(1)} см > ${limits.maxHeelLiftCm} см`);
        if (codes.includes('PFJ_LOAD')) messages.push(`PFJ ${Math.round(pfj)} Н > ${limits.maxPfjRehabN} Н`);
        flags.push({
          phasePct: f.phasePct,
          codes,
          shearN: Math.round(shear),
          compressionN: Math.round(comp),
          kneeFlexionDeg: Math.round(kneeFlex),
          kneeValgusDeg: typeof f.kneeValgusDeg === 'number' ? Math.round(f.kneeValgusDeg * 10) / 10 : undefined,
          heelLiftCm: typeof f.heelLiftCm === 'number' ? Math.round(f.heelLiftCm * 10) / 10 : undefined,
          pfjN: Math.round(pfj),
          message: `Фаза ${Math.round(f.phasePct)}%: ${messages.join('; ')}`,
        });
      }
    }
  }
  const worstPhase = flags.length ? flags.reduce((w, f) => (severity(f) > severity(w) ? f : w), flags[0]) : null;
  const advice: string[] = [];
  if (flags.some((f) => f.codes.includes('KNEE_FLEXION')))
    advice.push('Ограничь глубину до безопасного угла сгибания колена (Safe Zone) и добавь ягодично-задний наклон');
  if (flags.some((f) => f.codes.includes('KNEE_VALGUS')))
    advice.push('Контролируй вальгус колена: разведи колени по линии стоп, снизь вес и включи ягодичную активацию');
  if (flags.some((f) => f.codes.includes('HEEL_LIFT')))
    advice.push('Пятка отрывается: добавь мобильность голеностопа/каблук или сузь глубину до стабильной опоры');
  if (flags.some((f) => f.codes.includes('L4_L5_SHEAR')))
    advice.push('Снизь наклон корпуса и сдвиговую нагрузку: проверь What-If (High-Bar/каблук/ширина) или уменьши вес');
  if (flags.some((f) => f.codes.includes('PFJ_LOAD')))
    advice.push('Разгрузи надколенник: уменьши глубину/темп, используй ягодичный доминирующий подход');
  if (!flags.length && active) advice.push('Текущая техника в пределах реабилитационной зоны');
  if (!active) advice.push('Safe Zone не активен — включите зоны патологий в профиле для ужесточения порогов');
  return {
    active,
    zones,
    limits,
    flags,
    worstPhase,
    passed: flags.length === 0,
    message: flags.length
      ? `Safe Zone: ${flags.length} опасных фаз — ${worstPhase?.message ?? ''}`
      : active
        ? 'Safe Zone: техника в безопасном коридоре'
        : 'Safe Zone выключен',
    advice,
  };
}

/** Флаги опасных фаз для всей кривой симулятора. */
export function evaluateSafeZoneFrames(
  exercise: ExerciseBiomechanicsConfig,
  frames: SimulationFrame[],
  restrictions?: RehabRestrictions | null,
): SafeZoneEvaluation {
  const active = !!(restrictions && (restrictions.active ?? (restrictions.zones?.length ?? 0) > 0));
  const zones = restrictions?.zones ?? [];
  const limits = resolveSafeZoneLimits(exercise, restrictions);
  const samples: SafeZoneSample[] = frames.map((f) => ({
    phasePct: f.phasePct,
    shearN: f.dynamics.l4l5.shearN,
    compressionN: f.dynamics.l4l5.compressionN,
    kneeFlexionDeg: 180 - f.pose.angles.kneeDeg,
    pfjN: f.dynamics.knee.pfjN,
  }));
  return evaluateSafeZoneSamples(samples, limits, active, zones);
}

/**
 * Safe Zone по видео-телеметрии (CV): добавляет фронтальные флаги вальгуса колена и
 * подъёма пятки, которых нет в сагиттальной модели симулятора.
 */
export function evaluateSafeZoneTelemetry(
  exercise: ExerciseBiomechanicsConfig,
  frames: Array<{
    phasePct: number;
    kneeValgusDeg?: number;
    heelLiftCm?: number;
    angles?: Partial<Record<string, number>>;
    dynamics?: {
      l4l5?: { shearN?: number; compressionN?: number };
      knee?: { pfjN?: number };
    };
  }>,
  restrictions?: RehabRestrictions | null,
): SafeZoneEvaluation {
  const active = !!(restrictions && (restrictions.active ?? (restrictions.zones?.length ?? 0) > 0));
  const zones = restrictions?.zones ?? [];
  const limits = resolveSafeZoneLimits(exercise, restrictions);
  const samples: SafeZoneSample[] = frames.map((f) => {
    const kneeDeg = f.angles?.KNEE;
    return {
      phasePct: f.phasePct,
      shearN: f.dynamics?.l4l5?.shearN ?? 0,
      compressionN: f.dynamics?.l4l5?.compressionN ?? 0,
      kneeFlexionDeg: typeof kneeDeg === 'number' && Number.isFinite(kneeDeg) ? 180 - kneeDeg : 0,
      pfjN: f.dynamics?.knee?.pfjN ?? 0,
      kneeValgusDeg: typeof f.kneeValgusDeg === 'number' ? Math.abs(f.kneeValgusDeg) : undefined,
      heelLiftCm: f.heelLiftCm,
    };
  });
  return evaluateSafeZoneSamples(samples, limits, active, zones);
}

/**
 * Кадр полного тела для Safe Zone. Углы — в конвенции включённого угла каталога/спецификаций
 * полного тела (`KNEE` 180° = прямая нога, как в `step-up.spec.json` / `straight-punch.spec.json`).
 */
export interface FullBodySafeZoneFrame {
  phasePct: number;
  /** Углы суставов полного тела (включённый угол: KNEE 180 = разогнуто, меньше = сгибание). */
  jointAngles?: Partial<Record<FullBodyJointKey, number>>;
  /** Сдвиг L4–L5, Н (если посчитан). */
  shearN?: number;
  /** Компрессия L4–L5, Н (если посчитана). */
  compressionN?: number;
  /** Нагрузка на пателлофеморальный сустав, Н (если посчитана). */
  pfjN?: number;
  /** Вальгус колена, градусы (знак игнорируется). */
  kneeValgusDeg?: number;
  /** Отрыв пятки, см. */
  heelLiftCm?: number;
}

export interface FullBodySafeZoneResult extends SafeZoneEvaluation {
  /** Суставы, для которых в кадрах были данные и применены лимиты (в порядке каталога). */
  assessedJoints: FullBodyJointKey[];
  /** Остальные суставы каталога полного тела: порогов нет, это не PASS. */
  unassessedJoints: FullBodyJointKey[];
  /** Честная пометка о границах оценки (скрининг, не диагноз). */
  noteRu: string;
}

const FULL_BODY_SAFE_ZONE_NOTE_RU =
  'Safe Zone полного тела: оценены только суставы с заданными лимитами (колено — сгибание/вальгус, голеностоп — отрыв пятки, L4–L5/PFJ — при наличии сил); остальные суставы каталога помечены unassessed (порогов нет, это не PASS). Скрининг, не диагноз.';

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function finiteOr(v: unknown, fallback: number): number {
  return isFiniteNumber(v) ? v : fallback;
}

/** База DEFAULT_SAFE_ZONE_LIMITS + валидные конечные перекрытия из baseLimits (без конфига упражнения). */
function baseSafeZoneLimitsWithOverrides(baseLimits?: Partial<SafeZoneLimits> | null): SafeZoneLimits {
  const merged: SafeZoneLimits = { ...DEFAULT_SAFE_ZONE_LIMITS };
  if (baseLimits) {
    for (const key of Object.keys(DEFAULT_SAFE_ZONE_LIMITS) as Array<keyof SafeZoneLimits>) {
      const v = baseLimits[key];
      if (typeof v === 'number' && Number.isFinite(v)) merged[key] = v;
    }
  }
  return merged;
}

/**
 * Safe Zone по кадрам полного тела. Конвенция углов — включённый угол каталога/спецификаций
 * полного тела (`KNEE` 180° = разогнуто), поэтому сгибание колена = `max(0, 180 − jointAngles.KNEE)`
 * — та же конвенция, что в `evaluateSafeZoneTelemetry`. Лимиты: `DEFAULT_SAFE_ZONE_LIMITS` +
 * `baseLimits`, затем пользовательские ограничения и ужесточение по зонам (как в `resolveSafeZoneLimits`).
 * Оцениваются ТОЛЬКО суставы с существующими лимитами: колено (сгибание/вальгус), голеностоп
 * (отрыв пятки), L4–L5 (сдвиг/компрессия), пателлофеморальный сустав (PFJ). Остальные суставы
 * каталога (35 id) перечислены в `unassessedJoints` — порогов для них нет, это не PASS.
 * При `active=false` (Safe Zone выключен) лимиты не применялись: `assessedJoints` пуст, все 35 id — в
 * `unassessedJoints`. Скрининг, не диагноз. Не бросает на пустых/битых данных.
 */
export function evaluateFullBodySafeZone(
  frames: FullBodySafeZoneFrame[],
  restrictions?: RehabRestrictions | null,
  baseLimits?: Partial<SafeZoneLimits> | null,
): FullBodySafeZoneResult {
  const list: FullBodySafeZoneFrame[] = Array.isArray(frames) ? frames : [];
  const active = !!(restrictions && (restrictions.active ?? (restrictions.zones?.length ?? 0) > 0));
  const zones = restrictions?.zones ?? [];
  const limits = applyRehabRestrictionsToLimits(baseSafeZoneLimitsWithOverrides(baseLimits), restrictions);
  const assessed = new Set<FullBodyJointKey>();
  const samples: SafeZoneSample[] = list.map((f) => {
    const frame: Partial<FullBodySafeZoneFrame> = f ?? {};
    const angles = frame.jointAngles;
    const knee = angles?.KNEE;
    if (isFiniteNumber(knee)) assessed.add('KNEE');
    if (isFiniteNumber(frame.kneeValgusDeg)) assessed.add('KNEE');
    if (isFiniteNumber(frame.heelLiftCm)) assessed.add('ANKLE');
    if (isFiniteNumber(frame.shearN) || isFiniteNumber(frame.compressionN)) assessed.add('LUMBAR_L4_L5');
    if (isFiniteNumber(frame.pfjN)) assessed.add('PATELLOFEMORAL');
    return {
      phasePct: finiteOr(frame.phasePct, 0),
      shearN: finiteOr(frame.shearN, 0),
      compressionN: finiteOr(frame.compressionN, 0),
      kneeFlexionDeg: isFiniteNumber(knee) ? Math.max(0, 180 - knee) : 0,
      pfjN: finiteOr(frame.pfjN, 0),
      kneeValgusDeg: isFiniteNumber(frame.kneeValgusDeg) ? Math.abs(frame.kneeValgusDeg) : undefined,
      heelLiftCm: isFiniteNumber(frame.heelLiftCm) ? frame.heelLiftCm : undefined,
    };
  });
  const evaluation = evaluateSafeZoneSamples(samples, limits, active, zones);
  const catalog = FULL_BODY_JOINT_IDS as readonly FullBodyJointKey[];
  // Safe Zone выключен → лимиты не применялись, никто не оценён (не PASS).
  const assessedJoints = active ? catalog.filter((j) => assessed.has(j)) : [];
  const unassessedJoints = active ? catalog.filter((j) => !assessed.has(j)) : [...catalog];
  return {
    ...evaluation,
    assessedJoints,
    unassessedJoints,
    noteRu: FULL_BODY_SAFE_ZONE_NOTE_RU,
  };
}

function severity(f: SafeZonePhaseFlag): number {
  let s = 0;
  if (f.codes.includes('L4_L5_SHEAR')) s += 4;
  if (f.codes.includes('L4_L5_COMPRESSION')) s += 3;
  if (f.codes.includes('PFJ_LOAD')) s += 3;
  if (f.codes.includes('KNEE_VALGUS')) s += 2;
  if (f.codes.includes('KNEE_FLEXION')) s += 2;
  if (f.codes.includes('HEEL_LIFT')) s += 1;
  return s;
}

export function evaluateSafeZoneCurve(
  exercise: ExerciseBiomechanicsConfig,
  curve: SimulationCurve,
  restrictions?: RehabRestrictions | null,
): SafeZoneEvaluation {
  return evaluateSafeZoneFrames(exercise, curve.frames, restrictions);
}

/** Модификация ограничений мобильности с реабилитационными лимитами. */
export function clampMobilityForRehab(
  mobility: MobilityLimits,
  restrictions?: RehabRestrictions | null,
): MobilityLimits {
  if (!restrictions?.active) return mobility;
  const hasKnee = restrictions.zones?.some((z) => z === 'PATELLOFEMORAL' || z === 'KNEE');
  if (!hasKnee) return mobility;
  return { ...mobility, hipFlexionMaxDeg: Math.min(mobility.hipFlexionMaxDeg, 100) };
}

/** Безопасный порог сдвига для UI/скоринга. */
export function rehabShearLimitOrDefault(
  exercise: ExerciseBiomechanicsConfig,
  restrictions?: RehabRestrictions | null,
): number {
  return restrictions?.active
    ? resolveSafeZoneLimits(exercise, restrictions).maxShearForceRehabN
    : exercise.error_rules.max_shear_force_newtons;
}
