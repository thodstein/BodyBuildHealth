/**
 * arm-warmup.engine.ts — TOP T6b: арм-разминка генератор.
 *
 * Источники: StrengthLog (динамика плечи/локти/кисти + band traction +
 * лёгкие ротации), GoldenGrip (rice-bucket/band/iso + 30% ready-go репетиция).
 * Выдаёт чеклист под сессию (тяж/памп/техника/стол), 8–12 мин.
 * Чистый модуль.
 */

export type WarmupSessionKind = 'heavy' | 'pump' | 'tech' | 'table' | 'grip';

export interface ArmWarmupStep {
  title: string;
  dose: string;
}

export interface ArmWarmup {
  minutes: number;
  steps: ArmWarmupStep[];
  readyGoRehearsal: boolean;
  note: string;
}

export function buildArmWarmup(kind: string = 'heavy'): ArmWarmup {
  const k = String(kind).toLowerCase();
  const base: ArmWarmupStep[] = [
    { title: 'Кардио 3–5 мин', dose: 'лёгкое, до тепла' },
    { title: 'Плечи: махи + вращения + band traction', dose: '2×15' },
    { title: 'Локти: сгибания/разгибания лёгкие', dose: '2×20' },
    { title: 'Кисти: вращения + сгибания/разгибания', dose: '2×20' },
    { title: 'Пронация/супинация с резинкой', dose: '2×15 каждая' },
  ];
  if (k === 'table') {
    return {
      minutes: 12,
      steps: [
        ...base,
        { title: 'Изометрия у стола 50%', dose: '3×10с' },
        { title: 'Ready-go репетиция 30%', dose: '6×3с (только тайминг)' },
      ],
      readyGoRehearsal: true,
      note: 'Стол: 12 мин + iso + 30% ready-go. Без борьбы на разминке.',
    };
  }
  if (k === 'grip') {
    return {
      minutes: 10,
      steps: [...base, { title: 'Rice-bucket', dose: '1 мин' }, { title: 'Рабочий имплемент 50%', dose: '2×8 легко' }],
      readyGoRehearsal: false,
      note: 'Хват: rice-bucket + лёгкий имплемент, экстензоры в конце сессии.',
    };
  }
  if (k === 'tech') {
    return {
      minutes: 8,
      steps: [...base.slice(0, 5)],
      readyGoRehearsal: true,
      note: 'Техника: 8 мин, затем 3–4 спец-дрилла перед базой (StrengthLog).',
    };
  }
  return {
    minutes: 10,
    steps: [...base, { title: 'Разминочные подходы первого упражнения', dose: '2–5 подходов (wrist curl — до 5)' }],
    readyGoRehearsal: false,
    note: 'Тяж/памп: 10 мин + 2–5 разминочных подходов.',
  };
}

/* ── Wave 10: рампа разминки, заминка, мобилити-флоу, предстоловая рутина ──
 * Всё выводится из уже существующих шагов buildArmWarmup и критериев
 * arm-mobility.engine.ts; новых медицинских порогов/доз нет — практика/эвристика.
 */

const WARMUP_KINDS: WarmupSessionKind[] = ['heavy', 'pump', 'tech', 'table', 'grip'];

function normalizeWarmupKind(kind: unknown): WarmupSessionKind {
  const k = String(kind ?? '').toLowerCase();
  return (WARMUP_KINDS as string[]).includes(k) ? (k as WarmupSessionKind) : 'heavy';
}

export interface ArmWarmupPhase {
  name: string;
  minutes: number;
  steps: ArmWarmupStep[];
}

export interface ArmWarmupRamp {
  minutes: number;
  phases: ArmWarmupPhase[];
  note: string;
}

export interface ArmWarmupRoutine {
  minutes: number;
  steps: ArmWarmupStep[];
  note: string;
}

/** Детерминированно раскладывает целые минуты по весам так, чтобы сумма совпала с total. */
function allocateMinutes(total: number, weights: number[]): number[] {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.round(total) : 0;
  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 1));
  const sum = safeWeights.reduce((a, b) => a + b, 0) || 1;
  const raw = safeWeights.map((w) => (safeTotal * w) / sum);
  const out = raw.map((v) => Math.floor(v));
  let rem = safeTotal - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; rem > 0 && order.length > 0; k++, rem--) out[order[k % order.length].i] += 1;
  return out;
}

