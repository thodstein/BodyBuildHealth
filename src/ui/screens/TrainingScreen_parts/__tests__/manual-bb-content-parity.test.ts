/**
 * manual-bb-content-parity.test.ts — паритет наполнения ручного планировщика с ББ-авто:
 *  (а) ручная библиотека = ББ-авто без strength + BB-циклы LMS (embed- исключены);
 *  (б) единый QUICK_TEMPLATES: ≥12, уникальные id, splitPattern из SPLIT_PATTERNS,
 *      покрытие целей/уровней/дней/сплитов;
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
import { hybridDaySplit } from '../manual-plan-params';
import { lmsLevelsForUiLevel } from '../manual-library-sources';
import { DEFAULT_PROFILE } from '../training-profile';
import { createBlank, validateProgram } from '../../../../engines/user-program/program-store';

const draftSpy = vi.hoisted(() => vi.fn());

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

beforeEach(() => {
  draftSpy.mockClear();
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
  it('≥12 шаблонов, id уникальны, базовые id сохранены', () => {
    expect(QUICK_TEMPLATES.length).toBeGreaterThanOrEqual(12);
    const ids = QUICK_TEMPLATES.map((tpl) => tpl.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['mass3', 'mass4', 'strength4', 'mass5', 'cut4', 'powerbuilding4']) {
      expect(ids).toContain(id);
    }
  });

  it('все splitPattern существуют в SPLIT_PATTERNS; ББ-шаблоны покрывают цели/уровни/дни/сплиты', () => {
    const patternIds = new Map(SPLIT_PATTERNS.map((p) => [p.id, p]));
    for (const tpl of QUICK_TEMPLATES) {
      if (!tpl.splitPattern) continue;
      const pattern = patternIds.get(tpl.splitPattern);
      expect(pattern, `${tpl.id}: неизвестный splitPattern ${tpl.splitPattern}`).toBeTruthy();
      expect(pattern!.sessionsPerRotation, `${tpl.id}: дни не совпадают со сплитом`).toBe(tpl.days);
      expect(pattern!.level, `${tpl.id}: уровень не поддержан сплитом`).toContain(tpl.level);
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
});

describe('(в) ПЛ-шаблоны используют только силовые LMS-циклы', () => {
  it('getStrengthLmsCycles содержит только strength и включает cycle-01', () => {
    const strength = getStrengthLmsCycles();
    expect(strength.length).toBeGreaterThan(0);
    expect(strength.every((c) => normalizeCycleDirection(c.meta.direction) === 'strength')).toBe(true);
    expect(strength.some((c) => c.meta.id === 'cycle-01')).toBe(true);
    expect(strength.some((c) => c.meta.id.startsWith('cycle-bb-'))).toBe(false);
  });

  it('каждый ПЛ-шаблон подбирает силовой цикл с точным sessionsPerWeek', () => {
    const plTemplates = QUICK_TEMPLATES.filter((tpl) => tpl.dir === 'pl');
    expect(plTemplates.length).toBeGreaterThanOrEqual(3);
    const strengthIds = new Set(getStrengthLmsCycles().map((c) => c.meta.id));
    for (const tpl of plTemplates) {
      const cycle = pickStrengthLmsCycle(tpl.level, tpl.days, tpl.weeks);
      expect(cycle, `${tpl.id}: цикл не подобран`).toBeTruthy();
      expect(strengthIds.has(cycle!.meta.id)).toBe(true);
      expect(cycle!.meta.id.startsWith('cycle-bb-')).toBe(false);
      expect(normalizeCycleDirection(cycle!.meta.direction)).toBe('strength');
      expect(cycle!.meta.sessionsPerWeek, `${tpl.id}: дни шаблона ≠ дни цикла`).toBe(tpl.days);
    }
  });

  it('quick-template ПЛ: meta/Days/schedule/weeks берутся из выбранного цикла', async () => {
    for (const tpl of QUICK_TEMPLATES.filter((t) => t.dir === 'pl')) {
      const program = await buildQuickTemplateProgram(tpl, DEFAULT_PROFILE);
      const cycle = getStrengthLmsCycles().find((c) => c.meta.id === program.pl?.sourceCycleId);
      expect(cycle, `${tpl.id}: sourceCycleId не силовой`).toBeTruthy();
      expect(program.meta.daysPerWeek).toBe(cycle!.meta.sessionsPerWeek);
      expect(program.meta.weeks).toBe(cycle!.meta.weeks);
      expect(program.pl?.schedule).toHaveLength(cycle!.meta.sessionsPerWeek);
      expect(program.pl?.schedule.map((s) => s.sessionIdx)).toEqual(
        Array.from({ length: cycle!.meta.sessionsPerWeek }, (_, i) => i),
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
    // Точное число дней важнее «близкого»: вход 4 дня → силовой цикл на 4 дня/нед.
    expect(cycle.meta.sessionsPerWeek).toBe(4);
    expect(patch.meta.daysPerWeek).toBe(cycle.meta.sessionsPerWeek);
    expect(patch.meta.weeks).toBe(cycle.meta.weeks);
    expect(patch.pl.schedule).toHaveLength(cycle.meta.sessionsPerWeek);
    expect(patch.pl.schedule.map((s: any) => s.sessionIdx)).toEqual(
      Array.from({ length: cycle.meta.sessionsPerWeek }, (_, i) => i),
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
      expect(normalizeCycleDirection(adv.cycle!.meta.direction)).toBe('strength');
      expect(adv.patch.meta.daysPerWeek).toBe(4);
      expect(adv.patch.meta.weeks).toBe(adv.cycle!.meta.weeks);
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
