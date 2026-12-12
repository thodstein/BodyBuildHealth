/**
 * combat-fight-week.engine.ts — единый источник fight-week протокола.
 *
 * Раньше шаблон 14–10 / 9–5 / 4–1 жил рукописной HTML-строкой в печати
 * (combat-print.engine) и не доходил до экрана, а структурированный
 * post-weigh-in план (weightCutPostWeighInPlan) не имел прод-потребителя.
 * Теперь печать и UI читают ТОЛЬКО этот модуль.
 *
 * Источник: Bosquet 2007 (тапер) · ISSN 2025 (весогонка/регидратация) ·
 * Lau 2025 + 369MMAFIT 2026 — fight-week практика, не RCT.
 *
 * Детерминизм: все даты — арифметика UTC-полуночи, без Date.now()
 * и локального времени.
 */
import type { WeightCutProtocol } from './combat-weight-cut.engine';
import { weightCutPostWeighInPlan } from './combat-weight-cut.engine';

export type FightWeekPhase = 'last_hard_spar' | 'technical' | 'no_sc' | 'weigh_in' | 'fight' | 'post_weigh_in';

export interface FightWeekDay {
  daysToFight: number; // 14..0
  date: string | null; // ISO ГГГГ-ММ-ДД
  phase: FightWeekPhase;
  title: string;
  sc: string; // что с залом
  sparring: string; // что со спаррингом
  nutrition: string; // питание/вода
  checklist: string[];
}

export interface FightWeekProtocol {
  fightDate: string | null;
  weighInType: 'day_before_24h' | 'same_day_2h';
  weighInDate: string | null;
  days: FightWeekDay[];
  rehydration: {
    stage: string;
    fluids: string;
    carbs: string;
    protein: string;
    fat: string;
    fiber: string;
    notes: string[];
  }[];
  notes: string[];
  source: string;
}

