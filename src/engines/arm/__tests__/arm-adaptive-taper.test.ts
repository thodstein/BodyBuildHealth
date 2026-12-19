import { describe, expect, it } from 'vitest';
import { buildArmAdaptiveTaper, ARM_ADAPTIVE_TAPER_MULTIPLIERS } from '../arm-adaptive-taper.engine';
import type { ArmReadinessResult, ArmReadinessStatus } from '../arm-readiness.engine';
import { SourceFileReader } from './helpers/source-reader';

function readiness(status: ArmReadinessStatus): ArmReadinessResult {
  return {
    status,
    action: status === 'red' ? 'hold' : status === 'yellow' ? 'modify' : 'proceed',
    score: status === 'red' ? 40 : status === 'yellow' ? 70 : status === 'green' ? 100 : null,
    signalCount: 1,
    signals: [],
    reasons: [],
    recommendation: '',
    adjustment: { volumeMult: 1, rirShift: 0, restDays: 0 },
    adjustmentApplied: false,
  };
}

const LABEL = 'практика/эвристика, не медицинская норма';

describe('arm-adaptive-taper: standard (green / нет данных)', () => {
  it('green + ACWR в норме → standard, weeks=baseWeeks, множители 1/1, rationale с входами и меткой', () => {
    const r = buildArmAdaptiveTaper({
      readiness: readiness('green'),
      acwr: 1.2,
      baseWeeks: 2,
      weeksUntilMeet: 5,
    });
    expect(r.mode).toBe('standard');
    expect(r.weeks).toBe(2);
    expect(r.volumeMult).toBe(1);
    expect(r.intensityMult).toBe(1);
    expect(r.notes.length).toBeGreaterThan(0);
    expect(r.rationale.join('\n')).toContain(LABEL);
    expect(r.rationale.join('\n')).toContain('зелёная');
    expect(r.rationale.join('\n')).toContain('ACWR 1.2 (зона ACWR: норма)');
    expect(r.rationale.join('\n')).toContain('базовое окно 2 нед');
  });

  it('пустой вход → standard, weeks=1, множители 1/1, честная заметка «нет данных готовности/ACWR»', () => {
    const r = buildArmAdaptiveTaper({});
    expect(r.mode).toBe('standard');
    expect(r.weeks).toBe(1);
    expect(r.volumeMult).toBe(1);
    expect(r.intensityMult).toBe(1);
    expect(r.notes.join('\n')).toContain('нет данных готовности/ACWR — стандартный тейпер');
    expect(r.rationale.join('\n')).toContain(LABEL);
  });

  it('готовность неизвестна, но ACWR в норме → standard 1/1 и заметка «тейпер по ACWR (зона ACWR: норма)»', () => {
    const r = buildArmAdaptiveTaper({ acwr: 1.2, baseWeeks: 2 });
    expect(r.mode).toBe('standard');
    expect(r.weeks).toBe(2);
    expect(r.volumeMult).toBe(1);
    expect(r.intensityMult).toBe(1);
    expect(r.notes.join('\n')).toContain('нет данных готовности — тейпер по ACWR (зона ACWR: норма)');
    expect(r.notes.join('\n')).not.toContain('нет данных готовности/ACWR');
    expect(r.rationale.join('\n')).toContain('неизвестна');
    expect(r.rationale.join('\n')).toContain('ACWR 1.2 (зона ACWR: норма)');
  });
});