/** Разминка по фазам (3–4 фазы); сумма минут = buildArmWarmup(kind).minutes. */
export function buildArmWarmupRamp(kind: string = 'heavy'): ArmWarmupRamp {
  const k = normalizeWarmupKind(kind);
  const plan = buildArmWarmup(k);
  const steps = plan.steps;
  const baseSteps = steps.slice(0, 5);
  const extras = steps.slice(5);
  const draft: Array<{ name: string; steps: ArmWarmupStep[] }> = [];
  if (k === 'tech') {
    draft.push(
      { name: 'Пульс и суставы', steps: baseSteps.slice(0, 2) },
      { name: 'Локоть и кисть', steps: baseSteps.slice(2, 4) },
      { name: 'Готовность: пронация/супинация', steps: baseSteps.slice(4) },
    );
  } else if (extras.length >= 2) {
    const names: [string, string] =
      k === 'grip'
        ? ['Хват-активация: rice-bucket', 'Готовность хвата: имплемент 50%']
        : ['Подготовка к столу: изометрия', 'Готовность: ready-go 30%'];
    draft.push(
      { name: 'Пульс и суставы', steps: baseSteps.slice(0, 2) },
      { name: 'Кисть и локоть', steps: baseSteps.slice(2, 5) },
      { name: names[0], steps: [extras[0]] },
      { name: names[1], steps: [extras[1]] },
    );
  } else {
    draft.push(
      { name: 'Пульс и суставы', steps: baseSteps.slice(0, 2) },
      { name: 'Кисть и локоть', steps: baseSteps.slice(2, 5) },
      { name: 'Разминочные подходы', steps: extras.length > 0 ? extras : [] },
    );
  }
  const minutesList = allocateMinutes(
    plan.minutes,
    draft.map((p) => p.steps.length || 1),
  );
  const phases: ArmWarmupPhase[] = draft.map((p, i) => ({
    name: p.name,
    minutes: minutesList[i],
    steps: p.steps.map((s) => ({ ...s })),
  }));
  return {
    minutes: plan.minutes,
    phases,
    note: `${plan.note} Фазы — практика/эвристика по шагам протокола разминки; не медицинская рекомендация.`,
  };
}

/** Заминка: 6 шагов практики (кардио, статика, мобильность, грудной/широчайшие, дыхание). */
export const ARM_COOLDOWN_PROTOCOL: ArmWarmupRoutine = {
  minutes: 6,
  steps: [
    { title: 'Лёгкое кардио 2–3 мин', dose: 'до снижения пульса' },
    { title: 'Статика: сгибатели предплечья', dose: '20–30 с (практика)' },
    { title: 'Статика: разгибатели предплечья', dose: '20–30 с (практика)' },
    { title: 'Мобильность кисти + пронация/супинация', dose: '2×10 плавно' },
    { title: 'Грудной отдел / широчайшие', dose: '2×20–30 с' },
    { title: 'Дыхание', dose: '5–6 медленных циклов' },
  ],
  note: 'Практика/эвристика (StrengthLog/GoldenGrip-линия arm-warmup): без боли, не медицинская рекомендация.',
};

export function buildArmCooldown(kind: string = 'heavy'): ArmWarmupRoutine {
  const k = normalizeWarmupKind(kind);
  const note =
    k === 'grip' || k === 'table'
      ? `${ARM_COOLDOWN_PROTOCOL.note} Экстензоры предплечья — в конце сессии (практика arm-warmup).`
      : ARM_COOLDOWN_PROTOCOL.note;
  return {
    minutes: ARM_COOLDOWN_PROTOCOL.minutes,
    steps: ARM_COOLDOWN_PROTOCOL.steps.map((s) => ({ ...s })),
    note,
  };
}

export type ArmMobilityFocus = 'none' | 'wrist' | 'forearm' | 'elbow';
export type ArmMobilityDrillTarget = 'wrist' | 'forearm' | 'elbow' | 'general';

export interface ArmMobilityDrill {
  title: string;
  dose: string;
  target: ArmMobilityDrillTarget;
}

export interface ArmMobilityFlow {
  focus: string[];
  drills: ArmMobilityDrill[];
  note: string;
}

