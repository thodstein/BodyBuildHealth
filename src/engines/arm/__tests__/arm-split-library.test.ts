import { describe, it, expect } from 'vitest';
import { ARM_SPLIT_PATTERNS, getArmPattern, validateArmSplitPatterns } from '../arm-split-patterns';
import { TAG_MUSCLES_ARM } from '../arm-day-types';
import { rankArmSplits, selectBestArmSplit } from '../arm-selector.engine';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';

// Поддерживаемые билдером sessionTag — ключи TAG_MUSCLES_ARM
// (TableHeavy, TableTech, TableCup, TablePronation, TableSupination, GripHeavy,
// SupportGrip, PinchGrip, CrushGrip, HubPinch, Hammer, Support, SidePress, BackPress,
// FullArm, ArmWrestlingBase, ArmLiftingBase, HybridArm, Recovery, LegsCore).
const SUPPORTED_TAGS = Object.keys(TAG_MUSCLES_ARM);
const VALID_LEVELS = ['beginner', 'intermediate', 'advanced', 'enhanced'];
const EXPECTED_NEW_IDS = [
  'arm_6_pro_table_grip',
  'arm_2_maintenance',
  'arm_1_travel',
  'arm_3_home_minimal',
  'arm_4_women_base',
  'arm_3_masters40',
  'arm_4_press_triceps',
  'arm_4_toproll_grip',
  'arm_4_hook_inside',
  'arm_3_armlifting',
  'arm_4_armlifting_hybrid',
  'arm_3_peaking',
];

function disciplineFor(id: string): 'armwrestling' | 'armlifting' | 'hybrid' {
  if (id.includes('hybrid')) return 'hybrid';
  if (id.startsWith('grip_') || id.includes('armlifting')) return 'armlifting';
  return 'armwrestling';
}

describe('arm split library', () => {
  it('библиотека ≥18 паттернов: уникальные id, валидные расписания, теги, уровни и описания', () => {
    expect(ARM_SPLIT_PATTERNS.length).toBeGreaterThanOrEqual(18);
    const ids = ARM_SPLIT_PATTERNS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    // 7-дневные расписания у всей библиотеки; 4-дневный rolling — единственное исключение.
    expect(ARM_SPLIT_PATTERNS.filter((p) => p.rotationDays !== 7).map((p) => p.id)).toEqual(['arm_rolling_3_1']);

    for (const p of ARM_SPLIT_PATTERNS) {
      expect(p.schedule.length, `${p.id}: schedule=rotationDays`).toBe(p.rotationDays);
      const training = p.schedule.filter((d) => d.kind === 'тренировка').length;
      expect(training, `${p.id}: sessionsPerRotation`).toBe(p.sessionsPerRotation);
      expect(training, `${p.id}: есть тренировки`).toBeGreaterThan(0);

      for (const d of p.schedule) {
        expect(['тренировка', 'отдых'], `${p.id}: kind`).toContain(d.kind);
        if (d.kind === 'отдых') {
          expect(d.character, `${p.id}: отдых без характера`).toBeNull();
        } else {
          expect(['тяж', 'памп', 'лёг'], `${p.id}: character`).toContain(d.character);
          expect(SUPPORTED_TAGS, `${p.id}: sessionTag ${d.sessionTag}`).toContain(d.sessionTag);
        }
      }

      expect(p.level.length, `${p.id}: уровни`).toBeGreaterThan(0);
      for (const lvl of p.level) expect(VALID_LEVELS, `${p.id}: уровень ${lvl}`).toContain(lvl);
      expect(p.description.trim().length, `${p.id}: description/rationale`).toBeGreaterThan(20);
      expect(p.name.trim().length, `${p.id}: name`).toBeGreaterThan(3);
      expect(['strength', 'bodybuilding', 'both'], `${p.id}: direction`).toContain(p.direction);
      expect(getArmPattern(p.id)?.id, `${p.id}: getArmPattern`).toBe(p.id);
    }
    expect(validateArmSplitPatterns()).toEqual([]);
    for (const id of EXPECTED_NEW_IDS) expect(ids, `нет сплита ${id}`).toContain(id);
  });

  it.each(ARM_SPLIT_PATTERNS.map((p) => [p.id, p] as const))(
    '%s: buildArmPlan → finalizeArmPlan (4 нед, сессии с упражнениями)',
    (id, pat) => {
      const level = pat.level[0] || 'intermediate';
      let plan = buildArmPlan({
        discipline: disciplineFor(id),
        patternId: id,
        level,
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
      });
      expect(plan.pattern.id).toBe(id);
      plan = finalizeArmPlan(plan, { level });
      expect(plan.weeks.length).toBe(4);
      for (const wk of plan.weeks) {
        expect(wk.sessions.length, `${id} Н${wk.week}: сессии`).toBeGreaterThan(0);
        for (const sess of wk.sessions) {
          expect(sess.exercises.length, `${id} ${sess.sessionTag}: упражнения`).toBeGreaterThan(0);
        }
      }
    },
  );

  it('каждый паттерн доступен селектору и selectBestArmSplit', () => {
    const ranked = rankArmSplits({
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      discipline: 'armwrestling',
      daysPerWeek: 4,
    });
    const rankedIds = new Set(ranked.map((r) => r.pattern.id));
    for (const p of ARM_SPLIT_PATTERNS) expect(rankedIds.has(p.id), `${p.id} в ранжировании`).toBe(true);
    const picked = selectBestArmSplit({ level: 'intermediate', daysPerWeek: 4 });
    expect(getArmPattern(picked.id)).toBeDefined();
  });

  it('balanced не вытесняется акцентным сплитом; под выбранную технику акцент в топе', () => {
    for (const tech of ['hook', 'toproll', 'press'] as const) {
      const best = selectBestArmSplit({
        level: 'intermediate',
        discipline: 'armwrestling',
        goal: 'strength',
        technique: tech,
        daysPerWeek: 4,
      });
      expect(best.id, `техника ${tech}`).toContain(tech);
    }
    const balanced = selectBestArmSplit({
      level: 'intermediate',
      discipline: 'armwrestling',
      goal: 'strength',
      technique: 'balanced',
      daysPerWeek: 4,
    });
    expect(balanced.id).not.toMatch(/hook|toproll|press/);
  });

  it('armlifting → хват/армлифтинг-сплит; hybrid → гибрид-сплит', () => {
    const lift = selectBestArmSplit({
      level: 'intermediate',
      discipline: 'armlifting',
      goal: 'strength',
      technique: 'balanced',
      daysPerWeek: 3,
    });
    expect(lift.id).toMatch(/grip|armlifting/);
    const hybrid = selectBestArmSplit({
      level: 'intermediate',
      discipline: 'hybrid',
      goal: 'strength',
      technique: 'balanced',
      daysPerWeek: 4,
    });
    expect(hybrid.id).toContain('hybrid');
  });
});
