/**
 * strength-sport-attempts.engine.ts — план 6 попыток ТА (3 рывок + 3 толчок).
 * Изолировано от lms/competition-attempts (порт с WL-спецификой).
 * Источники: IWF TCRR 2025 §6.6.2-6.6.5 (шаг 1 кг, +1 кг после удачной попытки,
 * 20-кг правило заявки), Catalyst Athletics (Greg Everett, 2016) — opener/jumps,
 * Torokhtiy 92/97/102%, Sinclair 2024 + Robi.
 */
import { calcSinclair, getIWFCategoryForAge, calcRobi } from './strength-sport-finalize.engine';
export type WLStrategy = 'conservative' | 'balanced' | 'aggressive';

export const WL_STRATEGY_PCT: Record<WLStrategy, { opener: number; second: number; third: number }> = {
  conservative: { opener: 0.9, second: 0.95, third: 1.0 },
  balanced: { opener: 0.92, second: 0.97, third: 1.02 },
  aggressive: { opener: 0.93, second: 0.98, third: 1.02 },
};

/** IWF TCRR 2025 §6.6.2: минимальный шаг веса штанги — 1 кг. */
export const IWF_MIN_INCREMENT_KG = 1;
/** IWF TCRR 2025 §6.6.5: сумма первых попыток ≥ заявленного тотала −20 кг. */
export const IWF_ENTRY_TOTAL_MARGIN_KG = 20;

export const WL_STRATEGY_LABEL: Record<WLStrategy, string> = {
  conservative: 'Консервативная',
  balanced: 'Сбалансированная',
  aggressive: 'Агрессивная',
};

export const WL_STRATEGY_PCT_LABEL: Record<WLStrategy, string> = {
  conservative: '90/95/100%',
  balanced: '92/97/102%',
  aggressive: '93/98/102%',
};

export const WL_WARMUP_STEPS = [0.5, 0.65, 0.75, 0.85, 0.9];

/**
 * Доля зачёта попыток у медалистов IWF ЧМ 2011-2023 (рывок / толчок), проценты.
 * Источник: Erdağı K., Işık B., Özbay E. Sci Rep 2024;14:28076 (PMID 39543189),
 * Table 6 (мужчины, лёгкие/средние веса: 1-я 80.0-87.5 / 84.0-90.8,
 * 2-я 74.7-77.5 / 66.7-79.2, 3-я 48.0-63.9 / 43.8-50.9). Table 3 (медалисты
 * в среднем по всем попыткам): рывок 70.6-80.2, толчок 68.2-81.1.
 * Это ориентир элиты, а не прогноз конкретной попытки: в UI показываем диапазон.
 */
export const WL_ATTEMPT_SUCCESS_BANDS: Array<{
  attempt: 1 | 2 | 3;
  snatch: [number, number];
  cleanJerk: [number, number];
}> = [
  { attempt: 1, snatch: [80, 88], cleanJerk: [84, 91] },
  { attempt: 2, snatch: [75, 78], cleanJerk: [67, 79] },
  { attempt: 3, snatch: [48, 64], cleanJerk: [44, 51] },
];

export type WlAttemptClass = 'LW' | 'MW' | 'HW';

/**
 * Доля зачёта попыток у медалистов IWF ЧМ 2011-2023 по полу и весовой группе, %.
 *
 * Источник: Erdağı K., Işık B., Özbay E. Sci Rep 2024;14:28076 (PMID 39543189),
 * Table 6. Группы из Methods статьи: муж LW 55/61/67 кг, MW 73/81/89/96, HW 102/109/+109;
 * жен LW 45/49/55, MW 59/64/71/76, HW 81/87/+87. Это зачёт медалистов на ЧМ
 * (элита), а не персональный прогноз конкретной попытки.
 */
export const WL_ATTEMPT_SUCCESS_BY_CLASS: Record<
  'male' | 'female',
  Record<WlAttemptClass, Array<{ attempt: 1 | 2 | 3; snatch: number; cleanJerk: number }>>
