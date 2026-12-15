/**
 * planner-calorie-banking.ts — Недельный «Банк калорий» / Буфер под ресторан.
 * Позволяет безопасно перераспределить -8..15% калорий с выбранных будних дней
 * в пользу целевого дня события (ужин в ресторане / выходной), сохраняя:
 *  - недельную сумму калорий;
 *  - суточный минимум белка (>= 1.6 г/кг);
 *  - гормональный пол жиров (>= 30 г).
 */

export interface CalorieBankInput {
  baseDailyKcal: number;
  daysCount?: number;
  eventDayOffset: number;
  eventBoostPct?: number;
  weightKg?: number;
  proteinG?: number;
  fatG?: number;
}

export interface CalorieBankDayAdjustment {
  offset: number;
  role: 'bank' | 'event' | 'normal';
  kcal: number;
  deltaKcal: number;
  p: number;
  f: number;
  c: number;
  note: string;
}

export function buildCalorieBankingSchedule(input: CalorieBankInput): CalorieBankDayAdjustment[] {
  const daysCount = Math.max(2, Math.min(14, Math.round(input.daysCount ?? 7)));
  const baseKcal = Math.max(1200, Math.round(input.baseDailyKcal || 2200));
  const eventDay = ((Math.round(input.eventDayOffset) % daysCount) + daysCount) % daysCount;
  const boostPct = Math.max(0.1, Math.min(0.35, Number(input.eventBoostPct ?? 0.25)));
  const weightKg = Math.max(40, Number(input.weightKg ?? 80));

  const minProteinG = Math.round(weightKg * 1.6);
  const baseProteinG = Math.max(minProteinG, Math.round(input.proteinG ?? weightKg * 2.0));
  const minFatG = 30;
  const baseFatG = Math.max(minFatG, Math.round(input.fatG ?? Math.round((baseKcal * 0.25) / 9)));
  const baseCarbsG = Math.max(40, Math.round((baseKcal - baseProteinG * 4 - baseFatG * 9) / 4));

  const bankDaysCount = daysCount - 1;
  const rawBoostKcal = Math.round(baseKcal * boostPct);
  const maxCutPerBankDay = Math.max(0, Math.min(Math.round(baseKcal * 0.15), baseKcal - 1200));
  const totalBankableKcal = Math.min(rawBoostKcal, maxCutPerBankDay * bankDaysCount);

  const perBankCut = bankDaysCount > 0 ? Math.floor(totalBankableKcal / bankDaysCount) : 0;
  const remainder = totalBankableKcal - perBankCut * bankDaysCount;
  let actualEventBoost = 0;

  const schedule: CalorieBankDayAdjustment[] = [];
  let bankIdx = 0;

  for (let offset = 0; offset < daysCount; offset++) {
    if (offset === eventDay) {
      schedule.push({
        offset,
        role: 'event',
        kcal: baseKcal,
        deltaKcal: 0,
        p: baseProteinG,
        f: baseFatG,
        c: baseCarbsG,
        note: '',
      });
      continue;
    }
    const cut = perBankCut + (bankIdx < remainder ? 1 : 0);
    bankIdx++;
    actualEventBoost += cut;

    const kcal = Math.max(1200, baseKcal - cut);
    const p = baseProteinG;
    const fCut = Math.min(Math.max(0, baseFatG - minFatG), Math.round((cut * 0.3) / 9));
    const f = Math.max(minFatG, baseFatG - fCut);
    const c = Math.max(20, Math.round((kcal - p * 4 - f * 9) / 4));

    schedule.push({
      offset,
      role: cut > 0 ? 'bank' : 'normal',
      kcal,
      deltaKcal: -cut,
      p,
      f,
      c,
      note: cut > 0 ? `Банк калорий: −${cut} ккал в резерв на день события (белок сохранён)` : 'Обычный день',
    });
  }

  const ev = schedule[eventDay];
  if (ev) {
    ev.deltaKcal = actualEventBoost;
    ev.kcal = baseKcal + actualEventBoost;
    ev.p = baseProteinG;
    const fAdd = Math.round((actualEventBoost * 0.35) / 9);
    ev.f = baseFatG + fAdd;
    ev.c = Math.max(baseCarbsG, Math.round((ev.kcal - ev.p * 4 - ev.f * 9) / 4));
    ev.note =
      actualEventBoost > 0
        ? `Буфер под ресторан/событие: +${actualEventBoost} ккал за счёт недельного банка`
        : 'Обычный день';
  }

  return schedule;
}
