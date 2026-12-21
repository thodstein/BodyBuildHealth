/**
 * coach-agenda-en-w30.test.ts — волна 30: EN-подписи плановых/каталожных
 * данных в авто-событиях планёра при неизменном RU-дефолте.
 *
 * Обещания:
 *  • RU без locale байт-в-байт равен locale:'ru' (подписи/детали прежние);
 *  • EN переводит метки движка: дни/фокус плана тренировок, приёмы пищи,
 *    слоты и имена веществ поддержки, метки расписания анализов (вкл. триггер),
 *    названия БАДов в корзине, fallback имён поддержки вне lifestyle;
 *  • id событий не зависят от локали (правки времени не теряются);
 *  • пользовательские данные (привычки, названия фармы в корзине, имена
 *    продуктов из FOOD_DB) остаются как есть.
 */
import { describe, expect, it } from 'vitest';
import { collectAgenda } from '../coach-agenda.engine';

const MON = '2026-11-02'; // понедельник
const WED = '2026-11-04';
const NEXT_MON = '2026-11-09';

function mem(pairs: Record<string, unknown> = {}) {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(pairs)) {
    if (v === undefined) continue;
    map.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  return {
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
  };
}

const TRAINING_PROFILE = {
  settings: {
    training: {
      daysPerWeek: 3,
      schedule: {
        enabled: true,
        scheduleType: 'weekly',
        weeklyDays: [true, false, true, false, true, false, false],
        startTime: '18:30',
      },
    },
    pharma: { courseStartDate: NEXT_MON, phase: 'baseline' },
    personal: { weight: 90, sex: 'male' },
  },
};

const base = {
  he_profile_v2: TRAINING_PROFILE,
  he_pl_runtime: {
    startDate: MON,
    focus: 'Фулбоди 3×/нед',
    days: [
      {
        label: 'День A',
        exercises: [{ targetSets: [1, 2, 3] }, { targetSets: [1] }],
      },
      { label: 'План 1', exercises: [{ targetSets: [1] }] },
    ],
  },
  he_injection_schedule: [{ id: 'inj1', substance: 'Test E', dose: '250', daysOfWeek: [0], active: true }],
  he_support_plan_result: ['creatine', 'caffeine', 'hydration', 'daily_steps'],
  he_support_diary: [{ date: MON, substances: { creatine: { taken: true } } }],
  he_active_cardio_cycle: {
    id: 'cardio1',
    name: 'Кардио-цикл',
    goal: 'health',
    totalWeeks: 1,
    totalKcal: 0,
    source: 'manual',
    version: 1,
    createdAt: '2026-10-01T00:00:00.000Z',
    rationale: [],
    startDate: MON,
    weeks: [
      {
        week: 1,
        phase: 'base',
        deload: false,
        taper: false,
        rationale: [],
        totalMinutes: 40,
        totalKcal: 0,
        sessions: [
          {
            type: 'zone2',
            durationMin: 40,
            weeklyFrequency: 1,
            intensity: 'low',
            kcalPerSession: 0,
            purpose: 'Аэробная база',
          },
        ],
      },
    ],
  },
  he_reminders_v1: { weigh: { enabled: true, time: '07:15' } },
  he_weight_log: [{ date: MON, weight: 90 }],
  he_habits: [{ id: 'water', name: 'Вода 3 л', target: '3 л', completions: [] }],
  he_nutrition_active_plan_v1: {
    date: MON,
    dayPlan: {
      meals: [
        {
          type: 'breakfast',
          label: 'Завтрак',
          time: '08:00',
          items: [{ id: 'oats', name: 'Овсянка' }],
          totals: { kcal: 400 },
        },
        {
          type: 'lunch',
          label: 'Обед',
          time: '13:00',
          items: [{ id: 'rice', name: 'Рис' }],
          totals: { kcal: 600 },
        },
        {
          type: 'snack',
          label: 'Перекус 2',
          time: '16:00',
          items: [{ id: 'nuts', name: 'Орехи' }],
          totals: { kcal: 200 },
        },
      ],
    },
    shoppingList: [
      { id: 'oats', name: 'Овсянка', amount: '1 кг' },
      { id: 'rice', name: 'Рис', amount: '2 кг' },
    ],
  },
  nutrition_diary_v2: {
    [MON]: { meals: { Завтрак: [{ name: 'Овсянка', kcal: 400 }] } },
  },
  supportCart: [
    { id: 'creatine', name: 'Креатин', category: 'supplement' },
    { id: 'whey_blend', name: 'Whey', category: 'supplement' },
    { id: 'test_enan', name: 'Тестостерон энантат', category: 'pharma' },
  ],
};

const range = { from: MON, to: NEXT_MON, today: '2026-11-06' } as const;

