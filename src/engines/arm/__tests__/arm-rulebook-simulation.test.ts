/**
 * arm-rulebook-simulation.test.ts — симулятор зачёта (раньше 0 тестов).
 * Проверяем поведение по правилам: стратегия попыток, протокол снаряда,
 * сетка WAF (double-elimination, 2 поражения = вылет).
 */
import { describe, it, expect } from 'vitest';
import { buildAttemptStrategy, simulateImplementProtocol, simulateWafBracket } from '../arm-rulebook-simulation.engine';
import { ARMLIFTING_USA_2026_SNAPSHOT, getImplementProtocol } from '../arm-rulebook';
import type { ImplementProtocol } from '../arm-rulebook';

function requireProtocol(id: string): ImplementProtocol {
  const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, id);
  if (!protocol) throw new Error(`protocol ${id} not found`);
  return protocol;
}

/** Синтетический протокол с фиксированными 3 попытками: в снапшоте 2026 такого формата нет. */
const FIXED_THREE_PROTOCOL: ImplementProtocol = {
  id: 'synthetic-fixed-three',
  implement: 'axle_60mm',
  name: 'Synthetic fixed three-attempt protocol',
  eventExampleId: 'synthetic-fixed-three',
  scope: 'event_specific',
  attemptPolicy: {
    mode: 'three_increasing_weights',
    maxAttempts: 3,
    timeLimitSeconds: 60,
    missConsequence: 'not_specified',
    weightOrder: 'increasing',
  },
  sourceSections: ['synthetic test fixture only'],
  verified: true,
};

const UNLIMITED_ELIMINATION_PROTOCOL = requireProtocol('super-series-grandfather-clock-2026');
const UNLIMITED_NOT_SPECIFIED_PROTOCOL = requireProtocol('worlds-sse-anvil-2026');
const ONE_MINUTE_MAX_PROTOCOL = requireProtocol('worlds-axle-60mm-2026');
const MEDLEY_PROTOCOL = requireProtocol('worlds-saxon-medley-2x5-2026');