/** Тот же канон валидности, что combat-taper.engine:isValidIsoDate — 2025-02-30 не проходит. */
function isValidIsoDate(str: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = new Date(str);
  if (!Number.isFinite(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === str;
}

/** ISO-дата → миллисекунды UTC-полуночи (без локального часового пояса). */
function isoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Сдвиг ISO-даты на delta дней через UTC-полночь → ISO ГГГГ-ММ-ДД. */
function utcAddDays(iso: string, delta: number): string {
  return new Date(isoToUtcMs(iso) + delta * 86400000).toISOString().slice(0, 10);
}

const SOURCE = 'Bosquet 2007 · ISSN 2025 · Lau 2025/369MMAFIT (практика)';

function basePhase(daysToFight: number): FightWeekPhase {
  if (daysToFight >= 10 && daysToFight <= 14) return 'last_hard_spar';
  if (daysToFight >= 5 && daysToFight <= 9) return 'technical';
  return 'no_sc'; // 4..1
}

/** Тексты ровно из прежнего buildFightWeekTemplateHtml (P7), без новых чисел. */
function dayFor(fightDate: string, daysToFight: number, phase: FightWeekPhase, sameDay: boolean): FightWeekDay {
  const date = utcAddDays(fightDate, -daysToFight);
  switch (phase) {
    case 'last_hard_spar':
      return {
        daysToFight,
        date,
        phase,
        title: 'Дни 14–10',
        sc: 'S&C 50% объёма, кондиция умеренно',
        sparring: 'последний тяжёлый спарринг (контролируемо)',
        nutrition: '—',
        checklist: [],
      };
    case 'technical':
      return {
        daysToFight,
        date,
        phase,
        title: 'Дни 9–5',
        sc: 'S&C 30% или только нейро-активация (3–5 взрывных сетов)',
        sparring: 'спарринг только technical 50%, дриллинг полным объёмом',
        nutrition: '—',
        checklist: [],
      };
    case 'no_sc':
      return {
        daysToFight,
        date,
        phase,
        title: 'Дни 4–1',
        sc: 'без S&C',
        sparring: 'тень 2–3 раунда 50% + пады легко',
        nutrition: 'сон 9ч, знакомая высокоуглеводная еда',
        checklist: [],
      };
    case 'weigh_in':
      return sameDay
        ? {
            daysToFight,
            date,
            phase,
            title: 'Взвешивание в день',
            sc: 'без S&C',
            sparring: '—',
            nutrition: '0.5–1л ORS + 30–40г углей, без тяжёлой еды, цель +2–3% BM',
            checklist: ['вес сделан'],
          }
        : {
            daysToFight,
            date,
            phase,
            title: 'Взвешивание за 24ч',
            sc: 'без S&C',
            sparring: '—',
            nutrition: 'ORS 1–1.5л/ч → ≤60г/ч углей',
            checklist: ['вес сделан'],
          };
    case 'post_weigh_in':
      return {
        daysToFight,
        date,
        phase,
        title: 'После взвешивания',
        sc: '—',
        sparring: '—',
        nutrition: 'ORS 1–1.5л/ч → ≤60г/ч углей → 8–12г/кг за 24ч, цель +≥10% BM',
        checklist: ['ORS/еда по протоколу'],
      };
    case 'fight':
      return {
        daysToFight,
        date,
        phase,
        title: 'Бой',
        sc: '—',
        sparring: '—',
        nutrition: '—',
        checklist: [
          'вес сделан',
          'сон 9ч',
          'пады 2–3 быстрых раунда',
          'ORS/еда по протоколу',
          'разминка+нейро-активация',
        ],
      };
  }
}

export function buildFightWeekProtocol(input: {
  fightDate: string | null | undefined;
  weighInType?: 'day_before_24h' | 'same_day_2h' | null;
  bodyweightKg?: number | null;
  lossKg?: number | null;
  weightCutProtocol?: WeightCutProtocol | null;
}): FightWeekProtocol {
  const rawProtocol = input.weightCutProtocol ?? null;
  const rawWeighIn = input.weighInType ?? rawProtocol?.weighInType ?? null;
  const weighInType: 'day_before_24h' | 'same_day_2h' = rawWeighIn === 'same_day_2h' ? 'same_day_2h' : 'day_before_24h';
  const sameDay = weighInType === 'same_day_2h';

  const rawDate = input.fightDate;
  const fightDate = typeof rawDate === 'string' && isValidIsoDate(rawDate) ? rawDate : null;
  const weighInDate = fightDate ? utcAddDays(fightDate, sameDay ? 0 : -1) : null;

  const notes: string[] = [];
  if (!fightDate) {
    notes.push(
      rawDate
        ? `Дата боя «${rawDate}» невалидна (нужен ISO ГГГГ-ММ-ДД) — fight-week не построен`
        : 'Нет даты боя (fightDate) — fight-week не построен',
    );
    return { fightDate: null, weighInType, weighInDate: null, days: [], rehydration: [], notes, source: SOURCE };
  }

  const days: FightWeekDay[] = [];
  // Список идёт от дня боя назад (уникальные даты строго убывают): Д-0 → Д-14.
  if (sameDay) {
    // Взвешивание утром, регидратация сразу после, бой — в тот же день.
    days.push(dayFor(fightDate, 0, 'weigh_in', sameDay));
    days.push(dayFor(fightDate, 0, 'post_weigh_in', sameDay));
    days.push(dayFor(fightDate, 0, 'fight', sameDay));
    for (let d = 1; d <= 14; d++) days.push(dayFor(fightDate, d, basePhase(d), sameDay));
  } else {
    // Взвешивание за 24ч и старт регидратации — день −1, бой — день 0.
    days.push(dayFor(fightDate, 0, 'fight', sameDay));
    days.push(dayFor(fightDate, 1, 'weigh_in', sameDay));
    days.push(dayFor(fightDate, 1, 'post_weigh_in', sameDay));
    for (let d = 2; d <= 14; d++) days.push(dayFor(fightDate, d, basePhase(d), sameDay));
  }

  // Вход важнее протокола; если во входе нет — добираем из самого протокола
  // (targetLossKg/startWeightKg), иначе честно пишем, чего не хватает.
  const lossKg = input.lossKg ?? rawProtocol?.targetLossKg ?? null;
  const bodyweightKg = input.bodyweightKg ?? rawProtocol?.startWeightKg ?? null;
  const hasLoss = typeof lossKg === 'number' && Number.isFinite(lossKg) && lossKg > 0;
  const hasBw = typeof bodyweightKg === 'number' && Number.isFinite(bodyweightKg) && bodyweightKg > 0;
  let rehydration: FightWeekProtocol['rehydration'] = [];
  if (hasLoss && hasBw) {
    // Протокол без weighInType не должен тянуть чужие стадии — подставляем resolved.
    const protocolForPlan = rawProtocol
      ? rawProtocol.weighInType == null
        ? { ...rawProtocol, weighInType }
        : rawProtocol
      : ({ weighInType } as WeightCutProtocol);
    rehydration = weightCutPostWeighInPlan(lossKg as number, protocolForPlan, bodyweightKg as number);
  } else {
    if (!hasLoss) notes.push('Нет сгонки (lossKg) — регидратация не рассчитана');
    if (!hasBw) notes.push('Нет массы тела (bodyweightKg) — регидратация не рассчитана');
  }
  if (!rawProtocol)
    notes.push('Протокол сгонки не задан — регидратация по общему канону ISSN, без индивидуальных объёмов');

  return { fightDate, weighInType, weighInDate, days, rehydration, notes, source: SOURCE };
}
