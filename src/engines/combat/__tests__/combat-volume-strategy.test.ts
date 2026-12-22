/**
 * combat-volume-strategy.test.ts — C-P1-4 / C-P2-1: чистые правила объёма,
 * недельного масштабирования, типов делода и пресетов прогрессии.
 *
 * Всё это планировочные правила движка, не медицинские нормы: тесты держат
 * границы, монотонность и честные подписи, а не «физиологические пороги».
 */
import { describe, it, expect } from 'vitest';
import {
  volumeGoalBase,
  weekVolumeScale,
  effectiveWeekBudget,
  deloadTypeRules,
  progressionStrategyRule,
  validCalibrationEntry,
  validCalibrationGroups,
  DELOAD_TYPE_RULES,
  PROGRESSION_STRATEGY_RULES,
} from '../combat-volume-strategy';
import { COMBAT_LANDMARKS } from '../combat-volume';

describe('combat-volume-strategy: volumeGoalBase', () => {
  it('MEV < MAV < MRV и совпадает с COMBAT_LANDMARKS[level] + 4 буфера', () => {
    for (const level of ['beginner', 'intermediate', 'advanced', 'enhanced'] as const) {
      const lm = COMBAT_LANDMARKS[level];
      const sum = (metric: 'mev' | 'mav' | 'mrv') => Object.values(lm).reduce((s, v) => s + v[metric], 0) + 4;
      expect(volumeGoalBase(level, 'mev'), `${level} mev`).toBe(sum('mev'));
      expect(volumeGoalBase(level, 'mav'), `${level} mav`).toBe(sum('mav'));
      expect(volumeGoalBase(level, 'mrv'), `${level} mrv`).toBe(sum('mrv'));
      expect(volumeGoalBase(level, 'mev')).toBeLessThan(volumeGoalBase(level, 'mav'));
      expect(volumeGoalBase(level, 'mav')).toBeLessThan(volumeGoalBase(level, 'mrv'));
    }
  });

  it('валидная калибровка подменяет группу, невалидная игнорируется', () => {
    const baseMav = volumeGoalBase('intermediate', 'mav');
    const baseMrv = volumeGoalBase('intermediate', 'mrv');
    const cal = { legs: { mev: 10, mav: 20, mrv: 30 } };
    expect(volumeGoalBase('intermediate', 'mav', cal)).toBe(baseMav + (20 - COMBAT_LANDMARKS.intermediate.legs.mav));
    expect(volumeGoalBase('intermediate', 'mrv', cal)).toBe(baseMrv + (30 - COMBAT_LANDMARKS.intermediate.legs.mrv));
    // порядок mev<=mav<=mrv нарушен / отрицательное / NaN — ориентир уровня
    expect(volumeGoalBase('intermediate', 'mav', { legs: { mev: 20, mav: 10, mrv: 30 } })).toBe(baseMav);
    expect(volumeGoalBase('intermediate', 'mav', { legs: { mev: -1, mav: 10, mrv: 30 } })).toBe(baseMav);
    expect(volumeGoalBase('intermediate', 'mav', { legs: { mev: NaN, mav: 10, mrv: 30 } })).toBe(baseMav);
    // группа вне ориентиров уровня не добавляет объём
    expect(volumeGoalBase('intermediate', 'mav', { unknown_group: { mev: 1, mav: 50, mrv: 100 } })).toBe(baseMav);
  });

  it('validCalibrationEntry/validCalibrationGroups отсекают мусор', () => {
    expect(validCalibrationEntry({ mev: 0, mav: 0, mrv: 0 })).toEqual({ mev: 0, mav: 0, mrv: 0 });
    expect(validCalibrationEntry({ mev: 1, mav: 1, mrv: 1 })).toEqual({ mev: 1, mav: 1, mrv: 1 });
    expect(validCalibrationEntry({ mev: 1, mav: 1, mrv: 0 })).toBeNull();
    expect(validCalibrationEntry({ mev: 1, mav: Infinity, mrv: 3 })).toBeNull();
    expect(validCalibrationEntry(null)).toBeNull();
    expect(
      validCalibrationGroups('intermediate', {
        legs: { mev: 10, mav: 20, mrv: 30 },
        push: { mev: 1, mav: 0, mrv: 5 },
        pull: { mev: 5, mav: 10, mrv: 15 },
      }),
    ).toEqual(['legs', 'pull']);
    expect(validCalibrationGroups('intermediate', null)).toEqual([]);
  });

  it('out-of-range калибровка клампится [0, 40]; порядок после клампа и отрицательные отсекаются', () => {
    expect(validCalibrationEntry({ mev: 50, mav: 60, mrv: 80 })).toEqual({ mev: 40, mav: 40, mrv: 40 });
    expect(validCalibrationEntry({ mev: 8, mav: 50, mrv: 80 })).toEqual({ mev: 8, mav: 40, mrv: 40 });
    expect(validCalibrationEntry({ mev: '8', mav: '12', mrv: '18' })).toEqual({ mev: 8, mav: 12, mrv: 18 });
    expect(validCalibrationEntry({ mev: 1, mav: 45, mrv: 30 })).toBeNull();
    const baseMav = volumeGoalBase('intermediate', 'mav');
    const lm = COMBAT_LANDMARKS.intermediate.legs.mav;
    expect(volumeGoalBase('intermediate', 'mav', { legs: { mev: 50, mav: 60, mrv: 80 } })).toBe(baseMav + (40 - lm));
  });
});