describe('buildAttemptStrategy', () => {
  it('неверифицированный протокол → invalid, без выдуманных весов', () => {
    const fake = { ...FIXED_THREE_PROTOCOL, verified: false } as unknown as ImplementProtocol;
    const r = buildAttemptStrategy(fake, {});
    expect(r.valid).toBe(false);
    expect(r.strategy).toBeNull();
    expect(r.errors.join(' ')).toMatch(/не подтверждён/i);
  });

  it('three_increasing_weights (synthetic fixture): строго возрастающие веса, ровно 3', () => {
    const r = buildAttemptStrategy(FIXED_THREE_PROTOCOL, { startWeightKg: 50 });
    expect(r.valid).toBe(true);
    const w = r.strategy!.weightsKg;
    expect(w).toHaveLength(3);
    expect(w).toEqual([50, 52.5, 55]);
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1]);
    expect(buildAttemptStrategy(FIXED_THREE_PROTOCOL, {}).valid).toBe(false);
  });

  it('unlimited: без весов и без цели → честная ошибка (не молчаливый план)', () => {
    const r = buildAttemptStrategy(UNLIMITED_NOT_SPECIFIED_PROTOCOL, {});
    expect(r.valid).toBe(false);
    expect(r.errors.join(' ')).toMatch(/без лимита попыток/i);
  });

  it('unlimited: строит веса от опенера к цели и предупреждает, если порядок не задан', () => {
    const r = buildAttemptStrategy(UNLIMITED_NOT_SPECIFIED_PROTOCOL, {
      startWeightKg: 80,
      targetWeightKg: 90,
      stepKg: 5,
    });
    expect(r.valid).toBe(true);
    expect(r.strategy?.mode).toBe('unlimited');
    expect(r.strategy?.maxAttempts).toBe('unlimited');
    expect(r.strategy?.weightsKg).toEqual([80, 85, 90]);
    expect(r.warnings.join(' ')).toMatch(/не задан/i);

    const gfc = buildAttemptStrategy(UNLIMITED_ELIMINATION_PROTOCOL, {
      startWeightKg: 80,
      targetWeightKg: 95,
      stepKg: 5,
    });
    expect(gfc.valid).toBe(true);
    expect(gfc.strategy?.weightsKg).toEqual([80, 85, 90, 95]);
    expect(gfc.warnings).toEqual([]);
  });

  it('one_minute_max: одна попытка из опенера/цели; несколько весов отклоняются', () => {
    expect(buildAttemptStrategy(ONE_MINUTE_MAX_PROTOCOL, { startWeightKg: 100, targetWeightKg: 110 })).toMatchObject({
      valid: true,
      strategy: { mode: 'one_minute_max', maxAttempts: 1, weightsKg: [100] },
    });
    expect(buildAttemptStrategy(ONE_MINUTE_MAX_PROTOCOL, { weightsKg: [100, 105] }).valid).toBe(false);
    expect(buildAttemptStrategy(ONE_MINUTE_MAX_PROTOCOL, {}).valid).toBe(false);
  });

  it('medley_60s: принимает веса и предупреждает о не заданном порядке', () => {
    const r = buildAttemptStrategy(MEDLEY_PROTOCOL, { weightsKg: [80, 100, 90] });
    expect(r.valid).toBe(true);
    expect(r.strategy?.mode).toBe('medley_60s');
    expect(r.strategy?.weightsKg).toEqual([80, 100, 90]);
    expect(r.warnings.join(' ')).toMatch(/не задан/i);
  });

  it('ошибки стратегии — по-русски, без английских токенов', () => {
    const unverified = buildAttemptStrategy(
      { ...FIXED_THREE_PROTOCOL, verified: false } as unknown as ImplementProtocol,
      {},
    );
    expect(unverified.errors.join(' ')).toContain('не подтверждён');

    const oneMinuteEmpty = buildAttemptStrategy(ONE_MINUTE_MAX_PROTOCOL, {});
    expect(oneMinuteEmpty.errors.join(' ')).toContain('опенер или цель');

    const oneMinuteMany = buildAttemptStrategy(ONE_MINUTE_MAX_PROTOCOL, { weightsKg: [100, 105] });
    expect(oneMinuteMany.errors.join(' ')).toContain('ровно один вес');

    const oneMinuteBad = buildAttemptStrategy(ONE_MINUTE_MAX_PROTOCOL, { weightsKg: [0] });
    expect(oneMinuteBad.errors.join(' ')).toContain('положительными конечными числами');

    const unlimitedEmpty = buildAttemptStrategy(UNLIMITED_NOT_SPECIFIED_PROTOCOL, {});
    expect(unlimitedEmpty.errors.join(' ')).toContain('без лимита попыток');

    const medleyEmpty = buildAttemptStrategy(MEDLEY_PROTOCOL, {});
    expect(medleyEmpty.errors.join(' ')).toContain('медли');

    const threeEmpty = buildAttemptStrategy(FIXED_THREE_PROTOCOL, {});
    expect(threeEmpty.errors.join(' ')).toContain('три возрастающих положительных веса');

    const threeWrong = buildAttemptStrategy(FIXED_THREE_PROTOCOL, { weightsKg: [50, 50, 60] });
    expect(threeWrong.errors.join(' ')).toContain('строго возрастающих');

    for (const result of [
      unverified,
      oneMinuteEmpty,
      oneMinuteMany,
      oneMinuteBad,
      unlimitedEmpty,
      medleyEmpty,
      threeEmpty,
      threeWrong,
    ]) {
      expect(result.valid).toBe(false);
      expect(result.errors.join(' ')).not.toMatch(/strategy|Protocol|weight|verified/i);
    }
  });
});

