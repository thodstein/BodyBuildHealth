/**
 * arm-hub-pain-monitor-2026-12.test.tsx — wave 7:
 *  - карточка «Болевой монитор 24/48ч» в хабе ARM (armPainMonitor engine):
 *    сворачиваемая по умолчанию, локальный ввод 0–10 без storage;
 *  - вердикты ok / deload / stop / no_data, shouldTrain + nextStep, причины,
 *    note и дисклеймер «практика/не диагноз».
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { ARM_PAIN_MONITOR_DISCLAIMER } from '../../../../engines/arm/arm-pain-monitor.engine';

const card = (): HTMLElement => document.querySelector('[data-arm="pain-monitor"]') as HTMLElement;
const verdict = (): HTMLElement => document.querySelector('[data-arm="pain-monitor-verdict"]') as HTMLElement;
const verdictInner = (): HTMLElement => verdict().querySelector('[data-verdict]') as HTMLElement;
const reasons = (): HTMLElement => document.querySelector('[data-arm="pain-monitor-reasons"]') as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('ArmDiagnosticsHub: wave 7 — болевой монитор 24/48ч', () => {
  it('карточка есть, свёрнута по умолчанию; пусто → no_data с честной подсказкой и дисклеймером', () => {
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();
    expect(c.textContent).toContain('🩹 Болевой монитор 24/48ч');
    const head = c.querySelector('.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');

    for (const hook of ['before', 'during', 'morning']) {
      const input = c.querySelector(`[data-arm="pain-monitor-${hook}"]`) as HTMLInputElement;
      expect(input, `pain-monitor-${hook}`).not.toBeNull();
      expect(input.getAttribute('inputmode')).toBe('numeric');
      expect(input.getAttribute('min')).toBe('0');
      expect(input.getAttribute('max')).toBe('10');
    }

    const v = verdict();
    expect(v).not.toBeNull();
    expect(v.getAttribute('data-tone')).toBe('info');
    expect(verdictInner().getAttribute('data-verdict')).toBe('no_data');
    expect(verdictInner().getAttribute('data-should-train')).toBe('false');
    expect(v.textContent).toContain('нет данных');
    expect(v.textContent).toContain('Заполните поля — оценка по протоколу 24/48ч (практика/не диагноз)');
    expect(v.textContent).toContain('[нет данных]');

    expect(reasons()).not.toBeNull();
    expect(reasons().textContent).toContain('Данных боли нет');
    for (const li of Array.from(reasons().querySelectorAll('li'))) {
      expect(li.className).toContain('ad-muted');
    }

    const disclaimer = document.querySelector('[data-arm="pain-monitor-disclaimer"]') as HTMLElement;
    expect(disclaimer).not.toBeNull();
    expect(disclaimer.textContent).toContain(ARM_PAIN_MONITOR_DISCLAIMER);
    expect(disclaimer.textContent).toContain('не диагноз');
  });

  it('painDuring=3, painNextMorning=2 → ok (можно тренироваться), причины и note', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '3' } });
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-morning"]')!, { target: { value: '2' } });

    const v = verdict();
    expect(v.getAttribute('data-tone')).toBe('ok');
    expect(verdictInner().getAttribute('data-verdict')).toBe('ok');
    expect(verdictInner().getAttribute('data-should-train')).toBe('true');
    expect(v.textContent).toContain('ok — можно');
    expect(v.textContent).toContain('Можно тренироваться: да');
    expect(v.textContent).toContain('Можно по плану');
    expect(v.textContent).toContain('[ok (можно)]');
    expect(reasons().textContent).toContain('боль во время: 3/10');
    expect(reasons().textContent).toContain('боль на следующее утро: 2/10');
  });

  it('painDuring=7 → deload (снизить нагрузку), красный тон и причина >5/10', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '7' } });
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-morning"]')!, { target: { value: '2' } });

    const v = verdict();
    expect(v.getAttribute('data-tone')).toBe('bad');
    expect(verdictInner().getAttribute('data-verdict')).toBe('deload');
    expect(v.textContent).toContain('deload — снизить');
    expect(v.textContent).toContain('Снизить объём/амплитуду/темп');
    expect(reasons().textContent).toContain('боль во время 7/10 > 5');
    expect(v.textContent).toContain('[deload (снизить)]');
  });

  it('ночная боль → stop (стоп-нагрузка), тренировка сегодня не показана', () => {
    render(<ArmDiagnosticsHub />);
    const night = screen.getByRole('switch', { name: /ночная боль/i });
    expect(night.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(night);
    expect(night.getAttribute('aria-checked')).toBe('true');

    const v = verdict();
    expect(v.getAttribute('data-tone')).toBe('bad');
    expect(verdictInner().getAttribute('data-verdict')).toBe('stop');
    expect(verdictInner().getAttribute('data-should-train')).toBe('false');
    expect(v.textContent).toContain('stop — стоп-нагрузка');
    expect(v.textContent).toContain('Можно тренироваться: нет');
    expect(reasons().textContent).toContain('ночная боль — красный флаг');
    expect(v.textContent).toContain('[stop (стоп-нагрузка)]');
  });

  it('день отдыха: вердикт ok, но тренировки сегодня нет (shouldTrain=false)', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '3' } });
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-morning"]')!, { target: { value: '2' } });
    const rest = document.querySelector('[data-arm="pain-monitor-day-rest"]') as HTMLButtonElement;
    expect(rest).not.toBeNull();
    fireEvent.click(rest);
    expect(rest.getAttribute('aria-pressed')).toBe('true');

    expect(verdictInner().getAttribute('data-verdict')).toBe('ok');
    expect(verdictInner().getAttribute('data-should-train')).toBe('false');
    expect(verdict().textContent).toContain('Можно тренироваться: нет');
    expect(verdict().textContent).toContain('День отдыха');
  });

  it('вне диапазона/мусор (−5, abc, 15) → поле отсутствует, честный no_data/вердикт, без краша', () => {
    render(<ArmDiagnosticsHub />);
    const before = document.querySelector('[data-arm="pain-monitor-before"]') as HTMLInputElement;
    for (const raw of ['-5', 'abc', '15', '']) {
      fireEvent.change(before, { target: { value: raw } });
      expect(verdictInner().getAttribute('data-verdict')).toBe('no_data');
      expect(verdictInner().getAttribute('data-should-train')).toBe('false');
      expect(verdict().textContent).toContain('нет данных');
      expect(reasons().textContent).toContain('Данных боли нет');
    }
    // «15» во время + утро 2: «во время» вне диапазона → отсутствует → caution (не deload/ok)
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '15' } });
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-morning"]')!, { target: { value: '2' } });
    expect(verdictInner().getAttribute('data-verdict')).toBe('caution');
    expect(verdictInner().getAttribute('data-should-train')).toBe('true');
    expect(reasons().textContent).not.toContain('боль во время: 15');
    expect(reasons().textContent).toContain('«во время» не замерено');
  });

  it('резкая боль → stop (стоп-нагрузка), тренировка сегодня не показана', () => {
    render(<ArmDiagnosticsHub />);
    const sharp = screen.getByRole('switch', { name: /резкая боль/i });
    expect(sharp.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sharp);
    expect(sharp.getAttribute('aria-checked')).toBe('true');

    const v = verdict();
    expect(v.getAttribute('data-tone')).toBe('bad');
    expect(verdictInner().getAttribute('data-verdict')).toBe('stop');
    expect(verdictInner().getAttribute('data-should-train')).toBe('false');
    expect(reasons().textContent).toContain('резкая боль — красный флаг');
    expect(v.textContent).toContain('[stop (стоп-нагрузка)]');
  });

  it('ввод болевого монитора не пишет в localStorage (даже при согласии)', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    render(<ArmDiagnosticsHub />);
    const setSpy = vi.spyOn(localStorage, 'setItem');
    const removeSpy = vi.spyOn(localStorage, 'removeItem');
    try {
      fireEvent.change(document.querySelector('[data-arm="pain-monitor-before"]')!, { target: { value: '2' } });
      fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '3' } });
      fireEvent.change(document.querySelector('[data-arm="pain-monitor-morning"]')!, { target: { value: '4' } });
      fireEvent.click(document.querySelector('[data-arm="pain-monitor-day-rest"]')!);
      fireEvent.click(screen.getByRole('switch', { name: /ночная боль/i }));
      fireEvent.click(screen.getByRole('switch', { name: /резкая боль/i }));
      expect(verdictInner().getAttribute('data-verdict')).toBe('stop');
      expect(setSpy).not.toHaveBeenCalled();
      expect(removeSpy).not.toHaveBeenCalled();
    } finally {
      setSpy.mockRestore();
      removeSpy.mockRestore();
    }
    expect(localStorage.getItem('he_arm_pain_monitor')).toBeNull();
  });

  it('wipe/отзыв согласия очищает состояние болевого монитора (поля, свитчи, день, вердикт)', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    render(<ArmDiagnosticsHub />);
    const before = document.querySelector('[data-arm="pain-monitor-before"]') as HTMLInputElement;
    const during = document.querySelector('[data-arm="pain-monitor-during"]') as HTMLInputElement;
    const morning = document.querySelector('[data-arm="pain-monitor-morning"]') as HTMLInputElement;
    fireEvent.change(before, { target: { value: '1' } });
    fireEvent.change(during, { target: { value: '3' } });
    fireEvent.change(morning, { target: { value: '2' } });
    const rest = document.querySelector('[data-arm="pain-monitor-day-rest"]') as HTMLButtonElement;
    fireEvent.click(rest);
    const night = screen.getByRole('switch', { name: /ночная боль/i });
    const sharp = screen.getByRole('switch', { name: /резкая боль/i });
    fireEvent.click(night);
    fireEvent.click(sharp);
    expect(verdictInner().getAttribute('data-verdict')).toBe('stop');

    fireEvent.click(document.querySelector('[data-arm="arm-consent-wipe"]')!);
    expect(localStorage.getItem('he_arm_consent_v1')).toBe('0');
    expect(before.value).toBe('');
    expect(during.value).toBe('');
    expect(morning.value).toBe('');
    expect(night.getAttribute('aria-checked')).toBe('false');
    expect(sharp.getAttribute('aria-checked')).toBe('false');
    expect(document.querySelector('[data-arm="pain-monitor-day-training"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(verdictInner().getAttribute('data-verdict')).toBe('no_data');
  });
});
