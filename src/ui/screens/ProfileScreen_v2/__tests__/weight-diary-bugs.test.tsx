/**
 * weight-diary-bugs.test.tsx — регрессии WeightDiary:
 * 1) профиль (рост/пол) и цель из he_diary_goals реально читаются (код не после return);
 * 2) BMI/FFMI считаются (BMI не «—», пороги не дефолтно-женские);
 * 3) отдельные шкалы FFMI и BMI в FfmiBmiTrend;
 * 4) WeeklyHistogramImproved передаёт label «Вес» (аномалии находятся);
 * 5) PhotoTimeline: клик по фото открывает lightbox с кнопкой закрытия ≥44px.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { WeightDiary } from '../diaries/WeightDiary/WeightDiary';
import { FfmiBmiTrend, trendPlotY } from '../diaries/WeightDiary/FfmiBmiTrend';
import { PhotoTimeline } from '../diaries/WeightDiary/PhotoTimeline';
import { WeeklyHistogramImproved } from '../diaries/WeightDiary/WeeklyHistogramImproved';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => cleanup());

describe('WeightDiary — чтение профиля и цели', () => {
  it('BMI/FFMI считаются из роста/пола профиля, цель берётся из he_diary_goals', async () => {
    // Канон профиля — вложенный settings.personal (реальный формат he_profile_v2).
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 8, systolicTarget: 120 }));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-09-01', weight: 82, bodyFat: 18 },
        { date: '2026-09-02', weight: 80, bodyFat: 15 },
      ]),
    );
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);

    // BMI 80 / 1.8² = 24.7; FFMI тоже должен отрендериться (нужны рост и % жира).
    await waitFor(() => {
      expect(screen.queryByText('укажите рост в профиле')).toBeNull();
      expect(screen.getAllByText('24.7').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/FFMI/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Цель 75/)).toBeTruthy();
  });

  it('кнопка «Из профиля» читает вложенный settings.personal и свежую цель he_diary_goals', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 80, sleepHours: 8, systolicTarget: 120 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-02', weight: 80, bodyFat: 15 }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(screen.getAllByText('24.7').length).toBeGreaterThan(0));

    // Профиль и цель изменились после открытия — кнопка обязана перечитать хранилище,
    // а не взять устаревшие props/плоский personal.
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 190, sex: 'female' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 73, sleepHours: 8, systolicTarget: 120 }));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Из профиля/ }));

    await waitFor(() => {
      expect(screen.getByText(/Цель 73/)).toBeTruthy();
      // BMI 80 / 1.9² = 22.2 — рост взят из вложенного settings.personal.
      expect(screen.getAllByText('22.2').length).toBeGreaterThan(0);
    });
  });
});

describe('FfmiBmiTrend — разные шкалы FFMI и BMI', () => {
  it('trendPlotY: BMI 25 не на той же высоте, что FFMI 25', () => {
    const ffmiY = trendPlotY(25, 15, 30, 120, 35);
    const bmiY = trendPlotY(25, 15, 40, 120, 35);
    expect(ffmiY).not.toBeCloseTo(bmiY, 1);
  });

  it('оба ряда (FFMI и BMI) рисуются на SVG', () => {
    const { container } = render(
      <FfmiBmiTrend
        heightCm={180}
        sex="male"
        rows={[
          { date: '2026-09-01', weight: 80, bodyFat: 15 },
          { date: '2026-09-02', weight: 81, bodyFat: 16 },
        ]}
      />,
    );
    expect(container.querySelectorAll('circle').length).toBe(4);
    expect(container.textContent).toContain('BMI');
  });
});

describe('WeeklyHistogramImproved — аномалии веса', () => {
  it('находит скачок веса (label «Вес» совпадает с extractValue)', () => {
    const rows = [
      { date: '2026-09-01', weight: 80 },
      { date: '2026-09-02', weight: 84 },
    ] as any[];
    const { container } = render(<WeeklyHistogramImproved rows={rows} />);
    // Наводим на столбец недели — в тултипе должна быть метка аномалии.
    const bars = container.querySelectorAll('div[style*="cursor: pointer"]');
    expect(bars.length).toBeGreaterThan(0);
    fireEvent.mouseEnter(bars[0]);
    expect(screen.getByText(/Аномалия/)).toBeTruthy();
  });
});

describe('PhotoTimeline — lightbox по клику', () => {
  it('клик по фото открывает увеличенный просмотр, закрытие 44px', () => {
    render(
      <PhotoTimeline rows={[{ date: '2026-09-01', weight: 80, photos: ['data:image/png;base64,AAAA'] } as any]} />,
    );
    fireEvent.click(screen.getByText('2026-09-01'));
    const img = screen.getByAltText('Progress 2026-09-01 #1');
    fireEvent.click(img);
    const close = screen.getByRole('button', { name: 'Закрыть фото' });
    expect(close.style.minHeight).toBe('44px');
    expect(close.style.minWidth).toBe('44px');
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
