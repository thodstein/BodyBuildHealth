/**
 * arm-ped-migration.test.ts — ARM-R06: миграция legacy `pedDoses`
 * (test_e/tren_a/bold_u и др.) в `ArmPedSubstance[]` без потерь.
 */
import { describe, expect, it } from 'vitest';
import { applyArmPedContext, buildArmPedContext, migrateLegacyArmPedDoses } from '../arm-ped-context.engine';

const FIXED = '2026-12-20T12:00:00Z';

describe('migrateLegacyArmPedDoses: legacy-ключи без потерь', () => {
  it('test_e/tren_a/bold_u → распознанные ААС с source manual_legacy и сохранёнными дозами', () => {
    const res = migrateLegacyArmPedDoses({ test_e: 500, tren_a: 200, bold_u: 300 }, 'heavy');
    expect(res.courseIntensity).toBe('heavy');
    expect(res.warnings).toEqual([]);
    expect(res.substances).toHaveLength(3);
    expect(res.substances.map((s) => s.rawName)).toEqual(['test_e', 'tren_a', 'bold_u']);

    const [test, tren, bold] = res.substances;
    expect(test).toMatchObject({
      id: 'test_enan',
      rawName: 'test_e',
      class: 'AAS',
      dose: 500,
      source: 'manual_legacy',
      matched: true,
    });
    expect(test.displayName).toBeTruthy();
    expect(tren).toMatchObject({
      id: 'tren_acet',
      rawName: 'tren_a',
      class: 'AAS',
      dose: 200,
      source: 'manual_legacy',
      matched: true,
    });
    expect(bold).toMatchObject({
      id: 'bold_undec',
      rawName: 'bold_u',
      class: 'AAS',
      dose: 300,
      source: 'manual_legacy',
      matched: true,
    });
  });

  it('неизвестные ключи не теряются: matched:false, class:unknown, source manual_legacy', () => {
    const res = migrateLegacyArmPedDoses(
      { test_e: 500, legacy_mystery: 123, ещё_одно: 5 } as unknown as Record<string, number>,
      'mild',
    );
    expect(res.courseIntensity).toBe('mild');
    expect(res.substances).toHaveLength(3);
    const unknown = res.substances.find((s) => s.rawName === 'legacy_mystery');
    expect(unknown).toMatchObject({
      rawName: 'legacy_mystery',
      displayName: 'legacy_mystery',
      class: 'unknown',
      dose: 123,
      source: 'manual_legacy',
      matched: false,
    });
    expect(unknown?.id).toBeUndefined();
    expect(res.substances.some((s) => s.rawName === 'test_e' && s.matched)).toBe(true);
    const cyr = res.substances.find((s) => s.rawName === 'ещё_одно');
    expect(cyr).toBeDefined();
    expect(cyr?.dose).toBe(5);
  });

  it('пустой/undefined/null/битый вход безопасен, не бросает', () => {
    for (const bad of [undefined, null, {}, [], 'oops', 123, true]) {
      expect(() => migrateLegacyArmPedDoses(bad as never, 'heavy')).not.toThrow();
      const res = migrateLegacyArmPedDoses(bad as never, 'heavy');
      expect(res.substances).toEqual([]);
      expect(res.courseIntensity).toBe('heavy');
    }
    expect(migrateLegacyArmPedDoses().substances).toEqual([]);
    expect(migrateLegacyArmPedDoses(undefined).courseIntensity).toBeUndefined();
    const invalidIntensity = migrateLegacyArmPedDoses(undefined, 'ultra');
    expect(invalidIntensity.courseIntensity).toBeUndefined();
    expect(invalidIntensity.warnings.length).toBeGreaterThan(0);
  });

  it('некорректные значения доз не бросают: ключ сохраняется, предупреждение, числовая строка парсится', () => {
    const res = migrateLegacyArmPedDoses(
      {
        test_e: Number.NaN,
        tren_a: -5,
        bold_u: '300',
        broken: 'abc',
        nothing: null,
      } as unknown as Record<string, number>,
      'bad',
    );
    expect(res.substances.map((s) => s.rawName)).toEqual(['test_e', 'tren_a', 'bold_u', 'broken', 'nothing']);
    expect(res.substances.find((s) => s.rawName === 'test_e')?.dose).toBeUndefined();
    expect(res.substances.find((s) => s.rawName === 'tren_a')?.dose).toBeUndefined();
    expect(res.substances.find((s) => s.rawName === 'bold_u')?.dose).toBe(300);
    expect(res.substances.find((s) => s.rawName === 'broken')?.dose).toBeUndefined();
    expect(res.substances.find((s) => s.rawName === 'nothing')?.dose).toBeUndefined();
    expect(res.warnings.length).toBeGreaterThanOrEqual(4);
    expect(res.courseIntensity).toBeUndefined();
    expect(res.substances.find((s) => s.rawName === 'bold_u')?.matched).toBe(true);
  });

  it('детерминизм миграции', () => {
    const a = migrateLegacyArmPedDoses({ test_e: 500, tren_a: 200, bold_u: 300 }, 'moderate');
    const b = migrateLegacyArmPedDoses({ test_e: 500, tren_a: 200, bold_u: 300 }, 'moderate');
    expect(a).toEqual(b);
  });
});

