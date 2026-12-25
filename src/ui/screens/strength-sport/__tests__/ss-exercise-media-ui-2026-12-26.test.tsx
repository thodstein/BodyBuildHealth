import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ExerciseMedia } from '../ExerciseMedia';
import { StrengthExerciseLibraryScreen } from '../StrengthExerciseLibraryScreen';
import {
  buildExerciseLibrary,
  filterExerciseLibrary,
  libraryEquipmentFacets,
  libraryRestrictionFacets,
} from '../../../../engines/strength-sport/strength-sport-exercise-library.engine';

afterEach(() => cleanup());
const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null =>
  root.querySelector(sel) as T | null;

describe('ExerciseMedia: видео namnq → 2 кадра LibreFit → fallback', () => {
  it('видео: локальный mp4, muted/loop/playsInline, подпись CC0 + «не эталон»', () => {
    const { container } = render(<ExerciseMedia exerciseId="back_squat" exerciseName="Присед со штангой" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('namnq');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v).toBeTruthy();
    expect(v.getAttribute('src')).toBe('/exercise-media/namnq/barbell-back-squat.mp4');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.playsInline).toBe(true);
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('CC0-1.0');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('не эталон');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('2 кадра WebP: фиксированные размеры, lazy/async, alt, подпись «не видео»', () => {
    const { container } = render(<ExerciseMedia exerciseId="snatch" exerciseName="Рывок классический" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('librefit');
    const imgs = Array.from(container.querySelectorAll<HTMLImageElement>('[data-ss="exercise-media-frame"]'));
    expect(imgs).toHaveLength(2);
    expect(imgs[0].getAttribute('src')).toBe('/exercise-media/librefit/Snatch/0.webp');
    expect(imgs[1].getAttribute('src')).toBe('/exercise-media/librefit/Snatch/1.webp');
    expect(imgs[0].getAttribute('loading')).toBe('lazy');
    expect(imgs[0].getAttribute('decoding')).toBe('async');
    expect(imgs[0].getAttribute('alt')).toContain('Рывок');
    expect(imgs[0].width).toBe(520);
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('2 кадра');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('не видео');
  });

  it('variant показывает «базовая демонстрация» + note; неизвестный id → null', () => {
    const { container } = render(<ExerciseMedia exerciseId="axle_press" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('true');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('базовая демонстрация');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('жимовой швунг');
    const unknown = render(<ExerciseMedia exerciseId="no_such_exercise" />);
    expect(unknown.container.innerHTML).toBe('');
  });
});

describe('Библиотека: медиа в карточке + фильтры инвентаря/здоровья', () => {
  it('карточка показывает ExerciseMedia; фильтр «инвентарь» и «здоровье» сужают список', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    expect(q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media"]')).toBeTruthy();
    const entries = buildExerciseLibrary();
    const eqF = libraryEquipmentFacets().find((f) => f.id === 'dumbbell')!;
    expect(eqF.count).toBeGreaterThan(0);
    fireEvent.click(q(container, '[data-ss="library-equipment-dumbbell"] button')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(eqF.count);
    fireEvent.click(q(container, '[data-ss="library-equipment-all"] button')!);

    const safeF = libraryRestrictionFacets().find((f) => f.id === 'knee')!;
    expect(safeF.count).toBeLessThan(121);
    fireEvent.click(q(container, '[data-ss="library-safe-knee"] button')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(safeF.count);
    expect(filterExerciseLibrary(entries, { safeFor: 'knee' }).some((e) => e.id === 'back_squat')).toBe(false);

    fireEvent.click(q(container, '[data-ss="library-non-axial"] button')!);
    const kneeSafe = filterExerciseLibrary(entries, { safeFor: 'knee' }).length;
    const both = container.querySelectorAll('[data-ss="library-item"]').length;
    expect(both).toBeLessThanOrEqual(kneeSafe);
    expect(q(container, '[data-ss="library-status"]')?.textContent).toContain('без осевой нагрузки');
    fireEvent.click(q(container, '[data-ss="library-reset"]')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(121);
  });

  it('выбор упражнения меняет медиа: snatch → 2 кадра', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    const snatch = q<HTMLButtonElement>(container, '[data-ss="library-item"][data-ex-id="snatch"]')!;
    fireEvent.click(snatch);
    expect(q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe(
      'librefit',
    );
    expect(
      container.querySelectorAll('[data-ss="library-detail-media"] [data-ss="exercise-media-frame"]'),
    ).toHaveLength(2);
  });
});
