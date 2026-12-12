/**
 * combat-pro5-surfaces.test.ts — счётчик сгонок и объём шеи.
 *
 * MOVEMENT: движок отдаёт ФАКТ (сколько сгонок за 12 мес), а не выдуманный
 * порог «≥3 = блок»; шея проверяется по плоскостям, как в API neckVolumeCheck.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  COMBAT_CUTS_KEY,
  COMBAT_CUTS_CAP,
  loadCombatCuts,
  recordCombatCut,
  cutHistorySummary,
  cutHistoryNote,
} from '../combat-measurements.engine';
import { neckVolumeCheck } from '../combat-neck.engine';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';

beforeEach(() => localStorage.clear());

describe('PRO-5 — журнал сгонок', () => {
  it('запись из протокола сохраняется с весом старта', () => {
    expect(recordCombatCut({ targetLossKg: 4.2, startWeightKg: 82.5 }, '2026-03-01')).toBe(true);
    const rows = loadCombatCuts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({ date: '2026-03-01', lossKg: 4.2, bodyweightKg: 82.5 });
  });

  it('дубль по дате+loss не пишется, а другая сгонка в ту же дату — пишется', () => {
    expect(recordCombatCut({ targetLossKg: 4 }, '2026-03-01')).toBe(true);
    expect(recordCombatCut({ targetLossKg: 4 }, '2026-03-01')).toBe(false);
    expect(loadCombatCuts()).toHaveLength(1);
    expect(recordCombatCut({ targetLossKg: 5 }, '2026-03-01')).toBe(true);
    expect(loadCombatCuts()).toHaveLength(2);
  });

  it('null-протокол, ноль и кривая дата не пишутся', () => {
    expect(recordCombatCut(null)).toBe(false);
    expect(recordCombatCut({ targetLossKg: 0 })).toBe(false);
    expect(recordCombatCut({ targetLossKg: -2 })).toBe(false);
    expect(recordCombatCut({ targetLossKg: 3 }, 'позавчера')).toBe(false);
    expect(localStorage.getItem(COMBAT_CUTS_KEY)).toBeNull();
  });

  it('кап 40 записей, новые первыми', () => {
    const start = Date.UTC(2025, 0, 1);
    for (let i = 0; i < COMBAT_CUTS_CAP + 5; i++) {
      const d = new Date(start + i * 86400000).toISOString().slice(0, 10);
      expect(recordCombatCut({ targetLossKg: 1 + i / 10 }, d)).toBe(true);
    }
    const rows = loadCombatCuts();
    expect(rows).toHaveLength(COMBAT_CUTS_CAP);
    expect(rows[0].date).toBe('2025-02-14');
    expect(rows[rows.length - 1].date).toBe('2025-01-06');
  });
});

describe('PRO-5 — cutHistorySummary', () => {
  const rows = [
    { date: '2026-11-01', lossKg: 3, bodyweightKg: 80 },
    { date: '2025-12-01', lossKg: 4, bodyweightKg: 79 }, // 376 дней до 2026-12-12 — вне окна
    { date: '2026-01-15', lossKg: 2, bodyweightKg: 81 },
    { date: '2026-12-20', lossKg: 1, bodyweightKg: 82 }, // будущее — не считаем
  ];

  it('считает только записи за последние 12 мес и не берёт будущее', () => {
    const s = cutHistorySummary(rows, '2026-12-12');
    expect(s.total12mo).toBe(2);
    expect(s.lastDate).toBe('2026-11-01');
  });

  it('без записей — ноль и null', () => {
    expect(cutHistorySummary([], '2026-12-12')).toEqual({ total12mo: 0, lastDate: null });
  });
});

describe('PRO-5 — cutHistoryNote', () => {
  it('при нуле молчит', () => {
    expect(cutHistoryNote({ total12mo: 0, lastDate: null })).toBeNull();
  });

  it('при >0 — только факт, RED-S и DOI, без порога «≥3 = блок»', () => {
    const note = cutHistoryNote({ total12mo: 2, lastDate: '2026-11-01' })!;
    expect(note).toContain('Сгонок за 12 мес: 2');
    expect(note).toContain('2026-11-01');
    expect(note).toContain('RED-S');
    expect(note).toContain('doi:10.3389/fspor.2025.1599131');
    expect(note).not.toMatch(/≥\s*3/);
    expect(note).not.toMatch(/блок/i);
  });
});

describe('PRO-5 — neckVolumeCheck', () => {
  it('план с 4×neck_harness_ext: объём 4, но флаг ниже MEV (одна плоскость из четырёх)', () => {
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 3,
        bodyweight: 80,
      } as any),
    );
    const session = plan.weeksData[0].sessions[0];
    const template = session.exercises[0];
    session.exercises = Array.from({ length: 4 }, () => ({ ...template, id: 'neck_harness_ext' }));
    const check = neckVolumeCheck(session.exercises.map((e) => e.id));
    expect(check.extension).toBe(4);
    expect(check.modes.dynamic).toBe(4);
    expect(check.flexion).toBe(0);
    expect(check.lateral).toBe(0);
    expect(check.rotation).toBe(0);
    expect(check.ok).toBe(false);
  });

  it('все 4 плоскости закрыты — ok', () => {
    const check = neckVolumeCheck([
      'neck_harness_ext',
      'neck_flexion',
      'neck_lateral_flex',
      'neck_band_rotation_isometric',
    ]);
    expect(check.ok).toBe(true);
  });
});
