/**
 * prevention-screening.test.ts — Pr3 «Скрининг натурала» студии «Здоровье»
 * (HS-волна 23). Реестр — приказ Минздрава России № 404н (ред. 15.06.2026),
 * Приложение № 1: 15 правил с точными возрастными перечнями; правила без
 * источника/возрастов отбрасываются; фильтр по полу/возрасту и ближайшие
 * возрастные пороги.
 */
import { describe, it, expect } from 'vitest';
import {
  SCREENING_DISCLAIMER,
  SCREENING_NEED_PROFILE_REASON,
  SCREENING_NO_SOURCE_REASON,
  SCREENING_RULES,
  SCREENING_SOURCE_CHECKED,
  SCREENING_SOURCE_DOC,
  SCREENING_SOURCE_URL,
  buildNaturalScreening,
  describeScreeningNextAge,
  screeningSexLabel,
  validateScreeningRules,
  type ScreeningRule,
} from '../prevention-screening';

function rule(partial: Partial<ScreeningRule> & { id: string }): ScreeningRule {
  return {
    title: `Правило ${partial.id}`,
    hint: 'Подсказка',
    sex: 'any',
    ages: [30],
    source: 'Тестовый источник (только unit-тест)',
    ...partial,
  };
}

function range(from: number, to: number, step = 1): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n += step) out.push(n);
  return out;
}

const TEST_RULES: ScreeningRule[] = [
  rule({ id: 'any-40-42', sex: 'any', ages: [40, 42] }),
  rule({ id: 'male-45', sex: 'male', ages: [45] }),
  rule({ id: 'female-40-41', sex: 'female', ages: [40, 41] }),
];

describe('константы источника и дисклеймеров', () => {
  it('официальный источник РФ зафиксирован дословно', () => {
    expect(SCREENING_SOURCE_DOC).toBe(
      'Приказ Минздрава России от 27.04.2021 № 404н (ред. от 15.06.2026), Приложение № 1',
    );
    expect(SCREENING_SOURCE_URL).toBe('https://sudact.ru/law/prikaz-minzdrava-rossii-ot-27042021-n-404n/');
    expect(SCREENING_SOURCE_CHECKED).toBe('2027-01-01');
    expect(SCREENING_DISCLAIMER).toBe(
      'Это не назначение: объём обследований определяет врач; региональные программы могут добавлять исследования. Порядок — по приказу Минздрава России № 404н.',
    );
    expect(SCREENING_NEED_PROFILE_REASON).toBe(
      'Укажите дату рождения и пол в профиле — покажем исследования по вашему возрасту.',
    );
    expect(SCREENING_NO_SOURCE_REASON).toBe(
      'Нет проверенных источников РФ по скринингу — рекомендации не формируются. Требования по фазе — в календаре выше.',
    );
  });
});