> = {
  male: {
    LW: [
      { attempt: 1, snatch: 80.0, cleanJerk: 84.0 },
      { attempt: 2, snatch: 74.7, cleanJerk: 66.7 },
      { attempt: 3, snatch: 48.0, cleanJerk: 43.8 },
    ],
    MW: [
      { attempt: 1, snatch: 87.5, cleanJerk: 90.8 },
      { attempt: 2, snatch: 77.5, cleanJerk: 79.2 },
      { attempt: 3, snatch: 63.9, cleanJerk: 50.9 },
    ],
    HW: [
      { attempt: 1, snatch: 89.3, cleanJerk: 92.0 },
      { attempt: 2, snatch: 85.3, cleanJerk: 74.3 },
      { attempt: 3, snatch: 61.3, cleanJerk: 60.0 },
    ],
  },
  female: {
    LW: [
      { attempt: 1, snatch: 86.7, cleanJerk: 81.3 },
      { attempt: 2, snatch: 64.0, cleanJerk: 68.0 },
      { attempt: 3, snatch: 52.7, cleanJerk: 56.0 },
    ],
    MW: [
      { attempt: 1, snatch: 83.2, cleanJerk: 88.9 },
      { attempt: 2, snatch: 72.2, cleanJerk: 78.7 },
      { attempt: 3, snatch: 70.4, cleanJerk: 53.8 },
    ],
    HW: [
      { attempt: 1, snatch: 92.0, cleanJerk: 81.3 },
      { attempt: 2, snatch: 77.3, cleanJerk: 81.3 },
      { attempt: 3, snatch: 62.7, cleanJerk: 50.7 },
    ],
  },
};

/**
 * Весовая группа статьи (LW/MW/HW). Приоритет — заявленная IWF-категория
 * (предел категории в кг), иначе масса тела: атлет 97 кг в категории 95 должен
 * попадать в MW, а не в HW.
 */
export function wlAttemptClassFor(
  bodyweight?: number | null,
  sex?: 'male' | 'female' | string,
  categoryKg?: number | null,
): WlAttemptClass | null {
  const cat = Number(categoryKg);
  const useCat = Number.isFinite(cat) && cat > 0;
  const src = useCat ? cat : Number(bodyweight);
  if (!Number.isFinite(src) || src <= 0) return null;
  // Масса тела — точные границы групп статьи (MW max 96 / HW min 102 у мужчин,
  // 76 / 81 у женщин). Заявленная категория 2026 (♂ 70-95, ♀ 57-77) — середина
  // разрыва (99 / 78), иначе 95 кг уезжали бы в HW, а 77 — в HW у женщин.
  const mwMax = useCat ? 99 : 96;
  const fMwMax = useCat ? 78 : 76;
  if (sex === 'female') return src <= 55 ? 'LW' : src <= fMwMax ? 'MW' : 'HW';
  return src <= 67 ? 'LW' : src <= mwMax ? 'MW' : 'HW';
}

/** Юношеские категории IWF 13-17: групповая таблица статьи — взрослая. */
export function isYouthAttemptAge(age?: number | null): boolean {
  const a = Number(age);
  return Number.isFinite(a) && a >= 13 && a <= 17;
}

const YOUTH_ATTEMPT_CAVEAT = 'юношеская категория: группы Table 6 — взрослые; ориентир, не норма';

/**
 * Строки зачёта для пола/весовой группы; без данных — null (UI покажет
 * общий диапазон элиты, а не выдуманную персональную цифру).
 */
