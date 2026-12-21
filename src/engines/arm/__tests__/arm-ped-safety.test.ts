/**
 * arm-ped-safety.test.ts — ARM-R06: поведенческая матрица `applyArmPedContext`
 * и безопасность/честность ПЭД-контекста.
 *
 * Матрица: none/declined/off/pct/unknown → без буста (pedDoses не передаются);
 * on_course/cruise/trt + распознанные ААС/ПЭД + 18+ → существующие дозы
 * передаются как есть (без пересчёта), с предупреждениями harm-reduction/кардио.
 * Никаких новых доз/порогов; injury/pain-гейты не затрагиваются.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_PED_SOURCES,
  applyArmPedContext,
  armPedHonestyLine,
  armPedSafetyFlags,
  armPedSummaryRu,
  buildArmPedContext,
  type ArmPedContext,
} from '../arm-ped-context.engine';

const FIXED = '2026-12-20T12:00:00Z';

function ctxFor(overrides: Record<string, unknown>): ArmPedContext {
  return buildArmPedContext({ updatedAt: FIXED, ageYears: 28, ...overrides } as never);
}

function allExportedText(ctx: ArmPedContext, input: Record<string, unknown> = {}): string {
  const res = applyArmPedContext(input, ctx);
  return [
    armPedHonestyLine(ctx),
    armPedSummaryRu(ctx),
    ...res.appliedRules,
    ...res.warnings,
    ...res.explanations,
    ...armPedSafetyFlags(ctx).map((f) => `${f.id}: ${f.message}`),
  ].join('\n');
}

describe('applyArmPedContext: фазы без буста', () => {
  it('none и declined: нет буста, нет pedDoses, warnings пусты (только нейтральные explanations)', () => {
    const none = ctxFor({ status: 'none' });
    const declined = ctxFor({ status: 'declined' });
    for (const ctx of [none, declined]) {
      const r = applyArmPedContext(
        { pedDoses: { test_e: 500, tren_a: 200, bold_u: 200 }, courseIntensity: 'heavy' },
        ctx,
      );
      expect(r.effective.pedBoostAllowed).toBe(false);
      expect(r.effective.pedDoses).toBeUndefined();
      expect(r.effective.armPedPhase).toBe(ctx.phase);
      expect(r.effective.courseIntensity).toBe('heavy');
      expect(r.warnings).toEqual([]);
      expect(r.explanations.length).toBeGreaterThan(0);
      expect(r.explanations.join(' ')).toMatch(/без ПЭД-допущений/);
      expect(r.appliedRules).toContain('arm_ped:no_boost');
    }
  });

  it('off / unknown: нет буста и нет pedDoses даже при переданных legacy pedDoses', () => {
    const off = ctxFor({
      status: 'declared',
      phase: 'off',
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    const unknownPhase = ctxFor({
      status: 'declared',
      phase: 'unknown',
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    for (const ctx of [off, unknownPhase]) {
      const r = applyArmPedContext({ pedDoses: { test_e: 500 }, courseIntensity: 'moderate' }, ctx);
      expect(r.effective.pedBoostAllowed).toBe(false);
      expect(r.effective.pedDoses).toBeUndefined();
      expect(r.effective.armPedPhase).toBe(ctx.phase);
      expect(r.effective.courseIntensity).toBe('moderate');
      expect(r.appliedRules).toContain('arm_ped:no_boost');
      expect(r.appliedRules).toContain(`arm_ped:phase:${ctx.phase}`);
    }
  });

  it('pct: нет буста; предупреждение о восстановлении/ПКТ и флаг pct_recovery', () => {
    const pct = ctxFor({
      status: 'declared',
      phase: 'pct',
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    expect(pct.medicalFlags).toContain('pct_recovery');
    const r = applyArmPedContext({ pedDoses: { test_e: 500 }, courseIntensity: 'heavy' }, pct);
    expect(r.effective.pedBoostAllowed).toBe(false);
    expect(r.effective.pedDoses).toBeUndefined();
    expect(r.effective.armPedPhase).toBe('pct');
    const w = r.warnings.join(' ');
    expect(w).toContain('ПКТ');
    expect(w).toMatch(/объём не повышаем|восстановлен/i);
    expect(r.explanations.join(' ')).toMatch(/ПКТ|восстановлен/i);
    expect(armPedSafetyFlags(pct).map((f) => f.id)).toContain('pct_recovery');
  });

  it('возрастной гейт: <18 → нет буста, нет pedDoses, предупреждение age_gate', () => {
    const minor = ctxFor({
      status: 'declared',
      phase: 'on_course',
      ageYears: 17,
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    expect(minor.ageGatePassed).toBe(false);
    const r = applyArmPedContext({ pedDoses: { test_e: 500 } }, minor);
    expect(r.effective.pedBoostAllowed).toBe(false);
    expect(r.effective.pedDoses).toBeUndefined();
    expect(r.warnings.join(' ')).toContain('18');
    expect(r.appliedRules).toContain('arm_ped:age_gate');
    expect(armPedSafetyFlags(minor).map((f) => f.id)).toContain('age_gate');
  });
});

describe('applyArmPedContext: активные фазы on_course/cruise/trt', () => {
  it('распознанный ААС: boost разрешён, существующие legacy-дозы передаются как есть', () => {
    for (const phase of ['on_course', 'cruise', 'trt'] as const) {
      const ctx = ctxFor({
        status: 'declared',
        phase,
        substances: [{ name: 'test_enan', dose: 500, unit: 'мг/нед' }],
      });
      const input = {
        pedDoses: { test_e: 500, tren_a: 200, bold_u: 300 },
        courseIntensity: 'heavy',
        painGate: true,
        injury: 'wrist',
      };
      const inputCopy = JSON.parse(JSON.stringify(input));
      const r = applyArmPedContext(input, ctx);
      expect(r.effective.pedBoostAllowed).toBe(true);
      expect(r.effective.pedDoses).toEqual({ test_e: 500, tren_a: 200, bold_u: 300 });
      expect(r.effective.armPedPhase).toBe(phase);
      expect(r.effective.courseIntensity).toBe('heavy');
      expect(r.appliedRules).toContain('arm_ped:boost');
      expect(r.appliedRules).toContain('arm_ped:heuristic:adaptForPEDs');
      expect(r.appliedRules).toContain('arm_ped:course_intensity:heavy');
      expect(r.explanations.join(' ')).toMatch(/heuristic|эвристик/i);
      expect(r.explanations.join(' ')).toMatch(/травм|боль|сухожил/i);
      const w = r.warnings.join(' ');
      expect(w).toMatch(/harm reduction/i);
      expect(w).toContain('WADA');
      expect(w).toContain('WAF');
      expect(w).toContain('42881983');
      // injury/pain-гейты не сбрасываются и вход не мутируется
      expect(input).toEqual(inputCopy);
      expect(Object.prototype.hasOwnProperty.call(r.effective, 'painGate')).toBe(false);
      expect(r.appliedRules.join(' ')).not.toMatch(/clear.*(injury|pain)|сброс.*(травм|бол)/i);
    }
  });

  it('дозы из веществ контекста (id/класс) передаются как есть, без пересчёта', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [
        { id: 'test_enan', name: 'Тестостерон энантат', dose: 500, unit: 'мг/нед' },
        { id: 'tren_acet', name: 'Тренболон ацетат', dose: 200, unit: 'мг/нед' },
        { name: 'hgh', dose: 4, unit: 'МЕ/день' },
      ],
    });
    const r = applyArmPedContext({}, ctx);
    expect(r.effective.pedBoostAllowed).toBe(true);
    expect(r.effective.pedDoses).toEqual({
      test_enan: 500,
      tren_acet: 200,
      hgh: 4,
    });
    // Никаких пересчитанных суточных/недельных доз не появляется в текстах.
    expect(r.warnings.join(' ')).not.toMatch(/мг\/нед/);
  });

  it('распознанные вещества без числовой дозы → boost не выдумывается, предупреждение', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'test_enan', unit: 'мг/нед' }],
    });
    const r = applyArmPedContext({}, ctx);
    expect(r.effective.pedBoostAllowed).toBe(false);
    expect(r.effective.pedDoses).toBeUndefined();
    expect(r.warnings.join(' ')).toMatch(/доз/i);
    expect(r.appliedRules).toContain('arm_ped:no_boost');
  });

  it('неизвестное вещество (только unknown) → нет буста, предупреждение, matched:false', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'mystery_xyz_compound', dose: 100 }],
    });
    expect(ctx.substances[0].matched).toBe(false);
    expect(ctx.medicalFlags).toContain('unknown_substance');
    const r = applyArmPedContext({ pedDoses: { test_e: 500 } }, ctx);
    expect(r.effective.pedBoostAllowed).toBe(false);
    expect(r.effective.pedDoses).toBeUndefined();
    expect(r.warnings.join(' ')).toMatch(/не распознано|неизвест/i);
    expect(r.appliedRules).toContain('arm_ped:unknown_substance:blocked');
  });

  it('неизвестный ключ в legacy pedDoses → нет буста и предупреждение (как pedHonestyNote)', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    const r = applyArmPedContext({ pedDoses: { test_e: 500, invented_key_123: 50 } }, ctx);
    expect(r.effective.pedBoostAllowed).toBe(false);
    expect(r.effective.pedDoses).toBeUndefined();
    expect(r.warnings.join(' ')).toMatch(/invented_key_123/);
    expect(r.appliedRules).toContain('arm_ped:unknown_substance:blocked');
  });

  it('только поддержка/ПКТ (без PED-классов) → нет буста и предупреждение', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'tamoxifen', dose: 20 }],
    });
    expect(ctx.medicalFlags).not.toContain('unknown_substance');
    const r = applyArmPedContext({}, ctx);
    expect(r.effective.pedBoostAllowed).toBe(false);
    expect(r.effective.pedDoses).toBeUndefined();
    expect(r.warnings.join(' ')).toMatch(/нет распознанных веществ классов|поддержк/i);
  });

  it('женская безопасность: флаги/предупреждения через существующий модуль, boost не блокируется дозой-порогом', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      ageYears: 26,
      female: true,
      substances: [{ name: 'test_enan', dose: 250, unit: 'мг/нед' }],
    });
    expect(ctx.medicalFlags).toContain('female_risk');
    expect(ctx.femaleSafety?.flags.length).toBeGreaterThan(0);
    const r = applyArmPedContext({}, ctx);
    expect(r.effective.pedBoostAllowed).toBe(true);
    expect(r.warnings.join(' ').toLowerCase()).toMatch(/вирилиз|женск/);
    expect(r.explanations.join(' ')).toMatch(/женск/i);
    expect(armPedSafetyFlags(ctx).some((f) => f.id === 'female_risk')).toBe(true);
  });

  it('взаимодействие: tren + deca → флаг interaction и предупреждение без копирования чужих доз', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [
        { name: 'tren_acet', dose: 200 },
        { name: 'deca', dose: 200 },
      ],
    });
    expect(ctx.medicalFlags).toContain('interaction');
    const r = applyArmPedContext({}, ctx);
    expect(r.warnings.join(' ')).toMatch(/взаимодейств/i);
    expect(r.explanations.join(' ')).toMatch(/pharma-interactions/i);
    const flags = armPedSafetyFlags(ctx);
    expect(flags.some((f) => f.id === 'interaction')).toBe(true);
    // тексты предупреждений ARM не содержат дозовых рекомендаций
    expect(r.warnings.join(' ')).not.toMatch(/мг\/нед|мг\/сут|мкг\/нед|МЕ\/день/i);
  });

  it('детерминизм и безопасность пустого ctx/input', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    const input = { pedDoses: { test_e: 500, tren_a: 200 }, courseIntensity: 'moderate' };
    expect(applyArmPedContext(input, ctx)).toEqual(applyArmPedContext(input, ctx));
    expect(() => applyArmPedContext(undefined, undefined)).not.toThrow();
    expect(() => applyArmPedContext({}, null)).not.toThrow();
    const empty = applyArmPedContext({}, null);
    expect(empty.effective.pedBoostAllowed).toBe(false);
    expect(empty.effective.pedDoses).toBeUndefined();
  });
});

describe('armPedSafetyFlags / тексты: нет рекомендованных доз', () => {
  it('armPedSafetyFlags: cardio с источником Baranov 2026, порядок стабилен', () => {
    const ctx = ctxFor({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'test_enan', dose: 500 }],
    });
    const flags = armPedSafetyFlags(ctx);
    const cardio = flags.find((f) => f.id === 'cardio_warning');
    expect(cardio).toBeDefined();
    expect(cardio?.sourceIds).toEqual(['baranov_2026']);
    expect(cardio?.message).toContain('42881983');
    const none = ctxFor({ status: 'none' });
    expect(armPedSafetyFlags(none)).toEqual([]);
    expect(() => armPedSafetyFlags(null)).not.toThrow();
  });

  it('ни в одном экспортируемом тексте/предупреждении нет шаблонов «рекомендуемая доза»/«мг/нед»', () => {
    const contexts: ArmPedContext[] = [
      ctxFor({ status: 'none' }),
      ctxFor({ status: 'declined' }),
      ctxFor({ status: 'declared', phase: 'off', substances: [{ name: 'test_enan', dose: 500 }] }),
      ctxFor({ status: 'declared', phase: 'pct', substances: [{ name: 'test_enan', dose: 500 }] }),
      ctxFor({ status: 'declared', phase: 'unknown', substances: [{ name: 'test_enan', dose: 500 }] }),
      ctxFor({ status: 'declared', phase: 'on_course', substances: [{ name: 'test_enan', dose: 500 }] }),
      ctxFor({ status: 'declared', phase: 'cruise', substances: [{ name: 'bold_undec', dose: 300 }] }),
      ctxFor({ status: 'declared', phase: 'trt', substances: [{ name: 'test_enan', dose: 125 }] }),
      ctxFor({ status: 'declared', phase: 'on_course', substances: [{ name: 'mystery_xyz', dose: 10 }] }),
      ctxFor({ status: 'declared', phase: 'on_course', ageYears: 17, substances: [{ name: 'test_enan', dose: 500 }] }),
      ctxFor({
        status: 'declared',
        phase: 'on_course',
        ageYears: 26,
        female: true,
        substances: [{ name: 'test_enan', dose: 250 }],
      }),
    ];
    const texts: string[] = [
      ...ARM_PED_SOURCES.map((s) => `${s.title} ${s.url ?? ''}`),
      ...contexts.map((ctx) => allExportedText(ctx, { pedDoses: { test_e: 500 }, courseIntensity: 'heavy' })),
    ];
    const joined = texts.join('\n');
    expect(joined).not.toMatch(/рекомендуем(?:ая|ую|ой)\s+доз/i);
    expect(joined).not.toMatch(/рекомендованн\w*\s+доз/i);
    expect(joined).not.toMatch(/мг\s*\/\s*нед/i);
    expect(joined).not.toMatch(/\d+\s*мг\s*\/\s*сут/i);
  });
});