describe('combat-volume-strategy: weekVolumeScale / effectiveWeekBudget', () => {
  it('off/off → 1; делод/тапер/реализация → 1 даже при рампе и волне', () => {
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'off', 'off')).toBe(1);
    expect(weekVolumeScale(3, 6, 'power', false, false)).toBe(1);
    for (const ramp of ['linear', 'step'] as const) {
      for (const wave of ['weekly', 'biweekly'] as const) {
        expect(weekVolumeScale(2, 6, 'deload', true, false, ramp, wave)).toBe(1);
        expect(weekVolumeScale(6, 6, 'taper', false, true, ramp, wave)).toBe(1);
        expect(weekVolumeScale(6, 6, 'realization', false, false, ramp, wave)).toBe(1);
      }
    }
  });

  it('linear: 0.85 на первой неделе → 1.0 на последней, монотонно', () => {
    const first = weekVolumeScale(1, 6, 'gpp', false, false, 'linear', 'off');
    const last = weekVolumeScale(6, 6, 'power', false, false, 'linear', 'off');
    expect(first).toBeCloseTo(0.85, 5);
    expect(last).toBeCloseTo(1, 5);
    let prev = 0;
    for (let w = 1; w <= 6; w++) {
      const s = weekVolumeScale(w, 6, 'gpp', false, false, 'linear', 'off');
      expect(s).toBeGreaterThanOrEqual(0.85);
      expect(s).toBeLessThanOrEqual(1);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
  });

  it('step: первая половина 0.88, вторая 1.0', () => {
    for (let w = 1; w <= 3; w++) expect(weekVolumeScale(w, 6, 'gpp', false, false, 'step', 'off')).toBe(0.88);
    for (let w = 4; w <= 6; w++) expect(weekVolumeScale(w, 6, 'power', false, false, 'step', 'off')).toBe(1);
    expect(weekVolumeScale(1, 5, 'gpp', false, false, 'step', 'off')).toBe(0.88);
    expect(weekVolumeScale(3, 5, 'power', false, false, 'step', 'off')).toBe(0.88);
    expect(weekVolumeScale(4, 5, 'power', false, false, 'step', 'off')).toBe(1);
  });

  it('wave: weekly — нечётные 0.9 / чётные 1.0; biweekly — двухнедельные блоки 0.9 / 1.0', () => {
    for (let w = 1; w <= 6; w++) {
      expect(weekVolumeScale(w, 6, 'gpp', false, false, 'off', 'weekly')).toBe(w % 2 === 1 ? 0.9 : 1);
    }
    // biweekly: недели 1–2 первого блока ×0.9, недели 3–4 ×1.0, недели 5–6 снова ×0.9
    const biweekly = [0.9, 0.9, 1, 1, 0.9, 0.9];
    for (let w = 1; w <= 6; w++) {
      expect(weekVolumeScale(w, 6, 'gpp', false, false, 'off', 'biweekly')).toBe(biweekly[w - 1]);
    }
    // weekly и biweekly действительно различаются
    expect(weekVolumeScale(2, 6, 'gpp', false, false, 'off', 'weekly')).toBe(1);
    expect(weekVolumeScale(2, 6, 'gpp', false, false, 'off', 'biweekly')).toBe(0.9);
    expect(weekVolumeScale(3, 6, 'power', false, false, 'off', 'weekly')).toBe(0.9);
    expect(weekVolumeScale(3, 6, 'power', false, false, 'off', 'biweekly')).toBe(1);
    // обе волны остаются в [0.8, 1]; off/off = 1; делод/тапер по-прежнему пропускают волну
    for (const wave of ['weekly', 'biweekly'] as const) {
      for (let w = 1; w <= 12; w++) {
        const s = weekVolumeScale(w, 12, 'gpp', false, false, 'off', wave);
        expect(s, `${wave} w${w}`).toBeGreaterThanOrEqual(0.8);
        expect(s, `${wave} w${w}`).toBeLessThanOrEqual(1);
      }
      expect(weekVolumeScale(2, 6, 'deload', true, false, 'off', wave)).toBe(1);
      expect(weekVolumeScale(6, 6, 'taper', false, true, 'off', wave)).toBe(1);
    }
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'off', 'off')).toBe(1);
  });

  it('произведение рампы и волны клампится в [0.8, 1]', () => {
    for (const ramp of ['off', 'linear', 'step'] as const) {
      for (const wave of ['off', 'weekly', 'biweekly'] as const) {
        for (let w = 1; w <= 12; w++) {
          const s = weekVolumeScale(w, 12, 'gpp', false, false, ramp, wave);
          expect(s, `${ramp}/${wave} w${w}`).toBeGreaterThanOrEqual(0.8);
          expect(s).toBeLessThanOrEqual(1);
        }
      }
    }
    // linear(нед 1)=0.85 × weekly(нед 1)=0.9 = 0.765 → пол 0.8
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'linear', 'weekly')).toBe(0.8);
    // step(0.88) × 0.9 = 0.792 → пол 0.8
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'step', 'biweekly')).toBe(0.8);
  });

  it('effectiveWeekBudget применяет множитель и держит NaN-гард', () => {
    expect(effectiveWeekBudget(100, 1)).toBe(100);
    expect(effectiveWeekBudget(100, 0.9)).toBe(90);
    expect(effectiveWeekBudget(100, 0.85)).toBe(85);
    expect(effectiveWeekBudget(81, 0.8)).toBe(65);
    expect(effectiveWeekBudget(Number.NaN, 0.9)).toBe(0);
    expect(effectiveWeekBudget(100, Number.NaN)).toBe(100);
  });
});

