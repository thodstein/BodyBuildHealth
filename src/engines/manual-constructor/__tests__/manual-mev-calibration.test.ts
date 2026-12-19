/**
 * manual-mev-calibration.test.ts — MEV-калибровка в ручных движках качества/экспорта/специализации.
 *
 * Ручной ББ/hybrid-контур читает завершённую калибровку (`he_bb_mev_calibration`)
 * через manualLandmarksFor; PL/ARM/COMBAT остаются на популяционных ориентирах.
 * Персональный MEV не поднимается MEV-полом уровня.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { computePlanQualityFor } from '../manual-quality.engine';
import { applySpecializationToProgram } from '../manual-periodization-pro.engine';
import { buildProgramPrintHtmlFile, buildProgramXlsx } from '../manual-export-pro.engine';
import {
  loadManualMevCalibration,
  manualLandmarksFor,
  readManualMevCalibrationStrict,
  usesManualMevCalibration,
} from '../manual-landmarks';
import {
  buildMEVCalibration,
  calibrateFromCompletedMesocycles,
  clearMEVCalibration,
  inferPersonalVolumeFromDiary,
  isMEVCalibrationComplete,
  loadMEVCalibration,
  personalLandmarksFor,
  saveMEVCalibration,
  type MEVCalibration,
} from '../../bb/bb-mev-calibration.engine';
import { getVolumeLandmarks } from '../../volume-landmarks.engine';
import { createBlank } from '../../user-program/program-store';
import type { ProgramMeta, UserBlock, UserProgram, UserSession, UserWeek } from '../../user-program/user-program.types';

const CAL_KEY = 'he_bb_mev_calibration';

beforeEach(() => {
  clearMEVCalibration();
});

afterEach(() => {
  clearMEVCalibration();
  expect(localStorage.getItem(CAL_KEY)).toBeNull();
});

function makeBlock(id: string, muscle: string, setsCount: number): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: `Test ${muscle}`,
    muscle,
    role: 'primary',
    sets: Array.from({ length: setsCount }, () => ({ reps: 10, rir: 2, weight: 50, restSec: 120 })),
  };
}

function makeChestWeeks(count: number, setsCount: number): UserWeek[] {
  return Array.from({ length: count }, (_, i) => {
    const session: UserSession = {
      id: `s-${i + 1}`,
      name: 'День 1',
      focus: 'chest',
      blocks: [makeBlock(`b-${i + 1}`, 'chest', setsCount)],
    };
    return { week: i + 1, phase: 'accumulation', deload: false, sessions: [session] };
  });
}

function baseMeta(direction: ProgramMeta['direction'], overrides: Partial<ProgramMeta> = {}): ProgramMeta {
  return {
    id: `prog-${direction}`,
    title: `Test ${direction}`,
    author: '',
    goal: direction === 'pl' ? 'pl_strength' : 'hypertrophy',
    level: 'intermediate',
    daysPerWeek: 1,
    weeks: 4,
    direction,
    createdAt: '',
    updatedAt: '',
    source: 'custom',
    ...overrides,
  };
}

function makeBBProgram(weeks: UserWeek[], meta: Partial<ProgramMeta> = {}): UserProgram {
  return {
    meta: baseMeta('bb', { weeks: weeks.length, ...meta }),
    bb: { direction: 'bb', weeks } as any,
  };
}

function makeArmProgram(weeks: UserWeek[]): UserProgram {
  return {
    meta: baseMeta('arm', { weeks: weeks.length }),
    arm: { direction: 'arm', weeks } as any,
  };
}

function makeHybridProgram(weeks: UserWeek[]): UserProgram {
  const program = createBlank('hybrid');
  program.meta.level = 'intermediate';
  program.meta.weeks = weeks.length;
  program.hybrid = {
    ...program.hybrid!,
    plRef: { sourceCycleId: '', sessionIndices: [] },
    bbWeeks: weeks,
    weeksOverride: weeks.length,
  };
  return program;
}

function makeCombatProgram(weeks: UserWeek[]): UserProgram {
  return {
    meta: baseMeta('combat', { weeks: weeks.length }),
    combat: { direction: 'combat', weeks } as any,
  };
}

function makePlCustomProgram(): UserProgram {
  const customWeeks = Array.from({ length: 4 }, (_, i) => ({
    week: i + 1,
    phase: 'accumulation' as const,
    deload: false,
    days: [
      {
        name: 'Жим',
        exercises: [
          {
            name: 'Жим лёжа',
            lift: 'bench' as const,
            muscle: 'chest',
            sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
          },
        ],
      },
    ],
  }));
  return {
    meta: baseMeta('pl', { weeks: 4, daysPerWeek: 3 }),
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks,
    } as any,
  };
}

function makeLmsProgram(cycleId: string): UserProgram {
  return {
    meta: baseMeta('pl', { id: `pl-lms-${cycleId}`, title: 'PL LMS', weeks: 12, daysPerWeek: 3 }),
    pl: {
      direction: 'pl',
      sourceCycleId: cycleId,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: { squat: 150, bench: 100, dead: 180 },
    } as any,
  };
}

/**
 * Завершённая калибровка: chest MEV 4 (таблица intermediate — 8), MRV 16.
 * Personal chest: ratio 0.5 → mev 4, mav round(14×0.5)=7, mrv 16.
 */
