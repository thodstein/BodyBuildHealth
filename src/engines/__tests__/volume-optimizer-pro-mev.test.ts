/**
 * volume-optimizer-pro-mev.test.ts — опциональный резолвер ориентиров (landmarksFor)
 * в движках хаба объёма: ББ-режим может передать manualLandmarksFor (персональная
 * MEV-калибровка), дефолт без аргумента — байт-в-байт популяционная таблица.
 */
import { describe, expect, it } from 'vitest';
import {
  analyzeFullVolume,
  analyzeMuscleVolumePro,
  computeRecoveryCapacity,
  findCoverageGaps,
  planVolumeProgression,
  scoreSplitQuality,
  type ProExerciseRow,
} from '../volume-optimizer-pro.engine';
import { sraForMuscle } from '../volume-sra.engine';
import { canonicalGroupRow, canonicalMrvForGroup, volumeRowsToV2Input } from '../volume-canonical.engine';
import { manualLandmarksFor } from '../manual-constructor/manual-landmarks';
import type { MEVCalibration } from '../bb/bb-mev-calibration.engine';

const CAL: MEVCalibration = {
  id: 'mev-engine',
  level: 'intermediate',
  startedAt: '2026-01-01T00:00:00.000Z',
  startSetsByMuscle: { chest: 6, back: 8 },
  weeks: [],
  resolvedAt: '2026-01-08T00:00:00.000Z',
  userMevByMuscle: { chest: 4 },
  userMrvByMuscle: { chest: 16 },
};

const landmarksFor = (level: string, muscle: string) => manualLandmarksFor(level, muscle, CAL);

const row = (exerciseId: string, sets: number, day = 1, extra: Partial<ProExerciseRow> = {}): ProExerciseRow => ({
  id: `${exerciseId}-${day}-${sets}`,
  exerciseId,
  week: 1,
  day,
  weight: 80,
  reps: 8,
  sets,
  rpe: 8,
  ...extra,
});

