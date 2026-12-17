import { describe, it, expect } from 'vitest';
import {
  buildArmCorrectiveBlock,
  armCorrectivePhaseForWeek,
  ARM_CORRECTIVE_BLOCK_WEEKS,
  type ArmCorrectiveBlockInput,
} from '../arm-corrective-block.engine';
import { buildArmCorrectiveBlock as fromIndex, armPainMonitor, scoreArmPlan } from '../index';
import { getArmExerciseById } from '../../../core/exercise-catalog-arm';
import { ARM_MUSCLES, isArmMuscle } from '../arm-types';
import { ARM_BIOMECH, ARM_WEAK_POINTS, isArmWeakPoint } from '../arm-biomechanics.engine';
import { ARM_CORRECTIONS } from '../arm-weakpoint-corrections';
import { perExerciseCap, sessionLimitsForArm } from '../arm-volume.engine';
import { armExerciseWhy } from '../arm-exercise-why';
import { SourceFileReader } from './helpers/source-reader';

const baseInput = (over: Partial<ArmCorrectiveBlockInput> = {}): ArmCorrectiveBlockInput => ({
  weakPoints: ['cup_start'],
  level: 'intermediate',
  weeks: 4,
  discipline: 'armwrestling',
  ...over,
});

describe('arm-corrective-block: структура, фазы, детерминизм', () => {
  it('детерминизм: два вызова дают идентичный JSON', () => {
    const input = baseInput({ weakPoints: ['cup_start', 'rising_top', 'pron_open'], weeks: 6 });
    expect(JSON.stringify(buildArmCorrectiveBlock(input))).toBe(JSON.stringify(buildArmCorrectiveBlock(input)));
  });

  it('экспорт из index.ts совпадает с движком', () => {
    expect(fromIndex).toBe(buildArmCorrectiveBlock);
    expect(typeof armPainMonitor).toBe('function');
    expect(typeof scoreArmPlan).toBe('function');
  });

  it('weeks clamp 4..8 и startWeek', () => {
    const lo = buildArmCorrectiveBlock(baseInput({ weeks: 2 }));
    expect(lo.weeks.length).toBe(ARM_CORRECTIVE_BLOCK_WEEKS.min);
    expect(lo.warnings.some((w) => /clamp|вне 4\.\.8/i.test(w))).toBe(true);
    const hi = buildArmCorrectiveBlock(baseInput({ weeks: 99 }));
    expect(hi.weeks.length).toBe(ARM_CORRECTIVE_BLOCK_WEEKS.max);
    const shifted = buildArmCorrectiveBlock(baseInput({ weeks: 4, startWeek: 5 }));
    expect(shifted.weeks.map((w) => w.week)).toEqual([5, 6, 7, 8]);
    expect(shifted.weeks[0].notes.join(' ')).toContain('5');
  });

  it('фазы 4 нед: learn → isometric → load → integrate; 8 нед — по 2', () => {
    const four = buildArmCorrectiveBlock(baseInput({ weeks: 4 }));
    expect(four.weeks.map((w) => w.phase)).toEqual(['learn', 'isometric', 'load', 'integrate']);
    const eight = buildArmCorrectiveBlock(baseInput({ weeks: 8 }));
    expect(eight.weeks.map((w) => w.phase)).toEqual([
      'learn',
      'learn',
      'isometric',
      'isometric',
      'load',
      'load',
      'integrate',
      'integrate',
    ]);
    expect(armCorrectivePhaseForWeek(0, 4)).toBe('learn');
    expect(armCorrectivePhaseForWeek(1, 4)).toBe('isometric');
    expect(armCorrectivePhaseForWeek(2, 4)).toBe('load');
    expect(armCorrectivePhaseForWeek(3, 4)).toBe('integrate');
  });

  it('каждая неделя: focus/notes, упражнения из каталога и ARM_MUSCLES', () => {
    const res = buildArmCorrectiveBlock(
      baseInput({ weeks: 6, weakPoints: ['cup_start', 'side_mid', 'contain_fingers'] }),
    );
    expect(res.weeks.length).toBe(6);
    for (const wk of res.weeks) {
      expect(wk.focus.length).toBeGreaterThanOrEqual(2);
      expect(wk.notes.join(' ')).toMatch(/практика|эвристика/i);
      expect(wk.exercises.length).toBeGreaterThan(0);
      for (const ex of wk.exercises) {
        const cat = getArmExerciseById(ex.id);
        expect(cat, `id ${ex.id} должен быть в каталоге ARM`).toBeTruthy();
        expect(ex.name).toBe(cat!.name);
        expect(isArmMuscle(ex.muscle)).toBe(true);
        expect(ARM_MUSCLES).toContain(ex.muscle as any);
        expect(isArmWeakPoint(ex.weakPoint)).toBe(true);
        expect(ARM_WEAK_POINTS).toContain(ex.weakPoint);
        expect(ex.sets).toBeGreaterThanOrEqual(1);
        expect(ex.repsRange[0]).toBeLessThanOrEqual(ex.repsRange[1]);
        expect(ex.rir).toBeGreaterThanOrEqual(0);
        expect(ex.loadPct).toBeGreaterThan(0);
        expect(ex.loadPct).toBeLessThanOrEqual(100);
        expect(ex.rationale.length).toBeGreaterThan(10);
        expect(ex.source.length).toBeGreaterThan(0);
        expect(Array.isArray(ex.cues)).toBe(true);
        if (armExerciseWhy(ex.id)) {
          expect(ex.cues.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('дозы из ARM_CORRECTIONS: база/wave, load +1 сет (waveSetsFor), isometric — hold', () => {
    const res = buildArmCorrectiveBlock(baseInput({ weakPoints: ['cup_start'], weeks: 4 }));
    const base = ARM_CORRECTIONS.cup_start;
    const learn = res.weeks[0].exercises[0];
    const iso = res.weeks[1].exercises[0];
    const load = res.weeks[2].exercises[0];
    const integrate = res.weeks[3].exercises[0];
    expect(learn.sets).toBe(base.sets);
    expect(learn.repsRange).toEqual(base.repsRange);
    expect(learn.rir).toBe(base.rir);
    expect(learn.loadPct).toBe(Math.round(base.intensityPct * 100));
    expect(iso.sets).toBe(base.sets);
    expect(iso.holdSeconds).toBe(base.holdSeconds ?? 10);
    expect(load.sets).toBe(base.sets + 1); // waveSetsFor(Н2) = +1 сет
    expect(integrate.sets).toBe(base.sets);
  });

  it('лимиты: perExerciseCap и sessionLimitsForArm соблюдены (armwrestling/armlifting)', () => {
    const input = baseInput({
      weakPoints: ['cup_start', 'rising_top', 'pron_open'],
      weeks: 4,
      discipline: 'armwrestling',
      level: 'intermediate',
    });
    const res = buildArmCorrectiveBlock(input);
    const lim = sessionLimitsForArm({ level: 'intermediate', discipline: 'armwrestling' });
    for (const wk of res.weeks) {
      expect(wk.exercises.length).toBeLessThanOrEqual(lim.maxExercises);
      const total = wk.exercises.reduce((a, e) => a + e.sets, 0);
      expect(total).toBeLessThanOrEqual(lim.maxSets);
      for (const ex of wk.exercises) {
        expect(ex.sets).toBeLessThanOrEqual(perExerciseCap(ex.muscle, 'intermediate'));
      }
    }
    const armlift = buildArmCorrectiveBlock({ ...input, discipline: 'armlifting' });
    const limLift = sessionLimitsForArm({ level: 'intermediate', discipline: 'armlifting' });
    for (const wk of armlift.weeks) {
      expect(wk.exercises.length).toBeLessThanOrEqual(limLift.maxExercises);
      expect(wk.exercises.reduce((a, e) => a + e.sets, 0)).toBeLessThanOrEqual(limLift.maxSets);
    }
    expect(armlift.weeks[2].exercises.length).toBeLessThanOrEqual(limLift.maxExercises);
  });

  it('side_pressure: perExerciseCap 3 уважается даже в load-фазе', () => {
    const res = buildArmCorrectiveBlock(baseInput({ weakPoints: ['side_mid'], weeks: 4 }));
    for (const wk of res.weeks) {
      for (const ex of wk.exercises) {
        expect(ex.muscle).toBe('side_pressure');
        expect(ex.sets).toBeLessThanOrEqual(3);
      }
    }
  });

  it('уровень beginner: RIR≥3 и −5 п.п. из doseForCauseV2', () => {
    const res = buildArmCorrectiveBlock(baseInput({ weakPoints: ['cup_start'], level: 'beginner', weeks: 4 }));
    const base = ARM_CORRECTIONS.cup_start;
    for (const wk of res.weeks) {
      for (const ex of wk.exercises) {
        expect(ex.rir).toBeGreaterThanOrEqual(3);
        expect(ex.loadPct).toBe(Math.round((base.intensityPct - 0.05) * 100));
      }
    }
  });
});

describe('arm-corrective-block: точки, алиасы, мышцы, фильтры', () => {
  it('топ-3: лишние точки отброшены с warning', () => {
    const res = buildArmCorrectiveBlock(
      baseInput({ weakPoints: ['cup_start', 'rising_top', 'pron_open', 'sup_cup', 'side_mid'], weeks: 4 }),
    );
    expect(res.weakPoints).toEqual(['cup_start', 'rising_top', 'pron_open']);
    expect(res.warnings.some((w) => /> 3|больше 3/i.test(w))).toBe(true);
  });

  it('legacy-алиас и ARM-мышца разрешаются в точки ARM_WEAK_POINTS', () => {
    const legacy = buildArmCorrectiveBlock(baseInput({ weakPoints: ['cup'], weeks: 4 }));
    expect(legacy.weakPoints).toEqual(['cup_start', 'cup_hold']);
    expect(legacy.weeks.length).toBeGreaterThan(0);
    const byMuscle = buildArmCorrectiveBlock(baseInput({ weakPoints: ['wrist_flexors'], weeks: 4 }));
    expect(byMuscle.weakPoints.length).toBeGreaterThan(0);
    for (const wp of byMuscle.weakPoints) {
      expect(ARM_BIOMECH[wp].weakMuscles.some((m) => m === 'wrist_flexors')).toBe(true);
    }
  });

  it('неизвестная точка/мышца отфильтрована, валидные остаются', () => {
    const res = buildArmCorrectiveBlock(baseInput({ weakPoints: ['nope_point', 'cup_start', 'неизвестно'], weeks: 4 }));
    expect(res.weakPoints).toEqual(['cup_start']);
    expect(res.weeks.length).toBe(4);
    expect(res.warnings.some((w) => w.includes('nope_point'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('неизвестно'))).toBe(true);
  });

  it('битый вход: injuries не массив и prototype-ключи weakPoints → без throw', () => {
    const badInjuries = buildArmCorrectiveBlock(
      baseInput({ weakPoints: ['cup_start'], injuries: {} as any, weeks: 4 }),
    );
    expect(badInjuries.weeks.length).toBe(4);
    const strInjuries = buildArmCorrectiveBlock(
      baseInput({ weakPoints: ['cup_start'], injuries: 'oops' as any, weeks: 4 }),
    );
    expect(strInjuries.weeks.length).toBe(4);
    const proto = buildArmCorrectiveBlock(
      baseInput({ weakPoints: ['constructor', '__proto__', 'toString'] as any, weeks: 4 }),
    );
    expect(proto.weeks).toEqual([]);
    expect(proto.weakPoints).toEqual([]);
    const warnText = proto.warnings.join(' ');
    for (const token of ['constructor', '__proto__', 'toString']) expect(warnText).toContain(token);
  });

  it('пустой/полностью неизвестный вход → weeks: [] + честные rationale/warnings', () => {
    const empty = buildArmCorrectiveBlock(baseInput({ weakPoints: [], weeks: 6 }));
    expect(empty.weeks).toEqual([]);
    expect(empty.warnings.length).toBeGreaterThan(0);
    expect(empty.rationale.join(' ')).toMatch(/не построен|пуст/i);
    const unknown = buildArmCorrectiveBlock(baseInput({ weakPoints: ['zzz_unknown'], weeks: 6 }));
    expect(unknown.weeks).toEqual([]);
    expect(unknown.weakPoints).toEqual([]);
    expect(unknown.warnings.join(' ')).toContain('zzz_unknown');
  });

  it('equipment guard: band оставляет только band-упражнения; без доступных — weeks: []', () => {
    const res = buildArmCorrectiveBlock(baseInput({ weakPoints: ['side_mid'], equipment: ['band'], weeks: 4 }));
    expect(res.weeks.length).toBe(4);
    for (const wk of res.weeks) {
      for (const ex of wk.exercises) {
        expect(getArmExerciseById(ex.id)!.equipment).toBe('band');
      }
    }
    const none = buildArmCorrectiveBlock(baseInput({ weakPoints: ['cup_start'], equipment: ['band'], weeks: 4 }));
    expect(none.weeks).toEqual([]);
    expect(none.warnings.some((w) => /оборудован/i.test(w))).toBe(true);
  });

  it('injuries: exclude убирает точку; volumePct снижает сеты, repsCap режет повторы', () => {
    const excluded = buildArmCorrectiveBlock(
      baseInput({ weakPoints: ['side_mid'], injuries: [{ muscle: 'side_pressure', exclude: true }], weeks: 4 }),
    );
    expect(excluded.weeks).toEqual([]);
    expect(excluded.warnings.some((w) => /исключена травмой/i.test(w))).toBe(true);

    const plain = buildArmCorrectiveBlock(baseInput({ weakPoints: ['side_mid'], weeks: 4 }));
    const half = buildArmCorrectiveBlock(
      baseInput({ weakPoints: ['side_mid'], injuries: [{ muscle: 'side_pressure', volumePct: 50 }], weeks: 4 }),
    );
    expect(half.weeks.length).toBe(4);
    const plainSets = plain.weeks[0].exercises[0].sets;
    const halfSets = half.weeks[0].exercises[0].sets;
    expect(halfSets).toBeLessThan(plainSets);
    expect(half.warnings.some((w) => /травма/i.test(w))).toBe(true);

    const capped = buildArmCorrectiveBlock(
      baseInput({
        weakPoints: ['cup_start'],
        injuries: [{ muscle: 'wrist_flexors', repsCap: 4 }],
        weeks: 4,
      }),
    );
    for (const wk of capped.weeks) {
      for (const ex of wk.exercises) {
        expect(ex.repsRange[1]).toBeLessThanOrEqual(4);
      }
    }
  });

  it('нет Date.now/Math.random в исходнике движка', () => {
    const src = new SourceFileReader('src/engines/arm/arm-corrective-block.engine.ts').text;
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/Math\.random\s*\(/);
    expect(src).toMatch(/практика|эвристика/i);
  });
});