function makeCalibration(overrides: Partial<MEVCalibration> = {}): MEVCalibration {
  return {
    id: 'mev-test',
    level: 'intermediate',
    startedAt: '2026-01-01T00:00:00.000Z',
    startSetsByMuscle: { chest: 6 },
    weeks: [],
    resolvedAt: '2026-02-01T00:00:00.000Z',
    userMevByMuscle: { chest: 4 },
    userMrvByMuscle: { chest: 16 },
    ...overrides,
  };
}

describe('manualLandmarksFor — без калибровки', () => {
  it('даёт популяционные landmarks (deep equal getVolumeLandmarks) на всех уровнях', () => {
    const muscles = [
      'chest',
      'back',
      'quads',
      'hamstrings',
      'shoulders',
      'delt_front',
      'biceps',
      'triceps',
      'glutes',
      'calves',
      'abs',
      'traps',
      'forearms',
      'legs',
      'arms',
    ];
    for (const level of ['beginner', 'intermediate', 'advanced', 'enhanced']) {
      for (const m of muscles) {
        expect(manualLandmarksFor(level, m)).toEqual(getVolumeLandmarks(level, m));
      }
    }
    expect(loadManualMevCalibration()).toBeNull();
  });

  it('computePlanQualityFor для ББ-программы сохраняет прежние score/status', () => {
    const program = makeBBProgram(makeChestWeeks(4, 5));
    const result = computePlanQualityFor(program, 'intermediate');
    const chest = result.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(chest.mev).toBe(8);
    expect(chest.mav).toBe(14);
    expect(chest.mrv).toBe(20);
    expect(chest.status).toBe('low');
    expect(result.score).toBe(97);
  });
});

describe('manualLandmarksFor + computePlanQualityFor — завершённая калибровка ББ', () => {
  it('возвращает персональные значения и меняет статус/score ББ-программы', () => {
    const program = makeBBProgram(makeChestWeeks(4, 5));
    const baseline = computePlanQualityFor(program, 'intermediate');
    const baseChest = baseline.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(baseChest.mev).toBe(8);
    expect(baseChest.status).toBe('low');

    const cal = makeCalibration();
    saveMEVCalibration(cal);
    expect(usesManualMevCalibration(program)).toBe(true);

    expect(manualLandmarksFor('intermediate', 'chest')).toEqual({ mev: 4, mav: 7, mrv: 16 });
    expect(personalLandmarksFor('intermediate', 'chest', 7, cal)).toEqual({ mev: 4, mav: 7, mrv: 16 });
    // Мышца вне калибровки остаётся на популяционной таблице.
    expect(manualLandmarksFor('intermediate', 'back')).toEqual(getVolumeLandmarks('intermediate', 'back'));

    const calibrated = computePlanQualityFor(program, 'intermediate');
    const chest = calibrated.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(chest.mev).toBe(4);
    expect(chest.mav).toBe(7);
    expect(chest.mrv).toBe(16);
    expect(chest.status).toBe('ok');
    expect(calibrated.score).toBe(100);
    expect(calibrated.score).not.toBe(baseline.score);
    expect(chest.status).not.toBe(baseChest.status);
  });

  it('MEV-floor не поднимает персональный MEV ниже пола (advanced)', () => {
    saveMEVCalibration(makeCalibration());
    const program = makeBBProgram(makeChestWeeks(4, 5), { level: 'advanced' });
    const result = computePlanQualityFor(program, 'advanced');
    const chest = result.perMuscle.find((p) => p.muscle === 'chest')!;
    // Пол advanced = 8, но персональный MEV = 4 — статус считается по персональному MEV.
    expect(chest.mev).toBe(4);
    expect(chest.mav).toBe(6);
    expect(chest.mrv).toBe(16);
    expect(chest.status).toBe('ok');
    expect(result.score).toBe(100);
    // Fallback-мышца (не в калибровке) — популяционные landmarks.
    expect(manualLandmarksFor('advanced', 'quads')).toEqual(getVolumeLandmarks('advanced', 'quads'));
  });
});

