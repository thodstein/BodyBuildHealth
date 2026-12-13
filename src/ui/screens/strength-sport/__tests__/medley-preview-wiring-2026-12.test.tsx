/**
 * medley-preview-wiring-2026-12.test.tsx — медли-слайдеры до сборки доходят до
 * inputSnapshot плана (Strongman), а правка medley после сборки синхронизирует
 * подпись переноски (`sets×distanceMм`) с новыми workSets.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { applyMedleyPreviewLabel, StrengthSportConstructor } from '../StrengthSportConstructor';

beforeEach(() => {
  localStorage.clear();
});

function goToSplit() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

function carryEx() {
  return {
    id: 'yoke_walk',
    sets: 3,
    reps: '3×20м',
    workSets: [
      { reps: 1, rir: 2, weight: 100, distanceM: 20, timeCapS: 60 },
      { reps: 1, rir: 2, weight: 100, distanceM: 20, timeCapS: 60 },
      { reps: 1, rir: 2, weight: 100, distanceM: 20, timeCapS: 60 },
    ],
  } as any;
}

describe('applyMedleyPreviewLabel', () => {
  it('carry: дистанция/cap в workSets, подпись как у билдера, sets не меняется', () => {
    const ex = carryEx();
    applyMedleyPreviewLabel(ex, 25, 90);
    expect(ex.reps).toBe('3×25м');
    expect(ex.sets).toBe(3);
    expect(ex.workSets).toHaveLength(3);
    for (const ws of ex.workSets) {
      expect(ws.distanceM).toBe(25);
      expect(ws.timeCapS).toBe(90);
    }
  });

  it('carry: только cap — подпись берёт текущую дистанцию сета', () => {
    const ex = carryEx();
    applyMedleyPreviewLabel(ex, undefined, 120);
    expect(ex.reps).toBe('3×20м');
    for (const ws of ex.workSets) expect(ws.timeCapS).toBe(120);
  });

  it('загрузка (камень): cap обновляется, диапазон повторов не переписывается', () => {
    const stone = {
      id: 'atlas_stone_load',
      sets: 3,
      reps: '3-5',
      workSets: [
        { reps: 3, rir: 2, weight: 100, distanceM: 0, timeCapS: 60 },
        { reps: 3, rir: 2, weight: 100, distanceM: 0, timeCapS: 60 },
      ],
    } as any;
    applyMedleyPreviewLabel(stone, 0, 75);
    expect(stone.reps).toBe('3-5');
    expect(stone.sets).toBe(3);
    for (const ws of stone.workSets) {
      expect(ws.distanceM).toBe(0);
      expect(ws.timeCapS).toBe(75);
    }
  });
});

describe('Medley превью → input плана', () => {
  it('strongman: слайдер дистанции до сборки и trainingYears профиля попадают в inputSnapshot', async () => {
    // Стаж из UnifiedSettings (loadTrainingProfile читает settings.training.experience).
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { experience: 7 } } }));
    localStorage.setItem('he_strength_sport_mode', 'strongman');

    const { container } = render(<StrengthSportConstructor />);
    goToSplit();

    const medley = container.querySelector("[data-ss='medley']") as HTMLElement | null;
    expect(medley).not.toBeNull();
    const ranges = medley!.querySelectorAll('input[type="range"]');
    expect(ranges.length).toBe(6);
    // Первый слайдер — дистанция йока (10-50м, шаг 5): ставим 25.
    fireEvent.change(ranges[0], { target: { value: '25' } });
    expect(medley!.textContent).toContain('25м');

    fireEvent.click(screen.getByText(/Собрать план/));
    await screen.findByText('Сводка плана', {}, { timeout: 8000 });

    const saved = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || '{}');
    expect(saved.mode).toBe('strongman');
    expect(saved.inputSnapshot?.medleyPreview).toEqual({ distanceM: 25, timeCapS: 60 });
    expect(saved.inputSnapshot?.trainingYears).toBe(7);
  }, 15000);
});
