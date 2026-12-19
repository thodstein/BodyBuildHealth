import { describe, it, expect } from 'vitest';
import {
  planAttempts,
  scorePlatform,
  platformRotationForWeek,
  platformWrFor,
  platformIsInternal,
  platformPctUnit,
  platformRefLabel,
  platformWrRef,
} from '../arm-platform.engine';

describe('arm-platform (эпик J)', () => {
  it('попытки 90/96/102%', () => {
    expect(planAttempts(100)).toEqual([90, 96, 102]);
    expect(planAttempts(0)).toEqual([]);
  });
  it('лучшая + %WR', () => {
    const r = scorePlatform({
      implement: 'rolling_thunder',
      sex: 'male',
      attempts: [
        { attempt: 1, weightKg: 90, success: true },
        { attempt: 2, weightKg: 100, success: true },
        { attempt: 3, weightKg: 110, success: false },
      ],
    });
    expect(r.bestKg).toBe(100);
    expect(r.wrPct).toBeCloseTo((100 / 130.5) * 100, 0);
    expect(r.attemptsUsed).toBe(3);
  });
  it('баранка — подсказка', () => {
    const r = scorePlatform({
      implement: 'hub',
      sex: 'male',
      attempts: [{ attempt: 1, weightKg: 40, success: false }],
    });
    expect(r.bestKg).toBe(0);
    expect(r.note).toMatch(/85%/);
  });
  it('ротация support/pinch/crush', () => {
    expect(platformRotationForWeek(1)).toBe('support');
    expect(platformRotationForWeek(2)).toBe('pinch');
    expect(platformRotationForWeek(3)).toBe('crush');
    expect(platformRotationForWeek(4)).toBe('support');
  });
  it('женский WR ниже (IronMind 77.2, Гайдученко 2012; AUSA W80+ 80.0 — классовый лидерборд)', () => {
    expect(platformWrFor('rolling_thunder', 'female')).toBe(77.2);
    expect(platformWrFor('rolling_thunder', 'male')).toBe(130.5);
    expect(platformWrRef('rolling_thunder')).toContain('Гайдученко 77.2');
    expect(platformWrRef('rolling_thunder')).toContain('Hafsa Mason 80.0');
    expect(platformWrRef('rolling_thunder')).toMatch(/классов/);
  });
  it('IronMind Block — отдельный имплемент 51.4/31.55 (не internal), pinch_block остаётся 80/45 internal', () => {
    expect(platformWrFor('ironmind_block', 'male')).toBe(51.4);
    expect(platformWrFor('ironmind_block', 'female')).toBe(31.55);
    expect(platformIsInternal('ironmind_block')).toBe(false);
    expect(platformWrRef('ironmind_block')).toContain('Толонен 51.40');
    expect(platformWrRef('ironmind_block')).toContain('09.06.2018');
    expect(platformWrRef('ironmind_block')).toContain('Робертс 31.55');
    expect(platformWrRef('ironmind_block')).toContain('13.05.2017');
    expect(platformWrFor('pinch_block', 'male')).toBe(80);
    expect(platformWrFor('pinch_block', 'female')).toBe(45);
    expect(platformIsInternal('pinch_block')).toBe(true);
  });
  it('шкала UI/экспорта: внутренние — «ориентир», не «WR»', () => {
    expect(platformRefLabel('saxon_bar')).toBe('ориентир');
    expect(platformPctUnit('saxon_bar')).toBe('% ориентира');
    expect(platformRefLabel('rolling_thunder')).toBe('WR');
    expect(platformPctUnit('rolling_thunder')).toBe('% WR');
    expect(platformPctUnit('ironmind_block')).toBe('% WR');
  });
  it('PRO-4 добивка-3: несверенные знаменатели — internal (эпик J без источников)', () => {
    for (const impl of ['saxon_bar', 'pinch_block', 'coc_gripper', 'grandfather_clock', 'anvil', 'country_crush']) {
      expect(platformIsInternal(impl)).toBe(true);
    }
    for (const impl of ['rolling_thunder', 'apollon_axle', 'hub']) {
      expect(platformIsInternal(impl)).toBe(false);
    }
    expect(platformIsInternal('неизвестный')).toBe(false);
  });
  it('PRO-4 добивка-3: note честно маркирует ориентир, % не меняется', () => {
    const r = scorePlatform({
      implement: 'country_crush',
      sex: 'male',
      attempts: [{ attempt: 1, weightKg: 100, success: true }],
    });
    expect(r.wrPct).toBe(100);
    expect(r.note).toContain('ориентир');
    expect(r.note).toContain('100% ориентира');
    expect(r.note).not.toContain('100% WR');
    const rt = scorePlatform({
      implement: 'rolling_thunder',
      sex: 'male',
      attempts: [{ attempt: 1, weightKg: 100, success: true }],
    });
    expect(rt.note).toContain('% WR');
    expect(rt.note).not.toContain('ориентир');
  });
});