describe('simulateImplementProtocol — правила события', () => {
  it('промах = выбыл (eliminate_from_event) — следующие попытки игнорируются', () => {
    const r = simulateImplementProtocol(UNLIMITED_ELIMINATION_PROTOCOL, [
      { weightKg: 100, success: true },
      { weightKg: 110, success: false },
      { weightKg: 120, success: true },
    ]);
    expect(r.status).toBe('eliminated');
    expect(r.completedAttempts).toBe(2);
    expect(r.ignoredAttempts).toBe(1);
    expect(r.bestWeightKg).toBe(100);
  });

  it('not_specified: промах не считается выбыванием, результат честно предупреждает', () => {
    const r = simulateImplementProtocol(ONE_MINUTE_MAX_PROTOCOL, [{ weightKg: 100, success: false }]);
    expect(r.status).toBe('completed');
    expect(r.missConsequence).toBe('not_specified');
    expect(r.warnings.join(' ')).toMatch(/не выводит выбывание/i);
  });

  it('no_elimination (medley): промах на верхнем пине не выбивает и не даёт предупреждения о невыясненном последствии', () => {
    const r = simulateImplementProtocol(MEDLEY_PROTOCOL, [
      { weightKg: 80, success: true },
      { weightKg: 100, success: false },
      { weightKg: 90, success: true },
    ]);
    expect(r.status).toBe('completed');
    expect(r.ignoredAttempts).toBe(0);
    expect(r.bestWeightKg).toBe(90);
    expect(r.warnings).toEqual([]);
  });

  it('превышение лимита попыток → invalid (не молчаливый пропуск)', () => {
    // конечное число попыток: synthetic three-attempt fixture (maxAttempts = 3)
    const many = Array.from({ length: 5 }, (_, i) => ({ weightKg: 100 + i, success: true }));
    const r = simulateImplementProtocol(FIXED_THREE_PROTOCOL, many);
    expect(r.status).toBe('invalid');
    expect(r.errors.join(' ')).toMatch(/не более 3 попыток/);

    // реальный протокол Worlds 60mm Axle: максимум 1 попытка
    const axleOver = simulateImplementProtocol(ONE_MINUTE_MAX_PROTOCOL, [
      { weightKg: 100, success: true },
      { weightKg: 101, success: true },
    ]);
    expect(axleOver.status).toBe('invalid');
    expect(axleOver.errors.join(' ')).toMatch(/не более 1 попытки/);
  });

  it('неверифицированный протокол → invalid', () => {
    const p = { ...UNLIMITED_NOT_SPECIFIED_PROTOCOL, verified: false } as unknown as ImplementProtocol;
    const r = simulateImplementProtocol(p, [{ weightKg: 100, success: true }]);
    expect(r.status).toBe('invalid');
  });

  it('невалидный вес → invalid с номером попытки', () => {
    const r = simulateImplementProtocol(UNLIMITED_NOT_SPECIFIED_PROTOCOL, [
      { weightKg: 100, success: true },
      { weightKg: -5, success: true },
    ]);
    expect(r.status).toBe('invalid');
    expect(r.errors.join(' ')).toMatch(/Попытка 2/);
  });

  it('длительность больше 60 секунд → invalid', () => {
    const r = simulateImplementProtocol(UNLIMITED_ELIMINATION_PROTOCOL, [
      { weightKg: 100, success: true, durationSeconds: 61 },
    ]);
    expect(r.status).toBe('invalid');
    expect(r.errors.join(' ')).toMatch(/Попытка 1.*60 с/);
  });

  it('three_increasing_weights (synthetic fixture): нерастущий вес → invalid', () => {
    const r = simulateImplementProtocol(FIXED_THREE_PROTOCOL, [
      { weightKg: 100, success: true },
      { weightKg: 100, success: true },
    ]);
    expect(r.status).toBe('invalid');
    expect(r.errors.join(' ')).toMatch(/вес не увеличивается/i);
  });

  it('ошибки симуляции — по-русски (неверифицированный протокол, список, вес, длительность)', () => {
    const unverified = simulateImplementProtocol(
      { ...UNLIMITED_NOT_SPECIFIED_PROTOCOL, verified: false } as unknown as ImplementProtocol,
      [{ weightKg: 100, success: true }],
    );
    expect(unverified.status).toBe('invalid');
    expect(unverified.errors.join(' ')).toContain('не подтверждён');

    const notList = simulateImplementProtocol(ONE_MINUTE_MAX_PROTOCOL, {} as any);
    expect(notList.status).toBe('invalid');
    expect(notList.errors.join(' ')).toContain('Список попыток должен быть конечным');

    const badWeight = simulateImplementProtocol(UNLIMITED_NOT_SPECIFIED_PROTOCOL, [{ weightKg: 0, success: true }]);
    expect(badWeight.status).toBe('invalid');
    expect(badWeight.errors.join(' ')).toContain('Попытка 1: некорректный вес');

    const badDuration = simulateImplementProtocol(UNLIMITED_NOT_SPECIFIED_PROTOCOL, [
      { weightKg: 100, success: true, durationSeconds: -1 },
    ]);
    expect(badDuration.status).toBe('invalid');
    expect(badDuration.errors.join(' ')).toContain('превышен лимит 60 с или некорректная длительность');

    const nonIncreasing = simulateImplementProtocol(FIXED_THREE_PROTOCOL, [
      { weightKg: 100, success: true },
      { weightKg: 100, success: true },
    ]);
    expect(nonIncreasing.errors.join(' ')).toContain('Попытка 2: вес не увеличивается');

    for (const result of [unverified, notList, badWeight, badDuration, nonIncreasing]) {
      expect(result.errors.join(' ')).not.toMatch(/Attempt|Protocol|finite|invalid weight|duration/i);
    }
  });

  it('лучший результат — максимум среди ПРИНЯТЫХ успешных', () => {
    const r = simulateImplementProtocol(UNLIMITED_NOT_SPECIFIED_PROTOCOL, [
      { weightKg: 80, success: true },
      { weightKg: 120, success: true },
      { weightKg: 90, success: true },
    ]);
    expect(r.bestWeightKg).toBe(120);
  });
});