describe('гейт направления MEV-калибровки', () => {
  it('PL (custom/LMS) и ARM не меняют результат при сохранённой калибровке', () => {
    const plCustom = makePlCustomProgram();
    const lmsPl = makeLmsProgram('cycle-01');
    const arm = makeArmProgram(makeChestWeeks(4, 5));

    const plCustomBase = computePlanQualityFor(plCustom, 'intermediate');
    const lmsBase = computePlanQualityFor(lmsPl, 'intermediate');
    const armBase = computePlanQualityFor(arm, 'intermediate');

    expect(usesManualMevCalibration(plCustom)).toBe(false);
    expect(usesManualMevCalibration(lmsPl)).toBe(false);
    expect(usesManualMevCalibration(arm)).toBe(false);
    expect(usesManualMevCalibration(makeBBProgram([]))).toBe(true);
    expect(usesManualMevCalibration({ meta: { direction: 'hybrid' } })).toBe(true);

    saveMEVCalibration(makeCalibration());

    expect(computePlanQualityFor(plCustom, 'intermediate')).toEqual(plCustomBase);
    expect(computePlanQualityFor(lmsPl, 'intermediate')).toEqual(lmsBase);
    expect(computePlanQualityFor(arm, 'intermediate')).toEqual(armBase);
    // PL custom реально реагировал бы на MEV=4 (порог 50% MEV), поэтому deep-equal — проверка гейта.
    const plChest = plCustomBase.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(plChest.mev).toBe(8);
    expect(plChest.status).toBe('low');
  });

  it('applySpecializationToProgram: ББ-донор режется до персонального MEV, цель добирается до персонального MAV', () => {
    const weeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's1',
            name: 'День 1',
            focus: 'chest/shoulders',
            blocks: [
              makeBlock('chest-1', 'chest', 5),
              makeBlock('chest-2', 'chest', 5),
              makeBlock('sh-1', 'shoulders', 1),
              makeBlock('sh-2', 'shoulders', 1),
              makeBlock('sh-3', 'shoulders', 1),
            ],
          },
        ],
      },
    ];
    const program = makeBBProgram(weeks);
    const spec = { targets: ['shoulders'], donorMuscles: ['chest'] };

    const baseline = applySpecializationToProgram(program, spec, 1, 1, 'intermediate');
    const baseBlocks = baseline.bb!.weeks[0].sessions[0].blocks;
    const baseChest = baseBlocks.filter((b) => b.muscle === 'chest').reduce((n, b) => n + b.sets.length, 0);
    const baseShoulders = baseBlocks.filter((b) => b.muscle === 'shoulders').reduce((n, b) => n + b.sets.length, 0);
    expect(baseChest).toBe(8); // популяционный MEV intermediate
    expect(baseShoulders).toBe(10); // популяционный MAV intermediate

    saveMEVCalibration(
      makeCalibration({
        userMevByMuscle: { chest: 4, shoulders: 4 },
        userMavByMuscle: { shoulders: 6 },
        userMrvByMuscle: { chest: 16 },
      }),
    );

    const calibrated = applySpecializationToProgram(program, spec, 1, 1, 'intermediate');
    const blocks = calibrated.bb!.weeks[0].sessions[0].blocks;
    const chest = blocks.filter((b) => b.muscle === 'chest').reduce((n, b) => n + b.sets.length, 0);
    const shoulders = blocks.filter((b) => b.muscle === 'shoulders').reduce((n, b) => n + b.sets.length, 0);
    expect(chest).toBe(4); // персональный MEV (ниже популяционного 8)
    expect(shoulders).toBe(6); // персональный MAV (ниже популяционного 10)
    expect(chest).not.toBe(baseChest);
    expect(shoulders).not.toBe(baseShoulders);
  });
});