describe('SCREENING_RULES — 15 правил по приказу № 404н', () => {
  it('15 правил, у каждого непустой источник, валидные возрасты и допустимый пол', () => {
    expect(SCREENING_RULES).toHaveLength(15);
    expect(SCREENING_RULES.map((r) => r.id)).toEqual([
      'bmi',
      'bp',
      'cholesterol',
      'glucose',
      'fluorography',
      'ecg',
      'iop',
      'cbc',
      'hepatitis_c',
      'fit',
      'psa',
      'mammography',
      'cervix_cytology',
      'gynecologist',
      'egd',
    ]);
    for (const r of SCREENING_RULES) {
      expect(r.source.trim().length, r.id).toBeGreaterThan(0);
      expect(r.source).toContain('404н');
      expect(r.source).toBe(SCREENING_SOURCE_DOC);
      expect(r.title.trim().length, r.id).toBeGreaterThan(0);
      expect(r.hint.trim().length, r.id).toBeGreaterThan(0);
      expect(['any', 'male', 'female']).toContain(r.sex);
      expect(r.ages.length, r.id).toBeGreaterThan(0);
      for (const age of r.ages) {
        expect(Number.isInteger(age), `${r.id}:${age}`).toBe(true);
        expect(age).toBeGreaterThanOrEqual(18);
        expect(age).toBeLessThanOrEqual(99);
      }
      expect(new Set(r.ages).size, r.id).toBe(r.ages.length);
      expect(r.ages, r.id).toEqual([...r.ages].sort((a, b) => a - b));
    }
    expect(validateScreeningRules(SCREENING_RULES)).toHaveLength(15);
  });

  it('названия правил — дословно из перечня', () => {
    const byId = Object.fromEntries(SCREENING_RULES.map((r) => [r.id, r.title]));
    expect(byId).toEqual({
      bmi: 'Антропометрия (рост, масса тела, окружность талии, ИМТ)',
      bp: 'Измерение артериального давления на периферических артериях',
      cholesterol: 'Определение уровня общего холестерина в крови',
      glucose: 'Определение уровня глюкозы в крови натощак',
      fluorography: 'Флюорография лёгких',
      ecg: 'Электрокардиография в покое',
      iop: 'Измерение внутриглазного давления',
      cbc: 'Общий анализ крови',
      hepatitis_c: 'Исследование на антитела к гепатиту C (суммарные антитела классов M и G)',
      fit: 'Исследование кала на скрытую кровь (иммунохимический метод)',
      psa: 'Определение простат-специфического антигена (ПСА) в крови',
      mammography: 'Маммография обеих молочных желёз в двух проекциях',
      cervix_cytology: 'Цитологическое исследование мазка с шейки матки',
      gynecologist: 'Осмотр фельдшером (акушеркой) или врачом акушером-гинекологом',
      egd: 'Эзофагогастродуоденоскопия',
    });
  });

  it('возрастные перечни точно совпадают с приказом', () => {
    const byId = Object.fromEntries(SCREENING_RULES.map((r) => [r.id, r]));
    const ages18_99 = range(18, 99);

    for (const id of ['bmi', 'bp', 'cholesterol', 'glucose']) {
      expect(byId[id].sex).toBe('any');
      expect(byId[id].ages).toEqual(ages18_99);
    }
    expect(byId.fluorography.sex).toBe('any');
    expect(byId.fluorography.ages).toEqual([...range(18, 64, 2), ...range(66, 98, 2)]);
    expect(byId.ecg.sex).toBe('any');
    expect(byId.ecg.ages).toEqual(range(35, 99));
    expect(byId.iop.sex).toBe('any');
    expect(byId.iop.ages).toEqual(range(40, 99));
    expect(byId.cbc.sex).toBe('any');
    expect(byId.cbc.ages).toEqual(range(40, 99));
    expect(byId.hepatitis_c.sex).toBe('any');
    expect(byId.hepatitis_c.ages).toEqual([25, 35, 45, 55, 65, 75, 85, 95]);

    expect(byId.fit.sex).toBe('any');
    expect(byId.fit.agesBySex).toEqual({
      male: [...range(40, 64, 2), ...range(65, 75)],
      female: [...range(40, 62, 2), ...range(65, 75)],
    });

    expect(byId.psa.sex).toBe('male');
    expect(byId.psa.ages).toEqual([45, 50, 55, 60, 64]);
    expect(byId.mammography.sex).toBe('female');
    expect(byId.mammography.ages).toEqual([...range(40, 64, 2), 66, 68, 70, 72, 74]);
    expect(byId.cervix_cytology.sex).toBe('female');
    expect(byId.cervix_cytology.ages).toEqual(range(18, 63, 3));
    expect(byId.gynecologist.sex).toBe('female');
    expect(byId.gynecologist.ages).toEqual(ages18_99);
    expect(byId.egd.sex).toBe('any');
    expect(byId.egd.ages).toEqual([45]);
  });
});

