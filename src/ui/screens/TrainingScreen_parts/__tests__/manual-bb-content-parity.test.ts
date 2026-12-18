/**
 * manual-bb-content-parity.test.ts — паритет наполнения ручного планировщика с ББ-авто:
 *  (а) ручная библиотека = ББ-авто без strength + BB-циклы LMS (embed- исключены);
 *  (б) единый QUICK_TEMPLATES: ≥22, уникальные id, splitPattern из SPLIT_PATTERNS,
 *      покрытие целей/уровней/дней/сплитов, ARM-шаблон и focusGroup-специализация;
 *  (в) ПЛ-шаблоны подбирают только силовые LMS-циклы с точным sessionsPerWeek,
 *      meta/schedule совпадают с циклом; hybrid-шаблоны валидны (нет error-issues);
 *  (г) buildBBUserProgramFromProfile / auto-fill пробрасывают параметры, сохраняют
 *      goal (cut не превращается в hypertrophy) и выбранную loadStrategy.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildManualLibraryPrograms, buildQuickTemplateProgram } from '../ProgramManagerPanel';
import { QUICK_TEMPLATES } from '../ProgramQuickTemplates';
import { SPLIT_PATTERNS } from '../../../../engines/bb/bb-split-patterns';
import { FULL_PROGRAM_LIBRARY } from '../../../../engines/complete-program-library.engine';
import { WOMENS_PROGRAMS, CUSTOM_PROGRAMS } from '../programs-data';
import { getCyclesByDirection, normalizeCycleDirection } from '../../../../data/lms-cycles/lms-cycle-index';
import { cycleTemplateToFullProgram } from '../../../../engines/bb/cycle-to-plan';
import {
  autoFillDraftDispatch,
  buildBBUserProgramFromProfile,
  getStrengthLmsCycles,
  pickStrengthLmsCycle,
} from '../auto-fill-draft';
import { hybridDaySplit, isSplitPatternCompatible, trainingDayForIndex } from '../manual-plan-params';
import { lmsLevelsForUiLevel, pickPlCycleForAutoFill } from '../manual-library-sources';
import { DEFAULT_PROFILE } from '../training-profile';
import { createBlank, validateProgram } from '../../../../engines/user-program/program-store';

const draftSpy = vi.hoisted(() => vi.fn());
const asyncBuildSpy = vi.hoisted(() => vi.fn());

vi.mock('../../../../engines/manual-constructor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/manual-constructor')>();
  return {
    ...actual,
    autodraftBBPlan: (opts: any) => {
      draftSpy(opts);
      return actual.autodraftBBPlan(opts);
    },
  };
});

vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return {
    ...actual,
    buildBBUserProgramFromProfileAsync: (opts: any) => {
      asyncBuildSpy(opts);
      return actual.buildBBUserProgramFromProfileAsync(opts);
    },
  };
});

beforeEach(() => {
  draftSpy.mockClear();
  asyncBuildSpy.mockClear();
  localStorage.clear();
});

describe('(а) Библиотека ручного планировщика — паритет с ББ-авто', () => {
  it('строгий паритет: все id bbLibraryPrograms (без strength), BB-циклы есть, embed исключены', () => {
    const bbCyclePrograms = getCyclesByDirection('bodybuilding')
      .filter((c) => !c.meta.id.startsWith('embed-'))
      .map((c) => cycleTemplateToFullProgram(c));
    const autoAll = [...FULL_PROGRAM_LIBRARY, ...WOMENS_PROGRAMS, ...CUSTOM_PROGRAMS, ...bbCyclePrograms];
    const expectedIds = new Set(
      autoAll.filter((p) => p && p.id && (p as { direction?: string }).direction !== 'strength').map((p) => p.id),
    );

    const manual = buildManualLibraryPrograms([]);
    const manualIds = new Set(manual.map((p) => p.id));

    for (const id of expectedIds) {
      expect(manualIds.has(id), `в ручной библиотеке нет программы ${id}`).toBe(true);
    }
    // Строгое равенство множеств: ничего лишнего (в т.ч. strength-программ) нет.
    expect([...manualIds].sort()).toEqual([...expectedIds].sort());
    // Дубли id отсутствуют, BB-циклы добавлены, embed-циклы исключены.
    expect(manualIds.size).toBe(manual.length);
    expect(manualIds.has('cycle-bb-m-fb-3')).toBe(true);
    expect(manual.every((p) => (p as { direction?: string }).direction !== 'strength')).toBe(true);
    expect(manual.some((p) => p.id.startsWith('embed-'))).toBe(false);
  });

  it('BB-цикл из библиотеки клонируется в редактируемую ББ-программу', () => {
    const bbCycle = getCyclesByDirection('bodybuilding').find(
      (c) => !c.meta.id.startsWith('embed-') && c.meta.id.startsWith('cycle-bb-'),
    );
    expect(bbCycle).toBeTruthy();
    const program = cycleTemplateToFullProgram(bbCycle!);
    expect(program.direction).not.toBe('strength');
    expect(program.weeks.length).toBeGreaterThan(0);
  });
});

describe('(б) QUICK_TEMPLATES — единый список и валидные сплиты', () => {
  it('≥22 шаблонов, id уникальны, базовые id сохранены', () => {
    expect(QUICK_TEMPLATES.length).toBeGreaterThanOrEqual(22);
    const ids = QUICK_TEMPLATES.map((tpl) => tpl.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of [
      'mass3',
      'mass4',
      'strength4',
      'mass5',
      'cut4',
      'powerbuilding4',
      'arm3',
      'glutes4',
      'glutes3',
      'back4',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('все splitPattern существуют в SPLIT_PATTERNS и совместимы с днями/уровнем; ББ-шаблоны покрывают цели/уровни/дни/сплиты', () => {
    const patternIds = new Map(SPLIT_PATTERNS.map((p) => [p.id, p]));
    for (const tpl of QUICK_TEMPLATES) {
      if (!tpl.splitPattern) continue;
      const pattern = patternIds.get(tpl.splitPattern);
      expect(pattern, `${tpl.id}: неизвестный splitPattern ${tpl.splitPattern}`).toBeTruthy();
      expect(pattern!.sessionsPerRotation, `${tpl.id}: дни не совпадают со сплитом`).toBe(tpl.days);
      expect(pattern!.level, `${tpl.id}: уровень не поддержан сплитом`).toContain(tpl.level);
      expect(
        isSplitPatternCompatible(tpl.splitPattern, tpl.days, tpl.level),
        `${tpl.id}: splitPattern ${tpl.splitPattern} несовместим с ${tpl.days}д/${tpl.level}`,
      ).toBe(true);
    }

    const bb = QUICK_TEMPLATES.filter((tpl) => tpl.dir === 'bb');
    expect(bb.every((tpl) => !!tpl.splitPattern)).toBe(true);
    expect(new Set(bb.map((tpl) => tpl.goal)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(bb.map((tpl) => tpl.level)).size).toBeGreaterThanOrEqual(3);
    for (const days of [3, 4, 5, 6]) {
      expect(
        bb.some((tpl) => tpl.days === days),
        `нет ББ-шаблона на ${days} дн/нед`,
      ).toBe(true);
    }
    // Семейства сплитов: FullBody, Upper/Lower, PPL, Bro, PHUL.
    const bbPatterns = new Set(bb.map((tpl) => tpl.splitPattern));
    expect(bbPatterns.has('fullbody_3')).toBe(true);
    expect(bbPatterns.has('upper_lower_4')).toBe(true);
    expect(bbPatterns.has('ppl_6')).toBe(true);
    expect(bbPatterns.has('bro_5')).toBe(true);
    expect(bbPatterns.has('phul_4')).toBe(true);
  });

  it('ARM-шаблон arm3: dir arm, strength, 3д × 8 нед, средний', () => {
    const arm = QUICK_TEMPLATES.find((tpl) => tpl.id === 'arm3');
    expect(arm).toBeTruthy();
    expect(arm!.dir).toBe('arm');
    expect(arm!.goal).toBe('strength');
    expect(arm!.level).toBe('intermediate');
    expect(arm!.days).toBe(3);
    expect(arm!.weeks).toBe(8);
    expect(arm!.title).toBe('Арм 3д/нед');
    expect(arm!.desc).toBe('Стол + кисть + хват, 8 нед, средний');
  });

  it('focusGroup-шаблоны: известные мышцы BB-движка (glutes/back/chest/shoulders), specialization, валидный сплит', () => {
    const knownFocus = new Set(['glutes', 'back', 'chest', 'shoulders']);
    const focusTemplates = QUICK_TEMPLATES.filter((tpl) => tpl.focusGroup);
    for (const id of ['glutes4', 'glutes3', 'back4', 'chest4']) {
      expect(
        focusTemplates.some((tpl) => tpl.id === id),
        `нет focusGroup-шаблона ${id}`,
      ).toBe(true);
    }
    for (const tpl of focusTemplates) {
      expect(tpl.dir, `${tpl.id}: focusGroup только для ББ`).toBe('bb');
      expect(knownFocus.has(tpl.focusGroup!), `${tpl.id}: неизвестный focusGroup ${tpl.focusGroup}`).toBe(true);
      expect(tpl.specialization, `${tpl.id}: specialization не включён`).toBe(true);
      expect(isSplitPatternCompatible(tpl.splitPattern, tpl.days, tpl.level), `${tpl.id}: сплит несовместим`).toBe(
        true,
      );
    }
    // Профильные сплиты возвращены (кап 10 упр./день теперь режется генерацией).
    expect(QUICK_TEMPLATES.find((tpl) => tpl.id === 'glutes4')?.splitPattern).toBe('glute_focus_4');
    expect(QUICK_TEMPLATES.find((tpl) => tpl.id === 'back4')?.splitPattern).toBe('upper_lower_4');
    expect(QUICK_TEMPLATES.find((tpl) => tpl.id === 'chest4')?.splitPattern).toBe('upper_lower_4');
  });

  it('quick-template ARM собирается в редактируемый каркас (недели/дни из buildArmSkeleton)', async () => {
    const arm = QUICK_TEMPLATES.find((tpl) => tpl.id === 'arm3')!;
    const program = await buildQuickTemplateProgram(arm, DEFAULT_PROFILE);
    expect(program.meta.direction).toBe('arm');
    expect(program.meta.title).toBe(arm.title);
    expect(program.meta.goal).toBe('strength');
    expect(program.meta.level).toBe('intermediate');
    expect(program.meta.daysPerWeek).toBe(3);
    expect(program.meta.weeks).toBe(8);
    expect(program.arm?.weeks).toHaveLength(8);
    expect(program.arm?.weeks[0]?.sessions).toHaveLength(3);
    expect(program.arm?.weeks[0]?.sessions.map((s) => s.name)).toEqual(['Арм День 1', 'Арм День 2', 'Арм День 3']);
    expect(validateProgram(program).filter((issue) => issue.level === 'error')).toEqual([]);
  });

  it('quick-template focusGroup: движок реально собирает план и получает focusGroup/specialization', async () => {
    const failures: string[] = [];
    for (const tpl of QUICK_TEMPLATES.filter((t) => t.focusGroup)) {
      asyncBuildSpy.mockClear();
      const program = await buildQuickTemplateProgram(tpl, DEFAULT_PROFILE);
      expect(asyncBuildSpy).toHaveBeenCalledTimes(1);
      const opts = asyncBuildSpy.mock.calls[0][0];
      expect(opts.focusGroup, `${tpl.id}: focusGroup не передан`).toBe(tpl.focusGroup);
      expect(opts.specialization, `${tpl.id}: specialization не передан`).toBe(true);
      expect(program.meta.direction).toBe('bb');
      expect(program.meta.title).toBe(tpl.title);
      expect(program.bb?.weeks.length).toBe(tpl.weeks);
      expect(program.bb?.weeks[0]?.sessions.length).toBe(tpl.days);
      const focusSets =
        program.bb?.weeks[0]?.sessions.reduce(
          (sum, session) =>
            sum +
            session.blocks
              .filter((block) => String(block.muscle || '').toLowerCase() === tpl.focusGroup)
              .reduce((s, block) => s + (block.sets?.length ?? 0), 0),
          0,
        ) ?? 0;
      if (focusSets <= 0) failures.push(`${tpl.id}: focusGroup ${tpl.focusGroup} не получил сетов в неделе 1`);
      const errors = validateProgram(program).filter((issue) => issue.level === 'error');
      if (errors.length > 0) {
        failures.push(`${tpl.id}: ${errors.map((i) => i.code + ': ' + i.message).join('; ')}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('quick-template focusGroup сохраняет meta.focusGroup/specialization и переживает повторный auto-fill', async () => {
    const glutes4 = QUICK_TEMPLATES.find((tpl) => tpl.id === 'glutes4')!;
    const program = await buildQuickTemplateProgram(glutes4, DEFAULT_PROFILE);
    expect(program.meta.focusGroup).toBe('glutes');
    expect(program.meta.specializationMode).toBe(true);

    draftSpy.mockClear();
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof: { ...DEFAULT_PROFILE, loadStrategy: 'double_progression' },
      days: glutes4.days,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });
    expect(draftSpy).toHaveBeenCalledTimes(1);
    const opts = draftSpy.mock.calls[0][0];
    expect(opts.focusGroup).toBe('glutes');
    expect(opts.specialization).toBe(true);
    expect(patch?.meta?.focusGroup).toBe('glutes');
    expect(patch?.meta?.specializationMode).toBe(true);

    // Повторный auto-fill на собранном результате не теряет специализацию.
    const nextProgram = { ...program, ...patch, meta: { ...program.meta, ...(patch.meta ?? {}) } };
    draftSpy.mockClear();
    autoFillDraftDispatch({
      program: nextProgram,
      prof: DEFAULT_PROFILE,
      days: glutes4.days,
      labMrvMultiplier: 1,
      update: () => undefined,
      showToast: () => undefined,
    });
    expect(draftSpy).toHaveBeenCalledTimes(1);
    expect(draftSpy.mock.calls[0][0].focusGroup).toBe('glutes');
    expect(draftSpy.mock.calls[0][0].specialization).toBe(true);
  });
});

describe('(в) ПЛ-шаблоны используют только powerlifting-циклы LMS', () => {
  it('getStrengthLmsCycles содержит только powerlifting (без bench/arm/endurance) и включает ядро ПЛ-базы', () => {
    const strength = getStrengthLmsCycles();
    expect(strength.length).toBeGreaterThan(0);
    expect(strength.every((c) => c.meta.direction === 'powerlifting')).toBe(true);
    expect(strength.every((c) => c.meta.period !== 'endurance')).toBe(true);
    expect(strength.every((c) => normalizeCycleDirection(c.meta.direction) === 'strength')).toBe(true);
    for (const id of ['cycle-01', 'gzclp', 'wendler-531', 'src2-bazovaya']) {
      expect(
        strength.some((c) => c.meta.id === id),
        `в ПЛ-циклах нет ${id}`,
      ).toBe(true);
    }
    for (const id of ['cycle-03', 'cycle-04', 'cycle-05', 'block-bench-beg', 'block-bench-int', 'block-bench-exp']) {
      expect(
        strength.some((c) => c.meta.id === id),
        `bench/arm/endurance цикл ${id} не должен попадать в ПЛ-пикеры`,
      ).toBe(false);
    }
    expect(strength.some((c) => c.meta.id.startsWith('cycle-bb-'))).toBe(false);
  });

  it('каждый ПЛ-шаблон подбирает powerlifting-цикл с точным sessionsPerWeek', () => {
    const plTemplates = QUICK_TEMPLATES.filter((tpl) => tpl.dir === 'pl');
    expect(plTemplates.length).toBeGreaterThanOrEqual(3);
    const strengthIds = new Set(getStrengthLmsCycles().map((c) => c.meta.id));
    for (const tpl of plTemplates) {
      const cycle = pickPlCycleForAutoFill({
        goal: tpl.goal,
        level: tpl.level,
        days: tpl.days,
        weeks: tpl.weeks,
      });
      expect(cycle, `${tpl.id}: цикл не подобран`).toBeTruthy();
      expect(strengthIds.has(cycle!.meta.id)).toBe(true);
      expect(cycle!.meta.id.startsWith('cycle-bb-')).toBe(false);
      expect(cycle!.meta.direction).toBe('powerlifting');
      expect(normalizeCycleDirection(cycle!.meta.direction)).toBe('strength');
      expect(cycle!.meta.sessionsPerWeek, `${tpl.id}: дни шаблона ≠ дни цикла`).toBe(tpl.days);
      expect(['cycle-03', 'cycle-04', 'cycle-05']).not.toContain(cycle!.meta.id);
      // Fallback pickStrengthLmsCycle тоже остаётся в ПЛ-пуле.
      const fallback = pickStrengthLmsCycle(tpl.level, tpl.days, tpl.weeks);
      expect(fallback, `${tpl.id}: fallback не подобран`).toBeTruthy();
      expect(fallback!.meta.direction).toBe('powerlifting');
      expect(fallback!.meta.sessionsPerWeek).toBe(tpl.days);
    }
    // pl3/strength4/pl5: конкретные ПЛ-шаблоны получают powerlifting-цикл, а не bench.
    for (const id of ['pl3', 'strength4', 'pl5']) {
      const tpl = QUICK_TEMPLATES.find((t) => t.id === id)!;
      const cycle = pickPlCycleForAutoFill({
        goal: tpl.goal,
        level: tpl.level,
        days: tpl.days,
        weeks: tpl.weeks,
      })!;
      expect(cycle.meta.direction, `${id}: не powerlifting`).toBe('powerlifting');
      expect(['cycle-03', 'cycle-05', 'cycle-04']).not.toContain(cycle.meta.id);
      expect(cycle.meta.sessionsPerWeek).toBe(tpl.days);
    }
  });

  it('quick-template ПЛ: meta/Days/schedule/weeks берутся из выбранного цикла', async () => {
    for (const tpl of QUICK_TEMPLATES.filter((t) => t.dir === 'pl')) {
      const program = await buildQuickTemplateProgram(tpl, DEFAULT_PROFILE);
      const cycle = getStrengthLmsCycles().find((c) => c.meta.id === program.pl?.sourceCycleId);
      expect(cycle, `${tpl.id}: sourceCycleId не силовой`).toBeTruthy();
      expect(cycle!.meta.direction).toBe('powerlifting');
      expect(['cycle-03', 'cycle-04', 'cycle-05']).not.toContain(cycle!.meta.id);
      expect(program.meta.daysPerWeek).toBe(cycle!.meta.sessionsPerWeek);
      expect(program.meta.weeks).toBe(cycle!.meta.weeks);
      expect(program.pl?.schedule).toHaveLength(cycle!.meta.sessionsPerWeek);
      expect(program.pl?.schedule.map((s) => s.sessionIdx)).toEqual(
        Array.from({ length: cycle!.meta.sessionsPerWeek }, (_, i) => i),
      );
      // Канон дней по умолчанию (Пн·Ср·Пт·Вт…), а не подряд Пн/Вт/Ср.
      expect(program.pl?.schedule.map((s) => s.dayOfWeek)).toEqual(
        Array.from({ length: cycle!.meta.sessionsPerWeek }, (_, i) => trainingDayForIndex(i)),
      );
    }
  });

  it('autoFillPLDraft: meta.daysPerWeek/weeks и schedule совпадают с выбранным циклом', () => {
    const program = createBlank('pl');
    program.meta.goal = 'pl_strength';
    program.meta.level = 'intermediate';
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });
    const cycleId = patch?.pl?.sourceCycleId;
    expect(cycleId).toBeTruthy();
    expect(String(cycleId).startsWith('cycle-bb-')).toBe(false);
    const strengthIds = new Set(getStrengthLmsCycles().map((c) => c.meta.id));
    expect(strengthIds.has(cycleId)).toBe(true);
    const cycle = getStrengthLmsCycles().find((c) => c.meta.id === cycleId)!;
    expect(cycle.meta.direction).toBe('powerlifting');
    // Точное число дней важнее «близкого»: вход 4 дня → ПЛ-цикл на 4 дня/нед.
    expect(cycle.meta.sessionsPerWeek).toBe(4);
    expect(patch.meta.daysPerWeek).toBe(cycle.meta.sessionsPerWeek);
    expect(patch.meta.weeks).toBe(cycle.meta.weeks);
    expect(patch.pl.schedule).toHaveLength(cycle.meta.sessionsPerWeek);
    expect(patch.pl.schedule.map((s: any) => s.sessionIdx)).toEqual(
      Array.from({ length: cycle.meta.sessionsPerWeek }, (_, i) => i),
    );
    expect(patch.pl.schedule.map((s: any) => s.dayOfWeek)).toEqual(
      Array.from({ length: cycle.meta.sessionsPerWeek }, (_, i) => trainingDayForIndex(i)),
    );
  });

  it('autoFillPLDraft маппит UI-уровень в LMS-шкалу: beginner+3д → novice, advanced/enhanced+4д → KMS-MS', () => {
    const run = (level: string, days: number) => {
      const program = createBlank('pl');
      program.meta.goal = 'pl_strength';
      program.meta.level = level;
      let patch: any;
      autoFillDraftDispatch({
        program,
        prof: DEFAULT_PROFILE,
        days,
        labMrvMultiplier: 1,
        update: (p) => {
          patch = p;
        },
        showToast: () => undefined,
      });
      const cycle = getStrengthLmsCycles().find((c) => c.meta.id === patch?.pl?.sourceCycleId);
      return { patch, cycle };
    };

    // beginner → novice: реальный новичковый 3-дневный цикл (не intermediate)
    const beginner = run('beginner', 3);
    expect(beginner.cycle).toBeTruthy();
    expect(beginner.cycle!.meta.id).toBe('gzclp');
    expect(beginner.cycle!.meta.level).toBe('novice');
    expect(beginner.cycle!.meta.sessionsPerWeek).toBe(3);
    expect(beginner.cycle!.meta.direction).toBe('powerlifting');
    expect(normalizeCycleDirection(beginner.cycle!.meta.direction)).toBe('strength');

    // advanced/enhanced → KMS-MS: продвинутый 4-дневный цикл, а не intermediate
    for (const uiLevel of ['advanced', 'enhanced']) {
      const adv = run(uiLevel, 4);
      expect(adv.cycle).toBeTruthy();
      expect(adv.cycle!.meta.id).toBe('cycle-02');
      expect(adv.cycle!.meta.level).toBe('KMS-MS');
      expect(lmsLevelsForUiLevel(uiLevel)).toContain(adv.cycle!.meta.level);
      expect(adv.cycle!.meta.level).not.toBe('intermediate');
      expect(adv.cycle!.meta.sessionsPerWeek).toBe(4);
      expect(adv.cycle!.meta.direction).toBe('powerlifting');
      expect(normalizeCycleDirection(adv.cycle!.meta.direction)).toBe('strength');
      expect(adv.patch.meta.daysPerWeek).toBe(4);
      expect(adv.patch.meta.weeks).toBe(adv.cycle!.meta.weeks);
    }
  });

  it('pickPlCycleForAutoFill предпочитает ближайшую длину цикла среди того же уровня/дней', () => {
    for (const weeks of [4, 12]) {
      const chosen = pickPlCycleForAutoFill({ goal: 'powerlifting', level: 'intermediate', days: 4, weeks })!;
      expect(chosen).toBeTruthy();
      expect(chosen.meta.sessionsPerWeek).toBe(4);
      expect(chosen.meta.direction).toBe('powerlifting');
      const pool = getStrengthLmsCycles().filter(
        (c) => c.meta.sessionsPerWeek === 4 && c.meta.level === chosen.meta.level,
      );
      const minDiff = Math.min(...pool.map((c) => Math.abs((c.meta.weeks || 0) - weeks)));
      expect(Math.abs((chosen.meta.weeks || 0) - weeks), `weeks=${weeks}: выбрана не ближайшая длина`).toBe(minDiff);
    }
  });
});

describe('(в2) Hybrid: быстрые шаблоны валидны, авто-заполнение использует hybridDaySplit', () => {
  it('каждый hybrid-шаблон собирается без error-level issues validateProgram', async () => {
    const hybridTemplates = QUICK_TEMPLATES.filter((tpl) => tpl.dir === 'hybrid');
    expect(hybridTemplates.length).toBeGreaterThanOrEqual(2);
    for (const tpl of hybridTemplates) {
      const program = await buildQuickTemplateProgram(tpl, DEFAULT_PROFILE);
      const errors = validateProgram(program).filter((issue) => issue.level === 'error');
      expect(errors, `${tpl.id}: ${errors.map((i) => i.code + ': ' + i.message).join('; ')}`).toEqual([]);
      expect(program.meta.direction).toBe('hybrid');
      expect(program.hybrid?.bbWeeks.length).toBeGreaterThan(0);
      expect(program.hybrid?.weeksOverride).toBe(program.hybrid?.bbWeeks.length);
      expect(program.meta.weeks).toBe(program.hybrid?.bbWeeks.length);
      expect(program.meta.daysPerWeek).toBeLessThanOrEqual(7);
      const cycle = getStrengthLmsCycles().find((c) => c.meta.id === program.hybrid?.plRef.sourceCycleId);
      expect(cycle, `${tpl.id}: ПЛ-цикл не силовой`).toBeTruthy();
      expect(cycle!.meta.direction).toBe('powerlifting');
      expect(['cycle-03', 'cycle-04', 'cycle-05']).not.toContain(cycle!.meta.id);
      expect(normalizeCycleDirection(cycle!.meta.direction)).toBe('strength');
      expect(program.hybrid?.plRef.sessionIndices).toEqual(
        Array.from({ length: cycle!.meta.sessionsPerWeek }, (_, i) => i),
      );
    }
  });

  it('autoFillHybridDraft передаёт split/focus/load/volume/intensity и дни hybridDaySplit(days).bbDays', () => {
    const program = createBlank('hybrid');
    program.meta.level = 'intermediate';
    program.meta.weeks = 8;
    program.meta.splitPattern = 'fullbody_2';
    program.meta.trainingFocus = 'strength';
    program.meta.loadStrategy = 'wave';
    program.meta.volumeGoal = 'mrv';
    program.meta.intensityTechnique = 'drop_set';
    const { bbDays } = hybridDaySplit(4);
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    const opts = draftSpy.mock.calls[0][0];
    expect(opts.daysPerWeek).toBe(bbDays);
    expect(opts.splitPattern).toBe('fullbody_2');
    expect(opts.trainingFocus).toBe('strength');
    expect(opts.loadStrategy).toBe('wave');
    expect(opts.volumeGoal).toBe('mrv');
    expect(opts.intensityTechnique).toBe('drop_set');
    expect(patch?.hybrid?.bbWeeks?.length).toBeGreaterThan(0);
  });

  it('autoFillHybridDraft отбрасывает splitPattern, несовместимый с ББ-днями', () => {
    const program = createBlank('hybrid');
    program.meta.level = 'intermediate';
    program.meta.weeks = 8;
    program.meta.splitPattern = 'upper_lower_4'; // 4 дня, а ББ-дней при days=4 — hybridDaySplit(4).bbDays
    autoFillDraftDispatch({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: () => undefined,
      showToast: () => undefined,
    });
    expect(draftSpy).toHaveBeenCalledTimes(1);
    expect(draftSpy.mock.calls[0][0].splitPattern).toBeUndefined();
  });
});

describe('(г) buildBBUserProgramFromProfile / bbDraftOptionsFromCtx — проброс параметров', () => {
  it('buildBBUserProgramFromProfile передаёт сплит, фокус, стратегию, объём и PED в autodraftBBPlan', () => {
    const program = buildBBUserProgramFromProfile({
      title: 'Parity BB',
      goal: 'hypertrophy',
      level: 'intermediate',
      days: 4,
      weeks: 8,
      prof: { ...DEFAULT_PROFILE, equipment: ['barbell', 'dumbbell'] },
      splitPattern: 'phul_4',
      trainingFocus: 'strength',
      loadStrategy: 'wave',
      volumeGoal: 'mrv',
      peds: ['AAS'],
      pedDoses: { AAS: 500 },
      courseIntensity: 'heavy',
      planStartWeek: '2026-12-14',
      focusGroup: 'chest',
      specialization: true,
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    const opts = draftSpy.mock.calls[0][0];
    expect(opts.splitPattern).toBe('phul_4');
    expect(opts.trainingFocus).toBe('strength');
    expect(opts.loadStrategy).toBe('wave');
    expect(opts.volumeGoal).toBe('mrv');
    expect(opts.peds).toEqual(['AAS']);
    expect(opts.pedDoses).toEqual({ AAS: 500 });
    expect(opts.courseIntensity).toBe('heavy');
    expect(opts.planStartWeek).toBe('2026-12-14');
    expect(opts.focusGroup).toBe('chest');
    expect(opts.specialization).toBe(true);

    expect(program.meta.direction).toBe('bb');
    expect(program.meta.splitPattern).toBe('phul_4');
    expect(program.meta.trainingFocus).toBe('strength');
    expect(program.meta.loadStrategy).toBe('wave');
    expect(program.meta.volumeGoal).toBe('mrv');
    expect(program.meta.focusGroup).toBe('chest');
    expect(program.meta.specializationMode).toBe(true);
    expect(program.bb?.weeks.length).toBeGreaterThan(0);
  });

  it('buildBBUserProgramFromProfile передаёт валидный intensityTechnique и сохраняет его в meta', () => {
    const program = buildBBUserProgramFromProfile({
      title: 'Intensity BB',
      goal: 'hypertrophy',
      level: 'advanced',
      days: 4,
      weeks: 8,
      prof: { ...DEFAULT_PROFILE, equipment: ['barbell', 'dumbbell'] },
      intensityTechnique: 'rest_pause',
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    expect(draftSpy.mock.calls[0][0].intensityTechnique).toBe('rest_pause');
    expect(program.meta.intensityTechnique).toBe('rest_pause');
  });

  it('buildBBUserProgramFromProfile игнорирует невалидный intensityTechnique', () => {
    const program = buildBBUserProgramFromProfile({
      title: 'Bad intensity BB',
      goal: 'hypertrophy',
      level: 'intermediate',
      days: 4,
      weeks: 8,
      prof: DEFAULT_PROFILE,
      intensityTechnique: 'bogus',
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    expect(draftSpy.mock.calls[0][0].intensityTechnique).toBeUndefined();
    expect(program.meta.intensityTechnique).toBeUndefined();
  });

  it('buildBBUserProgramFromProfile сохраняет цель cut/strength_mass, не теряя её в mapGoal', () => {
    const cutProgram = buildBBUserProgramFromProfile({
      title: 'Cut BB',
      goal: 'cut',
      level: 'intermediate',
      days: 4,
      weeks: 8,
      prof: DEFAULT_PROFILE,
      splitPattern: 'upper_lower_4',
      loadStrategy: 'wave',
    });
    expect(draftSpy.mock.calls[0][0].goal).toBe('cut');
    expect(cutProgram.meta.goal).toBe('cut');
    expect(cutProgram.meta.loadStrategy).toBe('wave');

    const smProgram = buildBBUserProgramFromProfile({
      title: 'Strength Mass',
      goal: 'strength_mass',
      level: 'intermediate',
      days: 4,
      weeks: 8,
      prof: DEFAULT_PROFILE,
    });
    expect(smProgram.meta.goal).toBe('strength_mass');
  });

  it('bbDraftOptionsFromCtx берёт meta-параметры (включая intensityTechnique) и PED/травмы из профиля', () => {
    const program = createBlank('bb');
    program.meta.title = 'Ctx BB';
    program.meta.goal = 'hypertrophy';
    program.meta.level = 'intermediate';
    program.meta.weeks = 8;
    program.meta.splitPattern = 'phul_4';
    program.meta.trainingFocus = 'strength';
    program.meta.loadStrategy = 'linear';
    program.meta.volumeGoal = 'mrv';
    program.meta.intensityTechnique = 'rest_pause';

    const prof = {
      ...DEFAULT_PROFILE,
      bbPeds: ['AAS'],
      pedDoses: { AAS: 500 },
      courseIntensity: 'heavy' as const,
      loadStrategy: 'wave',
      injuries: [{ muscle: 'chest', from: '2026-01-01' }],
    };
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    const opts = draftSpy.mock.calls[0][0];
    expect(opts.splitPattern).toBe('phul_4');
    expect(opts.trainingFocus).toBe('strength');
    expect(opts.loadStrategy).toBe('linear');
    expect(opts.volumeGoal).toBe('mrv');
    expect(opts.intensityTechnique).toBe('rest_pause');
    expect(opts.peds).toEqual(['AAS']);
    expect(opts.pedDoses).toEqual({ AAS: 500 });
    expect(opts.courseIntensity).toBe('heavy');
    expect(opts.injuries).toHaveLength(1);
    expect(opts.planStartWeek).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(patch?.bb?.weeks?.length).toBeGreaterThan(0);
    expect(patch?.bb?.progression?.loadStrategy).toBe('linear');
    expect(patch?.meta?.intensityTechnique).toBe('rest_pause');
  });

  it('bbDraftOptionsFromCtx игнорирует невалидный meta.intensityTechnique', () => {
    const program = createBlank('bb');
    program.meta.level = 'intermediate';
    program.meta.weeks = 8;
    program.meta.intensityTechnique = 'bogus';
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    expect(draftSpy.mock.calls[0][0].intensityTechnique).toBeUndefined();
    expect(patch?.meta?.intensityTechnique).toBeUndefined();
  });

  it('дефолтный профиль без травм/PED: planStartWeek пуст, peds не переданы, стратегия валидна', () => {
    const program = createBlank('bb');
    program.meta.weeks = 4;
    autoFillDraftDispatch({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: () => undefined,
      showToast: () => undefined,
    });

    expect(draftSpy).toHaveBeenCalledTimes(1);
    const opts = draftSpy.mock.calls[0][0];
    expect(opts.splitPattern).toBeUndefined();
    expect(opts.peds).toBeUndefined();
    expect(opts.pedDoses).toBeUndefined();
    expect(opts.planStartWeek).toBeUndefined();
    expect(opts.loadStrategy).toBe('double_progression');
    expect(opts.injuries).toEqual([]);
  });

  it('auto-fill сохраняет цель cut и выбранную meta.loadStrategy, не затирая профилем', () => {
    const program = createBlank('bb');
    program.meta.title = 'Сушка 4д';
    program.meta.goal = 'cut';
    program.meta.level = 'intermediate';
    program.meta.weeks = 8;
    program.meta.splitPattern = 'upper_lower_4';
    program.meta.loadStrategy = 'wave';
    const prof = { ...DEFAULT_PROFILE, loadStrategy: 'double_progression' };
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });

    const opts = draftSpy.mock.calls[0][0];
    expect(opts.goal).toBe('cut');
    expect(opts.loadStrategy).toBe('wave');
    expect(patch?.meta?.goal).toBe('cut');
    expect(patch?.bb?.progression?.loadStrategy).toBe('wave');

    // Повторный auto-fill на результате остаётся cut-планом.
    const nextProgram = { ...program, ...patch, meta: { ...program.meta, ...(patch.meta ?? {}) } };
    draftSpy.mockClear();
    autoFillDraftDispatch({
      program: nextProgram,
      prof,
      days: 4,
      labMrvMultiplier: 1,
      update: () => undefined,
      showToast: () => undefined,
    });
    expect(draftSpy.mock.calls[0][0].goal).toBe('cut');
  });

  it('quick-template cut4 остаётся cut и не превращается в hypertrophy при повторном auto-fill', () => {
    const cut4 = QUICK_TEMPLATES.find((tpl) => tpl.id === 'cut4')!;
    const built = buildBBUserProgramFromProfile({
      title: cut4.title,
      goal: cut4.goal,
      level: cut4.level,
      days: cut4.days,
      weeks: cut4.weeks,
      prof: DEFAULT_PROFILE,
      splitPattern: cut4.splitPattern,
      trainingFocus: cut4.trainingFocus,
      loadStrategy: cut4.loadStrategy,
      volumeGoal: cut4.volumeGoal,
    });
    expect(draftSpy.mock.calls[0][0].goal).toBe('cut');
    expect(built.meta.goal).toBe('cut');

    let patch: any;
    autoFillDraftDispatch({
      program: built,
      prof: { ...DEFAULT_PROFILE, loadStrategy: 'double_progression' },
      days: cut4.days,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });
    expect(draftSpy.mock.calls[1][0].goal).toBe('cut');
    expect(patch?.meta?.goal).toBe('cut');
    expect(patch?.bb?.progression?.loadStrategy).toBe(cut4.loadStrategy);
  });

  it('legacy goal bodybuilding трактуется как cut при авто-заполнении, цель программы сохраняется', () => {
    const program = createBlank('bb');
    program.meta.goal = 'bodybuilding';
    program.meta.level = 'intermediate';
    program.meta.weeks = 8;
    let patch: any;
    autoFillDraftDispatch({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });
    expect(draftSpy.mock.calls[0][0].goal).toBe('cut');
    expect(patch?.meta?.goal).toBe('bodybuilding');
  });
});
