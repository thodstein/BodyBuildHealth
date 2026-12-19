/**
 * arm-for.engine.ts — Functional Overreaching 7-day для хвата + rebound.
 *
 * Источник: Grinder Gym FOR grip (7 дней, 11 сессий AM/PM по доменам crush /
 * support / pinch / open-hand / wrist; сон/магний/массаж/контраст; затем
 * 7–10 дней rebound на базу/ниже с 1–2 хватами в неделю; ретест на 10–14
 * день; специализация — один домен, остальное maintenance).
 *
 * Только план/предписания + гейты. Чистый модуль без импортов.
 */

export type ForDomain = 'crush' | 'support' | 'pinch' | 'open' | 'wrist';

export interface ForDay {
  day: number;
  am: string;
  pm: string;
  domains: ForDomain[];
}

export interface ForPlan {
  days: ForDay[];
  rebound: string;
  retest: string;
  note: string;
}

const FOR_DOMAIN_RU: Record<ForDomain, string> = {
  crush: 'сжатие',
  support: 'поддержка',
  pinch: 'щипок',
  open: 'открытая кисть',
  wrist: 'кисть',
};

const AM: Record<number, string> = {
  1: 'Объём сжатия: CoC рабочий 4×5–7 RPE8 + эспандеры',
  2: 'Поддержка: RT/Axle 5×3 тяжело + фермерская ходьба 3×40 фт',
  3: 'Щипок: Saxon/блок 4×5 + удержания на Hub',
  4: 'Открытая кисть: удержания на толстом грифе 4×20–30с + висы на полотенце',
  5: 'Кисть: пронация/супинация + локтевая/лучевая 3×12–15',
  6: 'Повтор сжатия: пережим + негативы',
  7: 'День медли: по одному топ-подходу на домен RPE9',
};

const PM: Record<number, string> = {
  1: 'Щипок + восстановление: перенос блинов 3×40 фт + ведро с рисом 5 мин',
  2: 'Объём поддержки + изометрическое сжатие: удержания на толстом грифе 4×30с + удержание RT 3×10–15с',
  3: 'Щипок + разгибание кисти: удержания на время 4×15–20с + обратные сгибания 3×15',
  4: 'Кисть + массаж: вращения 3 круга + контраст/массаж',
  5: 'Поддержка легко + эспандеры 3×25',
  6: 'Отдых вечером: только массаж/сон (пред-пик)',
  7: 'Отдых вечером: полный отдых перед откатом',
};

export function buildForWeek(specialization: ForDomain = 'support'): ForPlan {
  const days: ForDay[] = [];
  for (let d = 1; d <= 7; d++) {
    const domains: ForDomain[] =
      d <= 2
        ? ['crush', 'support']
        : d <= 4
          ? ['pinch', 'open', 'wrist']
          : d === 5
            ? ['wrist', 'support']
            : d === 6
              ? ['crush']
              : [specialization];
    days.push({ day: d, am: AM[d], pm: PM[d], domains });
  }
  return {
    days,
    rebound: 'Откат 7–10 дней: хват 1–2×/нед на базу/ниже, без частоты и негативов; сон/магний/массаж.',
    retest: 'Ретест тех же метрик (сведения/удержание/перенос) на 10–14 день — фиксирует, какой домен откликнулся.',
    note: `ФОР-7 (${FOR_DOMAIN_RU[specialization] || specialization} — специализация, остальное поддержка): 11 сессий утро/вечер, затем откат. Только продвинутый/на курсе с чистыми ЦНС/сухожилиями.`,
  };
}

export interface ForGate {
  allowed: boolean;
  warnings: string[];
}

/** Гейт FOR: уровень + CNS/tendon должны быть чистыми (вход — из дневника/гардов строкой). */
export function forGate(input: { level?: string; cnsHeavyDays?: number; tendonOver?: boolean }): ForGate {
  const warnings: string[] = [];
  const lvl = String(input.level || 'intermediate').toLowerCase();
  if (lvl !== 'advanced' && lvl !== 'enhanced')
    warnings.push('ФОР только продвинутый/на курсе (нагрузка 11 сессий/нед).');
  if (Number(input.cnsHeavyDays || 0) >= 2) warnings.push('ЦНС: 2+ тяжёлых за 7 дней — сначала откат, потом ФОР.');
  if (input.tendonOver) warnings.push('Сухожилия: перегруз (>18 сетов/нед) — ФОР запрещён до нормализации.');
  return { allowed: warnings.length === 0, warnings };
}