describe('arm-adaptive-taper: yellow / red / extended', () => {
  it('yellow → deload с мягким срезом объёма и интенсивности', () => {
    const r = buildArmAdaptiveTaper({ readiness: readiness('yellow'), acwr: 1.1, baseWeeks: 3 });
    expect(r.mode).toBe('deload');
    expect(r.weeks).toBe(3);
    expect(r.volumeMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.volumeMult);
    expect(r.intensityMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.intensityMult);
    expect(r.volumeMult).toBeCloseTo(0.85, 5);
    expect(r.intensityMult).toBeCloseTo(0.95, 5);
    expect(r.volumeMult).toBeLessThan(1);
    expect(r.intensityMult).toBeLessThan(1);
    expect(r.notes.join('\n')).toContain('жёлтая');
    expect(r.rationale.join('\n')).toContain('жёлтая');
    expect(r.rationale.join('\n')).not.toContain('yellow');
    expect(r.rationale.join('\n')).toContain(LABEL);
  });

  it('red без elevated ACWR → hold с сильным срезом и проверкой симптомов', () => {
    for (const input of [
      { readiness: readiness('red'), baseWeeks: 2 },
      { readiness: readiness('red'), acwr: 1.1, baseWeeks: 2 },
    ]) {
      const r = buildArmAdaptiveTaper(input);
      expect(r.mode).toBe('hold');
      expect(r.weeks).toBe(2);
      expect(r.volumeMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.hold.volumeMult);
      expect(r.intensityMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.hold.intensityMult);
      expect(r.volumeMult).toBeLessThan(1);
      expect(r.intensityMult).toBeLessThan(1);
      expect(r.notes.join('\n')).toContain('режим «удержание»');
      expect(r.rationale.join('\n')).toContain('красная');
      expect(r.rationale.join('\n')).not.toContain(' red');
      expect(r.rationale.join('\n')).toContain(LABEL);
    }
  });

  it('red + elevated ACWR (caution/danger) → deload, множители снижены', () => {
    for (const acwr of [1.35, 1.5, 1.9]) {
      const r = buildArmAdaptiveTaper({ readiness: readiness('red'), acwr, baseWeeks: 2 });
      expect(r.mode).toBe('deload');
      expect(r.volumeMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.deloadStrong.volumeMult);
      expect(r.intensityMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.deloadStrong.intensityMult);
      expect(r.volumeMult).toBeLessThan(1);
      expect(r.intensityMult).toBeLessThan(1);
      expect(r.notes.join('\n')).toContain('ACWR');
      expect(r.rationale.join('\n')).toContain('красная');
      expect(r.rationale.join('\n')).toContain('ACWR');
      expect(r.rationale.join('\n')).toContain(LABEL);
    }
  });

  it('green + ACWR caution → extended (+1 неделя, множители 1/1); danger → deload со срезом; ok → standard', () => {
    const caution = buildArmAdaptiveTaper({ readiness: readiness('green'), acwr: 1.4, baseWeeks: 2 });
    expect(caution.mode).toBe('extended');
    expect(caution.weeks).toBe(3);
    expect(caution.volumeMult).toBe(1);
    expect(caution.intensityMult).toBe(1);
    expect(caution.notes.join('\n')).toContain('растянут');
    expect(caution.rationale.join('\n')).toContain('осторожно');
    expect(caution.rationale.join('\n')).not.toContain('caution');

    const danger = buildArmAdaptiveTaper({ readiness: readiness('green'), acwr: 1.5, baseWeeks: 2 });
    expect(danger.mode).toBe('deload');
    expect(danger.weeks).toBe(2);
    expect(danger.volumeMult).toBeLessThan(1);
    expect(danger.intensityMult).toBeLessThan(1);
    expect(danger.rationale.join('\n')).toContain('опасно');
    expect(danger.rationale.join('\n')).not.toContain('danger');

    const ok = buildArmAdaptiveTaper({ readiness: readiness('green'), acwr: 1.29, baseWeeks: 2 });
    expect(ok.mode).toBe('standard');
    expect(ok.weeks).toBe(2);
    expect(ok.volumeMult).toBe(1);
    expect(ok.intensityMult).toBe(1);
  });

  it('extended не превышает 4 недели; ACWR без readiness тоже влияет на режим', () => {
    const capped = buildArmAdaptiveTaper({ readiness: readiness('green'), acwr: 1.4, baseWeeks: 4 });
    expect(capped.mode).toBe('extended');
    expect(capped.weeks).toBe(4);
    expect(capped.notes.join('\n')).toContain('максимуме 4');
    expect(capped.rationale.join('\n')).toContain(LABEL);

    const cautionUnknown = buildArmAdaptiveTaper({ acwr: 1.4, baseWeeks: 2 });
    expect(cautionUnknown.mode).toBe('extended');
    expect(cautionUnknown.weeks).toBe(3);
    expect(cautionUnknown.rationale.join('\n')).toContain('неизвестна');

    const dangerUnknown = buildArmAdaptiveTaper({ acwr: 1.7, baseWeeks: 2 });
    expect(dangerUnknown.mode).toBe('deload');
    expect(dangerUnknown.volumeMult).toBeLessThan(1);
    expect(dangerUnknown.intensityMult).toBeLessThan(1);
    expect(dangerUnknown.rationale.join('\n')).toContain(LABEL);
  });
});