export function wlAttemptBandsFor(p: {
  sex?: 'male' | 'female' | string;
  bodyweight?: number | null;
  /** Заявленная IWF-категория (предел, кг): приоритетнее массы тела. */
  categoryKg?: number | null;
  weightClass?: WlAttemptClass | null;
  /** Возраст: 13-17 → youth-оговорка, сами группы остаются взрослыми (Table 6). */
  age?: number | null;
}): {
  klass: WlAttemptClass | null;
  rows: Array<{ attempt: 1 | 2 | 3; snatch: number; cleanJerk: number }> | null;
  youth: boolean;
} {
  const youth = isYouthAttemptAge(p.age);
  // Без пола таблицу не подставляем: «мужская» по умолчанию соврала бы
  // половине пользователей. Тогда UI покажет общий диапазон элиты.
  const sexKind = p.sex === 'female' ? 'female' : p.sex === 'male' ? 'male' : null;
  if (!sexKind) return { klass: null, rows: null, youth };
  const klass = p.weightClass || wlAttemptClassFor(p.bodyweight, sexKind, p.categoryKg);
  if (!klass) return { klass: null, rows: null, youth };
  const rows = WL_ATTEMPT_SUCCESS_BY_CLASS[sexKind][klass];
  return { klass, rows, youth };
}

/** Подпись-ориентир для карточки попыток: честно называет источник и «не прогноз». */
export function wlAttemptSuccessNote(args?: {
  sex?: 'male' | 'female' | string;
  bodyweight?: number | null;
  categoryKg?: number | null;
  weightClass?: WlAttemptClass | null;
  age?: number | null;
}): string {
  const bands = args ? wlAttemptBandsFor(args) : { klass: null, rows: null, youth: false };
  const { klass, rows } = bands;
  const src = 'Erdağı 2024, PMID 39543189';
  const youthNote = bands.youth ? ` ${YOUTH_ATTEMPT_CAVEAT}.` : '';
  if (klass && rows) {
    const f = (r: (typeof rows)[number]) => `${r.attempt}-я ${r.snatch}% / ${r.cleanJerk}%`;
    return `Зачёт у медалистов ЧМ (группа ${klass}, ваш пол/вес): ${rows.map(f).join(', ')} (рывок / толчок). Ориентир элиты, не прогноз (${src}, Table 6).${youthNote}`;
  }
  return `Зачёт у медалистов IWF ЧМ 2011-2023: 1-я ~80-92% (рывок) / 81-92% (толчок), 2-я ~64-85% / 67-81%, 3-я ~48-70% / 44-60% — решают 2-я и 3-я попытки. Ориентир элиты, не прогноз (Erdağı 2024, PMID 39543189).${youthNote}`;
}

export interface WLAttemptSet {
  opener: number;
  second: number;
  third: number;
  target: number;
}

export function wlAttemptsFor(pm: number, strategy: WLStrategy = 'balanced'): WLAttemptSet {
  const round = (v: number) => Math.round(v / IWF_MIN_INCREMENT_KG) * IWF_MIN_INCREMENT_KG; // ТА шаг 1кг (IWF §6.6.2)
  const pct = WL_STRATEGY_PCT[strategy] || WL_STRATEGY_PCT.balanced;
  const opener = round(pm * pct.opener);
  // IWF TCRR 2025 §6.6.3-6.6.5: вес следующей попытки не может быть ниже предыдущей.
  const second = Math.max(opener, round(pm * pct.second));
  const third = Math.max(second, round(pm * pct.third));
  return { opener, second, third, target: third };
}

/** Следующий вес после удачной попытки — +1 кг (IWF TCRR 2025 §6.6.3). */
export function nextAttemptAfterMake(attempt: number): number {
  return attempt + IWF_MIN_INCREMENT_KG;
}

export function wlWarmupToOpener(opener: number): { pct: number; weight: number; reps: number }[] {
  const round = (v: number) => Math.round(v / 1) * 1;
  return WL_WARMUP_STEPS.map((p) => ({
    pct: p,
    weight: round(opener * p),
    reps: p < 0.7 ? 3 : p < 0.85 ? 2 : 1,
  }));
}

export interface WLMeetPlan {
  strategy: WLStrategy;
  snatch: WLAttemptSet & { warmup: ReturnType<typeof wlWarmupToOpener> };
  cleanJerk: WLAttemptSet & { warmup: ReturnType<typeof wlWarmupToOpener> };
  total: number;
  sinclair?: number;
  category?: string;
  /** IWF 20-кг правило: сумма первых попыток ниже заявленного тотала −20. */
  entryRuleWarning?: string;
  /** Все rule-warnings (первый дублируется в entryRuleWarning для обратной совместимости). */
  rulesWarnings?: string[];
}

