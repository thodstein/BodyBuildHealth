/**
 * arm-program-library.test.ts — wave 9: единая библиотека ARM-программ.
 *
 * Проверяет сборку из ARM_CYCLE_LIBRARY + ARM_SPLIT_PATTERNS (без дублей,
 * стабильный порядок, честные поля), фильтры (поиск/дисциплина/уровень/вид/
 * недели/тег) и маппинг входа buildArmPlan.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARM_PROGRAM_LIBRARY,
  filterArmPrograms,
  armProgramToPlanInput,
  type ArmProgramEntry,
} from '../arm-program-library';
import { ARM_CYCLE_LIBRARY, getArmCycle, fitCycleToWeeks } from '../arm-cycle-library.engine';
import { ARM_SPLIT_PATTERNS, getArmPattern } from '../arm-split-patterns';
import { buildArmPlan } from '../arm-builder.engine';
import type { ArmBuilderInput } from '../arm-types';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-program-library.ts'), 'utf8');
const CYCLES = ARM_PROGRAM_LIBRARY.filter((e) => e.kind === 'cycle');
const SPLITS = ARM_PROGRAM_LIBRARY.filter((e) => e.kind === 'split');
const VALID_LEVELS = ['beginner', 'intermediate', 'advanced', 'any'];
const VALID_DISCIPLINES = ['armwrestling', 'armlifting', 'both'];

function ids(list: ArmProgramEntry[]): string[] {
  return list.map((e) => e.id);
}

describe('ARM_PROGRAM_LIBRARY — состав и целостность', () => {
  it('содержит все циклы и все сплиты, уникальные id, стабильный порядок', () => {
    expect(ARM_CYCLE_LIBRARY.length).toBeGreaterThanOrEqual(27);
    expect(ARM_SPLIT_PATTERNS.length).toBeGreaterThanOrEqual(20);
    expect(ARM_PROGRAM_LIBRARY.length).toBe(ARM_CYCLE_LIBRARY.length + ARM_SPLIT_PATTERNS.length);
    expect(ids(CYCLES)).toEqual(ARM_CYCLE_LIBRARY.map((c) => `cycle:${c.id}`));
    expect(ids(SPLITS)).toEqual(ARM_SPLIT_PATTERNS.map((p) => `split:${p.id}`));
    // Дубликаты невозможны: id уникальны.
    expect(new Set(ids(ARM_PROGRAM_LIBRARY)).size).toBe(ARM_PROGRAM_LIBRARY.length);
    // Порядок: сначала все циклы, затем все сплиты.
    expect(ARM_PROGRAM_LIBRARY[0].kind).toBe('cycle');
    expect(ARM_PROGRAM_LIBRARY[CYCLES.length].kind).toBe('split');
  });

  it('каждая запись имеет валидные поля и трассируемый источник', () => {
    for (const e of ARM_PROGRAM_LIBRARY) {
      expect(e.id, e.id).toMatch(/^(cycle|split):/);
      expect(e.title.trim().length, e.id).toBeGreaterThan(3);
      expect(e.description.trim().length, e.id).toBeGreaterThan(10);
      expect(Number.isInteger(e.weeks) && e.weeks > 0, `${e.id}: weeks`).toBe(true);
      expect(VALID_LEVELS, `${e.id}: level`).toContain(e.level);
      expect(VALID_DISCIPLINES, `${e.id}: discipline`).toContain(e.discipline);
      expect(Array.isArray(e.tags), `${e.id}: tags`).toBe(true);
      expect(new Set(e.tags).size, `${e.id}: теги без дублей`).toBe(e.tags.length);
      for (const t of e.tags) expect(t.trim().length, `${e.id}: пустой тег`).toBeGreaterThan(0);
      if (e.kind === 'cycle') {
        expect(e.source).toBe('ARM_CYCLE_LIBRARY');
        expect(e.cycleId).toBeTruthy();
        expect(e.patternId).toBeUndefined();
      } else {
        expect(e.source).toBe('ARM_SPLIT_PATTERNS');
        expect(e.patternId).toBeTruthy();
        expect(e.cycleId).toBeUndefined();
      }
    }
  });

  it('циклы: недели/описание/дисциплина/уровень выведены из шаблона', () => {
    for (const c of ARM_CYCLE_LIBRARY) {
      const e = ARM_PROGRAM_LIBRARY.find((x) => x.id === `cycle:${c.id}`)!;
      expect(e, c.id).toBeDefined();
      expect(e.title).toBe(c.name);
      expect(e.weeks).toBe(c.weeks);
      expect(e.description).toBe(c.note);
      expect(e.cycleId).toBe(c.id);
      if (c.discipline === 'armwrestling') expect(e.discipline).toBe('armwrestling');
      else if (c.discipline === 'armlifting') expect(e.discipline).toBe('armlifting');
      else expect(e.discipline).toBe('both'); // hybrid / any → обе дисциплины
      // минимальный доступный уровень (enhanced → advanced)
      const expected = c.level.includes('beginner')
        ? 'beginner'
        : c.level.includes('intermediate')
          ? 'intermediate'
          : c.level.includes('advanced') || c.level.includes('enhanced')
            ? 'advanced'
            : 'any';
      expect(e.level, c.id).toBe(expected);
    }
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'cycle:strengthlog_8')!.level).toBe('intermediate');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'cycle:tableready_12')!.level).toBe('beginner');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'cycle:for_7')!.level).toBe('advanced');
  });

  it('сплиты: patternId валиден, недели 4–8, уровень — any/единственный, дисциплина из id/названия', () => {
    for (const p of ARM_SPLIT_PATTERNS) {
      const e = ARM_PROGRAM_LIBRARY.find((x) => x.id === `split:${p.id}`)!;
      expect(e, p.id).toBeDefined();
      expect(e.title).toBe(p.name);
      expect(e.description).toBe(p.description);
      expect(e.patternId).toBe(p.id);
      expect(getArmPattern(e.patternId!)).toBeDefined();
      expect(e.weeks, `${p.id}: окно 4–8`).toBeGreaterThanOrEqual(4);
      expect(e.weeks, `${p.id}: окно 4–8`).toBeLessThanOrEqual(8);
      expect(['any', 'beginner', 'intermediate', 'advanced']).toContain(e.level);
    }
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_3_peaking')!.weeks).toBe(4);
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_2_maintenance')!.weeks).toBe(4);
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_1_travel')!.weeks).toBe(4);
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_2_table_support')!.weeks).toBe(6);

    // advanced/enhanced → единственный уровень advanced; несколько уровней → any.
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_3_peaking')!.level).toBe('advanced');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_6_pro_table_grip')!.level).toBe('advanced');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_4_upper_lower')!.level).toBe('any');
    expect(SPLITS.some((e) => e.level === 'any')).toBe(true);

    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:grip_3_support')!.discipline).toBe('armlifting');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_3_armlifting')!.discipline).toBe('armlifting');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:hybrid_4_arm_pl')!.discipline).toBe('both');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_4_armlifting_hybrid')!.discipline).toBe('both');
    expect(ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_2_table_support')!.discipline).toBe('armwrestling');
  });

  it('теги берутся из реальных слов названия/описания/полей', () => {
    const tags = (id: string) => ARM_PROGRAM_LIBRARY.find((e) => e.id === id)!.tags;
    expect(tags('cycle:women_base_8')).toContain('женский');
    expect(tags('cycle:women_base_8')).toContain('стол');
    expect(tags('cycle:post_injury_return_6')).toContain('возврат');
    expect(tags('cycle:toproll_6')).toContain('toproll');
    expect(tags('cycle:strengthlog_8')).toContain('армрестлинг');
    expect(tags('cycle:coc_8')).toContain('армлифтинг');
    expect(tags('cycle:grinder_hybrid_12')).toContain('гибрид');
    expect(tags('split:arm_4_women_base')).toContain('женский');
    expect(tags('split:arm_3_masters40')).toContain('40+');
    expect(tags('split:arm_3_home_minimal')).toContain('home');
    expect(tags('split:arm_1_travel')).toContain('travel');
    expect(tags('split:arm_4_press_triceps')).toContain('press');
    expect(tags('split:arm_4_toproll_grip')).toContain('toproll');
    expect(tags('split:arm_4_hook_inside')).toContain('hook');
    expect(tags('split:arm_6_pro_table_grip')).toContain('6×');
    expect(tags('split:arm_3_peaking')).toContain('пик');
    expect(tags('split:grip_3_support')).toContain('армлифтинг');
    expect(tags('split:hybrid_4_arm_pl')).toContain('гибрид');
    expect(tags('split:arm_2_table_support')).toContain('стол');
  });

  it('чистый модуль: без Date/random', () => {
    expect(SRC).not.toMatch(/Math\.random\s*\(/);
    expect(SRC).not.toMatch(/Date\.now\s*\(/);
    expect(SRC).not.toMatch(/new Date\s*\(/);
  });
});

describe('filterArmPrograms', () => {
  it('пустые фильтры возвращают всю библиотеку в исходном порядке, не мутируя вход', () => {
    const snapshot = ARM_PROGRAM_LIBRARY.map((e) => e.id);
    const all = filterArmPrograms(ARM_PROGRAM_LIBRARY, {});
    expect(all).toHaveLength(ARM_PROGRAM_LIBRARY.length);
    expect(ids(all)).toEqual(snapshot);
    expect(
      filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: '   ', kind: 'all', discipline: 'all', level: 'all' }),
    ).toHaveLength(ARM_PROGRAM_LIBRARY.length);
    expect(ARM_PROGRAM_LIBRARY.map((e) => e.id)).toEqual(snapshot);
  });

  it('kind: cycle / split / all', () => {
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { kind: 'cycle' })).toHaveLength(CYCLES.length);
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { kind: 'split' })).toHaveLength(SPLITS.length);
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { kind: 'all' })).toHaveLength(ARM_PROGRAM_LIBRARY.length);
    for (const e of filterArmPrograms(ARM_PROGRAM_LIBRARY, { kind: 'split' })) expect(e.kind).toBe('split');
  });

  it('дисциплина: both-записи проходят оба фильтра, чужие — отсекаются', () => {
    for (const disc of ['armwrestling', 'armlifting']) {
      const res = filterArmPrograms(ARM_PROGRAM_LIBRARY, { discipline: disc });
      for (const e of res) expect([disc, 'both'], e.id).toContain(e.discipline);
      expect(
        res.some((e) => e.discipline === 'both'),
        `${disc}: both-записи`,
      ).toBe(true);
      expect(res.length).toBeLessThan(ARM_PROGRAM_LIBRARY.length);
    }
    const wr = ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { discipline: 'armwrestling' }));
    expect(wr).toContain('split:hybrid_4_arm_pl');
    expect(wr).toContain('split:arm_2_table_support');
    expect(wr).toContain('cycle:strengthlog_8');
    expect(wr).not.toContain('split:grip_3_support');
    expect(wr).not.toContain('cycle:coc_8');

    const lift = ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { discipline: 'armlifting' }));
    expect(lift).toContain('split:grip_3_support');
    expect(lift).toContain('split:arm_3_armlifting');
    expect(lift).toContain('split:hybrid_4_arm_pl');
    expect(lift).toContain('cycle:coc_8');
    expect(lift).not.toContain('split:arm_2_table_support');
    expect(lift).not.toContain('cycle:strengthlog_8');
  });

  it('уровень: any проходит любой уровень, enhanced трактуется как advanced', () => {
    const anyEntry = SPLITS.find((e) => e.level === 'any')!;
    expect(anyEntry).toBeDefined();
    for (const level of ['beginner', 'intermediate', 'advanced']) {
      const res = filterArmPrograms(ARM_PROGRAM_LIBRARY, { level });
      expect(ids(res), `level ${level}: any-запись`).toContain(anyEntry.id);
      for (const e of res) expect(['any', level], `${level}: ${e.id}`).toContain(e.level);
    }
    const beginner = ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'beginner' }));
    expect(beginner).toContain('cycle:tableready_12');
    expect(beginner).not.toContain('cycle:strengthlog_8');
    expect(beginner).not.toContain('split:arm_3_peaking');

    const advanced = ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'advanced' }));
    expect(advanced).toContain('cycle:for_7');
    expect(advanced).toContain('split:arm_3_peaking');
    expect(advanced).toContain(anyEntry.id);
    expect(advanced).not.toContain('cycle:tableready_12');
    // enhanced → advanced (тот же набор)
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'enhanced' }))).toEqual(advanced);
  });

  it('недели: границы включительны (weeksMin/weeksMax)', () => {
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMin: 16, weeksMax: 16 }))).toEqual([
      'cycle:waf_season_16',
    ]);
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMin: 44, weeksMax: 44 }))).toEqual([
      'cycle:dobrorezov_44',
    ]);
    const four = filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMax: 4 });
    expect(ids(four)).toContain('split:arm_3_peaking');
    expect(ids(four)).toContain('split:arm_2_maintenance');
    expect(ids(four)).toContain('split:arm_1_travel');
    expect(ids(four)).toContain('cycle:for_7'); // 3 нед ≤ 4
    expect(ids(four)).not.toContain('cycle:toproll_6');
    for (const e of four) expect(e.weeks).toBeLessThanOrEqual(4);

    const atLeastFour = filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMin: 4, weeksMax: 4 });
    expect(ids(atLeastFour)).not.toContain('cycle:for_7'); // 3 нед < min 4
    for (const e of atLeastFour) expect(e.weeks).toBe(4);

    const long = filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMin: 12 });
    expect(ids(long)).toContain('cycle:tableready_12');
    expect(ids(long)).toContain('cycle:waf_season_16');
    expect(ids(long)).not.toContain('cycle:toproll_6');
    for (const e of long) expect(e.weeks).toBeGreaterThanOrEqual(12);

    const range = filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMin: 10, weeksMax: 12 });
    expect(ids(range)).toContain('cycle:tableready_12');
    expect(ids(range)).toContain('cycle:offseason_base_10');
    for (const e of range) expect(e.weeks >= 10 && e.weeks <= 12).toBe(true);
  });

  it('тег: точное совпадение без учёта регистра; неизвестный тег → пусто', () => {
    const women = filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'женский' });
    expect(ids(women)).toEqual(['cycle:women_base_8', 'split:arm_4_women_base']);
    for (const e of women) expect(e.tags).toContain('женский');
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'ЖЕНСКИЙ' }))).toEqual(ids(women));
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'ж' })).toHaveLength(0);
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'нет-такого-тега' })).toHaveLength(0);
  });

  it('поиск: регистронезависимо по title/description/tags/id', () => {
    const top = ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'TOPROLL' }));
    expect(top).toContain('cycle:toproll_6');
    expect(top).toContain('cycle:src_toproll_12'); // id
    expect(top).toContain('split:arm_4_toproll_grip');
    expect(top).toEqual(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'toproll' })));
    for (const e of ARM_PROGRAM_LIBRARY.filter((x) => top.includes(x.id))) {
      const hay = `${e.title} ${e.description} ${e.tags.join(' ')} ${e.id}`.toLowerCase();
      expect(hay).toContain('toproll');
    }

    // поиск по описанию (уникальное слово)
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'двухснаряд' }))).toEqual(['cycle:axle_pinch_10']);
    // поиск по тегу
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: '40+' }))).toEqual(['split:arm_3_masters40']);
    expect(filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'нет-такой-программы-xyz' })).toHaveLength(0);
  });

  it('устойчивость: filters null/undefined, запись без tags, level any — wildcard', () => {
    const snapshot = ids(ARM_PROGRAM_LIBRARY);
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, null as any))).toEqual(snapshot);
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, undefined as any))).toEqual(snapshot);
    // level 'any' и 'all' — wildcard (без фильтра уровня), не литерал.
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'any' }))).toEqual(snapshot);
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'all' }))).toEqual(snapshot);
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'ANY' }))).toEqual(snapshot);

    const noTags = { ...ARM_PROGRAM_LIBRARY[0], tags: undefined as unknown as string[] };
    expect(() => filterArmPrograms([noTags], { tag: 'хват' })).not.toThrow();
    expect(filterArmPrograms([noTags], { tag: 'хват' })).toHaveLength(0);
    expect(ids(filterArmPrograms([noTags], { query: noTags.title.slice(0, 4).toLowerCase() }))).toEqual([noTags.id]);
  });

  it('discipline: both — только both-записи (плюс wildcard-запись all); all — wildcard', () => {
    const both = filterArmPrograms(ARM_PROGRAM_LIBRARY, { discipline: 'both' });
    expect(both.length).toBeGreaterThan(0);
    expect(both.length).toBeLessThan(ARM_PROGRAM_LIBRARY.length);
    for (const e of both) expect(e.discipline).toBe('both');

    const wildcardDisc = { ...ARM_PROGRAM_LIBRARY[0], id: 'fake:all_discipline', discipline: 'all' };
    expect(ids(filterArmPrograms([wildcardDisc], { discipline: 'both' }))).toEqual(['fake:all_discipline']);
    expect(ids(filterArmPrograms(ARM_PROGRAM_LIBRARY, { discipline: 'all' }))).toEqual(ids(ARM_PROGRAM_LIBRARY));
  });

  it('комбинация фильтров и стабильный порядок', () => {
    const res = filterArmPrograms(ARM_PROGRAM_LIBRARY, {
      kind: 'split',
      discipline: 'armlifting',
      level: 'beginner',
      weeksMin: 5,
      weeksMax: 8,
      tag: 'хват',
    });
    const expected = ARM_PROGRAM_LIBRARY.filter(
      (e) =>
        e.kind === 'split' &&
        (e.discipline === 'armlifting' || e.discipline === 'both') &&
        (e.level === 'any' || e.level === 'beginner') &&
        e.weeks >= 5 &&
        e.weeks <= 8 &&
        e.tags.includes('хват'),
    );
    expect(res.length).toBeGreaterThan(0);
    expect(ids(res)).toEqual(ids(expected));
    // повторный вызов детерминирован
    expect(
      ids(
        filterArmPrograms(ARM_PROGRAM_LIBRARY, {
          kind: 'split',
          discipline: 'armlifting',
          level: 'beginner',
          weeksMin: 5,
          weeksMax: 8,
          tag: 'хват',
        }),
      ),
    ).toEqual(ids(res));
  });
});

describe('armProgramToPlanInput', () => {
  it('сплиты: patternId валиден и buildArmPlan строит план на 4–8 недель', () => {
    for (const entry of SPLITS) {
      const input = armProgramToPlanInput(entry);
      expect(input.patternId, entry.id).toBe(entry.patternId);
      expect(input.cycleId, entry.id).toBeUndefined();
      expect(getArmPattern(input.patternId!), entry.id).toBeDefined();
      expect(input.weeks, entry.id).toBe(entry.weeks);
      expect(input.weeks, entry.id).toBeGreaterThanOrEqual(4);
      expect(input.weeks, entry.id).toBeLessThanOrEqual(8);
      expect(['armwrestling', 'armlifting', 'hybrid'], entry.id).toContain(input.discipline);
      expect(['beginner', 'intermediate', 'advanced'], entry.id).toContain(input.level);
      expect(input.goal).toBe('strength');
      expect(input.technique).toBe('balanced');

      const plan = buildArmPlan({ ...input, patternId: input.patternId! } as ArmBuilderInput);
      expect(plan.pattern.id, entry.id).toBe(entry.patternId);
      expect(plan.weeks.length, entry.id).toBe(input.weeks);
    }
  });

  it('циклы: cycleId валиден, недели дают exact-fit; patternId не навязывается', () => {
    for (const entry of CYCLES) {
      const input = armProgramToPlanInput(entry);
      expect(input.cycleId, entry.id).toBe(entry.cycleId);
      expect(input.patternId, entry.id).toBeUndefined();
      expect(getArmCycle(input.cycleId!), entry.id).toBeDefined();
      expect(input.weeks, entry.id).toBe(entry.weeks);
      expect(fitCycleToWeeks(input.cycleId!, input.weeks).fit, entry.id).toBe('exact');
      expect(['armwrestling', 'armlifting', 'hybrid'], entry.id).toContain(input.discipline);
      expect(['beginner', 'intermediate', 'advanced'], entry.id).toContain(input.level);
    }
  });

  it('маппинг дисциплины: both → hybrid, точные сохраняются', () => {
    const byId = (id: string) => ARM_PROGRAM_LIBRARY.find((e) => e.id === id)!;
    expect(armProgramToPlanInput(byId('split:arm_2_table_support')).discipline).toBe('armwrestling');
    expect(armProgramToPlanInput(byId('split:grip_3_support')).discipline).toBe('armlifting');
    expect(armProgramToPlanInput(byId('split:hybrid_4_arm_pl')).discipline).toBe('hybrid');
    expect(armProgramToPlanInput(byId('cycle:offseason_base_10')).discipline).toBe('armwrestling');
    expect(armProgramToPlanInput(byId('cycle:coc_8')).discipline).toBe('armlifting');
    expect(armProgramToPlanInput(byId('cycle:for_7')).discipline).toBe('hybrid');
  });

  it('extra переопределяет level/goal/technique/weeks; неизвестные значения → дефолт', () => {
    const split = ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_4_upper_lower')!;
    const custom = armProgramToPlanInput(split, {
      level: 'advanced',
      goal: 'hypertrophy',
      technique: 'toproll',
      weeks: 5,
    });
    expect(custom).toMatchObject({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'advanced',
      goal: 'hypertrophy',
      technique: 'toproll',
      weeks: 5,
    });
    const plan = buildArmPlan({ ...custom, patternId: custom.patternId! } as ArmBuilderInput);
    expect(plan.weeks.length).toBe(5);

    const fallback = armProgramToPlanInput(split, {
      goal: 'bogus-goal',
      technique: 'bogus-tech',
      weeks: 999,
    });
    expect(fallback.goal).toBe('strength');
    expect(fallback.technique).toBe('balanced');
    expect(fallback.weeks).toBe(52);
    // level по умолчанию: у any-сплита — intermediate, у цикла — уровень записи
    expect(fallback.level).toBe('intermediate');
    const cycle = ARM_PROGRAM_LIBRARY.find((e) => e.id === 'cycle:strengthlog_8')!;
    expect(armProgramToPlanInput(cycle).level).toBe('intermediate');
    expect(armProgramToPlanInput(cycle, { weeks: 6 }).weeks).toBe(6);
    expect(armProgramToPlanInput(cycle, { level: 'advanced' }).level).toBe('advanced');
  });

  it('level: extra.level any/мусор → валидный дефолт (entry.level или intermediate), не pass-through', () => {
    const anySplit = ARM_PROGRAM_LIBRARY.find((e) => e.id === 'split:arm_4_upper_lower')!;
    const intermediateCycle = ARM_PROGRAM_LIBRARY.find((e) => e.id === 'cycle:strengthlog_8')!;
    const advancedCycle = ARM_PROGRAM_LIBRARY.find((e) => e.id === 'cycle:for_7')!;
    const valid = ['beginner', 'intermediate', 'advanced'];
    expect(anySplit.level).toBe('any');
    for (const bad of ['any', 'garbage', 'enhanced', '', '   ', 'BEGINNER-ish']) {
      const fromSplit = armProgramToPlanInput(anySplit, { level: bad });
      expect(valid, `split / ${bad}`).toContain(fromSplit.level);
      expect(fromSplit.level, `split / ${bad}`).toBe('intermediate');

      const fromCycle = armProgramToPlanInput(intermediateCycle, { level: bad });
      expect(valid, `cycle / ${bad}`).toContain(fromCycle.level);
      expect(fromCycle.level, `cycle / ${bad}`).toBe('intermediate');

      const fromAdvanced = armProgramToPlanInput(advancedCycle, { level: bad });
      expect(valid, `advanced cycle / ${bad}`).toContain(fromAdvanced.level);
      expect(fromAdvanced.level, `advanced cycle / ${bad}`).toBe('advanced');
    }
    // Регистр и пробелы нормализуются.
    expect(armProgramToPlanInput(anySplit, { level: ' ADVANCED ' }).level).toBe('advanced');
    expect(armProgramToPlanInput(anySplit, { level: 'Beginner' }).level).toBe('beginner');
    expect(armProgramToPlanInput(advancedCycle, { level: 'any' }).level).toBe('advanced');
  });
});