describe('manual-export-pro — MEV-калибровка в сводке объёма', () => {
  it('XLSX «Сводка» и HTML-печать используют калиброванные MEV/MAV/MRV для ББ, PL/ARM — нет', () => {
    const program = makeBBProgram(makeChestWeeks(4, 5));
    const arm = makeArmProgram(makeChestWeeks(4, 5));

    const htmlBase = buildProgramPrintHtmlFile(program, 'intermediate');
    expect(htmlBase).toContain('<td>Грудь</td><td>5</td><td>8/14/20</td><td>🔵</td>');
    const wbBase = XLSX.read(buildProgramXlsx(program, 'intermediate'), { type: 'array' });
    const baseRows = XLSX.utils.sheet_to_json(wbBase.Sheets['Сводка'], { header: 1 }) as Array<Array<string | number>>;
    expect(baseRows.find((r) => r[0] === 'chest')).toEqual(['chest', 5, 8, 14, 20, 'low']);

    saveMEVCalibration(makeCalibration());

    const html = buildProgramPrintHtmlFile(program, 'intermediate');
    expect(html).toContain('<td>Грудь</td><td>5</td><td>4/7/16</td><td>🟢</td>');
    expect(html).not.toContain('8/14/20');

    const wb = XLSX.read(buildProgramXlsx(program, 'intermediate'), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Сводка'], { header: 1 }) as Array<Array<string | number>>;
    expect(rows.find((r) => r[0] === 'chest')).toEqual(['chest', 5, 4, 7, 16, 'ok']);

    // ARM не использует ББ-калибровку даже при сохранённом ключе.
    const armHtml = buildProgramPrintHtmlFile(arm, 'intermediate');
    expect(armHtml).toContain('<td>Грудь</td><td>5</td><td>8/14/20</td><td>🔵</td>');
  });
});

describe('hybrid, opts.division и рассинхрон meta.direction', () => {
  it('hybrid-программа применяет MEV-калибровку к chest (MEV/MAV/MRV и статус)', () => {
    const program = makeHybridProgram(makeChestWeeks(4, 5));
    expect(program.hybrid).toBeTruthy();
    expect(program.hybrid!.bbWeeks).toHaveLength(4);

    const baseline = computePlanQualityFor(program, 'intermediate');
    const baseChest = baseline.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(baseChest.mev).toBe(8);
    expect(baseChest.mav).toBe(14);
    expect(baseChest.mrv).toBe(20);
    expect(baseChest.status).toBe('low');
    expect(baseline.score).toBe(97);

    saveMEVCalibration(makeCalibration());

    const calibrated = computePlanQualityFor(program, 'intermediate');
    const chest = calibrated.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(chest.mev).toBe(4);
    expect(chest.mav).toBe(7);
    expect(chest.mrv).toBe(16);
    expect(chest.status).toBe('ok');
    expect(calibrated.score).toBe(100);
  });

  it('meta.direction bb без bb/hybrid-тела не применяет MEV-калибровку', () => {
    const metaOnly: UserProgram = { meta: baseMeta('bb') };
    expect(usesManualMevCalibration(metaOnly)).toBe(true);
    const baseline = computePlanQualityFor(metaOnly, 'intermediate');
    expect(baseline.perMuscle.find((p) => p.muscle === 'chest')!.mev).toBe(8);

    saveMEVCalibration(makeCalibration());

    const after = computePlanQualityFor(metaOnly, 'intermediate');
    expect(after).toEqual(baseline);
    expect(after.perMuscle.find((p) => p.muscle === 'chest')!.mev).toBe(8);
  });

  it('hybrid с opts.division="pl": ПЛ-раздел считает по популяционным ориентирам', () => {
    const program = makeHybridProgram(makeChestWeeks(4, 5));
    const plBase = computePlanQualityFor(program, 'intermediate', { division: 'pl' });
    const plChest = plBase.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(plChest.mev).toBe(8);
    expect(plChest.mav).toBe(14);
    expect(plChest.mrv).toBe(20);

    saveMEVCalibration(makeCalibration());

    const plCalibrated = computePlanQualityFor(program, 'intermediate', { division: 'pl' });
    expect(plCalibrated).toEqual(plBase);
    expect(plCalibrated.perMuscle.find((p) => p.muscle === 'chest')!.mev).toBe(8);

    // Целый hybrid (division не задан) калибровку читает — chest.mev 4.
    const whole = computePlanQualityFor(program, 'intermediate');
    expect(whole.perMuscle.find((p) => p.muscle === 'chest')!.mev).toBe(4);
    expect(whole).not.toEqual(plBase);
  });
});

describe('гейт COMBAT и инвариант MEV ≤ MAV ≤ MRV', () => {
  it('COMBAT не меняет результат при сохранённой калибровке', () => {
    const combat = makeCombatProgram(makeChestWeeks(4, 5));
    const base = computePlanQualityFor(combat, 'intermediate');
    expect(usesManualMevCalibration(combat)).toBe(false);
    const baseChest = base.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(baseChest.mev).toBe(8);
    expect(baseChest.status).toBe('low');

    saveMEVCalibration(makeCalibration());

    const after = computePlanQualityFor(combat, 'intermediate');
    expect(after).toEqual(base);
    expect(after.perMuscle.find((p) => p.muscle === 'chest')!.mev).toBe(8);
  });

  it('labMult 0.7 + персональный MEV 11 около MAV: mav/mrv клампятся к mev, без ложного over', () => {
    const program = makeBBProgram(makeChestWeeks(4, 12));
    saveMEVCalibration(
      makeCalibration({
        userMevByMuscle: { chest: 11 },
        userMavByMuscle: { chest: 14 },
        userMrvByMuscle: { chest: 20 },
      }),
    );
    const result = computePlanQualityFor(program, 'intermediate', { labMult: 0.7 });
    const chest = result.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(chest.mev).toBe(11);
    expect(chest.mav).toBe(11); // round(14×0.7)=10 → кламп к mev
    expect(chest.mrv).toBe(14); // round(20×0.7)=14 → ≥ mav
    expect(chest.mav).toBeGreaterThanOrEqual(chest.mev);
    expect(chest.mrv).toBeGreaterThanOrEqual(chest.mav);
    expect(chest.status).not.toBe('over');
    expect(chest.status).toBe('high'); // 12 ≥ mav 11, 12 ≤ mrv 14, avg 12 ≥ mev 11
  });

  it('без калибровки кламп не меняет популяционные пороги (labMult 0.7)', () => {
    const program = makeBBProgram(makeChestWeeks(4, 12));
    const result = computePlanQualityFor(program, 'intermediate', { labMult: 0.7 });
    const chest = result.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(chest.mev).toBe(8);
    expect(chest.mav).toBe(10); // round(14×0.7)
    expect(chest.mrv).toBe(14); // round(20×0.7)
  });
});

describe('applySpecializationToProgram — hybrid и ARM', () => {
  const weeks: UserWeek[] = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's1',
          name: 'День 1',
          focus: 'chest/shoulders',
          blocks: [
            makeBlock('chest-1', 'chest', 5),
            makeBlock('chest-2', 'chest', 5),
            makeBlock('sh-1', 'shoulders', 1),
            makeBlock('sh-2', 'shoulders', 1),
            makeBlock('sh-3', 'shoulders', 1),
          ],
        },
      ],
    },
  ];
  const spec = { targets: ['shoulders'], donorMuscles: ['chest'] };

  it('hybrid: донор chest режется до персонального MEV, цель shoulders добирается до персонального MAV', () => {
    const program = makeHybridProgram(weeks);
    const baseline = applySpecializationToProgram(program, spec, 1, 1, 'intermediate');
    const baseBlocks = baseline.hybrid!.bbWeeks[0].sessions[0].blocks;
    const baseChest = baseBlocks.filter((b) => b.muscle === 'chest').reduce((n, b) => n + b.sets.length, 0);
    const baseShoulders = baseBlocks.filter((b) => b.muscle === 'shoulders').reduce((n, b) => n + b.sets.length, 0);
    expect(baseChest).toBe(8);
    expect(baseShoulders).toBe(10);

    saveMEVCalibration(
      makeCalibration({
        userMevByMuscle: { chest: 4, shoulders: 4 },
        userMavByMuscle: { shoulders: 6 },
        userMrvByMuscle: { chest: 16 },
      }),
    );

    const calibrated = applySpecializationToProgram(program, spec, 1, 1, 'intermediate');
    const blocks = calibrated.hybrid!.bbWeeks[0].sessions[0].blocks;
    const chest = blocks.filter((b) => b.muscle === 'chest').reduce((n, b) => n + b.sets.length, 0);
    const shoulders = blocks.filter((b) => b.muscle === 'shoulders').reduce((n, b) => n + b.sets.length, 0);
    expect(chest).toBe(4);
    expect(shoulders).toBe(6);
    expect(chest).not.toBe(baseChest);
    expect(shoulders).not.toBe(baseShoulders);
  });

  it('ARM: без bb/hybrid-тела возвращает программу как есть, калибровка не влияет', () => {
    const arm = makeArmProgram(weeks);
    expect(usesManualMevCalibration(arm)).toBe(false);
    const baseline = applySpecializationToProgram(arm, spec, 1, 1, 'intermediate');
    expect(baseline).toBe(arm);

    saveMEVCalibration(
      makeCalibration({
        userMevByMuscle: { chest: 4, shoulders: 4 },
        userMavByMuscle: { shoulders: 6 },
        userMrvByMuscle: { chest: 16 },
      }),
    );

    const calibrated = applySpecializationToProgram(arm, spec, 1, 1, 'intermediate');
    expect(calibrated).toEqual(baseline);
    expect(calibrated).toBe(arm);
  });
});