describe('combat-volume-strategy: deloadTypeRules', () => {
  it('таблица типов делода соответствует спецификации', () => {
    expect(DELOAD_TYPE_RULES.standard).toMatchObject({ setsMult: 1, rirFloor: null, weightMult: 1 });
    expect(DELOAD_TYPE_RULES.pump).toMatchObject({ setsMult: 0.7, rirFloor: 3, weightMult: 0.85 });
    expect(DELOAD_TYPE_RULES.neural).toMatchObject({ setsMult: 0.55, rirFloor: 3, weightMult: 0.95 });
    expect(DELOAD_TYPE_RULES.full_rest).toMatchObject({ setsMult: 0.35, rirFloor: 4, weightMult: 0.6 });
    expect(DELOAD_TYPE_RULES.mini).toMatchObject({ setsMult: 0.8, rirFloor: 3, weightMult: 0.9 });
    for (const key of ['pump', 'neural', 'full_rest', 'mini'] as const) {
      expect(deloadTypeRules(key).note.length).toBeGreaterThan(10);
      expect(deloadTypeRules(key).note).toContain('пресет');
    }
    expect(deloadTypeRules('full_rest').note).toMatch(/минимум структуры/i);
    expect(deloadTypeRules(undefined)).toEqual(DELOAD_TYPE_RULES.standard);
    expect(deloadTypeRules('unknown')).toEqual(DELOAD_TYPE_RULES.standard);
  });
});

describe('combat-volume-strategy: progressionStrategyRule', () => {
  it('пресеты честно описывают семантику и не выдумывают медицинских норм', () => {
    expect(PROGRESSION_STRATEGY_RULES.standard.timeBasedBump).toBe(true);
    expect(PROGRESSION_STRATEGY_RULES.standard.note).toMatch(/\+2%\/2 нед/);
    expect(PROGRESSION_STRATEGY_RULES.standard.note).toMatch(/дневник/i);
    for (const s of ['double', 'wave', 'block'] as const) {
      const r = progressionStrategyRule(s);
      expect(r.id).toBe(s);
      expect(r.timeBasedBump).toBe(false);
      expect(r.diaryFact).toBe(true);
      expect(r.note).toContain('пресет');
    }
    expect(progressionStrategyRule('double').note).toMatch(/дневник/i);
    expect(progressionStrategyRule('wave').note).toMatch(/чётн/i);
    expect(progressionStrategyRule('block').note).toMatch(/фаз/i);
    expect(progressionStrategyRule(undefined)).toEqual(PROGRESSION_STRATEGY_RULES.standard);
    expect(progressionStrategyRule('unknown')).toEqual(PROGRESSION_STRATEGY_RULES.standard);
  });
});