describe('validateScreeningRules — обязательный источник, валидные возрасты, дедуп', () => {
  it('отбрасывает правила без source/id/title/возрастов/валидного пола', () => {
    const input: ScreeningRule[] = [
      rule({ id: 'valid', ages: [50, 40, 40, 45.5, 17, 100, Number.NaN] }),
      rule({ id: 'no-source', source: '   ' }),
      rule({ id: '', title: 'Без id' }),
      rule({ id: 'no-title', title: '   ' }),
      rule({ id: 'no-ages', ages: [] }),
      rule({ id: 'bad-ages', ages: [17, 100, 45.5, Number.NaN] }),
      rule({ id: 'bad-sex', sex: 'other' as unknown as ScreeningRule['sex'] }),
      rule({ id: 'missing-sex', sex: undefined as unknown as ScreeningRule['sex'] }),
      rule({ id: 'no-ages-field', ages: undefined as unknown as number[] }),
    ];

    const out = validateScreeningRules(input);
    expect(out.map((r) => r.id)).toEqual(['valid']);
    expect(out[0].ages).toEqual([40, 50]);
    expect(out.every((r) => r.source.trim().length > 0)).toBe(true);
  });

  it('дедуплицирует по id (первое вхождение), обрезает пробелы, сохраняет sourceNote', () => {
    const out = validateScreeningRules([
      rule({
        id: ' trim ',
        title: '  Первое  ',
        hint: '  Подсказка  ',
        source: '  Источник  ',
        sourceNote: '  Примечание  ',
        ages: [45, 30],
      }),
      rule({ id: 'trim', title: 'Второе' }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      id: 'trim',
      title: 'Первое',
      hint: 'Подсказка',
      sex: 'any',
      ages: [30, 45],
      source: 'Источник',
      sourceNote: 'Примечание',
    });
  });

  it('валидирует agesBySex: чистит возрасты и отбрасывает пустые/невалидные', () => {
    const out = validateScreeningRules([
      rule({
        id: 'sex-ages',
        ages: [40, 64],
        agesBySex: { male: [64, 40, 40, 10], female: [62, 40, 101] },
      }),
      rule({ id: 'empty-by-sex', agesBySex: { male: [], female: [5] } }),
    ]);
    expect(out[0].agesBySex).toEqual({ male: [40, 64], female: [40, 62] });
    expect(out[1].agesBySex).toBeUndefined();
  });

  it('битый вход → []', () => {
    expect(validateScreeningRules(null)).toEqual([]);
    expect(validateScreeningRules(undefined)).toEqual([]);
    expect(validateScreeningRules('nope' as unknown as ScreeningRule[])).toEqual([]);
  });
});

describe('buildNaturalScreening — фильтр по полу и возрасту', () => {
  it('мужчина 45: общие 18+, ЭКГ/ВГД/ОАК, гепатит C, ПСА, ЭГДС; без женских и флюорографии', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 45 });
    expect(res.status).toBe('ready');
    expect(res.rules).toHaveLength(15);
    expect(res.reason).toBe('');
    expect(res.matched.map((r) => r.id)).toEqual([
      'bmi',
      'bp',
      'cholesterol',
      'glucose',
      'ecg',
      'iop',
      'cbc',
      'hepatitis_c',
      'psa',
      'egd',
    ]);
    const ids = res.matched.map((r) => r.id);
    // FIT у мужчин — чётные 40–64 (40,42,…,64) + 65–75 ежегодно: 45 не входит.
    expect(ids).not.toContain('fit');
    expect(ids).not.toContain('fluorography');
    expect(ids).not.toContain('mammography');
    expect(ids).not.toContain('cervix_cytology');
    expect(ids).not.toContain('gynecologist');
    expect(res.upcoming).toEqual([]);
  });

  it('мужчина 46: FIT и флюорография появляются (чётные возрасты)', () => {
    const ids = buildNaturalScreening({ sex: 'male', age: 46 }).matched.map((r) => r.id);
    expect(ids).toContain('fit');
    expect(ids).toContain('fluorography');
    expect(ids).not.toContain('psa');
    expect(ids).not.toContain('egd');
  });

  it('женщина 42: маммография, FIT, цитология, гинеколог; без ПСА и ЭГДС', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 42 });
    expect(res.status).toBe('ready');
    const ids = res.matched.map((r) => r.id);
    expect(ids).toEqual([
      'bmi',
      'bp',
      'cholesterol',
      'glucose',
      'fluorography',
      'ecg',
      'iop',
      'cbc',
      'fit',
      'mammography',
      'cervix_cytology',
      'gynecologist',
    ]);
    expect(ids).not.toContain('psa');
    expect(ids).not.toContain('hepatitis_c');
    expect(ids).not.toContain('egd');
    expect(res.upcoming.map((u) => ({ id: u.id, nextAge: u.nextAge }))).toEqual([{ id: 'egd', nextAge: 45 }]);
  });

  it('женщина 35: без маммографии и FIT, есть ЭКГ и гепатит C', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 35 });
    const ids = res.matched.map((r) => r.id);
    expect(ids).not.toContain('mammography');
    expect(ids).not.toContain('fit');
    expect(ids).not.toContain('psa');
    expect(ids).toContain('ecg');
    expect(ids).toContain('hepatitis_c');
    expect(ids).toContain('gynecologist');
    expect(ids).not.toContain('cervix_cytology'); // 18+3k: 33, 36 — 35 не входит
  });

  it('мужчина 30: без ПСА, ЭКГ и гепатита C', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 30 });
    const ids = res.matched.map((r) => r.id);
    expect(ids).not.toContain('psa');
    expect(ids).not.toContain('ecg');
    expect(ids).not.toContain('hepatitis_c');
    expect(ids).toContain('bmi');
    expect(ids).toContain('fluorography');
  });

  it('мужчина 66: флюорография (чётное 66), FIT (65–75), без ПСА и ЭГДС', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 66 });
    const ids = res.matched.map((r) => r.id);
    expect(ids).toEqual(['bmi', 'bp', 'cholesterol', 'glucose', 'fluorography', 'ecg', 'iop', 'cbc', 'fit']);
    expect(ids).not.toContain('psa');
    expect(ids).not.toContain('hepatitis_c');
    expect(ids).not.toContain('egd');
  });

  it('FIT различает пол на границах 40–64: мужчина 64 — да, женщина 64 — нет, 65 — да оба', () => {
    expect(buildNaturalScreening({ sex: 'male', age: 64 }).matched.map((r) => r.id)).toContain('fit');
    expect(buildNaturalScreening({ sex: 'female', age: 64 }).matched.map((r) => r.id)).not.toContain('fit');
    expect(buildNaturalScreening({ sex: 'female', age: 62 }).matched.map((r) => r.id)).toContain('fit');
    expect(buildNaturalScreening({ sex: 'female', age: 63 }).matched.map((r) => r.id)).not.toContain('fit');
    expect(buildNaturalScreening({ sex: 'male', age: 65 }).matched.map((r) => r.id)).toContain('fit');
    expect(buildNaturalScreening({ sex: 'female', age: 65 }).matched.map((r) => r.id)).toContain('fit');
  });

  it('флюорография: чётные 18–64 и 66–98; 65 и 99 не входят', () => {
    const has = (age: number): boolean =>
      buildNaturalScreening({ sex: 'male', age }).matched.some((r) => r.id === 'fluorography');
    expect(has(18)).toBe(true);
    expect(has(19)).toBe(false);
    expect(has(64)).toBe(true);
    expect(has(65)).toBe(false);
    expect(has(66)).toBe(true);
    expect(has(98)).toBe(true);
    expect(has(99)).toBe(false);
  });

  it('ПСА: только мужчины 45, 50, 55, 60, 64', () => {
    const psa = (sex: 'male' | 'female', age: number): boolean =>
      buildNaturalScreening({ sex, age }).matched.some((r) => r.id === 'psa');
    for (const age of [44, 46, 49, 51, 54, 56, 59, 61, 63, 65, 66]) {
      expect(psa('male', age), `male ${age}`).toBe(false);
    }
    for (const age of [45, 50, 55, 60, 64]) {
      expect(psa('male', age), `male ${age}`).toBe(true);
      expect(psa('female', age), `female ${age}`).toBe(false);
    }
  });

  it('маммография: женщины, чётные 40–64 + 66, 68, 70, 72, 74; 65/75 не входят', () => {
    const mammo = (age: number): boolean =>
      buildNaturalScreening({ sex: 'female', age }).matched.some((r) => r.id === 'mammography');
    expect(mammo(39)).toBe(false);
    expect(mammo(40)).toBe(true);
    expect(mammo(41)).toBe(false);
    expect(mammo(64)).toBe(true);
    expect(mammo(65)).toBe(false);
    expect(mammo(66)).toBe(true);
    expect(mammo(74)).toBe(true);
    expect(mammo(75)).toBe(false);
    expect(buildNaturalScreening({ sex: 'male', age: 50 }).matched.some((r) => r.id === 'mammography')).toBe(false);
  });

  it('цитология шейки матки: женщины 18, 21, …, 63; 20/35/64 не входят', () => {
    const cyto = (age: number): boolean =>
      buildNaturalScreening({ sex: 'female', age }).matched.some((r) => r.id === 'cervix_cytology');
    expect(cyto(18)).toBe(true);
    expect(cyto(20)).toBe(false);
    expect(cyto(21)).toBe(true);
    expect(cyto(35)).toBe(false);
    expect(cyto(63)).toBe(true);
    expect(cyto(64)).toBe(false);
    expect(buildNaturalScreening({ sex: 'male', age: 48 }).matched.some((r) => r.id === 'cervix_cytology')).toBe(false);
  });

  it('гепатит C: 25, 35, 45, 55, 65, 75, 85, 95', () => {
    const hcv = (age: number): boolean =>
      buildNaturalScreening({ sex: 'female', age }).matched.some((r) => r.id === 'hepatitis_c');
    for (const age of [24, 26, 34, 36, 44, 46, 94, 96, 99]) {
      expect(hcv(age), `age ${age}`).toBe(false);
    }
    for (const age of [25, 35, 45, 55, 65, 75, 85, 95]) {
      expect(hcv(age), `age ${age}`).toBe(true);
    }
  });

  it('ЭКГ/ВГД/ОАК: границы 35 и 40', () => {
    const ids = (age: number): string[] => buildNaturalScreening({ sex: 'male', age }).matched.map((r) => r.id);
    expect(ids(34)).not.toContain('ecg');
    expect(ids(35)).toContain('ecg');
    expect(ids(35)).not.toContain('iop');
    expect(ids(35)).not.toContain('cbc');
    expect(ids(39)).not.toContain('iop');
    expect(ids(40)).toEqual(expect.arrayContaining(['ecg', 'iop', 'cbc']));
    expect(ids(99)).toEqual(['bmi', 'bp', 'cholesterol', 'glucose', 'ecg', 'iop', 'cbc']);
  });
});

