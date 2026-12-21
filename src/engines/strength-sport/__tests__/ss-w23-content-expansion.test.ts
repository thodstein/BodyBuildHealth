/**
 * ss-w23-content-expansion.test.ts — волна W2C / PAR-1: наполнение библиотеки
 * (+15 готовых циклов: 5 ТА, 5 стронг, 5 гибрид; +12 сплит-паттернов).
 *
 * Локи:
 *  - SS_CYCLES = 47 (было 32), распределение 19 ТА / 19 стронг / 9 гибрид;
 *  - каждый новый цикл: валидные недели/дни/упражнения (id из SS_EX_META ∪ EVENT_META),
 *    setId/сеты/повторы/%/фазы/флаги, без bulgarian;
 *  - buildSSCyclePlan(cycle, safeInput, { cycleMode: 'faithful' }) не бросает;
 *  - происхождение новых циклов — not_stated (без выдуманных авторов/URL/PMID);
 *  - STRENGTH_SPORT_PATTERNS = 29 (17 + 12), новые валидны и собираются builder'ом;
 *  - cyclesGuideSummary().total === SS_CYCLES.length.
 */
import { describe, expect, it } from 'vitest';
import { SS_CYCLES, getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import { EVENT_META } from '../strength-sport-event-types';
import { POOL_BY_TAG, SS_EX_META, getExerciseMeta } from '../strength-sport-pool.engine';
import {
  CYCLES_GUIDE,
  CYCLES_GUIDE_NOT_STATED_SOURCE,
  CYCLES_GUIDE_SOURCE_MAP,
  cyclesGuideSummary,
} from '../strength-sport-cycles-guide.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import {
  STRENGTH_SPORT_PATTERNS,
  getStrengthSportPattern,
  validateStrengthSportPatterns,
} from '../strength-sport-split-patterns';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';

