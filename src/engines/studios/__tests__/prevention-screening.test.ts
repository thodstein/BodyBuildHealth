/**
 * prevention-screening.test.ts — Pr3 «Скрининг натурала» студии «Здоровье»
 * (HS-волна 23). Реестр пуст (нет проверенных РФ-источников) → no_source;
 * правила без source отбрасываются; фильтр по полу/возрасту — только на
 * переданных тестовых правилах.
 */
import { describe, it, expect } from 'vitest';
import {
  SCREENING_NO_SOURCE_REASON,
  SCREENING_RULES,
  buildNaturalScreening,
  validateScreeningRules,
  type ScreeningRule,
} from '../prevention-screening';

const TEST_RULES: ScreeningRule[] = [
  {
    id: 'male-40-55',
    title: 'Тестовое правило для мужчин 40–55',
    hint: 'Проверка фильтра по полу и возрасту',
    sex: 'male',
    ageFrom: 40,
    ageTo: 55,
    source: 'Тестовый источник (только unit-тест)',
    sourceNote: 'фикстура',
  },
  {
    id: 'female-only',
    title: 'Тестовое правило для женщин',
    hint: 'Должно не подойти мужчине',
    sex: 'female',
    source: 'Тестовый источник (только unit-тест)',
  },
  {
    id: 'from-50',
    title: 'Тестовое правило с 50 лет',
    hint: 'Нижняя граница возраста',
    ageFrom: 50,
    source: 'Тестовый источник (только unit-тест)',
  },
  {
    id: 'all-ages',
    title: 'Тестовое правило без ограничений',
    hint: 'Подходит всем',
    source: 'Тестовый источник (только unit-тест)',
  },
  {
    id: 'no-source',
    title: 'Правило без источника',
    hint: 'Должно отбрасываться',
    source: '   ',
  },
];

describe('SCREENING_RULES — пустой реестр без выдуманных рекомендаций', () => {
  it('реестр пуст, статус no_source и фиксированная причина', () => {
    expect(SCREENING_RULES).toEqual([]);
    const res = buildNaturalScreening({ sex: 'male', age: 35 });
    expect(res.status).toBe('no_source');
    expect(res.rules).toEqual([]);
    expect(res.matched).toEqual([]);
    expect(res.reason).toBe(
      'Нет проверенных источников РФ по скринингу — рекомендации не формируются. Требования по фазе — в календаре выше.',
    );
    expect(res.reason).toBe(SCREENING_NO_SOURCE_REASON);
  });

  it('без аргументов/с мусором — тоже no_source', () => {
    expect(buildNaturalScreening().status).toBe('no_source');
    expect(
      buildNaturalScreening({
        rules: [{ id: 'x', title: 'Без источника', hint: 'h', source: '' }],
      }).status,
    ).toBe('no_source');
  });
});

describe('validateScreeningRules — обязательный непустой источник', () => {
  it('отбрасывает правила без source / пустой source и без id/title', () => {
    const input = [
      ...TEST_RULES,
      { id: 'blank-source', title: 'Пустой источник', hint: 'h', source: '' },
      { id: '', title: 'Без id', hint: 'h', source: 'src' },
      { id: 'no-title', title: '   ', hint: 'h', source: 'src' },
      { id: 'bad-sex', title: 'Плохой пол', hint: 'h', sex: 'other', source: 'src' },
      { id: 'bad-age', title: 'Перевёрнутый возраст', hint: 'h', ageFrom: 60, ageTo: 40, source: 'src' },
    ] as unknown as ScreeningRule[];

    const out = validateScreeningRules(input);
    expect(out.map((r) => r.id)).toEqual(['male-40-55', 'female-only', 'from-50', 'all-ages']);
    expect(out.every((r) => r.source.trim().length > 0)).toBe(true);
  });

  it('дедуплицирует по id, обрезает пробелы, битый вход → []', () => {
    const out = validateScreeningRules([
      { id: ' dup ', title: '  Первое  ', hint: 'h', source: '  Источник  ' },
      { id: 'dup', title: 'Второе', hint: 'h', source: 'Источник 2' },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'dup', title: 'Первое', source: 'Источник' });

    expect(validateScreeningRules(null)).toEqual([]);
    expect(validateScreeningRules(undefined)).toEqual([]);
    expect(validateScreeningRules('nope' as unknown as ScreeningRule[])).toEqual([]);
  });
});

describe('buildNaturalScreening — фильтр по полу и возрасту (тестовые правила)', () => {
  it('мужчина 45: подходят male 40–55, from-50 (нет: 45 < 50), all-ages', () => {
    const res = buildNaturalScreening({ sex: 'male', age: 45, rules: TEST_RULES });
    expect(res.status).toBe('ready');
    expect(res.rules.map((r) => r.id)).toEqual(['male-40-55', 'female-only', 'from-50', 'all-ages']);
    expect(res.matched.map((r) => r.id)).toEqual(['male-40-55', 'all-ages']);
    expect(res.reason).toBe('Проверенных правил: 4, подходит вам: 2.');
    // sourceNote сохраняется
    expect(res.matched[0].sourceNote).toBe('фикстура');
  });

  it('женщина 52: female-only, from-50, all-ages', () => {
    const res = buildNaturalScreening({ sex: 'female', age: 52, rules: TEST_RULES });
    expect(res.matched.map((r) => r.id)).toEqual(['female-only', 'from-50', 'all-ages']);
  });

  it('возраст вне диапазона/неизвестен: правила с границами не подбираются', () => {
    const noAge = buildNaturalScreening({ sex: 'male', rules: TEST_RULES });
    expect(noAge.matched.map((r) => r.id)).toEqual(['all-ages']);

    const noSex = buildNaturalScreening({ age: 30, rules: TEST_RULES });
    // male-40-55 (возраст + пол) и female-only (пол) не подходят; all-ages — да
    expect(noSex.matched.map((r) => r.id)).toEqual(['all-ages']);

    const old = buildNaturalScreening({ sex: 'male', age: 60, rules: TEST_RULES });
    expect(old.matched.map((r) => r.id)).toEqual(['from-50', 'all-ages']);
  });

  it('правило с source не проходит, если source — пробелы', () => {
    const res = buildNaturalScreening({
      sex: 'male',
      age: 45,
      rules: [{ id: 's', title: 'T', hint: 'h', source: '   ' }],
    });
    expect(res.status).toBe('no_source');
    expect(res.rules).toEqual([]);
    expect(res.reason).toBe(SCREENING_NO_SOURCE_REASON);
  });
});
