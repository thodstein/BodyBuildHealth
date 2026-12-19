import { describe, it, expect } from 'vitest';
import {
  armPainMonitor,
  armPainMonitorNote,
  ARM_PAIN_MONITOR_THRESHOLDS,
  ARM_PAIN_MONITOR_DISCLAIMER,
} from '../arm-pain-monitor.engine';
import { armPainMonitor as fromIndex } from '../index';
import { SourceFileReader } from './helpers/source-reader';

describe('arm-pain-monitor: 24/48ч правило Silbernagel/BB', () => {
  it('ok на границе: во время 5, утро 4; shouldTrain=true', () => {
    const r = armPainMonitor({ painDuring: 5, painNextMorning: 4, day: 'training' });
    expect(r.verdict).toBe('ok');
    expect(r.shouldTrain).toBe(true);
    expect(r.nextStep).toMatch(/Можно по плану|прогресс/i);
    expect(r.recommendation).toMatch(/не диагноз/i);
    expect(r.reasons.join(' ')).toContain('5/10');
  });

  it('ok: во время 3, утро не замерено (как BB green, с честной пометкой)', () => {
    const r = armPainMonitor({ painDuring: 3 });
    expect(r.verdict).toBe('ok');
    expect(r.shouldTrain).toBe(true);
    expect(r.reasons.join(' ')).toMatch(/утро не замерено/i);
  });

  it('caution: «во время» не замерено — правило неполное (жёлтый BB)', () => {
    const r = armPainMonitor({ painNextMorning: 2, day: 'training' });
    expect(r.verdict).toBe('caution');
    expect(r.shouldTrain).toBe(true);
    expect(r.nextStep).toMatch(/Удержать объём и вес/i);
    expect(r.reasons.join(' ')).toMatch(/не замерено/i);
  });

  it('deload: боль во время >5/10', () => {
    const r = armPainMonitor({ painDuring: 6, painNextMorning: 2 });
    expect(r.verdict).toBe('deload');
    expect(r.shouldTrain).toBe(true);
    expect(r.nextStep).toMatch(/≤3\/10/);
    expect(r.reasons.join(' ')).toMatch(/> 5/);
  });

  it('deload: боль на утро ≥5/10 (граница Silbernagel <5)', () => {
    const r = armPainMonitor({ painDuring: 3, painNextMorning: 5 });
    expect(r.verdict).toBe('deload');
    expect(r.shouldTrain).toBe(true);
    expect(r.reasons.join(' ')).toMatch(/≥ 5/);
  });

  it('утро 4/10 — не deload', () => {
    const r = armPainMonitor({ painDuring: 3, painNextMorning: 4 });
    expect(r.verdict).not.toBe('deload');
    expect(r.verdict).toBe('ok');
  });

  it('deload: боль до тренировки ≥5/10 (как утренний замер 24ч)', () => {
    const r = armPainMonitor({ painBefore: 5, painDuring: 3, painNextMorning: 2 });
    expect(r.verdict).toBe('deload');
    expect(r.reasons.join(' ')).toMatch(/до тренировки/i);
  });

  it('stop: ночная/резкая боль — красный флаг до цифр', () => {
    const night = armPainMonitor({ painDuring: 1, painNextMorning: 1, nightPain: true });
    expect(night.verdict).toBe('stop');
    expect(night.shouldTrain).toBe(false);
    expect(night.reasons.join(' ')).toMatch(/ночная/i);
    const sharp = armPainMonitor({ sharp: true });
    expect(sharp.verdict).toBe('stop');
    expect(sharp.shouldTrain).toBe(false);
  });

  it('no_data: пусто → честный no_data, shouldTrain=false, без выдуманного ok', () => {
    const r = armPainMonitor({});
    expect(r.verdict).toBe('no_data');
    expect(r.shouldTrain).toBe(false);
    expect(r.reasons.join(' ')).toMatch(/нет данных|не заполнен/i);
    expect(r.nextStep).toMatch(/Заполнить/i);
    expect(armPainMonitorNote(r)).toMatch(/нет данных/i);
    expect(armPainMonitorNote(null)).toBe('');
  });

  it('день отдыха: вердикт считается, но shouldTrain=false и nextStep говорит про отдых', () => {
    const r = armPainMonitor({ painDuring: 2, painNextMorning: 1, day: 'rest' });
    expect(r.verdict).toBe('ok');
    expect(r.shouldTrain).toBe(false);
    expect(r.nextStep).toMatch(/День отдыха/i);
    expect(r.reasons.join(' ')).toMatch(/день отдыха/i);
  });

  it('painScale: шкала 100 приводится к 0–10 без новых порогов', () => {
    const ok = armPainMonitor({ painDuring: 50, painNextMorning: 20, painScale: 100 });
    expect(ok.verdict).toBe('ok');
    expect(ok.reasons.join(' ')).toMatch(/приведена к 0–10/);
    const deload = armPainMonitor({ painDuring: 60, painNextMorning: 20, painScale: 100 });
    expect(deload.verdict).toBe('deload');
    const badScale = armPainMonitor({ painDuring: 2, painScale: 0 });
    expect(badScale.verdict).toBe('ok');
    expect(badScale.reasons.join(' ')).toMatch(/некорректен/i);
  });

  it('no_data не теряет предупреждение о некорректной painScale', () => {
    for (const bad of [0, -5, 'abc', Infinity, NaN] as any[]) {
      const r = armPainMonitor({ painScale: bad });
      expect(r.verdict).toBe('no_data');
      expect(r.reasons.join(' ')).toMatch(/некорректен/i);
      expect(r.reasons.join(' ')).toMatch(/нет данных|Данных боли нет/i);
    }
    const withPain = armPainMonitor({ painDuring: 2, painScale: 'abc' as any });
    expect(withPain.verdict).toBe('ok');
    expect(withPain.reasons.join(' ')).toMatch(/некорректен/i);
  });

  it('значения >10 клампятся и не ломают правило', () => {
    expect(armPainMonitor({ painDuring: 12, painNextMorning: 2 }).verdict).toBe('deload');
    expect(armPainMonitor({ painDuring: -5, painNextMorning: 2 }).verdict).toBe('ok');
  });

  it('детерминизм и пороги = BB (5/10, <5 утром)', () => {
    const input = { painBefore: 2, painDuring: 5, painNextMorning: 4, day: 'training' };
    const a = armPainMonitor(input);
    const b = armPainMonitor(input);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(ARM_PAIN_MONITOR_THRESHOLDS.duringOkMax).toBe(5);
    expect(ARM_PAIN_MONITOR_THRESHOLDS.morningOkBelow).toBe(5);
    expect(ARM_PAIN_MONITOR_THRESHOLDS.scaleMax).toBe(10);
  });

  it('note содержит русский вердикт и nextStep; дисклеймер — не диагноз + врач', () => {
    const r = armPainMonitor({ painDuring: 3, painNextMorning: 2 });
    const note = armPainMonitorNote(r);
    expect(note).toContain('Боль-мониторинг ARM');
    expect(note).toContain('[норма]');
    expect(note).not.toContain('[ok]');
    expect(note).toContain(r.nextStep);
    expect(armPainMonitorNote(armPainMonitor({ painNextMorning: 2 }))).toContain('[осторожно]');
    expect(armPainMonitorNote(armPainMonitor({ painDuring: 6, painNextMorning: 2 }))).toContain('[разгрузка]');
    expect(armPainMonitorNote(armPainMonitor({ nightPain: true }))).toContain('[стоп-нагрузка]');
    expect(ARM_PAIN_MONITOR_DISCLAIMER).toMatch(/не диагноз/i);
    expect(ARM_PAIN_MONITOR_DISCLAIMER).toMatch(/врач/i);
  });

  it('экспорт из index.ts и отсутствие Date.now/Math.random', () => {
    expect(fromIndex).toBe(armPainMonitor);
    const src = new SourceFileReader('src/engines/arm/arm-pain-monitor.engine.ts').text;
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/Math\.random\s*\(/);
    expect(src).toMatch(/Silbernagel/i);
  });
});