const NEW_CYCLE_IDS = [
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

const NEW_PATTERN_IDS = [
  'wl_3_tech',
  'wl_4_split',
  'wl_5_peak_rot',
  'wl_rolling_2_1',
  'sm_3_beginner',
  'sm_4_static_split',
  'sm_5_moving_split',
  'sm_rolling_3_2',
  'hyb_2_beginner',
  'hyb_3_oly_events',
  'hyb_4_press_events',
  'hyb_5_hybrid_vol',
];

const VALID_MODES = ['weightlifting', 'strongman', 'hybrid'];
const VALID_LEVELS = ['beginner', 'intermediate', 'advanced', 'enhanced'];
const VALID_PERIODS = ['base', 'build', 'peak', 'mixed'];
const VALID_EQUIPMENT = [
  'barbell',
  'dumbbell',
  'log',
  'yoke',
  'farmers',
  'stone',
  'sandbag',
  'keg',
  'tire',
  'sled',
  'frame',
];
const KNOWN_EXERCISE_IDS = new Set([...Object.keys(SS_EX_META), ...Object.keys(EVENT_META)]);

const WM = {
  snatch: 80,
  cleanJerk: 100,
  clean: 100,
  jerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 80,
  axlePress: 70,
  axleDeadlift: 180,
  yokeWalk: 220,
  farmersWalk: 150,
  atlasStone: 110,
  frameCarry: 180,
  sandbagLoad: 110,
  carDeadlift: 220,
  tire: 200,
  sled: 180,
} as any;

function safeInput(mode: string, over: Record<string, unknown> = {}) {
  return {
    mode,
    goal: 'strength',
    level: 'advanced',
    weeks: 6,
    daysPerWeek: 4,
    workMax: WM,
    equipment: ['barbell', 'other'],
    age: 30,
    sex: 'male',
    bodyweight: 90,
    ...over,
  } as any;
}

describe('W2C/PAR-1: реестр циклов', () => {
  it('47 циклов (32 + 15), распределение 19 ТА / 19 стронг / 9 гибрид', () => {
    expect(SS_CYCLES.length).toBe(47);
    expect(new Set(SS_CYCLES.map((c) => c.meta.id)).size).toBe(SS_CYCLES.length);
    expect(SS_CYCLES.filter((c) => c.meta.mode === 'weightlifting').length).toBe(19);
    expect(SS_CYCLES.filter((c) => c.meta.mode === 'strongman').length).toBe(19);
    expect(SS_CYCLES.filter((c) => c.meta.mode === 'hybrid').length).toBe(9);
    // UI-контракт: [0] остаётся general-8.
    expect(SS_CYCLES[0].meta.id).toBe('ss-ta-general-8');
  });

  it('все 15 новых id есть в реестре; getSSCycleById возвращает шаблон', () => {
    expect(NEW_CYCLE_IDS.length).toBe(15);
    expect(new Set(NEW_CYCLE_IDS).size).toBe(15);
    for (const id of NEW_CYCLE_IDS) {
      const c = getSSCycleById(id);
      expect(c, id).toBeTruthy();
      expect(c!.meta.id, id).toBe(id);
    }
  });
});

describe('W2C/PAR-1: новые циклы — форма и содержание', () => {
  for (const id of NEW_CYCLE_IDS) {
    it(`${id}: недели/дни/упражнения/фазы/флаги валидны`, () => {
      const c = getSSCycleById(id)!;
      const m = c.meta;
      expect(VALID_MODES, id).toContain(m.mode);
      expect(VALID_PERIODS, id).toContain(m.period);
      expect(m.weeks, id).toBeGreaterThanOrEqual(3);
      expect(m.weeks, id).toBeLessThanOrEqual(10);
      expect(m.sessionsPerWeek, id).toBeGreaterThanOrEqual(3);
      expect(m.sessionsPerWeek, id).toBeLessThanOrEqual(5);
      if (m.sessionsPerWeekMax != null) {
        expect(m.sessionsPerWeekMax, id).toBeGreaterThanOrEqual(m.sessionsPerWeek);
      }
      expect(m.bulgarian, id).toBeFalsy();
      expect(m.level.length, id).toBeGreaterThan(0);
      for (const lvl of m.level) expect(VALID_LEVELS, id).toContain(lvl);
      expect(m.equipment.length, id).toBeGreaterThan(0);
      for (const eq of m.equipment) expect(VALID_EQUIPMENT, `${id}:${eq}`).toContain(eq);
      expect(['inferred', 'original'], id).toContain(m.sourcePhaseSource);
      expect(String(m.description || '').trim().length, id).toBeGreaterThan(20);
      expect(String(m.howItWorks || '').trim().length, id).toBeGreaterThan(20);
      expect(m.conditions.length, id).toBeGreaterThan(0);

      // Фазы непустые и покрывают все недели без дыр.
      expect(m.phases && m.phases.length, id).toBeGreaterThan(0);
      const covered = new Set<number>();
      for (const p of m.phases!) {
        expect(p.weekStart, id).toBeGreaterThanOrEqual(1);
        expect(p.weekEnd, id).toBeGreaterThanOrEqual(p.weekStart);
        expect(p.weekEnd, id).toBeLessThanOrEqual(m.weeks);
        for (let w = p.weekStart; w <= p.weekEnd; w++) covered.add(w);
      }
      for (let w = 1; w <= m.weeks; w++) expect(covered.has(w), `${id} week ${w}`).toBe(true);

      // deload/taper/mock — валидные номера недель.
      for (const key of ['deloadWeeks', 'taperWeeks', 'mockWeeks'] as const) {
        for (const w of m[key] || []) {
          expect(Number.isInteger(w), `${id}:${key}`).toBe(true);
          expect(w, `${id}:${key}`).toBeGreaterThanOrEqual(1);
          expect(w, `${id}:${key}`).toBeLessThanOrEqual(m.weeks);
        }
      }

      expect(c.weeks.length, id).toBe(m.weeks);
      expect(c.week1, id).toEqual(c.weeks[0]);
      const hi = m.sessionsPerWeekMax ?? m.sessionsPerWeek;
      for (const [wi, week] of c.weeks.entries()) {
        expect(week.length, `${id} w${wi + 1}`).toBeGreaterThanOrEqual(m.sessionsPerWeek);
        expect(week.length, `${id} w${wi + 1}`).toBeLessThanOrEqual(hi);
        for (const d of week) {
          expect(String(d.tag || '').trim(), `${id} w${wi + 1}`).not.toBe('');
          expect(['тяж', 'памп', 'лёг'], `${id} w${wi + 1}`).toContain(d.character);
          expect(d.exercises.length, `${id} w${wi + 1} ${d.tag}`).toBeGreaterThan(0);
          const ids = d.exercises.map((e) => e.id);
          const names = d.exercises.map((e) => e.name);
          expect(new Set(ids).size, `${id} w${wi + 1} ${d.tag} dup ids`).toBe(ids.length);
          expect(new Set(names).size, `${id} w${wi + 1} ${d.tag} dup names`).toBe(names.length);
          for (const e of d.exercises) {
            expect(KNOWN_EXERCISE_IDS.has(e.id), `${id}:${e.id} in SS_EX_META/EVENT_META`).toBe(true);
            expect(getExerciseMeta(e.id), `${id}:${e.id} meta`).not.toBeNull();
            expect(String(e.name || '').trim(), `${id}:${e.id} name`).not.toBe('');
            expect(e.name, `${id}:${e.id} name != id`).not.toBe(e.id);
            expect(e.sets.length, `${id}:${e.id} sets`).toBeGreaterThan(0);
            for (const s of e.sets) {
              if (e.bodyweight) {
                expect(s.pct, `${id}:${e.id} bodyweight pct`).toBe(0);
              } else {
                expect(s.pct, `${id}:${e.id} pct`).toBeGreaterThan(0);
                expect(s.pct, `${id}:${e.id} pct`).toBeLessThanOrEqual(1.1);
              }
              expect(Number.isFinite(s.pct), `${id}:${e.id}`).toBe(true);
              expect(s.sets, `${id}:${e.id} sets n`).toBeGreaterThanOrEqual(1);
              expect(s.reps, `${id}:${e.id} reps`).toBeGreaterThanOrEqual(0);
              if (s.distanceM != null) expect(s.distanceM, `${id}:${e.id} dist`).toBeGreaterThanOrEqual(0);
              if (s.timeCapS != null) expect(s.timeCapS, `${id}:${e.id} cap`).toBeGreaterThan(0);
            }
          }
        }
      }
    });
  }
});

describe('W2C/PAR-1: новые циклы собираются faithful без throw', () => {
  for (const id of NEW_CYCLE_IDS) {
    it(`${id}: buildSSCyclePlan faithful`, () => {
      const c = getSSCycleById(id)!;
      const plan = buildSSCyclePlan(
        c,
        safeInput(c.meta.mode, { weeks: c.meta.weeks, daysPerWeek: c.meta.sessionsPerWeek }),
        { cycleMode: 'faithful' },
      );
      expect(plan.weeksData.length, id).toBe(c.meta.weeks);
      expect(plan.patternId, id).toBe(`cycle:${id}`);
      expect(plan.weeksData[0].sessions.length, id).toBe(c.meta.sessionsPerWeek);
      for (const wk of plan.weeksData) {
        for (const sess of wk.sessions) {
          expect(sess.exercises.length, `${id} w${wk.week}`).toBeGreaterThan(0);
          for (const ex of sess.exercises) {
            expect(ex.sets, `${id}/${ex.id}`).toBe(ex.workSets.length);
            expect(ex.workSets.length, `${id}/${ex.id}`).toBeGreaterThan(0);
            for (const ws of ex.workSets) {
              expect(Number.isFinite(ws.weight), `${id}/${ex.id} weight`).toBe(true);
              expect(ws.weight, `${id}/${ex.id} weight>=0`).toBeGreaterThanOrEqual(0);
            }
          }
        }
      }
      expect(plan.validation?.ok, id).toBe(true);
    });
  }
});

describe('W2C/PAR-1: происхождение новых циклов — not_stated', () => {
  it('карта покрывает все 47 id; новые — not_stated без выдуманного источника', () => {
    const ids = SS_CYCLES.map((c) => c.meta.id).sort();
    expect(Object.keys(CYCLES_GUIDE_SOURCE_MAP).sort()).toEqual(ids);
    expect(CYCLES_GUIDE.length).toBe(SS_CYCLES.length);
    for (const id of NEW_CYCLE_IDS) {
      const src = CYCLES_GUIDE_SOURCE_MAP[id];
      expect(src, id).toBeTruthy();
      expect(src.sourceStatus, id).toBe('not_stated');
      expect(src.sourceLine, id).toBe(CYCLES_GUIDE_NOT_STATED_SOURCE);
      const entry = CYCLES_GUIDE.find((e) => e.id === id)!;
      expect(entry, id).toBeTruthy();
      expect(entry.sourceStatus, id).toBe('not_stated');
      expect(entry.sourceLine, id).toBe(CYCLES_GUIDE_NOT_STATED_SOURCE);
    }
    const allText = JSON.stringify(CYCLES_GUIDE);
    expect(allText).not.toMatch(/PMID/i);
    expect(allText).not.toMatch(/https?:\/\//i);
    expect(allText).not.toMatch(/doi\.org/i);
  });

  it('cyclesGuideSummary считается динамически и сходится с SS_CYCLES', () => {
    const summary = cyclesGuideSummary();
    expect(summary.total).toBe(SS_CYCLES.length);
    expect(summary.byMode.weightlifting).toBe(19);
    expect(summary.byMode.strongman).toBe(19);
    expect(summary.byMode.hybrid).toBe(9);
    expect(summary.totalWeeks).toBe(SS_CYCLES.reduce((sum, c) => sum + c.meta.weeks, 0));
  });
});

describe('W2C/PAR-1: сплит-паттерны — 29 (17 + 12)', () => {
  it('реестр: 29 уникальных id, validateStrengthSportPatterns пуст', () => {
    expect(STRENGTH_SPORT_PATTERNS.length).toBe(29);
    const ids = STRENGTH_SPORT_PATTERNS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(validateStrengthSportPatterns()).toEqual([]);
    for (const id of NEW_PATTERN_IDS) {
      expect(id).toBeTruthy();
      expect(getStrengthSportPattern(id), id).toBeTruthy();
      expect(
        STRENGTH_SPORT_PATTERNS.some((p) => p.id === id),
        id,
      ).toBe(true);
    }
  });

  for (const id of NEW_PATTERN_IDS) {
    it(`${id}: структура, теги из POOL_BY_TAG, сборка builder'ом`, () => {
      const p = getStrengthSportPattern(id);
      expect(p, id).toBeTruthy();
      expect(p!.schedule.length, id).toBe(p!.rotationDays);
      const training = p!.schedule.filter((d) => d.kind === 'тренировка');
      expect(training.length, id).toBe(p!.sessionsPerRotation);
      expect(p!.level.length, id).toBeGreaterThan(0);
      for (const lvl of p!.level) expect(VALID_LEVELS, `${id}:${lvl}`).toContain(lvl);
      expect(String(p!.description || '').trim().length, id).toBeGreaterThan(20);
      for (const slot of p!.schedule) {
        if (slot.kind === 'отдых') {
          expect(slot.character, id).toBeNull();
          continue;
        }
        expect(
          Object.prototype.hasOwnProperty.call(POOL_BY_TAG, slot.sessionTag || ''),
          `${id}:${slot.sessionTag}`,
        ).toBe(true);
        expect(['тяж', 'памп', 'лёг'], `${id}:${slot.character}`).toContain(slot.character);
      }
      // Builder принимает паттерн, когда daysPerWeek == sessionsPerRotation.
      const level = p!.level.includes('intermediate')
        ? 'intermediate'
        : p!.level.includes('advanced')
          ? 'advanced'
          : p!.level[0];
      const plan = buildStrengthSportPlan(
        safeInput(p!.mode as string, {
          level,
          weeks: 2,
          daysPerWeek: p!.sessionsPerRotation,
          patternId: p!.id,
        }),
      );
      expect(plan.patternId, id).toBe(p!.id);
      expect(plan.weeksData.length, id).toBe(2);
      for (const wk of plan.weeksData) {
        expect(wk.sessions.length, `${id} w${wk.week}`).toBeGreaterThan(0);
        for (const sess of wk.sessions) {
          expect(sess.exercises.length, `${id} w${wk.week} ${sess.sessionTag}`).toBeGreaterThan(0);
        }
      }
    });
  }
});
