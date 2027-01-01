import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JOINT_SYMPTOM_LOG_KEY } from '../../../../engines/studios/joint-symptom-log.engine';
import { summarizeMovement, type MovementFrameInput } from '../../../../engines/studios/movement-analysis.engine';
import { movementModeById } from '../../../../data/studios/movement-profiles';

const saveTextFileApk = vi.fn(async () => 'saved');
vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: (...args: unknown[]) => saveTextFileApk(...args),
}));

import { MovementResultView, StudioMovement } from '../StudioMovement';
import { StudioMovement3D } from '../StudioMovement3D';
import { StudioTriggerPoints3D, regionForMuscleRegions, structureMatchesMuscle } from '../StudioTriggerPoints3D';

/** Синтетические кадры приседа: 2 повтора (170 → 90 → 170). */
function squatFrames(): MovementFrameInput[] {
  const seq = [170, 150, 120, 95, 90, 95, 120, 145, 170];
  const out: MovementFrameInput[] = [];
  let t = 0;
  for (let rep = 0; rep < 2; rep += 1) {
    for (const deg of seq) {
      const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
      const set = (i: number, x: number, y: number) => {
        lm[i] = { x, y, z: 0, visibility: 0.95 };
      };
      set(11, 0.45, 0.25);
      set(12, 0.55, 0.25);
      set(23, 0.45, 0.45);
      set(24, 0.55, 0.45);
      const knee = deg;
      for (const [kneeIdx, ankleIdx, footIdx, x0] of [
        [25, 27, 31, 0.45],
        [26, 28, 32, 0.55],
      ] as const) {
        set(kneeIdx, x0, 0.6);
        const theta = ((180 - knee) * Math.PI) / 180;
        set(ankleIdx, x0 + 0.15 * Math.sin(theta), 0.6 + 0.15 * Math.cos(theta));
        set(footIdx, x0 + 0.15 * Math.sin(theta) + 0.02, 0.6 + 0.15 * Math.cos(theta) + 0.05);
      }
      out.push({ t, landmarks: lm });
      t += 0.4;
    }
  }
  return out;
}