/** Мобилити-дриллы по фокусу; критерии ROM — из arm-mobility.engine.ts, разминка — из base выше. */
export const ARM_MOBILITY_FLOWS: Record<ArmMobilityFocus, ArmMobilityDrill[]> = {
  none: [
    { title: 'Плечи: махи + вращения + band traction', dose: '2×15', target: 'general' },
    { title: 'Кисти: вращения + сгибания/разгибания', dose: '2×20', target: 'wrist' },
    { title: 'Пронация/супинация с резинкой', dose: '2×15 каждая', target: 'forearm' },
  ],
  wrist: [
    { title: 'Кисти: вращения + сгибания/разгибания', dose: '2×20', target: 'wrist' },
    { title: 'Кисть: сгибание/разгибание ROM (≥80°/≥70°)', dose: '2×10 плавно, без боли', target: 'wrist' },
    { title: 'Cup/rising лёгкий объём', dose: '12–20, RIR≥2', target: 'wrist' },
  ],
  forearm: [
    { title: 'Пронация/супинация с резинкой', dose: '2×15 каждая', target: 'forearm' },
    { title: 'Пронация/супинация ROM (≥80°/≥80°)', dose: '2×10 плавно, без боли', target: 'forearm' },
    { title: 'Pron/sup баланс', dose: '2×15 легко, без боли', target: 'forearm' },
    { title: 'Изометрия лёгкая', dose: '2×10 с, RPE≤6', target: 'forearm' },
  ],
  elbow: [
    { title: 'Локти: сгибания/разгибания лёгкие', dose: '2×20', target: 'elbow' },
    { title: 'Локоть: полное разгибание ROM (без боли)', dose: '2×10 плавно, без боли', target: 'elbow' },
    { title: 'Изометрия лёгкая', dose: '2×10 с, RPE≤6', target: 'elbow' },
  ],
};

const MOBILITY_SPECIFIC_FOCUS: Array<'wrist' | 'forearm' | 'elbow'> = ['wrist', 'forearm', 'elbow'];

function hasOwnKey(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function normalizeMobilityFocus(value: unknown): ArmMobilityFocus {
  const key = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return hasOwnKey(ARM_MOBILITY_FLOWS, key) ? (key as ArmMobilityFocus) : 'none';
}

/**
 * Мобилити-флоу по фокусу + объединение с провалами ROM (fails).
 * Неизвестный фокус / proto-ключи → общий флоу ('none'); дубли по title убираются.
 */
export function buildArmMobilityFlow(
  focus: ArmMobilityFocus | string = 'none',
  opts?: { fails?: Array<'wrist' | 'forearm' | 'elbow'> | null } | null,
): ArmMobilityFlow {
  const primary = normalizeMobilityFocus(focus);
  const keys: Array<'wrist' | 'forearm' | 'elbow'> = [];
  if (primary !== 'none') keys.push(primary);
  const rawFails = opts && Array.isArray(opts.fails) ? opts.fails : [];
  for (const fail of rawFails) {
    const k = typeof fail === 'string' ? fail.trim().toLowerCase() : '';
    if ((MOBILITY_SPECIFIC_FOCUS as string[]).includes(k) && !(keys as string[]).includes(k)) {
      keys.push(k as 'wrist' | 'forearm' | 'elbow');
    }
  }
  const focusKeys: string[] = keys.length > 0 ? keys.slice() : ['none'];
  const seen = new Set<string>();
  const drills: ArmMobilityDrill[] = [];
  for (const key of focusKeys) {
    const flow = hasOwnKey(ARM_MOBILITY_FLOWS, key)
      ? ARM_MOBILITY_FLOWS[key as ArmMobilityFocus]
      : ARM_MOBILITY_FLOWS.none;
    for (const drill of flow) {
      if (seen.has(drill.title)) continue;
      seen.add(drill.title);
      drills.push({ ...drill });
    }
  }
  const note =
    focusKeys.length === 1 && focusKeys[0] === 'none'
      ? 'Общая мобилити-практика (критерии arm-mobility.engine.ts + разминка); без боли, не медицинская рекомендация.'
      : `Мобилити-практика по фокусу [${focusKeys.join(', ')}] (критерии arm-mobility.engine.ts + разминка); без боли, не медицинская рекомендация.`;
  return { focus: focusKeys, drills, note };
}

const tableWarmupSteps = buildArmWarmup('table').steps;

/** Короткая предполётная рутина перед столом (5–8 мин), шаги из buildArmWarmup('table'). */
export const ARM_PRETABLE_ROUTINE: ArmWarmupRoutine = {
  minutes: 6,
  steps: [1, 3, 4, 5, 6].map((i) => ({ ...tableWarmupSteps[i] })),
  note: 'Стол-готовность 6 мин: band traction, кисть, пронация/супинация, изометрия у стола 50% и 30% ready-go — по протоколу разминки у стола; без борьбы, практика/эвристика, не медицинская рекомендация.',
};