describe('buildNaturalScreening — ближайшие возрастные пороги (upcoming)', () => {
  it('мужчина 40: в upcoming ПСА и ЭГДС с nextAge 45, отсортированы', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 40 });
    expect(res.upcoming.map((u) => ({ id: u.id, nextAge: u.nextAge }))).toEqual([
      { id: 'psa', nextAge: 45 },
      { id: 'egd', nextAge: 45 },
    ]);
    expect(res.upcoming[0].title).toBe('Определение простат-специфического антигена (ПСА) в крови');
    expect(res.matched.map((r) => r.id)).not.toContain('psa');
    expect(res.matched.map((r) => r.id)).not.toContain('egd');
  });

  it('женщина 18: upcoming по возрастам 25 → 35 → 40 → 45, без мужского ПСА', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 18 });
    expect(res.upcoming.map((u) => ({ id: u.id, nextAge: u.nextAge }))).toEqual([
      { id: 'hepatitis_c', nextAge: 25 },
      { id: 'ecg', nextAge: 35 },
      { id: 'iop', nextAge: 40 },
      { id: 'cbc', nextAge: 40 },
      { id: 'fit', nextAge: 40 },
      { id: 'mammography', nextAge: 40 },
      { id: 'egd', nextAge: 45 },
    ]);
    expect(res.upcoming.map((u) => u.id)).not.toContain('psa');
    const ages = res.upcoming.map((u) => u.nextAge);
    expect(ages).toEqual([...ages].sort((a, b) => a - b));
  });

  it('правило с прошедшими возрастами не попадает в upcoming (гепатит C у 36)', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 36 });
    expect(res.upcoming.map((u) => u.id)).not.toContain('hepatitis_c');
    expect(res.upcoming.map((u) => ({ id: u.id, nextAge: u.nextAge }))).toEqual([
      { id: 'iop', nextAge: 40 },
      { id: 'cbc', nextAge: 40 },
      { id: 'fit', nextAge: 40 },
      { id: 'psa', nextAge: 45 },
      { id: 'egd', nextAge: 45 },
    ]);
  });

  it('женщина 64: FIT не матчится и не upcoming (перечень 40–62 + 65–75)', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 64 });
    expect(res.matched.map((r) => r.id)).not.toContain('fit');
    expect(res.upcoming.map((u) => u.id)).not.toContain('fit');
  });
});

