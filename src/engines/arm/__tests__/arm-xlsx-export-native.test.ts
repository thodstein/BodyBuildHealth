/**
 * arm-xlsx-export-native.test.ts — APK-паритет выдачи XLSX: движок уходит в
 * общий слой core/apk-share (saveBlobApk → saveTextFileApk), а не в <a download>,
 * который в Capacitor WebView молча теряет файл. Здесь слой замокан:
 * проверяем, что downloadArmXlsx выбирает .xlsx, фолбэк .xls и честный false.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const saveBlobApk = vi.fn();
const saveTextFileApk = vi.fn();

vi.mock('../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../core/apk-share')>();
  return {
    ...actual,
    saveBlobApk: (...args: any[]) => saveBlobApk(...args),
    saveTextFileApk: (...args: any[]) => saveTextFileApk(...args),
  };
});

import * as XLSXNS from 'xlsx';
import { downloadArmXlsx } from '../arm-xlsx-export';
import type { ArmExercise, ArmPlan, ArmSession, ArmWeek } from '../arm-types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

function makeExercise(over: Partial<ArmExercise> = {}): ArmExercise {
  return {
    name: 'Сгибание кисти со штангой',
    muscle: 'wrist_flexors',
    sets: 3,
    repsRange: [8, 12],
    rir: 2,
    workSets: [{ reps: 10, rir: 2, weight: 30 }],
    ...over,
  } as ArmExercise;
}
function makeSession(day: number, tag: string, exercises: ArmExercise[]): ArmSession {
  return { day, sessionTag: tag, exercises } as ArmSession;
}
function makeWeek(week: number, phase: ArmWeek['phase'], sessions: ArmSession[]): ArmWeek {
  return { week, phase, sessions } as ArmWeek;
}
function makePlan(weeks?: ArmWeek[]): ArmPlan {
  return {
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
    level: 'intermediate',
    pattern: { id: 'arm_4_upper_lower', name: 'ARM 4 дня' },
    weeks: weeks || [
      makeWeek(1, 'accumulation', [makeSession(1, 'Upper', [makeExercise()])]),
      makeWeek(2, 'intensification', [
        makeSession(2, 'Grip', [makeExercise({ exerciseId: 'rolling_thunder' as any })]),
      ]),
    ],
  } as unknown as ArmPlan;
}

beforeEach(() => {
  saveBlobApk.mockReset();
  saveTextFileApk.mockReset();
});

describe('downloadArmXlsx через core/apk-share (APK-путь)', () => {
  it('бинарный .xlsx сохраняется через saveBlobApk (файл Documents+Share на APK)', async () => {
    saveBlobApk.mockResolvedValue('saved');
    const res = await downloadArmXlsx(makePlan());
    expect(res).toBe('xlsx');
    expect(saveBlobApk).toHaveBeenCalledTimes(1);
    const [name, blob] = saveBlobApk.mock.calls[0];
    expect(name).toBe('arm_plan_arm_4_upper_lower_2w.xlsx');
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(saveTextFileApk).not.toHaveBeenCalled();
  });

  it('saveBlobApk вернул failed → HTML-XLS через saveTextFileApk', async () => {
    saveBlobApk.mockResolvedValue('failed');
    saveTextFileApk.mockResolvedValue('saved');
    const res = await downloadArmXlsx(makePlan());
    expect(res).toBe('xls');
    expect(saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, text, mime] = saveTextFileApk.mock.calls[0];
    expect(name).toBe('arm_plan_arm_4_upper_lower_2w.xls');
    expect(String(text)).toContain('<table');
    expect(String(mime)).toContain('application/vnd.ms-excel');
  });

  it('сбой сборки XLSX + saveTextFileApk failed → false (UI не врёт)', async () => {
    const spy = vi.spyOn(XLSX.utils, 'book_new').mockImplementation(() => {
      throw new Error('xlsx boom');
    });
    try {
      saveBlobApk.mockResolvedValue('saved');
      saveTextFileApk.mockResolvedValue('failed');
      const res = await downloadArmXlsx(makePlan());
      expect(res).toBe(false);
      expect(saveBlobApk).not.toHaveBeenCalled();
      expect(saveTextFileApk).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
