/**
 * arm-xlsx-lazy-fallback.test.ts — если ленивый `await import('xlsx')` падает,
 * downloadArmXlsx обязан уйти в HTML-XLS через saveTextFileApk и вернуть 'xls',
 * а заблокированный план — бросить ArmPlanExportBlockedError ДО попытки импорта.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';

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

function makePlan(): any {
  let p: any = buildArmPlan({
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 2,
  });
  p = finalizeArmPlan(p, { level: 'intermediate' });
  return p;
}

let xlsxFactoryCalls = 0;

async function loadWithBrokenXlsx(): Promise<typeof import('../arm-xlsx-export')> {
  vi.resetModules();
  vi.doMock('xlsx', () => {
    xlsxFactoryCalls++;
    throw new Error('boom xlsx');
  });
  return await import('../arm-xlsx-export');
}

beforeEach(() => {
  xlsxFactoryCalls = 0;
  saveBlobApk.mockReset();
  saveTextFileApk.mockReset();
});

afterEach(() => {
  vi.doUnmock('xlsx');
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('downloadArmXlsx: сбой ленивого import("xlsx") → HTML-XLS фолбэк', () => {
  it('фолбэк на HTML-XLS: saveBlobApk не вызван, saveTextFileApk получает .xls и <table>, возврат "xls"', async () => {
    saveBlobApk.mockResolvedValue('saved');
    saveTextFileApk.mockResolvedValue('saved');
    const { downloadArmXlsx } = await loadWithBrokenXlsx();
    const plan = makePlan();

    const res = await downloadArmXlsx(plan);

    expect(xlsxFactoryCalls).toBe(1);
    expect(res).toBe('xls');
    expect(saveBlobApk).not.toHaveBeenCalled();
    expect(saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, text, mime] = saveTextFileApk.mock.calls[0];
    expect(name).toBe('arm_plan_arm_4_upper_lower_2w.xls');
    expect(String(text)).toContain('<table');
    expect(String(mime)).toContain('application/vnd.ms-excel');
  });

  it('заблокированный план бросает ArmPlanExportBlockedError до попытки импорта xlsx', async () => {
    saveBlobApk.mockResolvedValue('saved');
    saveTextFileApk.mockResolvedValue('saved');
    const { downloadArmXlsx } = await loadWithBrokenXlsx();
    const blocked: any = {
      ...makePlan(),
      validation: {
        valid: false,
        errors: [],
        warnings: [],
        status: 'blocked',
        blocked: ['Острая боль — тренировка запрещена'],
      },
    };

    let err: any;
    try {
      await downloadArmXlsx(blocked);
    } catch (e) {
      err = e;
    }

    expect(err).toBeTruthy();
    expect(err?.name).toBe('ArmPlanExportBlockedError');
    expect(String(err?.message)).toContain('Экспорт арм-плана заблокирован');
    expect(xlsxFactoryCalls).toBe(0);
    expect(saveBlobApk).not.toHaveBeenCalled();
    expect(saveTextFileApk).not.toHaveBeenCalled();
  });
});
