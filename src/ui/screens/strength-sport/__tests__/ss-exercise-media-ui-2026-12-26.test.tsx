import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ExerciseMedia } from '../ExerciseMedia';
import { StrengthExerciseLibraryScreen } from '../StrengthExerciseLibraryScreen';
import { setLocale } from '../../../../data/interactions-labels';
import {
  buildExerciseLibrary,
  filterExerciseLibrary,
  libraryEquipmentFacets,
  libraryRestrictionFacets,
} from '../../../../engines/strength-sport/strength-sport-exercise-library.engine';

afterEach(() => {
  cleanup();
  setLocale('ru');
});
const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null =>
  root.querySelector(sel) as T | null;

describe('ExerciseMedia: видео для каждого упражнения (namnq / motion)', () => {
  it('namnq: локальный mp4 + постер, muted/loop/playsInline, подпись CC0 + «не эталон»', () => {
    const { container } = render(<ExerciseMedia exerciseId="back_squat" exerciseName="Присед со штангой" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('namnq');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v).toBeTruthy();
    expect(v.getAttribute('src')).toBe('/exercise-media/namnq/barbell-back-squat.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/posters/back_squat.webp');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.playsInline).toBe(true);
    expect(v.getAttribute('preload')).toBe('metadata');
    expect(v.getAttribute('aria-label')).toContain('Видео-демонстрация');
    expect(v.getAttribute('aria-label')).toContain('Присед со штангой');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('CC0-1.0');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('Видео-демонстрация');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain('не эталон');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('motion: видео-анимация по 2 кадрам LibreFit, aria-label честный, подпись «не съёмка выполнения»', () => {
    const { container } = render(<ExerciseMedia exerciseId="snatch" exerciseName="Рывок классический" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('motion');
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-frames')).toBe('2');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-media/motion/snatch.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/librefit/Snatch/0.webp');
    expect(v.getAttribute('width')).toBe('720');
    expect(v.getAttribute('height')).toBe('476');
    expect(v.getAttribute('aria-label')).toContain('Видео-анимация');
    expect(v.getAttribute('aria-label')).not.toContain('демонстрация');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.querySelectorAll('[data-ss="exercise-media-frame"]')).toHaveLength(0);
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-анимация по 2 кадрам');
    expect(caption).toContain('не съёмка выполнения');
    expect(caption).toContain('LibreFit');
    expect(caption).toContain('не эталон');
  });

  it('squat: motion по кадрам Barbell_Squat (без Wikimedia Commons), портретные/широкие кадры в своих размерах', () => {
    const { container } = render(<ExerciseMedia exerciseId="squat" exerciseName="Присед" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('motion');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-media/motion/squat.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/librefit/Barbell_Squat/0.webp');
    expect(v.getAttribute('width')).toBe('720');
    expect(v.getAttribute('height')).toBe('476');
    cleanup();

    const portrait = render(<ExerciseMedia exerciseId="box_jump" />);
    const vp = q<HTMLVideoElement>(portrait.container, '[data-ss="exercise-media-video"]')!;
    expect(vp.getAttribute('width')).toBe('318');
    expect(vp.getAttribute('height')).toBe('476');
    expect(vp.getAttribute('poster')).toBe('/exercise-media/librefit/Box_Jump_Multiple_Response/0.webp');
    cleanup();

    const wide = render(<ExerciseMedia exerciseId="hanging_leg_raise" />);
    const vw = q<HTMLVideoElement>(wide.container, '[data-ss="exercise-media-video"]')!;
    expect(vw.getAttribute('width')).toBe('852');
    expect(vw.getAttribute('height')).toBe('476');
  });

  it('1 кадр motion и variant-пояснение (RU + EN noteEn); неизвестный id → null', () => {
    const { container } = render(<ExerciseMedia exerciseId="husafell_carry" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-frames')).toBe('1');
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('true');
    expect(q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')?.getAttribute('src')).toBe(
      '/exercise-media/motion/husafell_carry.mp4',
    );
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('по 1 кадру');
    expect(caption).toContain('базовая демонстрация');
    expect(caption).toContain('переноска снаряда');

    cleanup();
    setLocale('en');
    const en = render(<ExerciseMedia exerciseId="axle_press" />);
    const enCaption = q(en.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(enCaption).toContain('Video animatic from 2 frames (start → finish), not live footage');
    expect(enCaption).toContain('not a technique standard');
    expect(enCaption).toContain('base demonstration: push press (axle base)');
    expect(enCaption).not.toContain('жимовой швунг');
    expect(q(en.container, '[data-ss="exercise-media-video"]')?.getAttribute('aria-label')).toContain('Video animatic');
    cleanup();
    setLocale('ru');

    const unknown = render(<ExerciseMedia exerciseId="no_such_exercise" />);
    expect(unknown.container.innerHTML).toBe('');
  });

  it('ошибка видео → fallback; переключение на валидное упражнение сбрасывает fallback', () => {
    const { container, rerender } = render(<ExerciseMedia exerciseId="snatch" exerciseName="Рывок" />);
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    fireEvent.error(v);
    expect(q(container, '[data-ss="exercise-media-fallback"]')).toBeTruthy();
    expect(q(container, '[data-ss="exercise-media-video"]')).toBeNull();
    rerender(<ExerciseMedia exerciseId="back_squat" exerciseName="Присед со штангой" />);
    expect(q(container, '[data-ss="exercise-media-fallback"]')).toBeNull();
    expect(q(container, '[data-ss="exercise-media-video"]')?.getAttribute('src')).toBe(
      '/exercise-media/namnq/barbell-back-squat.mp4',
    );
  });

  it('ленивое монтирование: placeholder до пересечения (IntersectionObserver)', () => {
    const orig = (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
    let trigger: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
    class MockIO {
      root = null;
      rootMargin = '';
      thresholds = [];
      constructor(cb: (entries: unknown[]) => void) {
        trigger = cb as unknown as (entries: Array<{ isIntersecting: boolean }>) => void;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
    (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = MockIO;
    try {
      const { container } = render(<ExerciseMedia exerciseId="snatch" />);
      expect(q(container, '[data-ss="exercise-media-placeholder"]')).toBeTruthy();
      expect(q(container, '[data-ss="exercise-media-video"]')).toBeNull();
      expect(trigger).toBeTruthy();
      act(() => {
        trigger!([{ isIntersecting: true }]);
      });
      expect(q(container, '[data-ss="exercise-media-placeholder"]')).toBeNull();
      expect(q(container, '[data-ss="exercise-media-video"]')?.getAttribute('src')).toBe(
        '/exercise-media/motion/snatch.mp4',
      );
    } finally {
      if (orig === undefined) delete (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
      else (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = orig;
    }
  });

  it('prefers-reduced-motion отключает автозапуск видео', () => {
    const orig = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;
    try {
      const { container } = render(<ExerciseMedia exerciseId="snatch" />);
      const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
      expect(v.autoplay).toBe(false);
      expect(v.controls).toBe(true);
    } finally {
      window.matchMedia = orig;
    }
  });
});

describe('Библиотека: видео в карточке + фильтры инвентаря/здоровья', () => {
  it('карточка показывает ExerciseMedia; фильтр «инвентарь» и «здоровье» сужают список', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    expect(q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media"]')).toBeTruthy();
    const v = q<HTMLVideoElement>(container, '[data-ss="library-detail-media"] [data-ss="exercise-media-video"]');
    expect(v?.getAttribute('src')).toMatch(/^\/exercise-media\/(namnq|motion)\/.+\.mp4$/);
    expect(v?.getAttribute('poster')).toMatch(/^\/exercise-media\/(posters|librefit)\/.+\.webp$/);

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

  it('выбор упражнения меняет видео в карточке: snatch → motion/snatch.mp4', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    const snatch = q<HTMLButtonElement>(container, '[data-ss="library-item"][data-ex-id="snatch"]')!;
    fireEvent.click(snatch);
    const media = q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media"]');
    expect(media?.getAttribute('data-kind')).toBe('motion');
    expect(media?.getAttribute('data-frames')).toBe('2');
    expect(q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media-video"]')?.getAttribute('src')).toBe(
      '/exercise-media/motion/snatch.mp4',
    );
  });
});