describe('arm-adaptive-taper: weeksUntilMeet и baseWeeks', () => {
  it('weeksUntilMeet < weeks → окно ужато, режим и множители готовности/ACWR сохраняются, заметка', () => {
    const r = buildArmAdaptiveTaper({
      readiness: readiness('green'),
      acwr: 1.4,
      baseWeeks: 3,
      weeksUntilMeet: 2,
    });
    // extended дал бы 4 нед, но до старта 2 — clamp до 2, режим extended сохранён
    expect(r.mode).toBe('extended');
    expect(r.weeks).toBe(2);
    expect(r.volumeMult).toBe(1);
    expect(r.intensityMult).toBe(1);
    expect(r.notes.join('\n')).toContain('до старта 2 нед — окно ужато с 4 до 2 нед');
    expect(r.rationale.join('\n')).toContain('до старта 2 нед < 4');
    expect(r.rationale.join('\n')).not.toContain('weeksUntilMeet');

    const redSoon = buildArmAdaptiveTaper({
      readiness: readiness('red'),
      baseWeeks: 3,
      weeksUntilMeet: 1,
    });
    expect(redSoon.mode).toBe('hold');
    expect(redSoon.weeks).toBe(1);
    expect(redSoon.volumeMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.hold.volumeMult);
    expect(redSoon.intensityMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.hold.intensityMult);
    expect(redSoon.volumeMult).toBeLessThan(1);
    expect(redSoon.intensityMult).toBeLessThan(1);
    expect(redSoon.notes.join('\n')).toContain('до старта 1 нед — окно ужато с 3 до 1 нед');
    expect(redSoon.notes.join('\n')).toContain('режим «удержание»');
    expect(redSoon.notes.join('\n')).toContain('множители готовности/ACWR сохранены');
    expect(redSoon.rationale.join('\n')).toContain('режим «удержание» сохранён');
    expect(redSoon.rationale.join('\n')).toContain(LABEL);
  });

  it('weeksUntilMeet ≥ weeks → окно не меняется; weeksUntilMeet < 1 → минимум 1 неделя', () => {
    const fits = buildArmAdaptiveTaper({
      readiness: readiness('green'),
      acwr: 1.4,
      baseWeeks: 2,
      weeksUntilMeet: 5,
    });
    expect(fits.mode).toBe('extended');
    expect(fits.weeks).toBe(3);
    expect(fits.notes.join('\n')).toContain('помещается');

    const zero = buildArmAdaptiveTaper({
      readiness: readiness('green'),
      baseWeeks: 2,
      weeksUntilMeet: 0,
    });
    expect(zero.mode).toBe('standard');
    expect(zero.weeks).toBe(1);
    expect(zero.notes.join('\n')).toContain('окно ужато с 2 до 1 нед');

    const fraction = buildArmAdaptiveTaper({
      readiness: readiness('green'),
      baseWeeks: 2,
      weeksUntilMeet: 0.5,
    });
    expect(fraction.mode).toBe('standard');
    expect(fraction.weeks).toBe(1);
    expect(fraction.notes.join('\n')).toContain('окно ужато с 2 до 1 нед');
  });

  it('инвариант: mode standard ⇒ volumeMult=1 и intensityMult=1 для любого входа', () => {
    const cases: any[] = [
      {},
      { acwr: 1.2 },
      { readiness: readiness('green'), acwr: 1.2 },
      { readiness: readiness('green') },
      { readiness: readiness('green'), acwr: 1.2, weeksUntilMeet: 0 },
      { readiness: readiness('yellow'), acwr: 1.1, weeksUntilMeet: 1 },
      { readiness: readiness('red'), weeksUntilMeet: 1 },
      { readiness: readiness('red'), acwr: 1.6, weeksUntilMeet: 1 },
      { readiness: readiness('green'), acwr: 1.4, baseWeeks: 3, weeksUntilMeet: 2 },
      { acwr: 1.4, baseWeeks: 2, weeksUntilMeet: 1 },
      { acwr: 1.7, baseWeeks: 2, weeksUntilMeet: 1 },
    ];
    let sawStandard = false;
    for (const input of cases) {
      const r = buildArmAdaptiveTaper(input);
      if (r.mode === 'standard') {
        sawStandard = true;
        expect(r.volumeMult).toBe(1);
        expect(r.intensityMult).toBe(1);
      }
    }
    expect(sawStandard).toBe(true);
  });

  it('baseWeeks clamp 1..4; default 1; битые значения → 1', () => {
    expect(buildArmAdaptiveTaper({ baseWeeks: 0 }).weeks).toBe(1);
    expect(buildArmAdaptiveTaper({ baseWeeks: 99 }).weeks).toBe(4);
    expect(buildArmAdaptiveTaper({ baseWeeks: 2.6 }).weeks).toBe(3);
    expect(buildArmAdaptiveTaper({ baseWeeks: -3 }).weeks).toBe(1);
    expect(buildArmAdaptiveTaper({ baseWeeks: Number.NaN }).weeks).toBe(1);
    expect(buildArmAdaptiveTaper({ baseWeeks: 'abc' as any }).weeks).toBe(1);
    expect(buildArmAdaptiveTaper({ baseWeeks: null }).weeks).toBe(1);
    expect(buildArmAdaptiveTaper({ baseWeeks: '2' as any }).weeks).toBe(2);
  });
});