describe('buildNaturalScreening — need_profile, no_source, источник', () => {
  it('без возраста/пола или возраст вне 18..99 → need_profile', () => {
    const cases: Array<Parameters<typeof buildNaturalScreening>[0]> = [
      undefined,
      null,
      {},
      { age: undefined, sex: undefined },
      { sex: 'male' },
      { age: 45 },
      { age: null, sex: 'male' },
      { age: 45, sex: null },
      { age: 17, sex: 'male' },
      { age: 100, sex: 'male' },
      { age: 45.5, sex: 'male' },
      { age: Number.NaN, sex: 'male' },
    ];
    for (const input of cases) {
      const res = buildNaturalScreening(input);
      expect(res.status, JSON.stringify(input)).toBe('need_profile');
      expect(res.rules).toHaveLength(15);
      expect(res.matched).toEqual([]);
      expect(res.upcoming).toEqual([]);
      expect(res.reason).toBe(SCREENING_NEED_PROFILE_REASON);
      expect(res.disclaimer).toBe(SCREENING_DISCLAIMER);
      expect(res.source).toEqual({
        doc: SCREENING_SOURCE_DOC,
        url: SCREENING_SOURCE_URL,
        checkedAt: SCREENING_SOURCE_CHECKED,
      });
    }
  });

  it('пустой реестр → no_source с прежней причиной и дисклеймером', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 45, rules: [] });
    expect(res.status).toBe('no_source');
    expect(res.rules).toEqual([]);
    expect(res.matched).toEqual([]);
    expect(res.upcoming).toEqual([]);
    expect(res.reason).toBe(SCREENING_NO_SOURCE_REASON);
    expect(res.disclaimer).toBe(SCREENING_DISCLAIMER);
    expect(res.source.doc).toBe(SCREENING_SOURCE_DOC);
  });

  it('правила без source/возрастов отбрасываются → no_source', () => {
    const res = buildNaturalScreening({
      sex: 'male',
      age: 45,
      rules: [
        rule({ id: 'blank-source', source: '   ' }),
        rule({ id: 'empty-ages', ages: [] }),
        rule({ id: 'bad-ages', ages: [17, 100, 45.5] }),
      ],
    });
    expect(res.status).toBe('no_source');
    expect(res.rules).toEqual([]);
    expect(res.reason).toBe(SCREENING_NO_SOURCE_REASON);
  });

  it('rules: null/undefined → реестр по умолчанию', () => {
    const withNull = buildNaturalScreening({ sex: 'male', age: 45, rules: null });
    expect(withNull.status).toBe('ready');
    expect(withNull.rules).toHaveLength(15);
    expect(withNull.matched.map((r) => r.id)).toContain('psa');
  });

  it('source и disclaimer присутствуют в ready-ответе', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 42 });
    expect(res.source).toEqual({
      doc: SCREENING_SOURCE_DOC,
      url: SCREENING_SOURCE_URL,
      checkedAt: SCREENING_SOURCE_CHECKED,
    });
    expect(res.disclaimer).toBe(SCREENING_DISCLAIMER);
    expect(res.reason).toBe('');
  });
});