describe('recentSessionsAnalyzed — окно инференса дневника', () => {
  const makeDiarySessions = (dates: string[]) =>
    dates.map((date, idx) => ({
      date,
      exercises: [
        { muscle: 'chest', sets: [{ weightKg: 80 + idx * 1.25, reps: 10, rir: 2 }] },
        { muscle: 'back', sets: [{ weightKg: 70 + idx, reps: 12, rir: 2 }] },
      ],
    }));

  it('16 свежих сессий (шаг 4 дня, последняя — сегодня) → recentSessionsAnalyzed 16', () => {
    const freshDates = Array.from({ length: 16 }, (_, idx) =>
      new Date(Date.now() - (15 * 4 - idx * 4) * 86400000).toISOString().slice(0, 10),
    );
    const fresh = makeDiarySessions(freshDates);
    const res = calibrateFromCompletedMesocycles(fresh, 'intermediate', { persist: false });
    expect(res.recentSessionsAnalyzed).toBe(16);
    expect(res.persisted).toBe(false);
    expect(inferPersonalVolumeFromDiary(fresh, 9, 'intermediate').recentSessionsAnalyzed).toBe(16);
  });

  it('16 устаревших сессий (более года назад) → recentSessionsAnalyzed 0', () => {
    const staleDates = Array.from({ length: 16 }, (_, idx) =>
      new Date(Date.now() - 400 * 86400000 + idx * 4 * 86400000).toISOString().slice(0, 10),
    );
    const stale = makeDiarySessions(staleDates);
    const res = calibrateFromCompletedMesocycles(stale, 'intermediate', { persist: false });
    expect(res.recentSessionsAnalyzed).toBe(0);
    expect(res.persisted).toBe(false);
    expect(inferPersonalVolumeFromDiary(stale, 9, 'intermediate').recentSessionsAnalyzed).toBe(0);
  });
});