describe('coach-agenda EN (волна 30)', () => {
  it('RU-дефолт байт-в-байт равен locale:ru и сохраняет русские подписи', () => {
    const storage = mem(base);
    const ruDefault = collectAgenda(storage, range);
    const ruExplicit = collectAgenda(storage, { ...range, locale: 'ru' });
    expect(JSON.stringify(ruDefault)).toBe(JSON.stringify(ruExplicit));

    expect(ruDefault.find((e) => e.id === `agenda:training:${MON}`)?.title).toBe('Фулбоди 3×/нед · День A');
    expect(ruDefault.find((e) => e.id === `agenda:training:${MON}`)?.detail).toBe('2 упр. · 4 подх.');
    expect(ruDefault.find((e) => e.id === `agenda:meals:${MON}:0`)?.title).toBe('Завтрак');
    expect(ruDefault.find((e) => e.id === `agenda:meals:${MON}:2`)?.title).toBe('Перекус 2');
    expect(ruDefault.find((e) => e.id === `agenda:labs:${NEXT_MON}:0:Базовые анализы`)?.title).toBe(
      'Анализы · Базовые анализы',
    );
    const cafeRu = ruDefault.find((e) => e.source === 'supplements' && e.detail.includes('Кофеин'));
    expect(cafeRu?.title).toContain('БАДы');
    expect(ruDefault.find((e) => e.id === `agenda:lifestyle:${MON}:hydration`)?.title).toBe('Гидратация');
    expect(ruDefault.find((e) => e.source === 'supp_shop')?.detail).toBe('Креатин, Whey');
    expect(ruDefault.find((e) => e.source === 'habits')?.title).toBe('Вода 3 л');
  });

  it('EN: тренировки — фокус сплита и дни плана по-английски, детали прежние', () => {
    const rows = collectAgenda(mem(base), { ...range, locale: 'en' });
    const mon = rows.find((e) => e.id === `agenda:training:${MON}`);
    const wed = rows.find((e) => e.id === `agenda:training:${WED}`);

    expect(mon?.title).toBe('Full Body 3×/week · Day A');
    expect(mon?.detail).toBe('2 exercises · 4 sets');
    expect(mon?.title).not.toMatch(/[А-Яа-яЁё]/);
    expect(mon?.detail).not.toMatch(/[А-Яа-яЁё]/);

    expect(wed?.title).toBe('Full Body 3×/week · Plan 1');
    expect(wed?.detail).toBe('1 exercise · 1 set');
    expect(wed?.time).toBe('18:30');
  });

  it('EN: BB-авто-метки «Нед1 Д1» и «ББ-сплит» переводятся, id стабильны', () => {
    const storage = mem({
      he_profile_v2: TRAINING_PROFILE,
      he_pl_runtime: {
        startDate: MON,
        focus: 'ББ-сплит',
        days: [{ label: 'Нед1 Д1', dayOfWeek: 0, exercises: [{ targetSets: [1] }] }],
      },
    });
    const ru = collectAgenda(storage, { from: MON, to: MON, today: MON, sources: ['training'] });
    const en = collectAgenda(storage, { from: MON, to: MON, today: MON, sources: ['training'], locale: 'en' });
    expect(ru[0]?.title).toBe('ББ-сплит · Нед1 Д1');
    expect(en[0]?.title).toBe('BB split · Week 1 Day 1');
    expect(en[0]?.id).toBe(ru[0]?.id);
  });

  it('EN: приёмы пищи — метки приёмов EN, отметка из дневника с RU-ключом сохраняется', () => {
    const rows = collectAgenda(mem(base), { ...range, sources: ['meals'], locale: 'en' });
    const mon = rows.filter((e) => e.date === MON);
    expect(mon.map((e) => e.title)).toEqual(['Breakfast', 'Lunch', 'Snack 2']);
    expect(mon[0]?.time).toBe('08:00');
    expect(mon[0]?.done).toBe(true); // дневник хранит «Завтрак» — сопоставление не сломано локализацией
    expect(mon[1]?.done).toBe(false);
    expect(mon[0]?.detail).toContain('400 kcal');
    expect(mon[0]?.detail).not.toContain('ккал');
    for (const row of mon) expect(row.title).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: БАДы и образ жизни — английские имена каталога, включая fallback вне lifestyle', () => {
    const rows = collectAgenda(mem(base), { ...range, sources: ['supplements', 'lifestyle'], locale: 'en' });
    const monSupp = rows.filter((e) => e.date === MON && e.source === 'supplements');
    const pre = monSupp.find((e) => e.title.includes('pre-workout'));
    const post = monSupp.find((e) => e.title.includes('post-workout'));

    expect(pre?.title).toBe('Supplements · pre-workout');
    expect(pre?.detail).toBe('Caffeine'); // caffeine не в LIFESTYLE_NAME_EN — имя из каталога
    expect(pre?.detail).not.toMatch(/[А-Яа-яЁё]/);
    expect(post?.title).toBe('Supplements · post-workout');
    expect(post?.detail).toBe('Creatine');
    expect(post?.detail).not.toMatch(/[А-Яа-яЁё]/);
    expect(post?.done).toBe(true);

    const hydration = rows.find((e) => e.id === `agenda:lifestyle:${MON}:hydration`);
    expect(hydration?.title).toBe('Hydration');
    expect(hydration?.detail).toBe('From the support plan · daily');
    const steps = rows.find((e) => e.id === `agenda:lifestyle:${MON}:daily_steps`);
    expect(steps?.title).toBe('Daily activity (10,000+ steps)');
    expect(steps?.title).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: закупка продуктов/БАДов/фармы — заголовки и имена каталога EN, фарма-имя как данные', () => {
    const rows = collectAgenda(mem(base), {
      ...range,
      sources: ['food_shop', 'supp_shop', 'pharma_shop'],
      locale: 'en',
    });
    const food = rows.find((e) => e.source === 'food_shop' && e.date === MON);
    expect(food?.title).toBe('Food shopping · 2 items');
    expect(food?.detail).toBe('Овсянка, Рис'); // имена продуктов FOOD_DB — план-данные, не метки

    const supp = rows.find((e) => e.source === 'supp_shop');
    expect(supp?.title).toBe('Supplement shopping · 2 items');
    expect(supp?.detail).toBe('Creatine, Whey');
    expect(supp?.detail).not.toMatch(/[А-Яа-яЁё]/);

    const pharma = rows.find((e) => e.source === 'pharma_shop' && e.id.includes(':cart'));
    expect(pharma?.title).toBe('Pharma shopping · 1 item');
    expect(pharma?.detail).toBe('Тестостерон энантат'); // фарма-название без EN-источника — как есть
  });

  it('EN: имена веществ из shard-каталога (магний/цинк) — английские', () => {
    const storage = mem({
      he_support_plan_result: ['magnesium', 'zinc'],
    });
    const rows = collectAgenda(storage, {
      from: MON,
      to: MON,
      today: MON,
      sources: ['supplements'],
      locale: 'en',
    });
    const detail = rows.map((r) => r.detail).join(' | ');
    expect(detail).toContain('Magnesium');
    expect(detail).toContain('Zinc');
    expect(detail).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: анализы — метка расписания и триггер препарата EN, id тот же', () => {
    const rows = collectAgenda(mem(base), { ...range, sources: ['labs'], locale: 'en' });
    const lab = rows.find((e) => e.id === `agenda:labs:${NEXT_MON}:0:Базовые анализы`);
    expect(lab?.title).toBe('Labs · Baseline labs');
    expect(lab?.detail).toContain('ALT');

    const triggerStorage = mem({
      he_profile_v2: {
        settings: {
          pharma: {
            courseStartDate: NEXT_MON,
            phase: 'on_cycle',
            currentSubstances: [{ id: 'methand', doseMg: 30, unit: 'mg', route: 'oral', startWeek: 0, endWeek: 6 }],
          },
        },
      },
    });
    const opts = { from: '2026-11-23', to: '2026-11-23', today: '2026-11-23', sources: ['labs'] as const };
    const triggerRu = collectAgenda(triggerStorage, opts).find((e) => e.title.includes('Препарат-триггер'));
    const triggerEn = collectAgenda(triggerStorage, { ...opts, locale: 'en' }).find((e) =>
      e.title.includes('Drug trigger'),
    );
    expect(triggerEn?.title).toContain('Labs · Drug trigger: 17-α-alkylated AAS');
    expect(triggerEn?.title).not.toMatch(/[А-Яа-яЁё]/);
    expect(triggerEn?.id).toBe(triggerRu?.id);
  });

  it('EN: остальные источники — EN-префиксы/подписи, привычки и вещества — данные', () => {
    const rows = collectAgenda(mem(base), { ...range, locale: 'en' });
    expect(rows.find((e) => e.source === 'weigh')?.title).toBe('Weigh-in');
    expect(rows.find((e) => e.source === 'injections')?.title).toBe('Injection · Test E 250');
    expect(rows.find((e) => e.id === `agenda:pharma_shop:${NEXT_MON}:start`)?.title).toBe('Pharma cycle start');
    expect(rows.find((e) => e.id === `agenda:pharma_shop:${MON}:prep`)?.title).toBe('Prepare pharma for the cycle');
    const cardio = rows.find((e) => e.source === 'cardio');
    expect(cardio?.title).toBe('Zone 2 · 40 min');
    expect(cardio?.title).not.toMatch(/[А-Яа-яЁё]/);
    // Привычки — ввод человека, остаются дословно.
    expect(rows.find((e) => e.source === 'habits')?.title).toBe('Вода 3 л');
  });

  it('EN сохраняет набор id событий и имена источников не меняет', () => {
    const storage = mem(base);
    const ru = collectAgenda(storage, range);
    const en = collectAgenda(storage, { ...range, locale: 'en' });
    expect(new Set(en.map((e) => e.id))).toEqual(new Set(ru.map((e) => e.id)));
    expect(en.length).toBe(ru.length);
  });
});