beforeEach(() => {
  localStorage.clear();
  saveTextFileApk.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('StudioMovement — оболочка раздела (JT W10)', () => {
  it('заголовок, дисклеймер, 5 режимов, подсказки съёмки, файл и кнопка анализа', () => {
    render(<StudioMovement onOpenStudio={vi.fn()} onOpenTriggerPoints={vi.fn()} />);
    expect(screen.getByText('Движение · 3D-анализ по видео')).toBeTruthy();
    expect(document.querySelector('.mv-studio')?.textContent).toContain('Не диагноз');
    const modes = document.querySelectorAll('[data-mv-mode]');
    expect(modes.length).toBe(5);
    expect(document.querySelector('[data-mv-mode="squat"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('.mv-tips li').length).toBeGreaterThanOrEqual(2);
    const input = document.getElementById('mv-file') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.getAttribute('accept')).toContain('video');
    const analyze = screen.getByRole('button', { name: 'Анализировать движение' }) as HTMLButtonElement;
    expect(analyze.disabled).toBe(true);
    expect(document.querySelector('.mv-statements, .mv-result')).toBeNull();
  });

  it('переключение режима меняет описание и выбранный чип', () => {
    render(<StudioMovement />);
    fireEvent.click(document.querySelector('[data-mv-mode="gait"]') as HTMLButtonElement);
    expect(document.querySelector('[data-mv-mode="gait"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.mv-mode-desc')?.textContent).toContain('шаги');
  });
});

describe('MovementResultView — результат анализа', () => {
  const profile = movementModeById('squat')!;

  it('присед 2 повтора: метрики, флаг-эвристика, таблица, графики, сохранение JSON', async () => {
    const frames = squatFrames();
    const analysis = summarizeMovement(frames, profile);
    expect(analysis.ok).toBe(true);
    const onOpenStudio = vi.fn();
    const onOpenTriggerPoints = vi.fn();
    render(
      <MovementResultView
        analysis={analysis}
        profile={profile}
        frames={frames}
        onOpenStudio={onOpenStudio}
        onOpenTriggerPoints={onOpenTriggerPoints}
      />,
    );
    const studio = document.querySelector('.mv-metrics');
    expect(studio?.textContent).toContain('Повторы');
    expect(studio?.textContent).toContain('2');
    expect(studio?.textContent).toContain('Мин. угол колена');
    expect(document.querySelector('.mv-flags')?.textContent).toContain('эвристика');
    expect(document.querySelector('[data-mv-flag="deep_squat"]')).not.toBeNull();
    expect(document.querySelectorAll('.tstudio-barchart').length).toBeGreaterThanOrEqual(1);
    expect(document.querySelectorAll('.mv-table tbody tr').length).toBe(2);
    // В jsdom нет WebGL → 3D-скелет показывает честный fallback
    await waitFor(() => expect(document.querySelector('[data-mv-3d="fallback"]')).not.toBeNull());
    expect(document.querySelector('[data-mv-3d="fallback"]')?.textContent).toContain('WebGL');

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить результат (JSON)' }));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalledTimes(1));
    const [name, content, mime] = saveTextFileApk.mock.calls[0] as unknown as [string, string, string];
    expect(name).toBe('movement-result.json');
    expect(mime).toContain('application/json');
    const parsed = JSON.parse(content);
    expect(parsed.kind).toBe('movement-analysis');
    expect(parsed.mode).toBe('squat');
    expect(parsed.summary.repCount).toBe(2);
    expect(parsed.curves.length).toBe(frames.length);

    // дневник симптомов: колено по умолчанию, выбор ТБС
    expect(document.querySelector('[data-mv-joint="knee"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(document.querySelector('[data-mv-joint="hip"]') as HTMLButtonElement);
    fireEvent.click(screen.getByRole('button', { name: 'Записать в дневник симптомов сустава' }));
    const stored = JSON.parse(localStorage.getItem(JOINT_SYMPTOM_LOG_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].joint).toBe('hip');
    expect(stored[0].note).toContain('не диагноз');
    expect(document.querySelector('.mv-status')?.textContent).toContain('Записано');

    // ссылки-мосты
    fireEvent.click(screen.getByRole('button', { name: /Открыть в Биомеханике/ }));
    expect(onOpenStudio).toHaveBeenCalledWith('biomechanics_lab');
    fireEvent.click(screen.getByRole('button', { name: /Студии диагностики/ }));
    expect(onOpenStudio).toHaveBeenCalledWith('diagnostic_studio');
    fireEvent.click(screen.getByRole('button', { name: /прехаб/ }));
    expect(onOpenStudio).toHaveBeenCalledWith('exercise_studio');
    fireEvent.click(screen.getByRole('button', { name: /Связать с триггерными точками/ }));
    expect(onOpenTriggerPoints).toHaveBeenCalled();
  });

  it('плохое качество → «Не удалось оценить движение» без метрик', () => {
    const bad = summarizeMovement([], profile);
    render(<MovementResultView analysis={bad} profile={profile} />);
    expect(screen.getByText('Не удалось оценить движение')).toBeTruthy();
    expect(document.body.textContent).toContain('Поза не найдена');
    expect(document.querySelector('.mv-metrics')).toBeNull();
  });
});

describe('StudioMovement3D — 3D-скелет', () => {
  it('без WebGL — текстовый fallback', async () => {
    render(<StudioMovement3D frames={squatFrames()} />);
    await waitFor(() => expect(document.querySelector('[data-mv-3d="fallback"]')).not.toBeNull());
    expect(document.querySelector('[data-mv-3d="fallback"]')?.textContent).toContain('WebGL');
  });
});

describe('StudioTriggerPoints3D — 3D-атлас myPhysione (JT W8)', () => {
  it('сопоставление структур и регионов', () => {
    expect(structureMatchesMuscle('muscle:trapezius_l', 'trapezius')).toBe(true);
    expect(structureMatchesMuscle('muscle:trapezius_l', 'piriformis')).toBe(false);
    expect(structureMatchesMuscle('bone:clavicle_l', 'trapezius')).toBe(false);
    expect(regionForMuscleRegions(['neck'])).toBe('head-neck');
    expect(regionForMuscleRegions(['knee'])).toBe('knee');
    expect(regionForMuscleRegions(['lower_back'])).toBe('hip-pelvis');
    expect(regionForMuscleRegions(['shoulder'])).toBe('shoulder');
    expect(regionForMuscleRegions(['hand'])).toBe('elbow-forearm');
    expect(regionForMuscleRegions(['foot'])).toBe('ankle-foot');
  });

  it('каталог: 8 регионов, 7 слоёв, fallback без WebGL и атрибуция', async () => {
    render(<StudioTriggerPoints3D highlightSlug="trapezius" />);
    await waitFor(() => expect(document.querySelector('[data-tp-3d="viewer"]')).not.toBeNull(), { timeout: 10000 });
    expect(document.querySelectorAll('[data-tp-3d-region]').length).toBe(8);
    expect(document.querySelectorAll('[data-tp-3d-layer]').length).toBe(7);
    await waitFor(() => expect(document.querySelector('[data-tp-3d="fallback"]')).not.toBeNull());
    const fb = document.querySelector('[data-tp-3d="fallback"]');
    expect(fb?.textContent).toContain('WebGL');
    expect(fb?.textContent).toContain('shoulder-muscle.glb');
    // переключение региона и слоя меняет список файлов/структур fallback
    fireEvent.click(document.querySelector('[data-tp-3d-region="knee"]') as HTMLButtonElement);
    fireEvent.click(document.querySelector('[data-tp-3d-layer="bone"]') as HTMLButtonElement);
    expect(document.querySelector('[data-tp-3d-region="knee"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-tp-3d-layer="bone"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-tp-3d="fallback"]')?.textContent).toContain('knee-bone.glb');
    expect(document.querySelector('.tp-3d')?.textContent).toContain('myPhysione');
    expect(document.querySelector('.tp-3d')?.textContent).toContain('Z-Anatomy');
  });
});