/**
 * Правила последовательности попыток одного лифта (без автокоррекции весов).
 * Источник: IWF TCRR 2025 §6.6.2-6.6.5; Everett 2016 (Catalyst) — opener/jumps.
 */
export function validateAttemptSequence(
  attempts: { opener: number; second: number; third: number },
  opts: { declarationKg: number; lift: 'snatch' | 'cleanJerk'; entryTotalKg?: number },
): string[] {
  const warnings: string[] = [];
  const { opener, second, third } = attempts;
  const label = opts.lift === 'snatch' ? 'Рывок' : 'Толчок';
  const jumps = [second - opener, third - second];
  // IWF TCRR 2025 §6.6.2: вес штанги кратен 1 кг.
  if ([opener, second, third].some((v) => !Number.isFinite(v) || Math.abs(v - Math.round(v)) > 1e-9)) {
    warnings.push(`${label}: попытки должны быть кратны ${IWF_MIN_INCREMENT_KG} кг (IWF TCRR 2025 §6.6.2)`);
  }
  // IWF TCRR 2025 §6.6.3-6.6.5: следующая попытка не может быть легче предыдущей.
  if (second < opener || third < second) {
    warnings.push(`${label}: вторая/третья попытка ниже предыдущей — IWF не разрешает снижать вес`);
  }
  // Everett 2016 (Catalyst): эвристика прыжков, не правило IWF.
  if (opts.lift === 'snatch') {
    if (opener < 140 && (jumps[0] > 6 || jumps[1] > 6)) {
      warnings.push('прыжок >6 кг при рывке <140 кг — coaching heuristic (Everett 2016)');
    }
  } else if (jumps[0] > 8 || jumps[1] > 8) {
    warnings.push('прыжок >8 кг в толчке — coaching heuristic (Everett 2016)');
  }
  const declared = Number.isFinite(opts.declarationKg) && opts.declarationKg > 0 ? opts.declarationKg : null;
  if (declared != null) {
    if (third > declared * 1.05) {
      warnings.push(
        `${label}: третья попытка ${third} кг > 105% заявленного максимума (${Math.round(declared * 1.05)} кг) — риск нуля`,
      );
    }
    if (opener < declared * 0.85) {
      warnings.push(`${label}: opener ниже 85% — риск 20-кг правила/недобора`);
    }
  }
  if (opts.entryTotalKg != null && declared != null && declared > opts.entryTotalKg) {
    warnings.push(
      `${label}: заявленный максимум ${declared} кг > entry total ${opts.entryTotalKg} кг — проверьте заявку`,
    );
  }
  return warnings;
}