describe('calibrateFromCompletedMesocycles — свежие сессии определяют мезоциклы/confidence/persist', () => {
  const makeStructuredSessions = (dates: string[], setsCount = 4) =>
    dates.map((date, idx) => ({
      date,
      exercises: [
        {
          id: 'bench_bar',
          muscle: 'chest',
          sets: Array.from({ length: setsCount }, () => ({
            weightKg: 80 + idx * 1.25,
            reps: 10,
            rir: 2,
          })),
        },
        {
          id: 'pulldown',
          muscle: 'back',
          sets: Array.from({ length: setsCount }, () => ({
            weightKg: 70 + idx,
            reps: 12,
            rir: 2,
          })),
        },
      ],
    }));

  const staleDates = () =>
    Array.from({ length: 16 }, (_, idx) =>
      new Date(Date.now() - 400 * 86400000 + idx * 4 * 86400000).toISOString().slice(0, 10),
    );
  const freshDates6 = () =>
    Array.from({ length: 6 }, (_, idx) =>
      new Date(Date.now() - 20 * 86400000 + idx * 4 * 86400000).toISOString().slice(0, 10),
    );
  const freshDates16 = () =>
    Array.from({ length: 16 }, (_, idx) =>
      new Date(Date.now() - (15 * 4 - idx * 4) * 86400000).toISOString().slice(0, 10),
    );

  it('смешанный дневник: 16 устаревших + 6 свежих → метрики и landmarks как у fresh-only', () => {
    const stale = makeStructuredSessions(staleDates());
    const fresh = makeStructuredSessions(freshDates6());

    const mixed = calibrateFromCompletedMesocycles([...stale, ...fresh], 'intermediate', { persist: false });
    const freshOnly = calibrateFromCompletedMesocycles(fresh, 'intermediate', { persist: false });

    expect(mixed.recentSessionsAnalyzed).toBe(6);
    expect(mixed.mesocyclesAnalyzed).toBe(1);
    expect(mixed.confidence).toBe('medium');
    expect(mixed.adjustedLandmarks).toEqual(freshOnly.adjustedLandmarks);
    expect(mixed.notes).toEqual(freshOnly.notes);
    expect(mixed.notes.some((n) => /кросс-мезо/.test(n))).toBe(false);
  });

  it('только устаревшие + persist: true → low/0 мезо, калибровка не создаётся и не перезаписывается', () => {
    const stale = makeStructuredSessions(staleDates());

    const staleRes = calibrateFromCompletedMesocycles(stale, 'intermediate', { persist: true });
    expect(staleRes.recentSessionsAnalyzed).toBe(0);
    expect(staleRes.mesocyclesAnalyzed).toBe(0);
    expect(staleRes.confidence).toBe('low');
    expect(staleRes.persisted).toBe(false);
    expect(loadMEVCalibration()).toBeNull();
    expect(localStorage.getItem(CAL_KEY)).toBeNull();

    // Существующая калибровка не перезаписывается устаревшим дневником.
    const marker = makeCalibration({ id: 'mev-marker' });
    saveMEVCalibration(marker);
    const staleAgain = calibrateFromCompletedMesocycles(stale, 'intermediate', { persist: true });
    expect(staleAgain.persisted).toBe(false);
    expect(loadMEVCalibration()?.id).toBe('mev-marker');
    const raw = localStorage.getItem(CAL_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toEqual(marker);
    clearMEVCalibration();
  });

  it('16 свежих + persist: true → high/2+ мезо и калибровка сохраняется', () => {
    const fresh = makeStructuredSessions(freshDates16());

    const res = calibrateFromCompletedMesocycles(fresh, 'intermediate', { persist: true });
    expect(res.recentSessionsAnalyzed).toBe(16);
    expect(res.mesocyclesAnalyzed).toBeGreaterThanOrEqual(2);
    expect(res.confidence).toBe('high');
    expect(res.persisted).toBe(true);
    expect(loadMEVCalibration()).not.toBeNull();
    expect(loadMEVCalibration()?.userMevByMuscle?.chest).toBeTypeOf('number');
  });
});

describe('calibrateFromCompletedMesocycles — окно инференса не зависит от устаревшей истории (P2)', () => {
  const dayAgo = (days: number, nowMs: number) => new Date(nowMs - days * 86400000).toISOString().slice(0, 10);

  const makeMixedSessions = (dates: string[]) =>
    dates.map((date, idx) => ({
      date,
      exercises: [
        {
          id: 'bench_bar',
          muscle: 'chest',
          sets: Array.from({ length: 4 }, () => ({ weightKg: 80 + idx * 1.25, reps: 10, rir: 2 })),
        },
        {
          id: 'pulldown',
          muscle: 'back',
          sets: Array.from({ length: 4 }, () => ({ weightKg: 70 + idx, reps: 12, rir: 2 })),
        },
      ],
    }));

  const staleDates = (nowMs: number) => Array.from({ length: 16 }, (_, idx) => dayAgo(400 - idx * 4, nowMs));

  it('пауза перед последними тренировками: 16 stale + 4 на −101…−98 дн + 8 на −30…−13 дн → 8/1/medium', () => {
    const nowMs = Date.now();
    const stale = makeMixedSessions(staleDates(nowMs));
    // 4 сессии ещё внутри 16-недельного «свежего» спана, но за пределами окна инференса.
    const oldButInFreshSpan = makeMixedSessions([101, 100, 99, 98].map((d) => dayAgo(d, nowMs)));
    const recent = makeMixedSessions([30, 28, 25, 23, 20, 18, 15, 13].map((d) => dayAgo(d, nowMs)));

    const res = calibrateFromCompletedMesocycles([...stale, ...oldButInFreshSpan, ...recent], 'intermediate', {
      persist: false,
    });

    // Свежий спан 89 дней → окно 13 нед (cutoff −91д): 4 сессии на −101…−98 отсекаются,
    // остаются 8 сессий на −30…−13 (спан 18 дней → 1 мезоцикл, не high).
    expect(res.recentSessionsAnalyzed).toBe(8);
    expect(res.mesocyclesAnalyzed).toBe(1);
    expect(res.confidence).toBe('medium');
    expect(res.persisted).toBe(false);
    expect(res.notes.some((n) => /мезо/.test(n))).toBe(false);
  });

  it('инвариант mixed == fresh-only при свежем спане >4 недель (16 stale + 8 свежих −80…−10 с шагом 10 дн)', () => {
    const nowMs = Date.now();
    const stale = makeMixedSessions(staleDates(nowMs));
    const fresh = makeMixedSessions([80, 70, 60, 50, 40, 30, 20, 10].map((d) => dayAgo(d, nowMs)));

    const mixed = calibrateFromCompletedMesocycles([...stale, ...fresh], 'intermediate', { persist: false });
    const freshOnly = calibrateFromCompletedMesocycles(fresh, 'intermediate', { persist: false });

    // Свежий спан 71 день → окно 11 недель (cutoff now−77д); сессия −80д отсекается с запасом 3 суток,
    // в окне остаются 7 сессий (−70…−10д).
    expect(mixed.recentSessionsAnalyzed).toBe(7);
    expect(freshOnly.recentSessionsAnalyzed).toBe(7);
    expect(mixed.mesocyclesAnalyzed).toBe(2);
    expect(mixed.mesocyclesAnalyzed).toBe(freshOnly.mesocyclesAnalyzed);
    expect(mixed.confidence).toBe('medium');
    expect(mixed.confidence).toBe(freshOnly.confidence);
    expect(mixed.adjustedLandmarks).toEqual(freshOnly.adjustedLandmarks);
    expect(mixed.notes).toEqual(freshOnly.notes);
  });

  it('12 свежих сессий за ~10 дней → mesocyclesAnalyzed 1 и confidence medium (не high)', () => {
    const nowMs = Date.now();
    // 12 сессий на −10…0 дн (шаг ~1 день, две в один день): спан 11 дней → 1 мезоцикл.
    const dates = Array.from({ length: 12 }, (_, idx) => dayAgo(Math.round(((11 - idx) * 10) / 11), nowMs));
    const sessions = makeMixedSessions(dates);

    const res = calibrateFromCompletedMesocycles(sessions, 'intermediate', { persist: false });
    expect(res.recentSessionsAnalyzed).toBe(12);
    expect(res.mesocyclesAnalyzed).toBe(1);
    expect(res.confidence).toBe('medium');
  });

  it('кросс-мезо: ранний срез оценивается по своим тренировкам, а не по популяции (2 мезо)', () => {
    const nowMs = Date.now();
    // 16 сессий на −60…0 дн с шагом 4 дня (спан 61 день → окно 9 нед, 2 мезоцикла).
    // Ранние 8: грудь 4 сета/сессию, вес 60→77.5 кг; поздние 8: грудь 9 сетов/сессию, вес 80→97.5 кг.
    const sessions = Array.from({ length: 16 }, (_, idx) => {
      const isLate = idx >= 8;
      const chestSets = isLate ? 9 : 4;
      const weightKg = isLate ? 80 + (idx - 8) * 2.5 : 60 + idx * 2.5;
      return {
        date: dayAgo(60 - idx * 4, nowMs),
        exercises: [
          {
            id: 'bench_bar',
            muscle: 'chest',
            sets: Array.from({ length: chestSets }, () => ({ weightKg, reps: 10, rir: 2 })),
          },
        ],
      };
    });

    const res = calibrateFromCompletedMesocycles(sessions, 'intermediate', { persist: false });
    expect(res.recentSessionsAnalyzed).toBe(16);
    expect(res.mesocyclesAnalyzed).toBe(2);
    // Ранний срез: ~6.4 сет/нед + рост e1RM → MAV 10; поздний: ~14.4 сет/нед → MAV 14, MRV 20.
    // При старом half-window ранний срез пуст (cutoff −28д) → early = популяция (MAV 14) и прогрессия не видна.
    expect(res.notes.filter((n) => /chest: кросс-мезо прогрессия/.test(n))).toHaveLength(1);
    expect(res.adjustedLandmarks.chest.mav).toBe(14);
    expect(res.adjustedLandmarks.chest.mrv).toBe(20);
  });

  it('сессии старше minWeeks-окна (fresh непуст, ordered пуст): 8 сессий на −110…−100 дн → 0/0/low, не сохраняется', () => {
    const nowMs = Date.now();
    // Спан 11 дней → freshSpanWeeks=2 → окно max(minWeeks=8) = 56 дней; всё старше → ordered пуст.
    const sessions = makeMixedSessions([110, 108, 106, 105, 104, 103, 102, 100].map((d) => dayAgo(d, nowMs)));
    const res = calibrateFromCompletedMesocycles(sessions, 'intermediate', { persist: true });
    expect(res.recentSessionsAnalyzed).toBe(0);
    expect(res.mesocyclesAnalyzed).toBe(0);
    expect(res.confidence).toBe('low');
    expect(res.persisted).toBe(false);
    expect(loadMEVCalibration()).toBeNull();
  });

  it('2 мезоцикла, но 10 сессий (<12): 10 свежих на −56…0 дн → meso 2 и confidence medium (high требует ≥12)', () => {
    const nowMs = Date.now();
    const dates = Array.from({ length: 10 }, (_, idx) => dayAgo(Math.round(56 - (idx * 56) / 9), nowMs));
    const res = calibrateFromCompletedMesocycles(makeMixedSessions(dates), 'intermediate', { persist: false });
    expect(res.recentSessionsAnalyzed).toBe(10);
    expect(res.mesocyclesAnalyzed).toBeGreaterThanOrEqual(2);
    expect(res.confidence).toBe('medium');
  });
});

describe('manualLandmarksFor — битые и неполные данные калибровки', () => {
  it('битый JSON в localStorage не роняет и даёт популяционные значения', () => {
    localStorage.setItem(CAL_KEY, '{"broken":');
    expect(loadManualMevCalibration()).toBeNull();
    expect(loadMEVCalibration()).toBeNull();
    expect(() => manualLandmarksFor('intermediate', 'chest')).not.toThrow();
    expect(manualLandmarksFor('intermediate', 'chest')).toEqual(getVolumeLandmarks('intermediate', 'chest'));

    localStorage.setItem(CAL_KEY, '42');
    expect(loadManualMevCalibration()).toBeNull();
    expect(manualLandmarksFor('intermediate', 'chest')).toEqual(getVolumeLandmarks('intermediate', 'chest'));
  });

  it('неполная калибровка (нет resolvedAt) → популяционные значения и quality как обычно', () => {
    const incomplete = buildMEVCalibration('intermediate', ['chest'], '2026-01-01T00:00:00.000Z');
    saveMEVCalibration(incomplete);
    const loaded = loadManualMevCalibration();
    expect(loaded).not.toBeNull();
    expect(isMEVCalibrationComplete(loaded)).toBe(false);
    expect(manualLandmarksFor('intermediate', 'chest')).toEqual(getVolumeLandmarks('intermediate', 'chest'));

    const program = makeBBProgram(makeChestWeeks(4, 5));
    const result = computePlanQualityFor(program, 'intermediate');
    const chest = result.perMuscle.find((p) => p.muscle === 'chest')!;
    expect(chest.mev).toBe(8);
    expect(chest.status).toBe('low');
    expect(result.score).toBe(97);
  });
});

describe('readManualMevCalibrationStrict — различение «нет данных» и ошибки storage', () => {
  it('ключа нет → { ok: true, value: null }', () => {
    expect(localStorage.getItem(CAL_KEY)).toBeNull();
    expect(readManualMevCalibrationStrict()).toEqual({ ok: true, value: null });
  });

  it('битый JSON → { ok: true, value: null }', () => {
    localStorage.setItem(CAL_KEY, '{"broken":');
    expect(readManualMevCalibrationStrict()).toEqual({ ok: true, value: null });
  });

  it('примитив или объект без startSetsByMuscle → { ok: true, value: null }', () => {
    localStorage.setItem(CAL_KEY, '42');
    expect(readManualMevCalibrationStrict()).toEqual({ ok: true, value: null });

    localStorage.setItem(CAL_KEY, '{"foo":1}');
    expect(readManualMevCalibrationStrict()).toEqual({ ok: true, value: null });
  });

  it('валидная калибровка → { ok: true, value } с её id', () => {
    const cal = makeCalibration({ id: 'mev-strict' });
    saveMEVCalibration(cal);
    const res = readManualMevCalibrationStrict();
    expect(res.ok).toBe(true);
    expect(res.value).toEqual(cal);
    expect(res.value?.id).toBe('mev-strict');
  });

  it('ошибка localStorage.getItem → { ok: false, value: null }', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    try {
      expect(readManualMevCalibrationStrict()).toEqual({ ok: false, value: null });
    } finally {
      vi.restoreAllMocks();
    }
  });
});
