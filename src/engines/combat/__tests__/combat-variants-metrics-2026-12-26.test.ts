/**
 * combat-variants-metrics-2026-12-26.test.ts — P1-7: сравнение метрик A/B.
 *
 * Проверяем чистый слой: сводные метрики считаются из plan.weeksData,
 * направления «больше/меньше/равно» честные, отсутствующие поля дают
 * null/«—» (не 0), а diffCombatVariants сохраняет прежний контракт.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  variantFromPlan,
  compareCombatVariantMetrics,
  diffCombatVariants,
  loadCombatVariants,
  saveCombatVariants,
  isCombatVariantShape,
  COMBAT_VARIANTS_KEY,
  type CombatVariantMetricRow,
} from '../combat-variants';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import type { CombatPlan } from '../combat.types';

beforeEach(() => localStorage.clear());

const mkPlan = (over: any = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

const byKey = (rows: CombatVariantMetricRow[], key: string): CombatVariantMetricRow => {
  const r = rows.find((x) => x.key === key);
  if (!r) throw new Error(`нет строки метрики ${key}`);
  return r;
};

const dirOf = (a: number, b: number) => (b > a ? 'more' : b < a ? 'less' : 'equal');

const sessionsOf = (p: CombatPlan) => p.weeksData.reduce((sum, w) => sum + (w.sessions?.length || 0), 0);
const setsOf = (p: CombatPlan) => p.weeksData.reduce((sum, w) => sum + Number(w.totalSets || 0), 0);
const tonnageOf = (p: CombatPlan) => p.weeksData.reduce((sum, w) => sum + Number((w as any).totalTonnage || 0), 0);

const mkPhasesPlan = (weeks: Array<{ phase: string; deload?: boolean; taper?: boolean }>): CombatPlan =>
  ({
    id: 'cb_phases_metrics',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: weeks.length,
    patternId: 'combat_3a',
    rationale: [],
    inputSnapshot: {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: weeks.length,
      daysPerWeek: 3,
      patternId: 'combat_3a',
    },
    weeksData: weeks.map((w, i) => ({
      week: i + 1,
      phase: w.phase,
      deload: !!w.deload,
      taper: !!w.taper,
      sessions: [],
      totalSets: 0,
      totalTonnage: 0,
    })),
  }) as any;

describe('P1-7.1 — недели/сессии/сеты/тоннаж считаются из plan.weeksData', () => {
  it('сводные числа совпадают с weeksData и получают направление больше/меньше', () => {
    const pA = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const pB = mkPlan({ weeks: 8, daysPerWeek: 4 });
    const a = variantFromPlan(pA, 'A', '2026-01-01T00:00:00.000Z');
    const b = variantFromPlan(pB, 'B', '2026-01-02T00:00:00.000Z');

    const rows = compareCombatVariantMetrics(a, b);
    expect(rows.map((r) => r.key)).toEqual(
      expect.arrayContaining([
        'weeks',
        'sessions',
        'sets',
        'tonnage',
        'phases',
        'deloadWeeks',
        'taperWeeks',
        'impactJumpSets',
        'impactPlyoSets',
        'impactHardSpar',
        'startDate',
        'fightDate',
        'fightStyle',
        'styleVariant',
        'discipline',
        'goal',
        'level',
      ]),
    );

    const weeksRow = byKey(rows, 'weeks');
    expect(weeksRow).toMatchObject({
      a: '6',
      b: '8',
      aNum: 6,
      bNum: 8,
      delta: 2,
      direction: 'more',
      changed: true,
      missing: false,
    });

    const sessionsA = sessionsOf(pA);
    const sessionsB = sessionsOf(pB);
    expect(byKey(rows, 'sessions')).toMatchObject({
      a: String(sessionsA),
      b: String(sessionsB),
      aNum: sessionsA,
      bNum: sessionsB,
      delta: sessionsB - sessionsA,
      direction: dirOf(sessionsA, sessionsB),
      changed: sessionsA !== sessionsB,
      missing: false,
    });

    const setsA = setsOf(pA);
    const setsB = setsOf(pB);
    expect(byKey(rows, 'sets')).toMatchObject({
      a: String(setsA),
      b: String(setsB),
      aNum: setsA,
      bNum: setsB,
      direction: dirOf(setsA, setsB),
      missing: false,
    });

    const tonnageA = tonnageOf(pA);
    const tonnageB = tonnageOf(pB);
    expect(byKey(rows, 'tonnage')).toMatchObject({
      a: String(tonnageA),
      b: String(tonnageB),
      aNum: tonnageA,
      bNum: tonnageB,
      direction: dirOf(tonnageA, tonnageB),
      missing: false,
    });

    // Обратный порядок меняет направление на противоположное.
    const reverse = compareCombatVariantMetrics(b, a);
    expect(byKey(reverse, 'weeks')).toMatchObject({ a: '8', b: '6', delta: -2, direction: 'less' });
    expect(byKey(reverse, 'sessions').direction).toBe(
      sessionsA === sessionsB ? 'equal' : sessionsB > sessionsA ? 'less' : 'more',
    );
  });
});

describe('P1-7.2 — распределение фаз (% недель), разгрузки и таперы', () => {
  it('проценты по фазам детерминированы и не зависят от порядка недель', () => {
    const pA = mkPhasesPlan([
      { phase: 'accumulation' },
      { phase: 'accumulation' },
      { phase: 'transmutation' },
      { phase: 'taper', taper: true },
    ]);
    const pB = mkPhasesPlan([
      { phase: 'accumulation' },
      { phase: 'transmutation' },
      { phase: 'realization' },
      { phase: 'deload', deload: true },
    ]);
    const rows = compareCombatVariantMetrics(variantFromPlan(pA, 'A'), variantFromPlan(pB, 'B'));

    expect(byKey(rows, 'phases')).toMatchObject({
      a: 'Накопление 50% · Трансформация 25% · Тапер 25%',
      b: 'Накопление 25% · Трансформация 25% · Реализация 25% · Разгрузка 25%',
      direction: 'none',
      changed: true,
      missing: false,
    });
    expect(byKey(rows, 'deloadWeeks')).toMatchObject({ a: '0', b: '1', direction: 'more', delta: 1, missing: false });
    expect(byKey(rows, 'taperWeeks')).toMatchObject({ a: '1', b: '0', direction: 'less', delta: -1, missing: false });

    const pC = mkPhasesPlan([{ phase: 'accumulation' }, { phase: 'transmutation' }]);
    const pD = mkPhasesPlan([{ phase: 'transmutation' }, { phase: 'accumulation' }]);
    const sameDist = compareCombatVariantMetrics(variantFromPlan(pC, 'C'), variantFromPlan(pD, 'D'));
    expect(byKey(sameDist, 'phases')).toMatchObject({
      a: 'Накопление 50% · Трансформация 50%',
      b: 'Накопление 50% · Трансформация 50%',
      changed: false,
      direction: 'equal',
      missing: false,
    });
  });

  it('без недель/фаз — честные «—»/null, а не выдуманные проценты', () => {
    const empty = variantFromPlan(mkPhasesPlan([]), 'Пусто');
    const some = variantFromPlan(mkPhasesPlan([{ phase: 'accumulation' }]), 'Одна');
    const rows = compareCombatVariantMetrics(empty, some);
    expect(byKey(rows, 'phases')).toMatchObject({ a: '—', b: 'Накопление 100%', changed: true, missing: true });
    expect(byKey(rows, 'deloadWeeks')).toMatchObject({ a: '—', b: '0', aNum: null, bNum: 0, missing: true });
    expect(byKey(rows, 'taperWeeks')).toMatchObject({ a: '—', b: '0', aNum: null, bNum: 0, missing: true });
  });
});

describe('P1-7.3 — impact load из plan.impactLoad (если есть)', () => {
  const base = mkPlan({ weeks: 4 });
  const withImpact = {
    ...base,
    impactLoad: { plyoSets: 8, jumpSets: 12, hardSparSessions: 2, perWeek: [2, 2, 2, 2] },
  } as CombatPlan;
  const withoutImpact = { ...base, impactLoad: null } as CombatPlan;
  const zeroImpact = {
    ...base,
    impactLoad: { plyoSets: 0, jumpSets: 0, hardSparSessions: 0, perWeek: [0, 0, 0, 0] },
  } as CombatPlan;

  it('jumpSets/plyoSets/hardSpar сравниваются по числам, отсутствие сводки → «—»', () => {
    const rows = compareCombatVariantMetrics(variantFromPlan(withImpact, 'A'), variantFromPlan(withoutImpact, 'B'));
    expect(byKey(rows, 'impactJumpSets')).toMatchObject({
      a: '12',
      b: '—',
      aNum: 12,
      bNum: null,
      delta: null,
      direction: 'none',
      changed: true,
      missing: true,
    });
    expect(byKey(rows, 'impactPlyoSets')).toMatchObject({ a: '8', b: '—', aNum: 8, bNum: null, missing: true });
    expect(byKey(rows, 'impactHardSpar')).toMatchObject({ a: '2', b: '—', aNum: 2, bNum: null, missing: true });
  });

  it('ноль — это факт, а не «нет данных»', () => {
    const rows = compareCombatVariantMetrics(variantFromPlan(withImpact, 'A'), variantFromPlan(zeroImpact, 'B'));
    expect(byKey(rows, 'impactJumpSets')).toMatchObject({
      a: '12',
      b: '0',
      aNum: 12,
      bNum: 0,
      delta: -12,
      direction: 'less',
      changed: true,
      missing: false,
    });
    expect(byKey(rows, 'impactPlyoSets')).toMatchObject({ b: '0', bNum: 0, direction: 'less', missing: false });
    expect(byKey(rows, 'impactHardSpar')).toMatchObject({ b: '0', bNum: 0, direction: 'less', missing: false });
  });

  it('поле impactLoad отсутствует у обоих — обе стороны «—» без изменений', () => {
    const noField = { ...base } as any;
    delete noField.impactLoad;
    const rows = compareCombatVariantMetrics(variantFromPlan(noField, 'A'), variantFromPlan(withoutImpact, 'B'));
    expect(byKey(rows, 'impactJumpSets')).toMatchObject({
      a: '—',
      b: '—',
      aNum: null,
      bNum: null,
      direction: 'none',
      changed: false,
      missing: true,
    });
  });
});

describe('P1-7.4 — старт/бой и стиль/дисциплина/цель', () => {
  it('даты и контекст берутся из inputSnapshot и показываются по-русски', () => {
    const pA = mkPlan({
      discipline: 'kickboxing',
      goal: 'endurance',
      level: 'advanced',
      styleVariant: 'muay_thai',
      fightStyle: 'striker',
      startDate: '2026-01-05',
      fightDate: '2026-03-01',
      weeks: 9,
    });
    const pB = mkPlan({
      discipline: 'wrestling',
      goal: 'camp',
      level: 'intermediate',
      styleVariant: 'bjj_gi',
      fightStyle: 'grappler',
      weeks: 6,
    });
    const rows = compareCombatVariantMetrics(variantFromPlan(pA, 'A'), variantFromPlan(pB, 'B'));

    expect(byKey(rows, 'startDate')).toMatchObject({
      a: '2026-01-05',
      b: '—',
      changed: true,
      missing: true,
      direction: 'none',
    });
    expect(byKey(rows, 'fightDate')).toMatchObject({ a: '2026-03-01', b: '—', changed: true, missing: true });
    expect(byKey(rows, 'fightStyle')).toMatchObject({
      a: 'Ударник',
      b: 'Борец',
      changed: true,
      missing: false,
      direction: 'none',
    });
    expect(byKey(rows, 'styleVariant')).toMatchObject({
      a: 'Муай-тай',
      b: 'БЖЖ · gi',
      changed: true,
      missing: false,
    });
    expect(byKey(rows, 'discipline')).toMatchObject({ a: 'Кикбоксинг', b: 'Борьба', changed: true, missing: false });
    expect(byKey(rows, 'goal')).toMatchObject({
      a: 'Силовая выносливость',
      b: 'Кэмп к бою',
      changed: true,
      missing: false,
    });
    expect(byKey(rows, 'level')).toMatchObject({ a: 'Продвинутый', b: 'Средний', changed: true, missing: false });
  });

  it('без дат/стиля у обоих — «—» и missing, без выдуманных значений', () => {
    const p = mkPlan();
    const rows = compareCombatVariantMetrics(variantFromPlan(p, 'A'), variantFromPlan(p, 'B'));
    for (const key of ['startDate', 'fightDate', 'fightStyle', 'styleVariant']) {
      expect(byKey(rows, key)).toMatchObject({ a: '—', b: '—', changed: false, missing: true, direction: 'none' });
    }
  });
});

describe('P1-7.5 — честные «нет данных» и детерминизм', () => {
  it('пустой weeksData → null/«—», даже если totalSets/totalTonnage варианта = 0', () => {
    const base = mkPlan();
    const emptyPlan = { ...base, weeksData: [] } as CombatPlan;
    const vEmpty = variantFromPlan(emptyPlan, 'Пусто');
    expect(vEmpty.totalSets).toBe(0);
    expect(vEmpty.tonnage).toBe(0);

    const rows = compareCombatVariantMetrics(vEmpty, variantFromPlan(base, 'Обычный'));
    for (const key of ['weeks', 'sessions', 'sets', 'tonnage', 'phases', 'deloadWeeks', 'taperWeeks']) {
      expect(byKey(rows, key)).toMatchObject({ a: '—', aNum: null, missing: true, changed: true });
    }
  });

  it('одинаковые полные варианты: всё «равно», без изменений', () => {
    const p = mkPlan({
      discipline: 'kickboxing',
      goal: 'power',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 3,
      styleVariant: 'kickboxing_full',
      fightStyle: 'striker',
      startDate: '2026-01-05',
      fightDate: '2026-02-02',
    });
    const a = variantFromPlan(p, 'A', '2026-01-01T00:00:00.000Z');
    const b = variantFromPlan(p, 'B', '2026-01-02T00:00:00.000Z');
    const rows = compareCombatVariantMetrics(a, b);
    expect(rows.every((r) => !r.missing)).toBe(true);
    expect(rows.every((r) => !r.changed)).toBe(true);
    expect(rows.every((r) => r.direction === 'equal')).toBe(true);
  });

  it('сравнение чистое и детерминированное — Date.now не вызывается', () => {
    const a = variantFromPlan(mkPlan({ weeks: 6 }), 'A', '2026-01-01T00:00:00.000Z');
    const b = variantFromPlan(mkPlan({ weeks: 4 }), 'B', '2026-01-02T00:00:00.000Z');
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now не должен вызываться');
    });
    try {
      const first = compareCombatVariantMetrics(a, b);
      const second = compareCombatVariantMetrics(a, b);
      expect(first).toEqual(second);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('P1-7.6 — diffCombatVariants сохраняет контракт и получает direction', () => {
  it('прежние ключи на месте, у числовых строк есть направление', () => {
    const pA = mkPlan({ weeks: 4, daysPerWeek: 3, discipline: 'mma', goal: 'power', level: 'intermediate' });
    const pB = mkPlan({
      weeks: 6,
      daysPerWeek: 4,
      discipline: 'boxing',
      goal: 'camp',
      level: 'advanced',
      fightDate: '2026-06-01',
      startDate: '2026-04-01',
      weightCutKg: 2,
    });
    const a = variantFromPlan(pA, 'A', '2026-01-01T00:00:00.000Z');
    const b = variantFromPlan(pB, 'B', '2026-01-02T00:00:00.000Z');
    const rows = diffCombatVariants(a, b);
    const keys = rows.map((r) => r.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'discipline',
        'goal',
        'level',
        'weeks',
        'daysPerWeek',
        'patternId',
        'totalSets',
        'tonnage',
        'fight',
        'weightCut',
      ]),
    );

    expect(rows.find((r) => r.key === 'weeks')!).toMatchObject({ label: 'Недели', changed: true, direction: 'more' });
    expect(rows.find((r) => r.key === 'daysPerWeek')!).toMatchObject({ changed: true, direction: 'more' });
    expect(rows.find((r) => r.key === 'discipline')!).toMatchObject({ changed: true, direction: 'none' });
    expect(rows.find((r) => r.key === 'fight')!).toMatchObject({ label: 'Бой', changed: true, a: 'нет', b: 'да' });
    expect(rows.find((r) => r.key === 'weightCut')!).toMatchObject({ changed: true, a: 'нет', b: 'да' });

    const setsRow = rows.find((r) => r.key === 'totalSets')!;
    const tonnageRow = rows.find((r) => r.key === 'tonnage')!;
    expect(setsRow.changed).toBe(true);
    expect(['more', 'less']).toContain(setsRow.direction);
    expect(tonnageRow.changed).toBe(true);
    expect(['more', 'less']).toContain(tonnageRow.direction);

    // Раньше строки «Бой»/«Сгон» не имели direction — теперь equal/ none, контракт полей сохранён.
    const same = diffCombatVariants(a, a);
    expect(same.every((r) => !r.changed && r.direction === 'equal')).toBe(true);
  });

  it('load/save вариантов не сломаны и форма CombatVariant сохранена', () => {
    const plan = mkPlan({ weeks: 4 });
    const a = variantFromPlan(plan, 'Первый', '2026-01-01T00:00:00.000Z');
    const b = variantFromPlan(mkPlan({ weeks: 3, daysPerWeek: 2 }), 'Второй', '2026-01-02T00:00:00.000Z');
    expect(isCombatVariantShape(a)).toBe(true);
    expect(saveCombatVariants([a, b])).toBe(true);
    expect(localStorage.getItem(COMBAT_VARIANTS_KEY)).toBeTruthy();
    const loaded = loadCombatVariants();
    expect(loaded.map((v) => v.name)).toEqual(['Первый', 'Второй']);
    expect(loaded[0]).toMatchObject({
      id: a.id,
      name: 'Первый',
      inputs: a.inputs,
      totalSets: a.totalSets,
      tonnage: a.tonnage,
      hasFight: a.hasFight,
      hasWeightCut: a.hasWeightCut,
    });
    expect(loaded[0].plan.id).toBe(a.plan.id);
    expect(loaded[0].plan.weeksData.length).toBe(a.plan.weeksData.length);
  });
});
