import { describe, expect, it } from 'vitest';
import { calibrateArmMevFromFact, type ArmMevCalibrationRow } from '../arm-mev-calibration.engine';
import type { ArmSetFeedbackRow, ArmSetFeedbackStatus } from '../arm-set-feedback.engine';
import { getArmLandmarks } from '../arm-volume-landmarks.engine';
import { ARM_MUSCLES } from '../arm-types';
import { SourceFileReader } from './helpers/source-reader';

function row(muscle: string, status: ArmSetFeedbackStatus, week = 1): ArmSetFeedbackRow {
  return {
    week,
    exerciseName: `${muscle}-ex`,
    muscle,
    plannedSets: 3,
    doneSets: status === 'missed' ? 1 : 3,
    missedSets: status === 'missed' ? 2 : 0,
    targetRir: 2,
    status,
    suggestion: '',
  };
}

function find(rows: ArmMevCalibrationRow[], muscle: string): ArmMevCalibrationRow | undefined {
  return rows.find((r) => r.muscle === muscle);
}

describe('arm-mev-calibration: raised / kept / lowered', () => {
  it('raised: 2 ahead → +1 сет, mevBase/mevSuggested из лендмарков, summary и метка эвристики', () => {
    const res = calibrateArmMevFromFact([row('wrist_flexors', 'ahead', 1), row('wrist_flexors', 'ahead', 2)]);
    expect(res.perMuscle).toHaveLength(1);
    const r = res.perMuscle[0];
    expect(r).toMatchObject({
      muscle: 'wrist_flexors',
      rows: 2,
      ahead: 2,
      behind: 0,
      missed: 0,
      onTrack: 0,
      status: 'raised',
      deltaSets: 1,
      mevBase: 8,
      mevSuggested: 9,
    });
    expect(r.note).toContain('практика/эвристика');
    expect(res.summary).toContain('Калибровка MEV: wrist_flexors +1 сет (факт опережает план)');
    expect(res.rationale.join('\n')).toContain('практика/эвристика, не медицинская норма');
  });

  it('kept: on_track, ничья ahead/behind, малое число строк и доминирование при on_track', () => {
    const onTrack = calibrateArmMevFromFact([row('wrist_flexors', 'on_track'), row('wrist_flexors', 'on_track', 2)]);
    const rOn = onTrack.perMuscle[0];
    expect(rOn).toMatchObject({ status: 'kept', deltaSets: 0, onTrack: 2, ahead: 0, behind: 0, missed: 0 });
    expect(rOn.mevSuggested).toBe(rOn.mevBase);
    expect(onTrack.summary.join('\n')).toContain('Калибровка MEV: wrist_flexors без изменений');

    const tie = calibrateArmMevFromFact([row('biceps_long', 'ahead'), row('biceps_long', 'behind')]);
    expect(find(tie.perMuscle, 'biceps_long')).toMatchObject({ status: 'kept', deltaSets: 0, ahead: 1, behind: 1 });

    const tie2 = calibrateArmMevFromFact([
      row('biceps_long', 'ahead'),
      row('biceps_long', 'ahead', 2),
      row('biceps_long', 'behind'),
      row('biceps_long', 'missed', 2),
    ]);
    expect(find(tie2.perMuscle, 'biceps_long')).toMatchObject({
      status: 'kept',
      deltaSets: 0,
      ahead: 2,
      behind: 1,
      missed: 1,
    });

    const oneRow = calibrateArmMevFromFact([row('wrist_flexors', 'ahead')]);
    const rOne = oneRow.perMuscle[0];
    expect(rOne).toMatchObject({ rows: 1, status: 'kept', deltaSets: 0 });
    expect(rOne.note).toContain('недостаточно');
    expect(oneRow.summary.join('\n')).toContain('мало факт-строк');

    const dominated = calibrateArmMevFromFact([
      row('wrist_flexors', 'ahead'),
      row('wrist_flexors', 'ahead', 2),
      row('wrist_flexors', 'behind', 3),
      row('wrist_flexors', 'on_track', 4),
      row('wrist_flexors', 'on_track', 5),
    ]);
    expect(dominated.perMuscle[0]).toMatchObject({ status: 'kept', deltaSets: 0, ahead: 2, behind: 1, onTrack: 2 });
  });

  it('правило большинства: on_track учитывается в знаменателе (2 ahead + 3 on_track → kept)', () => {
    const majorityKept = calibrateArmMevFromFact([
      row('wrist_flexors', 'ahead', 1),
      row('wrist_flexors', 'ahead', 2),
      row('wrist_flexors', 'on_track', 3),
      row('wrist_flexors', 'on_track', 4),
      row('wrist_flexors', 'on_track', 5),
    ]);
    const rKept = majorityKept.perMuscle[0];
    expect(rKept).toMatchObject({ rows: 5, ahead: 2, behind: 0, missed: 0, onTrack: 3, status: 'kept', deltaSets: 0 });
    expect(rKept.mevSuggested).toBe(rKept.mevBase);
    expect(rKept.note).toContain('правило большинства не выполнено');
    expect(majorityKept.summary.join('\n')).toContain('без изменений (правило большинства не выполнено)');

    const raised = calibrateArmMevFromFact([
      row('wrist_flexors', 'ahead', 1),
      row('wrist_flexors', 'ahead', 2),
      row('wrist_flexors', 'ahead', 3),
      row('wrist_flexors', 'behind', 4),
      row('wrist_flexors', 'on_track', 5),
    ]);
    expect(raised.perMuscle[0]).toMatchObject({
      rows: 5,
      ahead: 3,
      behind: 1,
      onTrack: 1,
      status: 'raised',
      deltaSets: 1,
    });

    const lowered = calibrateArmMevFromFact([
      row('biceps_long', 'behind', 1),
      row('biceps_long', 'missed', 2),
      row('biceps_long', 'behind', 3),
      row('biceps_long', 'on_track', 4),
      row('biceps_long', 'on_track', 5),
    ]);
    expect(lowered.perMuscle[0]).toMatchObject({
      rows: 5,
      behind: 2,
      missed: 1,
      ahead: 0,
      onTrack: 2,
      status: 'lowered',
      deltaSets: -1,
    });

    const loweredKept = calibrateArmMevFromFact([
      row('biceps_long', 'behind', 1),
      row('biceps_long', 'missed', 2),
      row('biceps_long', 'on_track', 3),
      row('biceps_long', 'on_track', 4),
      row('biceps_long', 'on_track', 5),
    ]);
    expect(loweredKept.perMuscle[0]).toMatchObject({
      rows: 5,
      behind: 1,
      missed: 1,
      onTrack: 3,
      status: 'kept',
      deltaSets: 0,
    });
  });

  it('lowered: большинство behind/missed → -1 сет, пол ≥0; все мышцы ниже MEV', () => {
    const res = calibrateArmMevFromFact([row('biceps_long', 'behind', 1), row('biceps_long', 'missed', 2)]);
    const r = find(res.perMuscle, 'biceps_long')!;
    expect(r).toMatchObject({
      rows: 2,
      behind: 1,
      missed: 1,
      status: 'lowered',
      deltaSets: -1,
      mevBase: 6,
      mevSuggested: 5,
    });
    expect(r.note).toContain('факт отстаёт/пропуски');
    expect(res.summary.join('\n')).toContain('Калибровка MEV: biceps_long -1 сет');
    expect(r.mevSuggested!).toBeGreaterThanOrEqual(0);

    const all = calibrateArmMevFromFact(ARM_MUSCLES.flatMap((m) => [row(m, 'behind'), row(m, 'missed', 2)]));
    expect(all.perMuscle).toHaveLength(ARM_MUSCLES.length);
    for (const item of all.perMuscle) {
      const lm = getArmLandmarks('intermediate', item.muscle);
      expect(item.status).toBe('lowered');
      expect(item.deltaSets).toBe(-1);
      expect(item.mevBase).toBe(lm.mev);
      expect(item.mevSuggested).toBe(Math.max(0, lm.mev - 1));
      expect(item.mevSuggested!).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('arm-mev-calibration: minRows, MRV-кап, уровень и канонизация', () => {
  it('minRows: порог по умолчанию 2; minRows 3 требует 3 факт-строк; мусорный minRows → 2', () => {
    const twoAhead = [row('wrist_flexors', 'ahead'), row('wrist_flexors', 'ahead', 2)];
    expect(calibrateArmMevFromFact(twoAhead).perMuscle[0].status).toBe('raised');
    expect(calibrateArmMevFromFact(twoAhead, { minRows: 3 }).perMuscle[0]).toMatchObject({
      status: 'kept',
      deltaSets: 0,
      rows: 2,
    });
    expect(calibrateArmMevFromFact(twoAhead, { minRows: 3 }).perMuscle[0].note).toContain('3');

    const threeAhead = [...twoAhead, row('wrist_flexors', 'ahead', 3)];
    expect(calibrateArmMevFromFact(threeAhead, { minRows: 3 }).perMuscle[0]).toMatchObject({
      status: 'raised',
      deltaSets: 1,
    });

    expect(calibrateArmMevFromFact(twoAhead, { minRows: 0 }).perMuscle[0].status).toBe('raised');
    expect(calibrateArmMevFromFact(twoAhead, { minRows: Number.NaN }).perMuscle[0].status).toBe('raised');
    expect(calibrateArmMevFromFact(twoAhead, null).perMuscle[0].status).toBe('raised');
  });

  it('MRV-кап (защитный кламп): при текущих лендмарксах mrv ≥ mev+4, raised даёт ровно mev+1 в коридоре [0; MRV]', () => {
    // getArmLandmarks не инжектируется: при текущей базе шаг ±1 не достигает ни MRV,
    // ни нуля, поэтому кламп [0; MRV] — защитный; проверяем границы базы и результат.
    for (const lvl of ['beginner', 'intermediate', 'advanced', 'enhanced']) {
      for (const m of ARM_MUSCLES) {
        const lm = getArmLandmarks(lvl, m);
        expect(lm.mrv - lm.mev, `${lvl}/${m}: запас до MRV`).toBeGreaterThanOrEqual(4);
        expect(lm.mev, `${lvl}/${m}: MEV ≥ 2`).toBeGreaterThanOrEqual(2);
      }
    }
    const input = ARM_MUSCLES.flatMap((m) => [row(m, 'ahead'), row(m, 'ahead', 2)]);
    const res = calibrateArmMevFromFact(input);
    expect(res.perMuscle).toHaveLength(ARM_MUSCLES.length);
    expect(res.summary).toHaveLength(ARM_MUSCLES.length);
    for (const r of res.perMuscle) {
      const lm = getArmLandmarks('intermediate', r.muscle);
      expect(r.status).toBe('raised');
      expect(r.mevBase).toBe(lm.mev);
      expect(r.mevSuggested).toBe(lm.mev + 1);
      expect(r.mevSuggested!).toBeGreaterThanOrEqual(0);
      expect(r.mevSuggested!).toBeGreaterThanOrEqual(lm.mev - 1);
      expect(r.mevSuggested!).toBeLessThanOrEqual(lm.mrv);
      expect(r.note).not.toContain('ограничено MRV');
      expect(r.note).not.toContain('пол 0');
    }
  });

  it('уровень лендмарков: beginner/advanced меняют базу; неизвестный уровень → intermediate', () => {
    const twoAhead = [row('wrist_flexors', 'ahead'), row('wrist_flexors', 'ahead', 2)];
    const beginner = calibrateArmMevFromFact(twoAhead, { level: 'beginner' });
    expect(beginner.perMuscle[0]).toMatchObject({ mevBase: 6, mevSuggested: 7 });
    const advanced = calibrateArmMevFromFact(twoAhead, { level: 'advanced' });
    expect(advanced.perMuscle[0]).toMatchObject({ mevBase: 10, mevSuggested: 11 });
    const fallback = calibrateArmMevFromFact(twoAhead, { level: 'bogus-level' });
    expect(fallback.perMuscle[0]).toMatchObject({ mevBase: 8, mevSuggested: 9 });
  });

  it('канонизация алиасов: biceps_short + biceps_long складываются в biceps_long', () => {
    const res = calibrateArmMevFromFact([row('biceps_short', 'ahead', 1), row('Biceps Long', 'ahead', 2)]);
    expect(res.perMuscle).toHaveLength(1);
    expect(res.perMuscle[0]).toMatchObject({
      muscle: 'biceps_long',
      rows: 2,
      ahead: 2,
      status: 'raised',
      deltaSets: 1,
      mevBase: 6,
      mevSuggested: 7,
    });
  });
});

describe('arm-mev-calibration: пустой/битый вход, детерминизм, чистота', () => {
  it('пустой/битый вход → честный пустой результат с меткой эвристики, без throw', () => {
    const empty = calibrateArmMevFromFact(null);
    expect(empty.perMuscle).toEqual([]);
    expect(empty.summary).toEqual(['Нет данных факта для калибровки MEV']);
    expect(empty.rationale.join('\n')).toContain('практика/эвристика, не медицинская норма');

    expect(calibrateArmMevFromFact(undefined)).toEqual(empty);
    expect(calibrateArmMevFromFact([])).toEqual(empty);
    expect(calibrateArmMevFromFact('oops' as any)).toEqual(empty);
    expect(calibrateArmMevFromFact({} as any)).toEqual(empty);
    expect(calibrateArmMevFromFact([null, undefined, 42, 'x'] as any)).toEqual(empty);
    expect(calibrateArmMevFromFact(123 as any)).toEqual(empty);
  });

  it('неизвестные мышцы, битые статусы и только no_data пропускаются; валидные мышцы остаются', () => {
    const bad = [
      row('chest', 'ahead'), // не арм-мышца
      { ...row('wrist_flexors', 'ahead'), status: 'weird' },
      { ...row('wrist_flexors', 'ahead'), muscle: '' },
      { status: 'ahead' } as any,
      row('wrist_flexors', 'no_data'),
      row('biceps_long', 'no_data'),
    ] as any[];
    expect(calibrateArmMevFromFact(bad)).toEqual(calibrateArmMevFromFact(null));

    const mixed = calibrateArmMevFromFact([
      row('chest', 'ahead'),
      row('wrist_flexors', 'ahead'),
      row('wrist_flexors', 'ahead', 2),
      null as any,
    ]);
    expect(mixed.perMuscle.map((r) => r.muscle)).toEqual(['wrist_flexors']);
    expect(mixed.perMuscle[0].status).toBe('raised');
  });

  it('детерминизм: повторный вызов и обратный порядок строк дают одинаковый результат', () => {
    const input = [
      row('wrist_flexors', 'ahead', 1),
      row('biceps_short', 'ahead', 1),
      row('biceps_long', 'missed', 2),
      row('grip_support', 'on_track', 1),
      row('side_pressure', 'ahead', 1),
      row('side_pressure', 'ahead', 2),
      row('side_pressure', 'on_track', 3),
    ];
    const a = calibrateArmMevFromFact(input);
    const b = calibrateArmMevFromFact(input);
    const c = calibrateArmMevFromFact([...input].reverse());
    expect(a).toEqual(b);
    expect(a).toEqual(c);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Порядок perMuscle — канон ARM_MUSCLES: wrist_flexors (0) → biceps_long (8) → ...
    expect(a.perMuscle.map((r) => r.muscle)).toEqual(['wrist_flexors', 'biceps_long', 'side_pressure', 'grip_support']);
  });

  it('чистота: нет Date.now/Math.random; экспорт добавлен в баррель', () => {
    const src = new SourceFileReader('src/engines/arm/arm-mev-calibration.engine.ts').text;
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bDate\.now\b|Math\.random\s*\(/);
    const barrel = new SourceFileReader('src/engines/arm/index.ts').text;
    expect(barrel).toContain("export * from './arm-mev-calibration.engine';");
  });
});
