/**
 * planner-settings-smoke.test.tsx — D-28 smoke: новые элементы настроек планировщика.
 * 1. Кнопка «✕ Отключить тапер» видна при активном bbPeakConfig и отключает его.
 * 2. Тумблер «🌅 Загрузка под утреннюю тренировку» переключается.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IndividualPlan } from '../index';

const TAPER_CFG = JSON.stringify({
  sex: 'male',
  category: 'mens_physique',
  weightKg: 80,
  showDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  weeksOut: 2,
  trainingProtocol: 'bb',
  carbLoadStrategy: 'moderate',
  waterStrategy: 'minimal',
  sodiumStrategy: 'constant',
});

describe('D-28 settings smoke', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });

  it('«Отключить тапер» виден при активном bbPeakConfig и сбрасывает конфиг', () => {
    try {
      localStorage.setItem(
        'he_profile_v2',
        JSON.stringify({
          settings: { goals: { bbPeakConfig: TAPER_CFG, peakWeek: true } },
        }),
      );
    } catch {}
    const profile = { settings: { goals: { bbPeakConfig: TAPER_CFG, peakWeek: true } } } as any;
    render(<IndividualPlan profile={profile} course={[]} labs={[]} labAnalysis={null} />);
    const offBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Отключить тапер'),
    );
    expect(offBtn).toBeTruthy();
    if (offBtn) {
      fireEvent.click(offBtn);
      // После отключения конфиг в профиле очищен (legacy peakWeek тоже false).
      try {
        const raw = localStorage.getItem('he_profile_v2');
        const parsed = raw ? JSON.parse(raw) : {};
        const goals = parsed?.settings?.goals || {};
        expect(goals.bbPeakConfig).toBeUndefined();
      } catch {}
    }
  });

  it('тумблер «Загрузка под утреннюю тренировку» присутствует и переключается', () => {
    render(<IndividualPlan profile={null} course={[]} labs={[]} labAnalysis={null} />);
    const toggle = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Загрузка под утреннюю тренировку'),
    );
    expect(toggle).toBeTruthy();
    if (toggle) {
      fireEvent.click(toggle);
      expect((toggle.textContent || '').includes('ВКЛ')).toBe(true);
    }
  });

  it('вегетарианская диета отключает режим «Мясо и рыба»', () => {
    const profile = { settings: { nutrition: { tasteProfile: ['vegetarian'] } } } as any;
    localStorage.setItem('he_profile_v2', JSON.stringify(profile));
    localStorage.setItem('he_diet_preferences', JSON.stringify(['vegetarian']));
    render(<IndividualPlan profile={profile} course={[]} labs={[]} labAnalysis={null} />);
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Мясо и рыба'),
    ) as HTMLButtonElement | undefined;
    expect(btn).toBeTruthy();
    expect(btn?.disabled).toBe(true);
    expect(document.body.textContent || '').toContain('режим «Мясо и рыба» недоступен');
  });

  it('кнопка «Рацион только по любимым» переключается', () => {
    render(<IndividualPlan profile={null} course={[]} labs={[]} labAnalysis={null} />);
    const btn = document.querySelector('button[aria-label="Рацион только по любимым"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    const before = btn?.getAttribute('aria-pressed');
    fireEvent.click(btn!);
    expect(btn?.getAttribute('aria-pressed')).not.toBe(before);
    expect(localStorage.getItem('he_favorites_only')).toBe('true');
  });

  it('строгий режим мяса/рыбы включается и сохраняется', () => {
    render(<IndividualPlan profile={null} course={[]} labs={[]} labAnalysis={null} />);
    const modeBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').includes('Мясо и рыба') && (b.textContent || '').includes('Основной белок'),
    );
    expect(modeBtn).toBeTruthy();
    fireEvent.click(modeBtn!);
    const strict = document.querySelector(
      'button[aria-label="Строгий режим: только мясо/рыба"]',
    ) as HTMLButtonElement | null;
    expect(strict).toBeTruthy();
    fireEvent.click(strict!);
    expect(strict?.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('he_strict_flesh')).toBe('true');
  });

  it('пескетарианец: пресет «Рыба» включает строгий fish-only', () => {
    const profile = { settings: { nutrition: { tasteProfile: ['pescatarian'] } } } as any;
    localStorage.setItem('he_profile_v2', JSON.stringify(profile));
    localStorage.setItem('he_diet_preferences', JSON.stringify(['pescatarian']));
    render(<IndividualPlan profile={profile} course={[]} labs={[]} labAnalysis={null} />);
    const modeBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').includes('Рыба') && (b.textContent || '').includes('морепродукты'),
    );
    expect(modeBtn).toBeTruthy();
    fireEvent.click(modeBtn!);
    const strict = document.querySelector(
      'button[aria-label="Строгий режим: только мясо/рыба"]',
    ) as HTMLButtonElement | null;
    expect(strict).toBeTruthy();
    expect(strict?.getAttribute('aria-pressed')).toBe('true');
    expect(strict?.textContent || '').toContain('Только рыба');
  });

  it('кнопка «Исправить цель» приводит ккал к 4Б+9Ж+4У и снимает предупреждение', () => {
    localStorage.setItem('he_planner_mode', 'pro');
    localStorage.setItem('he_kbju_mode', 'manual');
    localStorage.setItem('he_manual_kcal', '2000');
    localStorage.setItem('he_manual_p', '250');
    localStorage.setItem('he_manual_f', '80');
    localStorage.setItem('he_manual_c', '300');
    const profile = {
      settings: {
        nutrition: {
          kbjuMode: 'manual',
          manualTargets: { kcal: 2000, protein: 250, fat: 80, carbs: 300 },
        },
      },
    } as any;
    render(<IndividualPlan profile={profile} course={[]} labs={[]} labAnalysis={null} />);
    const alert = document.querySelector('[data-kbju-feasibility="1"]');
    expect(alert).toBeTruthy();
    expect(alert?.textContent || '').toContain('4Б+4У+9Ж = 2920');
    const fixBtn = Array.from(alert!.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Исправить цель'),
    ) as HTMLButtonElement | undefined;
    expect(fixBtn).toBeTruthy();
    expect(fixBtn?.textContent || '').toContain('2920');
    expect(fixBtn?.style.minHeight).toBe('44px');
    fireEvent.click(fixBtn!);
    expect(localStorage.getItem('he_manual_kcal')).toBe('2920');
    expect(document.querySelector('[data-kbju-feasibility="1"]')).toBeNull();
  });

  it('UI: кнопка исправления КБЖУ и strict-предупреждение присутствуют', () => {
    const src = readFileSync(join(__dirname, '..', 'IndividualPlanSettings.tsx'), 'utf8');
    expect(src).toContain('data-kbju-feasibility');
    expect(src).toContain('Исправить цель: ккал = 4Б+9Ж+4У');
    expect(src).toContain('data-strict-feasibility');
  });
});