describe('buildArmPedContext + applyArmPedContext: legacy-совместимость', () => {
  it('legacy pedDoses/courseIntensity конвертируются в контекст без потерь', () => {
    const ctx = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      pedDoses: { test_e: 500, tren_a: 200, bold_u: 300 },
      courseIntensity: 'heavy',
      updatedAt: FIXED,
    });
    expect(ctx.substances.map((s) => s.rawName)).toEqual(['test_e', 'tren_a', 'bold_u']);
    expect(ctx.substances.map((s) => s.id)).toEqual(['test_enan', 'tren_acet', 'bold_undec']);
    expect(ctx.substances.every((s) => s.source === 'manual_legacy' && s.matched)).toBe(true);
    expect(ctx.courseIntensity).toBe('heavy');
    expect(ctx.medicalFlags).not.toContain('unknown_substance');

    const applied = applyArmPedContext({}, ctx);
    expect(applied.effective.pedBoostAllowed).toBe(true);
    expect(applied.effective.pedDoses).toEqual({
      test_enan: 500,
      tren_acet: 200,
      bold_undec: 300,
    });
    expect(applied.effective.courseIntensity).toBe('heavy');
  });

  it('legacy с неизвестным ключом сохраняет его и блокирует буст в apply', () => {
    const ctx = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      pedDoses: { test_e: 500, legacy_mystery: 77 } as unknown as Record<string, number>,
      updatedAt: FIXED,
    });
    expect(ctx.substances).toHaveLength(2);
    expect(ctx.substances.some((s) => s.rawName === 'legacy_mystery' && !s.matched && s.class === 'unknown')).toBe(
      true,
    );
    expect(ctx.medicalFlags).toContain('unknown_substance');

    const applied = applyArmPedContext({}, ctx);
    expect(applied.effective.pedBoostAllowed).toBe(false);
    expect(applied.effective.pedDoses).toBeUndefined();
    expect(applied.warnings.join(' ')).toMatch(/не распознано|legacy_mystery/i);
  });

  it('без фазы legacy-контекст не даёт буста (phase unknown → no boost)', () => {
    const ctx = buildArmPedContext({
      pedDoses: { test_e: 500 },
      updatedAt: FIXED,
    });
    expect(ctx.status).toBe('declared');
    expect(ctx.phase).toBe('unknown');
    expect(ctx.phaseSource).toBe('default');
    const applied = applyArmPedContext({}, ctx);
    expect(applied.effective.pedBoostAllowed).toBe(false);
    expect(applied.effective.pedDoses).toBeUndefined();
  });

  it('legacy-миграция не дублирует вещества, если то же вещество уже задано вручную', () => {
    const ctx = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'test_enan', dose: 500 }],
      pedDoses: { test_e: 500 },
      updatedAt: FIXED,
    });
    expect(ctx.substances).toHaveLength(1);
    expect(ctx.substances[0].id).toBe('test_enan');
  });
});