describe('volume-optimizer-pro: landmarksFor', () => {
  it('analyzeMuscleVolumePro: персональные MEV/MAV/MRV меняют статус; дефолт — популяционный', () => {
    const rows = [row('bench_bar', 12)];
    const pop = analyzeMuscleVolumePro(rows, 'intermediate', 'chest')!;
    expect([pop.mev, pop.mav, pop.mrv]).toEqual([8, 14, 20]);
    expect(pop.status).toBe('optimal');

    const cal = analyzeMuscleVolumePro(rows, 'intermediate', 'chest', landmarksFor)!;
    expect([cal.mev, cal.mav, cal.mrv]).toEqual([4, 7, 16]);
    expect(cal.status).toBe('approaching_mrv');

    // Некалиброванная мышца остаётся популяционной.
    const back = analyzeMuscleVolumePro([row('row_bar', 12)], 'intermediate', 'back', landmarksFor)!;
    expect([back.mev, back.mav, back.mrv]).toEqual([10, 16, 24]);
  });

  it('sraForMuscle: персональный MRV сокращает окно восстановления', () => {
    expect(sraForMuscle('chest', 'intermediate', 16, 0).recoveryHours).toBe(37);
    expect(sraForMuscle('chest', 'intermediate', 16, 0, landmarksFor).recoveryHours).toBe(41);
  });

  it('scoreSplitQuality: 17 сетов груди в популяции — норма, с калибровкой — превышение MRV', () => {
    const rows = [
      row('bench_bar', 9, 1),
      row('bench_bar', 8, 3, { id: 'b2' }),
      row('row_bar', 16, 2),
      row('squat', 16, 4),
      row('lateral_raise', 10, 5),
      row('barbell_curl', 10, 6),
    ];
    const pop = scoreSplitQuality(rows, 'intermediate');
    expect(pop.issues.some((i) => i.includes('превышен MRV'))).toBe(false);

    const cal = scoreSplitQuality(rows, 'intermediate', [], landmarksFor);
    expect(cal.issues.some((i) => i.includes('превышен MRV') && i.includes('17/16'))).toBe(true);
    expect(cal.volumeDistribution).toBeLessThan(pop.volumeDistribution);
  });

  it('findCoverageGaps: 6 сетов груди — недобор в популяции, но выше персонального MEV 4', () => {
    const rows = [row('bench_bar', 6)];
    expect(findCoverageGaps(rows, 'intermediate').some((g) => g.muscle === 'chest')).toBe(true);
    expect(findCoverageGaps(rows, 'intermediate', landmarksFor).some((g) => g.muscle === 'chest')).toBe(false);
  });

  it('planVolumeProgression: пик и делод считаются от персональных ориентиров', () => {
    const rows = [row('bench_bar', 4)];
    const pop = planVolumeProgression(rows, 'intermediate', 4);
    expect(pop.weeks[2].setsByMuscle['Грудь']).toBe(20);
    expect(pop.weeks[3].setsByMuscle['Грудь']).toBe(10);

    const cal = planVolumeProgression(rows, 'intermediate', 4, landmarksFor);
    expect(cal.weeks[2].setsByMuscle['Грудь']).toBe(16);
    expect(cal.weeks[3].setsByMuscle['Грудь']).toBe(8);
  });

  it('computeRecoveryCapacity: персональный MRV меняет максимум и локальную усталость', () => {
    const rows = [row('bench_bar', 6, 1), row('bench_bar', 6, 3, { id: 'c2' })];
    const pop = computeRecoveryCapacity(rows, 'intermediate');
    expect(pop.estimatedMaxRecoverable).toBe(162);
    expect(pop.localFatigueByMuscle.chest).toBe(60);

    const cal = computeRecoveryCapacity(rows, 'intermediate', landmarksFor);
    expect(cal.estimatedMaxRecoverable).toBe(160);
    expect(cal.localFatigueByMuscle.chest).toBe(75);
  });

  it('analyzeFullVolume пробрасывает landmarksFor в perMuscle/recovery/quality/gaps', () => {
    const rows = [row('bench_bar', 6, 1), row('bench_bar', 6, 3, { id: 'c2' })];
    const pop = analyzeFullVolume(rows, 'intermediate');
    const cal = analyzeFullVolume(rows, 'intermediate', [], landmarksFor);

    const popChest = pop.perMuscle.find((m) => m.muscle === 'chest')!;
    const calChest = cal.perMuscle.find((m) => m.muscle === 'chest')!;
    expect([popChest.mev, popChest.mav, popChest.mrv]).toEqual([8, 14, 20]);
    expect([calChest.mev, calChest.mav, calChest.mrv]).toEqual([4, 7, 16]);
    expect(calChest.status).toBe('approaching_mrv');
    expect(cal.recovery.localFatigueByMuscle.chest).toBe(75);
    expect(cal.recovery.estimatedMaxRecoverable).toBe(160);
    // coverageGaps для груди: 12 сетов выше обоих MEV → пробела нет в обоих режимах.
    expect(pop.coverageGaps.some((g) => g.muscle === 'chest')).toBe(false);
    expect(cal.coverageGaps.some((g) => g.muscle === 'chest')).toBe(false);
  });
});

describe('volume-canonical: landmarksFor', () => {
  it('canonicalMrvForGroup / canonicalGroupRow используют резолвер, дефолт — популяционный', () => {
    expect(canonicalMrvForGroup('intermediate', 'chest')).toBe(20);
    expect(canonicalMrvForGroup('intermediate', 'chest', landmarksFor)).toBe(16);

    const pop = canonicalGroupRow('intermediate', 'chest', 12, 12)!;
    expect([pop.mev, pop.mav, pop.mrv, pop.status]).toEqual([8, 14, 20, 'optimal']);

    const cal = canonicalGroupRow('intermediate', 'chest', 12, 12, landmarksFor)!;
    expect([cal.mev, cal.mav, cal.mrv, cal.status]).toEqual([4, 7, 16, 'approaching_mrv']);
  });

  it('volumeRowsToV2Input: ориентиры из резолвера попадают в V2-вход', () => {
    const rows = [{ exerciseId: 'bench_bar', day: 1, sets: 12, rpe: 8 }];
    const pop = volumeRowsToV2Input(rows, 'intermediate');
    expect([pop.mev.chest, pop.mav.chest, pop.mrv.chest]).toEqual([8, 14, 20]);

    const cal = volumeRowsToV2Input(rows, 'intermediate', landmarksFor);
    expect([cal.mev.chest, cal.mav.chest, cal.mrv.chest]).toEqual([4, 7, 16]);
  });
});
