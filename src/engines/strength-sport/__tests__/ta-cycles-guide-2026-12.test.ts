/**
 * ta-cycles-guide-2026-12.test.ts — справочник-гид по всем циклам ТА/стронга (Волна 7 + W2C/PAR-1).
 * Проверяет полноту/порядок записей, совпадение с meta SS_CYCLES, карту происхождения
 * (26 explicit / 21 not_stated), фильтры (режим/уровень/период/недели/оборудование/поиск),
 * сравнение без рекомендаций, сводку, формат текста и отсутствие мутаций/выдуманных ссылок.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import {
  CYCLES_GUIDE,
  CYCLES_GUIDE_DISCLAIMER,
  CYCLES_GUIDE_NOT_STATED_SOURCE,
  CYCLES_GUIDE_SOURCE_MAP,
  compareCyclesGuide,
  cyclesGuideSummary,
  filterCyclesGuide,
  formatCyclesGuideText,
  getCyclesGuide,
  listCyclesGuideIds,
} from '../strength-sport-cycles-guide.engine';

const NOT_STATED_IDS = [
  'ss-hb-mix-8',
  'ss-hb-transit-2',
  'ss-sm-peak-4',
  'ss-sm-press-6',
  'ss-ta-base-6',
  'ss-ta-peak-4',
  // W2C/PAR-1: новые циклы без выдуманного источника.
  'ss-ta-tech-start-4',
  'ss-ta-strength-4d-6',
  'ss-ta-peak-5d-4',
  'ss-ta-female-base-6',
  'ss-ta-masters-3d-8',
  'ss-sm-start-3d-6',
  'ss-sm-static-4d-8',
  'ss-sm-moving-5d-8',
  'ss-sm-peak-5',
  'ss-sm-cond-4d-6',
  'ss-hb-start-3d-4',
  'ss-hb-strength-4d-8',
  'ss-hb-power-5d-8',
  'ss-hb-peak-3d-5',
  'ss-hb-tech-4d-6',
];
const ENGINE_SOURCE = readFileSync(resolve(__dirname, '..', 'strength-sport-cycles-guide.engine.ts'), 'utf8');

describe('CyclesGuide: покрытие и соответствие SS_CYCLES', () => {
  it('все 47 циклов в порядке SS_CYCLES, id уникальны, getCyclesGuide/list работают', () => {
    expect(SS_CYCLES.length).toBe(47);
    expect(CYCLES_GUIDE.length).toBe(SS_CYCLES.length);
    expect(listCyclesGuideIds()).toEqual(SS_CYCLES.map((c) => c.meta.id));
    expect(new Set(listCyclesGuideIds()).size).toBe(47);

    for (const cycle of SS_CYCLES) {
      const entry = getCyclesGuide(cycle.meta.id);
      expect(entry, cycle.meta.id).toBeTruthy();
      expect(entry!.id).toBe(cycle.meta.id);
    }
    expect(getCyclesGuide('ss-nope')).toBeUndefined();
  });

  it('поля записи совпадают с meta цикла; массивы скопированы, не ссылаются на meta', () => {
    for (const cycle of SS_CYCLES) {
      const m = cycle.meta;
      const e = getCyclesGuide(m.id)!;
      expect(e.title, m.id).toBe(m.title);
      expect(e.mode, m.id).toBe(m.mode);
      expect(e.modeLabel, m.id).toBe(m.mode === 'weightlifting' ? 'ТА' : m.mode === 'strongman' ? 'Стронг' : 'Гибрид');
      expect(e.weeks, m.id).toBe(m.weeks);
      expect(e.sessionsPerWeek, m.id).toBe(m.sessionsPerWeek);
      expect(e.sessionsPerWeekMax, m.id).toBe(m.sessionsPerWeekMax);
      expect(e.levels, m.id).toEqual(m.level);
      expect(e.levelsRu.length, m.id).toBe(m.level.length);
      expect(e.period, m.id).toBe(m.period);
      expect(e.equipment, m.id).toEqual(m.equipment);
      expect(e.tags, m.id).toEqual(m.tags ?? []);
      expect(e.needsSpecialty, m.id).toBe(!!m.needsSpecialty);
      expect(e.bulgarian, m.id).toBe(!!m.bulgarian);
      expect(e.tmFactor, m.id).toBe(m.tmFactor);
      expect(e.description, m.id).toBe(m.description);
      expect(e.howItWorks, m.id).toBe(m.howItWorks);
      expect(e.conditions, m.id).toEqual(m.conditions);
      expect(e.phasesCount, m.id).toBe((m.phases ?? []).length);
      expect(e.deloadWeeks, m.id).toEqual(m.deloadWeeks ?? []);
      expect(e.taperWeeks, m.id).toEqual(m.taperWeeks ?? []);
      expect(e.mockWeeks, m.id).toEqual(m.mockWeeks ?? []);

      // Копии массивов: правка записи не меняет meta цикла.
      expect(e.levels, m.id).not.toBe(m.level);
      expect(e.equipment, m.id).not.toBe(m.equipment);
      expect(e.conditions, m.id).not.toBe(m.conditions);
      if (m.tags) expect(e.tags, m.id).not.toBe(m.tags);
      if (m.deloadWeeks) expect(e.deloadWeeks, m.id).not.toBe(m.deloadWeeks);
      if (m.taperWeeks) expect(e.taperWeeks, m.id).not.toBe(m.taperWeeks);
      if (m.mockWeeks) expect(e.mockWeeks, m.id).not.toBe(m.mockWeeks);
      if (m.phases) expect(e.phasesCount, m.id).toBe(m.phases.length);
    }
  });

  it('флаги/особые поля: болгарский, TM, спец-снаряды, диапазон дней', () => {
    const bulgarian = getCyclesGuide('ss-ta-bulgarian')!;
    expect(bulgarian.bulgarian).toBe(true);
    expect(bulgarian.modeLabel).toBe('ТА');
    expect(bulgarian.levels).toEqual(['advanced', 'enhanced']);
    expect(bulgarian.levelsRu).toEqual(['Продвинутый', 'На курсе']);
    expect(formatCyclesGuideText(bulgarian)).toContain('болгарский daily-max');

    const fiveThreeOne = getCyclesGuide('ss-sm-531-4')!;
    expect(fiveThreeOne.tmFactor).toBe(0.9);
    expect(formatCyclesGuideText(fiveThreeOne)).toContain('TM 90%');

    const press6 = getCyclesGuide('ss-sm-press-6')!;
    expect(press6.needsSpecialty).toBe(true);
    expect(press6.deloadWeeks).toEqual([6]);
    expect(formatCyclesGuideText(press6)).toContain('нужны спец-снаряды');

    const start12 = getCyclesGuide('ss-sm-start-12')!;
    expect(start12.sessionsPerWeek).toBe(3);
    expect(start12.sessionsPerWeekMax).toBe(4);
    expect(formatCyclesGuideText(start12)).toContain('3→4 д/нед');

    const peak4 = getCyclesGuide('ss-sm-peak-4')!;
    expect(peak4.taperWeeks).toEqual([4]);
    expect(peak4.mockWeeks).toEqual([3]);

    const transit = getCyclesGuide('ss-hb-transit-2')!;
    expect(transit.deloadWeeks).toEqual([1, 2]);
    expect(transit.periodRu).toBe('База');
  });
});

describe('CyclesGuide: происхождение (шапки файлов)', () => {
  it('карта покрывает все 47 id; 26 explicit и 21 not_stated', () => {
    const ids = SS_CYCLES.map((c) => c.meta.id).sort();
    expect(Object.keys(CYCLES_GUIDE_SOURCE_MAP).sort()).toEqual(ids);

    const notStated = CYCLES_GUIDE.filter((e) => e.sourceStatus === 'not_stated').map((e) => e.id);
    expect(notStated.sort()).toEqual([...NOT_STATED_IDS].sort());
    expect(notStated.length).toBe(21);
    expect(CYCLES_GUIDE.filter((e) => e.sourceStatus === 'explicit').length).toBe(26);

    for (const id of NOT_STATED_IDS) {
      const e = getCyclesGuide(id)!;
      expect(e.sourceStatus, id).toBe('not_stated');
      expect(e.sourceLine, id).toBe(CYCLES_GUIDE_NOT_STATED_SOURCE);
      expect(e.sourceLine, id).toBe('Источник не указан в карточке цикла — открытый шаблон/методика приложения');
    }
    for (const e of CYCLES_GUIDE.filter((x) => x.sourceStatus === 'explicit')) {
      expect(e.sourceLine, e.id).toMatch(/^Источник \(из шапки файла цикла\): /);
      expect(e.sourceLine.length, e.id).toBeGreaterThan(35);
    }
  });

  it('переносит только формулировки шапок; нет PMID/http/doi.org', () => {
    expect(getCyclesGuide('ss-ta-general-8')!.sourceLine).toContain('Catalyst-style general 8-week');
    expect(getCyclesGuide('ss-ta-soviet-8')!.sourceLine).toContain('Soviet 8-week weightlifting program');
    expect(getCyclesGuide('ss-ta-bulgarian')!.sourceLine).toContain('Torokhtiy-гид');
    expect(getCyclesGuide('ss-sm-cube-12')!.sourceLine).toContain('Cube Method for Strongman');
    expect(getCyclesGuide('ss-sm-taper-2')!.sourceLine).toContain('Winwood 2014/Sports Med 2026');
    expect(getCyclesGuide('ss-sm-base-12')!.sourceLine).toContain('Scribd');

    const allText = JSON.stringify(CYCLES_GUIDE);
    expect(allText).not.toMatch(/PMID/i);
    expect(allText).not.toMatch(/https?:\/\//i);
    expect(allText).not.toMatch(/doi\.org/i);
  });
});

describe('CyclesGuide: filterCyclesGuide', () => {
  it('пустой фильтр → все 47 в порядке CYCLES_GUIDE; вход не мутируется', () => {
    const before = JSON.stringify(SS_CYCLES);
    const all = filterCyclesGuide();
    expect(all.map((e) => e.id)).toEqual(listCyclesGuideIds());
    expect(filterCyclesGuide({}).length).toBe(47);
    expect(JSON.stringify(SS_CYCLES)).toBe(before);

    const result = filterCyclesGuide();
    result.pop();
    expect(CYCLES_GUIDE.length).toBe(47);

    const input = { query: '  ' };
    expect(filterCyclesGuide(input).length).toBe(47);
    expect(input).toEqual({ query: '  ' });
  });

  it('режим и уровень: 19 ТА + 19 стронг + 9 гибрид; level фильтрует по meta.level', () => {
    const ta = filterCyclesGuide({ mode: 'weightlifting' });
    const sm = filterCyclesGuide({ mode: 'strongman' });
    const hb = filterCyclesGuide({ mode: 'hybrid' });
    expect([ta.length, sm.length, hb.length]).toEqual([19, 19, 9]);
    expect(ta.every((e) => e.mode === 'weightlifting')).toBe(true);
    expect(sm.every((e) => e.mode === 'strongman')).toBe(true);
    expect(hb.every((e) => e.mode === 'hybrid')).toBe(true);

    const beginner = filterCyclesGuide({ level: 'beginner' });
    expect(beginner.length).toBeGreaterThan(0);
    expect(beginner.length).toBeLessThan(47);
    expect(beginner.every((e) => e.levels.includes('beginner'))).toBe(true);
    expect(beginner.some((e) => e.id === 'ss-ta-general-8')).toBe(true);
    expect(beginner.some((e) => e.id === 'ss-ta-bulgarian')).toBe(false);

    const comb = filterCyclesGuide({ mode: 'weightlifting', level: 'beginner' });
    expect(comb.every((e) => e.mode === 'weightlifting' && e.levels.includes('beginner'))).toBe(true);
    expect(comb.some((e) => e.id === 'ss-ta-technique-6')).toBe(true);
  });

  it('период и maxWeeks: peak/base/mixed; maxWeeks 4 → ровно 9 коротких циклов', () => {
    const peak = filterCyclesGuide({ period: 'peak' });
    expect(peak.length).toBeGreaterThan(0);
    expect(peak.every((e) => e.period === 'peak')).toBe(true);
    expect(peak.some((e) => e.id === 'ss-ta-peak-4')).toBe(true);

    const hybridBase = filterCyclesGuide({ mode: 'hybrid', period: 'base' });
    expect(hybridBase.map((e) => e.id).sort()).toEqual(['ss-hb-base-10', 'ss-hb-start-3d-4', 'ss-hb-transit-2']);

    const short = filterCyclesGuide({ maxWeeks: 4 });
    expect(short.length).toBe(9);
    expect(short.every((e) => e.weeks <= 4)).toBe(true);
    expect(short.map((e) => e.id).sort()).toEqual(
      [
        'ss-hb-transit-2',
        'ss-sm-531-4',
        'ss-sm-peak-4',
        'ss-sm-taper-2',
        'ss-ta-peak-4',
        'ss-ta-taper-2',
        'ss-ta-tech-start-4',
        'ss-ta-peak-5d-4',
        'ss-hb-start-3d-4',
      ].sort(),
    );
    expect(filterCyclesGuide({ maxWeeks: Number.NaN }).length).toBe(47);
  });

  it('equipment: доступное ⊇ требуемого (строка и массив, регистр не важен)', () => {
    const onlyBarbell = filterCyclesGuide({ equipment: ['barbell'] });
    expect(onlyBarbell.length).toBe(24);
    expect(onlyBarbell.every((e) => e.equipment.every((eq) => eq === 'barbell'))).toBe(true);
    expect(onlyBarbell.some((e) => e.id === 'ss-ta-general-8')).toBe(true);
    expect(onlyBarbell.some((e) => e.id === 'ss-sm-531-4')).toBe(true);
    expect(onlyBarbell.some((e) => e.id === 'ss-hb-mix-8')).toBe(false);

    const withDumbbell = filterCyclesGuide({ equipment: ['barbell', 'dumbbell'] });
    expect(withDumbbell.length).toBe(27);
    expect(withDumbbell.some((e) => e.id === 'ss-hb-mix-8')).toBe(true);
    expect(withDumbbell.some((e) => e.id === 'ss-hb-transit-2')).toBe(true);
    expect(withDumbbell.some((e) => e.id === 'ss-sm-base-12')).toBe(true);
    expect(withDumbbell.some((e) => e.id === 'ss-sm-cube-12')).toBe(false);

    const full = filterCyclesGuide({ equipment: 'BARBELL' });
    expect(full.length).toBe(24);

    const forCube = filterCyclesGuide({ equipment: ['barbell', 'log', 'yoke', 'stone'] });
    expect(forCube.some((e) => e.id === 'ss-sm-cube-12')).toBe(true);
    expect(forCube.some((e) => e.id === 'ss-sm-peak-8')).toBe(false);
    expect(filterCyclesGuide({ equipment: [] }).length).toBe(47);
  });

  it('поиск: регистр/ё→е, слова через AND, по title/description/howItWorks/conditions/tags/sourceLine/id', () => {
    const bolgar = filterCyclesGuide({ query: 'БОЛГАР' });
    expect(bolgar.some((e) => e.id === 'ss-ta-bulgarian')).toBe(true);
    expect(bolgar.some((e) => e.id === 'ss-ta-complete-12')).toBe(true);
    expect(bolgar.some((e) => e.id === 'ss-sm-press-6')).toBe(false);

    expect(filterCyclesGuide({ query: 'cube' }).map((e) => e.id)).toEqual(['ss-sm-cube-12']);
    expect(filterCyclesGuide({ mode: 'strongman', query: 'стронг' }).length).toBe(19);
    expect(filterCyclesGuide({ query: 'куб' }).some((e) => e.id === 'ss-sm-cube-12')).toBe(true);

    const yoe = filterCyclesGuide({ query: 'объём' }).map((e) => e.id);
    const e = filterCyclesGuide({ query: 'объем' }).map((x) => x.id);
    expect(yoe.length).toBeGreaterThan(0);
    expect(e).toEqual(yoe);

    const andQuery = filterCyclesGuide({ query: 'стронг куб' });
    expect(andQuery.map((x) => x.id)).toEqual(['ss-sm-cube-12']);
    expect(filterCyclesGuide({ mode: 'weightlifting', query: 'куб' })).toEqual([]);
    expect(filterCyclesGuide({ query: 'zzzz-нет-такого' })).toEqual([]);
    // deterministic: repeated call returns the same id order
    expect(filterCyclesGuide({ query: 'стронг' }).map((x) => x.id)).toEqual(
      filterCyclesGuide({ query: 'стронг' }).map((x) => x.id),
    );
  });

  it('фильтрация не мутирует SS_CYCLES и CYCLES_GUIDE', () => {
    const cyclesBefore = JSON.stringify(SS_CYCLES);
    const guideBefore = JSON.stringify(CYCLES_GUIDE);
    filterCyclesGuide({ mode: 'hybrid', level: 'beginner', maxWeeks: 10, equipment: 'barbell', query: 'стронг' });
    filterCyclesGuide({ query: 'объём' });
    compareCyclesGuide('ss-ta-general-8', 'ss-ta-peak-4');
    cyclesGuideSummary();
    formatCyclesGuideText(getCyclesGuide('ss-hb-mix-8')!);
    expect(JSON.stringify(SS_CYCLES)).toBe(cyclesBefore);
    expect(JSON.stringify(CYCLES_GUIDE)).toBe(guideBefore);
  });
});

describe('CyclesGuide: compareCyclesGuide', () => {
  it('SS та general-8 vs peak-4: корректные числа/множества/булевы, без «лучше/хуже»', () => {
    const cmp = compareCyclesGuide('ss-ta-general-8', 'ss-ta-peak-4')!;
    expect(cmp).toBeTruthy();
    expect(cmp.a.id).toBe('ss-ta-general-8');
    expect(cmp.b.id).toBe('ss-ta-peak-4');
    expect(cmp.a.title).toBe('ТА общая база — 8 недель (5 д/нед)');
    expect(cmp.b.title).toBe('ТА пик — 4 недели (5 д/нед)');

    expect(cmp.weeks).toEqual({ a: 8, b: 4, delta: -4 });
    expect(cmp.sessionsPerWeek).toEqual({ a: 5, b: 5, delta: 0 });
    expect(cmp.levels.a).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(cmp.levels.b).toEqual(['intermediate', 'advanced', 'enhanced']);
    expect(cmp.levels.same).toBe(false);
    expect(cmp.levels.onlyA).toEqual(['beginner']);
    expect(cmp.levels.onlyB).toEqual(['enhanced']);
    expect(cmp.period).toEqual({ a: 'base', b: 'peak', same: false });
    expect(cmp.equipment.a).toEqual(['barbell']);
    expect(cmp.equipment.b).toEqual(['barbell']);
    expect(cmp.equipment.same).toBe(true);
    expect(cmp.equipment.onlyA).toEqual([]);
    expect(cmp.equipment.onlyB).toEqual([]);
    expect(cmp.deloadWeeks.a).toEqual([]);
    expect(cmp.deloadWeeks.b).toEqual([4]);
    expect(cmp.deloadWeeks.same).toBe(false);
    expect(cmp.taperWeeks).toEqual({ a: [], b: [], same: true });
    expect(cmp.phasesCount).toEqual({ a: 3, b: 3, delta: 0 });

    const json = JSON.stringify(cmp);
    expect(json).not.toMatch(/лучше|хуже/i);
  });

  it('тот же цикл → нулевые дельты и same=true; неизвестный id → null; результат не мутирует гид', () => {
    const same = compareCyclesGuide('ss-sm-531-4', 'ss-sm-531-4')!;
    expect(same.weeks.delta).toBe(0);
    expect(same.sessionsPerWeek.delta).toBe(0);
    expect(same.phasesCount.delta).toBe(0);
    expect(same.levels.same).toBe(true);
    expect(same.period.same).toBe(true);
    expect(same.equipment.same).toBe(true);
    expect(same.deloadWeeks.same).toBe(true);
    expect(same.taperWeeks.same).toBe(true);

    expect(compareCyclesGuide('ss-ta-general-8', 'nope')).toBeNull();
    expect(compareCyclesGuide('nope', 'ss-ta-general-8')).toBeNull();

    const cmp = compareCyclesGuide('ss-ta-general-8', 'ss-ta-peak-4')!;
    const guideBefore = JSON.stringify(CYCLES_GUIDE);
    cmp.levels.a.push('mutated');
    cmp.equipment.a.push('mutated');
    cmp.deloadWeeks.b.push(99);
    cmp.taperWeeks.a.push(99);
    expect(JSON.stringify(CYCLES_GUIDE)).toBe(guideBefore);
    expect(getCyclesGuide('ss-ta-general-8')!.levels).not.toContain('mutated');
    expect(getCyclesGuide('ss-ta-peak-4')!.deloadWeeks).toEqual([4]);
  });

  it('оборудование/уровни сравниваются как множества, делоды/тейперы — как наборы недель', () => {
    const cmp = compareCyclesGuide('ss-sm-cube-12', 'ss-sm-peak-8')!;
    expect(cmp.equipment.same).toBe(false);
    expect(cmp.equipment.onlyA).toEqual(['yoke']);
    expect(cmp.equipment.onlyB).toEqual(['farmers']);
    expect(cmp.deloadWeeks.a).toEqual([10]);
    expect(cmp.deloadWeeks.b).toEqual([4]);
    expect(cmp.deloadWeeks.same).toBe(false);
    expect(cmp.taperWeeks.a).toEqual([12]);
    expect(cmp.taperWeeks.b).toEqual([8]);
    expect(cmp.taperWeeks.same).toBe(false);
    expect(cmp.weeks).toEqual({ a: 12, b: 8, delta: -4 });
  });
});

describe('CyclesGuide: сводка и формат текста', () => {
  it('cyclesGuideSummary сходится с SS_CYCLES: 47 · 19/19/9 · 342 недели', () => {
    const summary = cyclesGuideSummary();
    expect(summary).toEqual({
      total: 47,
      byMode: { weightlifting: 19, strongman: 19, hybrid: 9 },
      totalWeeks: 342,
    });
    const rawTotalWeeks = SS_CYCLES.reduce((sum, c) => sum + c.meta.weeks, 0);
    expect(rawTotalWeeks).toBe(342);
    expect(summary.total).toBe(SS_CYCLES.length);
    expect(summary.totalWeeks).toBe(rawTotalWeeks);
    for (const mode of ['weightlifting', 'strongman', 'hybrid'] as const) {
      expect(summary.byMode[mode]).toBe(SS_CYCLES.filter((c) => c.meta.mode === mode).length);
    }
  });

  it('formatCyclesGuideText содержит поля и честную оговорку; без PMID/http/doi.org', () => {
    const entry = getCyclesGuide('ss-ta-general-8')!;
    const text = formatCyclesGuideText(entry);
    expect(text).toContain(entry.title);
    expect(text).toContain(entry.id);
    expect(text).toContain('Режим: ТА');
    expect(text).toContain('8 нед');
    expect(text).toContain('5 д/нед');
    expect(text).toContain('База');
    expect(text).toContain('Штанга');
    expect(text).toContain(entry.description);
    expect(text).toContain(entry.howItWorks);
    expect(text).toContain(entry.conditions[0]);
    expect(text).toContain(entry.sourceLine);
    expect(text).toContain(CYCLES_GUIDE_DISCLAIMER);
    expect(text).toContain('не индивидуальная программа');
    expect(text).toContain('не гарантия результата');
    expect(text).toContain('ранжирование в конструкторе');
    expect(text).not.toMatch(/PMID|https?:\/\/|doi\.org/i);

    for (const e of CYCLES_GUIDE) {
      const t = formatCyclesGuideText(e);
      expect(t, e.id).toContain(CYCLES_GUIDE_DISCLAIMER);
      expect(t, e.id).not.toMatch(/PMID|https?:\/\/|doi\.org/i);
    }
    const notStatedText = formatCyclesGuideText(getCyclesGuide('ss-ta-base-6')!);
    expect(notStatedText).toContain('Источник не указан в карточке цикла');
  });

  it('getCyclesGuide/compareCyclesGuide возвращают копии: мутация результата не меняет CYCLES_GUIDE', () => {
    const before = JSON.stringify(CYCLES_GUIDE);
    const g = getCyclesGuide('ss-ta-general-8')!;
    g.levels.push('zzz');
    g.levelsRu.push('zzz');
    g.equipment.push('zzz');
    g.deloadWeeks.push(99);
    g.conditions.push('zzz');
    const cmp = compareCyclesGuide('ss-ta-general-8', 'ss-sm-press-6')!;
    const titleA = cmp.a.title;
    cmp.a.title = 'mutated';
    cmp.a.levels.push('mut');
    cmp.a.equipment.push('mut');
    cmp.a.deloadWeeks.push(77);
    expect(JSON.stringify(CYCLES_GUIDE)).toBe(before);
    const fresh = getCyclesGuide('ss-ta-general-8')!;
    expect(fresh.title).toBe(titleA);
    expect(fresh.title).not.toBe('mutated');
    expect(fresh.levels).not.toContain('zzz');
  });

  it('движок чистый: без RNG/Date/storage', () => {
    expect(ENGINE_SOURCE).not.toMatch(/Math\.random|Date\.now|new Date|localStorage|sessionStorage/);
  });
});