describe('arm-adaptive-taper: битый вход, детерминизм, чистота', () => {
  it('битый/пустой вход безопасен: не бросает, возвращает валидный результат с меткой эвристики', () => {
    const cases: any[] = [
      null,
      undefined,
      {},
      { readiness: null, acwr: null, weeksUntilMeet: null, baseWeeks: null },
      { readiness: {} },
      { readiness: { status: 'bogus' } },
      { readiness: 'green' },
      { readiness: { status: 'green' } },
      { acwr: Number.NaN, weeksUntilMeet: Number.NaN, baseWeeks: Number.NaN },
      { acwr: Infinity, weeksUntilMeet: -5 },
      { acwr: 'oops', weeksUntilMeet: 'soon', baseWeeks: {} },
      { acwr: -2, weeksUntilMeet: -1, baseWeeks: [] },
    ];
    for (const input of cases) {
      const r = buildArmAdaptiveTaper(input);
      expect(['standard', 'deload', 'hold', 'extended']).toContain(r.mode);
      expect(Number.isFinite(r.weeks)).toBe(true);
      expect(r.weeks).toBeGreaterThanOrEqual(1);
      expect(r.weeks).toBeLessThanOrEqual(4);
      expect(Number.isFinite(r.volumeMult)).toBe(true);
      expect(Number.isFinite(r.intensityMult)).toBe(true);
      expect(r.volumeMult).toBeGreaterThan(0);
      expect(r.volumeMult).toBeLessThanOrEqual(1);
      expect(r.intensityMult).toBeGreaterThan(0);
      expect(r.intensityMult).toBeLessThanOrEqual(1);
      expect(r.notes.length).toBeGreaterThan(0);
      expect(r.rationale.length).toBeGreaterThan(0);
      expect(r.rationale.join('\n')).toContain(LABEL);
    }

    const expectedStandard = { mode: 'standard', weeks: 1, volumeMult: 1, intensityMult: 1 };
    expect(buildArmAdaptiveTaper(null)).toMatchObject(expectedStandard);
    expect(buildArmAdaptiveTaper(undefined)).toMatchObject(expectedStandard);
    expect(buildArmAdaptiveTaper({ readiness: { status: 'bogus' } as any })).toMatchObject(expectedStandard);
    expect(buildArmAdaptiveTaper({ acwr: Infinity, weeksUntilMeet: -5 })).toMatchObject(expectedStandard);
    expect(buildArmAdaptiveTaper({ acwr: -2, weeksUntilMeet: -1, baseWeeks: [] as any })).toMatchObject(
      expectedStandard,
    );
  });

  it('детерминизм: одинаковый вход → идентичный результат', () => {
    const input = {
      readiness: readiness('yellow'),
      acwr: 1.42,
      weeksUntilMeet: 4,
      baseWeeks: 3,
    };
    const a = buildArmAdaptiveTaper(input);
    const b = buildArmAdaptiveTaper(input);
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.volumeMult).toBe(ARM_ADAPTIVE_TAPER_MULTIPLIERS.deload.volumeMult);
  });

  it('тексты notes/rationale — читаемая русская речь без имён переменных и файлов', () => {
    const cases: any[] = [
      {},
      { readiness: readiness('green'), acwr: 1.2, baseWeeks: 2, weeksUntilMeet: 5 },
      { readiness: readiness('green'), acwr: 1.4, baseWeeks: 4 },
      { readiness: readiness('green'), acwr: 1.6, baseWeeks: 2, weeksUntilMeet: 1 },
      { readiness: readiness('yellow'), acwr: 1.1, baseWeeks: 3 },
      { readiness: readiness('red'), baseWeeks: 2 },
      { readiness: readiness('red'), acwr: 1.7, baseWeeks: 2 },
      { acwr: 1.4, baseWeeks: 2 },
    ];
    for (const input of cases) {
      const r = buildArmAdaptiveTaper(input);
      const text = [...r.notes, ...r.rationale].join('\n');
      expect(text).not.toMatch(/baseWeeks|volumeMult|intensityMult|weeksUntilMeet|arm-acwr|arm-readiness|Base-окно/);
      expect(text).not.toMatch(
        /зона (?:ok|caution|danger)\b|режим (?:standard|deload|hold|extended)\b|→ (?:standard|deload|extended|hold)\b/,
      );
      expect(text).not.toMatch(/\b(?:green|yellow|red)\b/);
    }
    const green = buildArmAdaptiveTaper({ readiness: readiness('green'), acwr: 1.2, baseWeeks: 2, weeksUntilMeet: 5 });
    expect(green.notes.join('\n')).toContain('режим «стандартный»');
    expect(green.rationale.join('\n')).toContain('Входы: готовность зелёная');
    expect(green.rationale.join('\n')).toContain('базовое окно 2 нед');
  });

  it('чистота: нет Date.now/Math.random; экспорт добавлен в баррель', () => {
    const src = new SourceFileReader('src/engines/arm/arm-adaptive-taper.engine.ts').text;
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bDate\.now\b|Math\.random\s*\(/);
    const barrel = new SourceFileReader('src/engines/arm/index.ts').text;
    expect(barrel).toContain("export * from './arm-adaptive-taper.engine';");
  });
});