describe('buildNaturalScreening — переопределение правил (тестовые правила)', () => {
  it('мужчина 30: upcoming any-40-42 и male-45, женское правило исключено', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 30, rules: TEST_RULES });
    expect(res.status).toBe('ready');
    expect(res.rules.map((r) => r.id)).toEqual(['any-40-42', 'male-45', 'female-40-41']);
    expect(res.matched).toEqual([]);
    expect(res.upcoming.map((u) => ({ id: u.id, nextAge: u.nextAge }))).toEqual([
      { id: 'any-40-42', nextAge: 40 },
      { id: 'male-45', nextAge: 45 },
    ]);
  });

  it('мужчина 45: male-45 матчится, upcoming пуст', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 45, rules: TEST_RULES });
    expect(res.matched.map((r) => r.id)).toEqual(['male-45']);
    expect(res.upcoming).toEqual([]);
  });

  it('женщина 40: any-40-42 и female-40-41 матчатся, мужское исключено', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 40, rules: TEST_RULES });
    expect(res.matched.map((r) => r.id)).toEqual(['any-40-42', 'female-40-41']);
    expect(res.upcoming).toEqual([]);
  });

  it('без пола/возраста на тестовых правилах → need_profile, сохраняет sourceNote', () => {
    const res = buildNaturalScreening({ age: 30, rules: TEST_RULES });
    expect(res.status).toBe('need_profile');
    expect(res.reason).toBe(SCREENING_NEED_PROFILE_REASON);

    const withNote = buildNaturalScreening({
      sex: 'male',
      age: 45,
      rules: [rule({ id: 'note', sex: 'male', ages: [45], sourceNote: '  фикстура  ' })],
    });
    expect(withNote.status).toBe('ready');
    expect(withNote.matched[0].sourceNote).toBe('фикстура');
  });
});