export function buildWLMeetPlan(
  snatchPm: number,
  cleanJerkPm: number,
  strategy: WLStrategy = 'balanced',
  opts?: { bodyweight?: number; sex?: string; age?: number; weighInHours?: number; entryTotalKg?: number },
): WLMeetPlan | null {
  if (!Number.isFinite(snatchPm) || snatchPm <= 0) return null;
  if (!Number.isFinite(cleanJerkPm) || cleanJerkPm <= 0) return null;
  // weigh-in 2h → opener -2% (обезвоживание), 24h → без коррекции
  let adjSn = snatchPm;
  let adjCj = cleanJerkPm;
  if (opts?.weighInHours === 2) {
    adjSn = Math.round(snatchPm * 0.98);
    adjCj = Math.round(cleanJerkPm * 0.98);
  }
  const sn = wlAttemptsFor(adjSn, strategy);
  const cj = wlAttemptsFor(adjCj, strategy);
  const total = sn.target + cj.target;
  // IWF TCRR 2025 §6.6.5: сумма первых попыток рывка и толчка ≥ заявленного тотала −20 кг.
  // Заявленный тотал: явный entry total, иначе сумма текущих ПМ (верхняя оценка для 20-кг правила).
  const declaredTotal = opts?.entryTotalKg ?? snatchPm + cleanJerkPm;
  const openerSum = sn.opener + cj.opener;
  const minOpenerSum = declaredTotal - IWF_ENTRY_TOTAL_MARGIN_KG;
  const rulesWarnings: string[] = [];
  if (openerSum < minOpenerSum) {
    rulesWarnings.push(
      `IWF 20-кг правило: сумма первых попыток ${openerSum} кг < заявленный тотал −20 (${minOpenerSum} кг). Поднимите opener или заявите меньший entry total.`,
    );
  }
  rulesWarnings.push(
    ...validateAttemptSequence(
      { opener: sn.opener, second: sn.second, third: sn.third },
      { declarationKg: snatchPm, lift: 'snatch', entryTotalKg: opts?.entryTotalKg },
    ),
  );
  rulesWarnings.push(
    ...validateAttemptSequence(
      { opener: cj.opener, second: cj.second, third: cj.third },
      { declarationKg: cleanJerkPm, lift: 'cleanJerk', entryTotalKg: opts?.entryTotalKg },
    ),
  );
  const entryRuleWarning = rulesWarnings[0];
  let sinclair: number | undefined;
  let robi: number | undefined;
  let category: string | undefined;
  if (opts?.bodyweight && opts.bodyweight > 30) {
    sinclair = calcSinclair(total, opts.bodyweight, opts.sex || 'male');
    robi = calcRobi(total, opts.bodyweight, opts.sex || 'male');
    category = getIWFCategoryForAge(opts.bodyweight, opts.sex || 'male', opts.age);
  }
  return {
    strategy,
    snatch: { ...sn, warmup: wlWarmupToOpener(sn.opener) },
    cleanJerk: { ...cj, warmup: wlWarmupToOpener(cj.opener) },
    total,
    sinclair,
    robi: robi as any,
    category,
    entryRuleWarning,
    rulesWarnings,
  } as any;
}

export function adjustAttemptsAfterMiss(
  attempts: { opener: number; second: number; third: number },
  missed: 1 | 2,
): { opener: number; second: number; third: number } {
  if (missed === 1) {
    // miss opener → second -2кг; третья не может стать ниже второй (IWF: вес не снижается).
    const second = Math.max(attempts.opener + 1, attempts.second - 2);
    const third = Math.max(second + 1, attempts.third - 1);
    return { opener: attempts.opener, second, third };
  }
  // miss second → third -2кг
  return { opener: attempts.opener, second: attempts.second, third: Math.max(attempts.second + 1, attempts.third - 2) };
}

export function wlAttemptRationale(plan: WLMeetPlan | null): string[] {
  if (!plan) return ['Нет данных для попыток — укажите ПМ рывка и толчка'];
  const pct = WL_STRATEGY_PCT[plan.strategy];
  const lines: string[] = [];
  lines.push(`Стратегия ${WL_STRATEGY_LABEL[plan.strategy]} ${WL_STRATEGY_PCT_LABEL[plan.strategy]} — шаг 1кг (IWF)`);
  lines.push(
    `Рывок: ${plan.snatch.opener} / ${plan.snatch.second} / ${plan.snatch.third} кг · Толчок: ${plan.cleanJerk.opener} / ${plan.cleanJerk.second} / ${plan.cleanJerk.third} кг · Тотал ${plan.total}кг`,
  );
  if (plan.sinclair) lines.push(`Sinclair ${plan.sinclair}${plan.category ? ` · кат. ${plan.category}` : ''}`);
  lines.push(
    `Разминка к опенеру: ${plan.snatch.warmup.map((w) => `${w.weight}кг×${w.reps}`).join(' → ')} (рывок) / ${plan.cleanJerk.warmup.map((w) => `${w.weight}кг×${w.reps}`).join(' → ')} (толчок)`,
  );
  if (plan.strategy === 'conservative') lines.push('Консервативно: 6/6 попыток, без риска — для первого старта');
  if (plan.strategy === 'aggressive') lines.push('Агрессивно: 3-я на рекорд — только при 100% готовности');
  return lines;
}
