/**
 * strength-sport-ta-meet-day.engine.ts — таймлайн соревновательного дня ТА.
 *
 * Практика тренеров (Catalyst Athletics, USAW «Counting Attempts», Takano,
 * OlyLiftPlan 2026): разминка идёт от 60 мин до выхода, последняя разминочная
 * — 90-95% opener за ~10 мин, вызов opener за ~5 мин; количество попыток до
 * выхода зависит от размера потока и порядка. Это ориентир, не правило IWF.
 *
 * IWF TCRR 2025 §6.6.7-6.6.12: 1 мин на подход, 2 мин при двух подряд,
 * последний вызов за 30 с. Тайминг карточки — в strength-sport-ta-card.engine.ts.
 */

export interface MeetDayInput {
  snatchOpener: number;
  cleanJerkOpener: number;
  /** Размер потока (сколько атлетов в группе) — для оценки окна между попытками. */
  flightSize?: number | null;
  /** Стратегия только для подписи; таймлайн от неё не зависит. */
  strategy?: string | null;
}

export interface MeetDayStep {
  minutesBefore: number;
  activity: string;
  pctOfOpener?: number;
  weight?: number;
  reps?: number;
}

export interface MeetDayPlan {
  snatch: MeetDayStep[];
  cleanJerk: MeetDayStep[];
  attemptWindowMin: number | null;
  followingSelfMin: number;
  notes: string[];
  source: string;
}

const STEPS: Array<{ minutesBefore: number; activity: string; pct?: number; reps?: number }> = [
  { minutesBefore: 60, activity: 'Прибытие, check-in,确认 opener; общая разминка 10 мин' },
  { minutesBefore: 45, activity: 'Общая разминка: велосипед/гребля, мобильность' },
  { minutesBefore: 35, activity: 'Пустой гриф, техника рывка/взятия' },
  { minutesBefore: 25, activity: '50–65% opener', pct: 0.575, reps: 3 },
  { minutesBefore: 18, activity: '75–80% opener — решение об opener', pct: 0.775, reps: 2 },
  { minutesBefore: 10, activity: '90–95% opener — подтвердить opener', pct: 0.925, reps: 1 },
  { minutesBefore: 5, activity: 'Вызов opener на табло', pct: 1, reps: 1 },
];

function roundKg(v: number): number {
  return Math.round(v);
}

function timeline(opener: number): MeetDayStep[] {
  if (!(opener > 0)) return [];
  return STEPS.map((s) => ({
    minutesBefore: s.minutesBefore,
    activity: s.activity,
    pctOfOpener: s.pct,
    weight: s.pct != null ? roundKg(opener * s.pct) : undefined,
    reps: s.reps,
  }));
}

export function buildMeetDayPlan(input: MeetDayInput): MeetDayPlan {
  const flight = Number(input.flightSize);
  const attemptWindowMin = Number.isFinite(flight) && flight > 0 ? Math.round(flight * 1.0 * 10) / 10 : null;
  return {
    snatch: timeline(input.snatchOpener),
    cleanJerk: timeline(input.cleanJerkOpener),
    attemptWindowMin,
    followingSelfMin: 2,
    notes: [
      'Разминка: 60 → 45 → 35 → 25 → 18 → 10 → 5 мин до выхода; последняя — 90–95% opener.',
      'USAW: ориентир «5 кг / 3 попытки» — одна разминочная на 3 попытки на платформе; 1 попытка ≈ 1 мин.',
      'Opener — вес, который берёшь на худшем тренировочном дне; не PR (OlyLiftPlan 2026).',
      'Окно между попытками — оценка по размеру потока (1 мин/атлет), не гарантия; следи за табло.',
      'После успешной попытки — +1 кг по IWF; после промаха не поднимай третью выше второй.',
    ],
    source:
      'Catalyst Athletics (warm-up/taper), USAW «Counting Attempts» (5 кг/3 попытки), Takano Weightlifting, OlyLiftPlan attempt selection 2026; IWF TCRR 2025 §6.6.7-6.6.12',
  };
}