describe('детерминизм и устойчивость реестра', () => {
  it('повторный вызов даёт тот же результат; мутация выдачи не портит реестр', () => {
    const first = buildNaturalScreening({ sex: 'female', age: 42 });
    const second = buildNaturalScreening({ sex: 'female', age: 42 });
    expect(second).toEqual(first);

    first.rules[0].ages.push(100);
    const third = buildNaturalScreening({ sex: 'female', age: 42 });
    expect(third.rules[0].ages).not.toContain(100);
    expect(SCREENING_RULES[0].ages).not.toContain(100);
  });
});

describe('хелперы UI', () => {
  it('describeScreeningNextAge согласует «год/года/лет»', () => {
    expect(describeScreeningNextAge(45)).toBe('в 45 лет');
    expect(describeScreeningNextAge(42)).toBe('в 42 года');
    expect(describeScreeningNextAge(51)).toBe('в 51 год');
    expect(describeScreeningNextAge(11)).toBe('в 11 лет');
    expect(describeScreeningNextAge(21)).toBe('в 21 год');
    expect(describeScreeningNextAge(22)).toBe('в 22 года');
  });

  it('screeningSexLabel: мужской / женский / любой', () => {
    expect(screeningSexLabel('male')).toBe('мужской');
    expect(screeningSexLabel('female')).toBe('женский');
    expect(screeningSexLabel('any')).toBe('любой');
  });
});