describe('simulateWafBracket — двойное выбывание', () => {
  const ents = [
    { id: 'a', country: 'RU' },
    { id: 'b', country: 'RU' },
    { id: 'c', country: 'US' },
    { id: 'd', country: 'US' },
  ];

  it('2 поражения = вылет; победитель определяется только при 1 активном', () => {
    // Раунд 1: a бьёт b, c бьёт d. Раунд 2 (upper): a бьёт c.
    // Нижняя сетка: b выбывает после 2-го поражения, d тоже.
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'b', winnerId: 'a' },
      { round: 1, bracket: 'upper' as const, leftId: 'c', rightId: 'd', winnerId: 'c' },
      { round: 2, bracket: 'lower' as const, leftId: 'b', rightId: 'd', winnerId: 'b' }, // d: 2 поражения → вылет
    ]);
    expect(res.errors).toEqual([]);
    const d = res.standings.find((s) => s.id === 'd')!;
    expect(d.losses).toBe(2);
    expect(d.eliminated).toBe(true);
  });

  it('дубль entrant → invalid', () => {
    const res = simulateWafBracket([{ id: 'a' }, { id: 'a' }], []);
    expect(res.status).toBe('invalid');
    expect(res.errors.join(' ')).toMatch(/Duplicate/);
  });

  it('матч с выбывшим → invalid', () => {
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'b', winnerId: 'a' }, // b:1
      { round: 1, bracket: 'upper' as const, leftId: 'c', rightId: 'd', winnerId: 'c' }, // d:1
      { round: 2, bracket: 'lower' as const, leftId: 'b', rightId: 'd', winnerId: 'b' }, // d:2 → вылет
      { round: 3, bracket: 'lower' as const, leftId: 'd', rightId: 'c', winnerId: 'd' }, // выбывший в матче
    ]);
    expect(res.status).toBe('invalid');
    expect(res.errors.join(' ')).toMatch(/already eliminated/);
  });

  it('матч с одним и тем же участником дважды → invalid', () => {
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'a', winnerId: 'a' },
    ]);
    expect(res.status).toBe('invalid');
    expect(res.errors.join(' ')).toMatch(/same entrant/);
  });

  it('победитель не из пары → invalid', () => {
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'b', winnerId: 'z' },
    ]);
    expect(res.status).toBe('invalid');
    expect(res.errors.join(' ')).toMatch(/winner must be one/);
  });

  it('не-WAF снапшот → invalid (не строим сетку по чужим правилам)', () => {
    const notWaf: any = { rules: { kind: 'armlifting_usa' } };
    const res = simulateWafBracket(ents, [], notWaf);
    expect(res.status).toBe('invalid');
    expect(res.errors.join(' ')).toMatch(/not a WAF/);
  });

  it('пустые entrants → invalid', () => {
    const res = simulateWafBracket([], []);
    expect(res.status).toBe('invalid');
  });

  it('рематч вне place-standing → warning (не ошибка)', () => {
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'b', winnerId: 'a' },
      { round: 2, bracket: 'lower' as const, leftId: 'a', rightId: 'b', winnerId: 'a' },
    ]);
    expect(res.warnings.join(' ')).toMatch(/Rematch/);
  });

  it('одинаковая страна в 1-м раунде → warning', () => {
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'b', winnerId: 'a' },
    ]);
    expect(res.warnings.join(' ')).toMatch(/same-country/);
  });

  it('полный мини-турнир: 1 активный → champion + complete', () => {
    // 4 участника: a бьёт всех; c,b,d набирают по 2 поражения.
    const res = simulateWafBracket(ents, [
      { round: 1, bracket: 'upper' as const, leftId: 'a', rightId: 'b', winnerId: 'a' },
      { round: 1, bracket: 'upper' as const, leftId: 'c', rightId: 'd', winnerId: 'c' },
      { round: 2, bracket: 'upper' as const, leftId: 'a', rightId: 'c', winnerId: 'a' }, // c:1
      { round: 2, bracket: 'lower' as const, leftId: 'b', rightId: 'd', winnerId: 'b' }, // d:2 → вылет
      { round: 3, bracket: 'lower' as const, leftId: 'c', rightId: 'b', winnerId: 'c' }, // b:2 → вылет
      { round: 4, bracket: 'lower' as const, leftId: 'a', rightId: 'c', winnerId: 'c' }, // a:1
      { round: 5, bracket: 'lower' as const, leftId: 'a', rightId: 'c', winnerId: 'a' }, // c:2 → вылет
    ]);
    expect(res.errors).toEqual([]);
    expect(res.standings.find((s) => s.id === 'a')!.losses).toBe(1);
    expect(res.status).toBe('complete');
    expect(res.championId).toBe('a');
    expect(res.eliminated.length).toBe(3);
  });
});
