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

// В видимой подписи не должно быть названий источников/платформ/авторов/лицензий.
const SOURCE_NAME_RE =
  /TalkToFit|Brick|brickgym|MuscleWiki|wger|Goulart|namnq|CC0|MIT|CC BY|LibreFit|JEFIT|Open Exercises|Rutube|VK Video|Koklyaev|Internet Archive|Manhood Stone|Bilibili|Odysee|watermark|лиценз|licensed/i;

describe('ExerciseMedia: видео/3D-анимация для каждого упражнения (namnq / brick / talktofit / clip)', () => {
  it('namnq: локальный mp4 + постер, muted/loop/playsInline, обобщённая подпись + «не эталон»', () => {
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
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toBe('Видео-демонстрация · не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('brick: чистая 3D-анимация (pin_press), 720×720, обобщённая подпись, без «Видео-демонстрация»', () => {
    const { container } = render(<ExerciseMedia exerciseId="pin_press" exerciseName="Жим с пинов" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('brick');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-media/brick/pin_presses.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/brick/pin_presses.webp');
    expect(v.getAttribute('width')).toBe('720');
    expect(v.getAttribute('height')).toBe('720');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('aria-label')).toContain('3D-анимация упражнения');
    expect(v.getAttribute('aria-label')).not.toContain('Видео-демонстрация');
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toBe('3D-анимация упражнения · не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
  });

  it('talktofit: 3D-анимация (clean_and_jerk), 720×720, обобщённая подпись без источника', () => {
    const { container } = render(<ExerciseMedia exerciseId="clean_and_jerk" exerciseName="Толчок классический" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('talktofit');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-media/talktofit/barbell-clean-and-jerk.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/talktofit/barbell-clean-and-jerk.webp');
    expect(v.getAttribute('width')).toBe('720');
    expect(v.getAttribute('height')).toBe('720');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('aria-label')).toContain('3D-анимация упражнения');
    expect(v.getAttribute('aria-label')).not.toContain('Видео-демонстрация');
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toBe('3D-анимация упражнения · не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
  });

  it('clip: реальный видеофрагмент (conan_wheel), 854×480, обобщённая подпись «реальная съёмка»', () => {
    const { container } = render(<ExerciseMedia exerciseId="conan_wheel" exerciseName="Колесо Конана" />);
    expect(q(container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('clip');
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-media/clip/conan_wheel_esm.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/clip/conan_wheel_esm.webp');
    expect(v.getAttribute('width')).toBe('854');
    expect(v.getAttribute('height')).toBe('480');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('aria-label')).toContain('Видеофрагмент (реальная съёмка)');
    expect(v.getAttribute('aria-label')).not.toContain('3D-анимация');
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toBe('Видеофрагмент (реальная съёмка) · не эталон техники');
    expect(caption).not.toContain('3D-анимация');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
  });

  it('clip: keg_toss (WSM 2010, 1280×720) и широкий клип atlas_stone_over_bar (1280×540)', () => {
    const keg = render(<ExerciseMedia exerciseId="keg_toss" exerciseName="Бросок бочки" />);
    expect(q(keg.container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('clip');
    expect(q(keg.container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('false');
    const kv = q<HTMLVideoElement>(keg.container, '[data-ss="exercise-media-video"]')!;
    expect(kv.getAttribute('src')).toBe('/exercise-media/clip/koklyaev_keg_toss_vk.mp4');
    expect(kv.getAttribute('poster')).toBe('/exercise-media/clip/koklyaev_keg_toss_vk.webp');
    expect(kv.getAttribute('width')).toBe('1280');
    expect(kv.getAttribute('height')).toBe('720');
    expect(kv.getAttribute('aria-label')).toContain('Видеофрагмент (реальная съёмка)');
    const kc = q(keg.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(kc).toBe('Видеофрагмент (реальная съёмка) · не эталон техники');
    expect(kc).not.toContain('3D-анимация');
    expect(kc).not.toMatch(SOURCE_NAME_RE);
    cleanup();

    const overbar = render(<ExerciseMedia exerciseId="atlas_stone_over_bar" exerciseName="Камень через планку" />);
    expect(q(overbar.container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('clip');
    expect(q(overbar.container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('false');
    const ov = q<HTMLVideoElement>(overbar.container, '[data-ss="exercise-media-video"]')!;
    expect(ov.getAttribute('src')).toBe('/exercise-media/clip/manhood_stone_overbar_ia.mp4');
    expect(ov.getAttribute('poster')).toBe('/exercise-media/clip/manhood_stone_overbar_ia.webp');
    expect(ov.getAttribute('width')).toBe('1280');
    expect(ov.getAttribute('height')).toBe('540');
    const oc = q(overbar.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(oc).toBe('Видеофрагмент (реальная съёмка) · не эталон техники');
    expect(oc).not.toContain('3D-анимация');
    expect(oc).not.toMatch(SOURCE_NAME_RE);
  });

  it('variant-пояснения RU + EN (noteEn); неизвестный id → null', () => {
    const nonVariant = render(<ExerciseMedia exerciseId="atlas_stone_load" />);
    expect(q(nonVariant.container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('false');
    cleanup();

    const ru = render(<ExerciseMedia exerciseId="keg_load" />);
    expect(q(ru.container, '[data-ss="exercise-media"]')?.getAttribute('data-kind')).toBe('clip');
    expect(q(ru.container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('true');
    const ruCaption = q(ru.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(ruCaption).toContain('базовая демонстрация');
    expect(ruCaption).toContain('загрузка бочки');
    expect(ruCaption).toBe(
      'Видеофрагмент (реальная съёмка) · базовая демонстрация: загрузка бочки (база: подъём и бросок кеги через планку) · не эталон техники',
    );
    expect(ruCaption).not.toMatch(SOURCE_NAME_RE);
    cleanup();

    const exactOverBar = render(<ExerciseMedia exerciseId="keg_over_bar" />);
    expect(q(exactOverBar.container, '[data-ss="exercise-media"]')?.getAttribute('data-variant')).toBe('false');
    cleanup();

    setLocale('en');
    const en = render(<ExerciseMedia exerciseId="axle_press" />);
    const enCaption = q(en.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(enCaption).toContain('3D exercise animation');
    expect(enCaption).toContain('not a technique standard');
    expect(enCaption).toContain('base demonstration: barbell push press (axle base)');
    expect(enCaption).not.toContain('жимовой');
    expect(enCaption).not.toMatch(SOURCE_NAME_RE);
    expect(q(en.container, '[data-ss="exercise-media-video"]')?.getAttribute('aria-label')).toContain(
      '3D exercise animation',
    );
    cleanup();
    setLocale('ru');

    const unknown = render(<ExerciseMedia exerciseId="no_such_exercise" />);
    expect(unknown.container.innerHTML).toBe('');
  });

  it('ошибка видео → fallback; переключение на валидное упражнение сбрасывает fallback', () => {
    const { container, rerender } = render(<ExerciseMedia exerciseId="yoke_walk" exerciseName="Йок" />);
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
      const { container } = render(<ExerciseMedia exerciseId="yoke_walk" />);
      expect(q(container, '[data-ss="exercise-media-placeholder"]')).toBeTruthy();
      expect(q(container, '[data-ss="exercise-media-video"]')).toBeNull();
      expect(trigger).toBeTruthy();
      act(() => {
        trigger!([{ isIntersecting: true }]);
      });
      expect(q(container, '[data-ss="exercise-media-placeholder"]')).toBeNull();
      expect(q(container, '[data-ss="exercise-media-video"]')?.getAttribute('src')).toBe(
        '/exercise-media/brick/yoke_walk.mp4',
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
      const { container } = render(<ExerciseMedia exerciseId="yoke_walk" />);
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
    expect(v?.getAttribute('src')).toMatch(/^\/exercise-media\/(namnq|brick|talktofit|clip)\/.+\.mp4$/);
    expect(v?.getAttribute('poster')).toMatch(/^\/exercise-media\/(posters|brick|talktofit|clip)\/.+\.webp$/);

    const entries = buildExerciseLibrary();
    const eqF = libraryEquipmentFacets().find((f) => f.id === 'dumbbell')!;
    expect(eqF.count).toBeGreaterThan(0);
    fireEvent.click(q(container, '[data-ss="library-equipment-dumbbell"] button')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(eqF.count);
    fireEvent.click(q(container, '[data-ss="library-equipment-all"] button')!);

    const safeF = libraryRestrictionFacets().find((f) => f.id === 'knee')!;
    expect(safeF.count).toBeLessThan(159);
    fireEvent.click(q(container, '[data-ss="library-safe-knee"] button')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(safeF.count);
    expect(filterExerciseLibrary(entries, { safeFor: 'knee' }).some((e) => e.id === 'back_squat')).toBe(false);

    fireEvent.click(q(container, '[data-ss="library-non-axial"] button')!);
    const kneeSafe = filterExerciseLibrary(entries, { safeFor: 'knee' }).length;
    const both = container.querySelectorAll('[data-ss="library-item"]').length;
    expect(both).toBeLessThanOrEqual(kneeSafe);
    expect(q(container, '[data-ss="library-status"]')?.textContent).toContain('без осевой нагрузки');
    fireEvent.click(q(container, '[data-ss="library-reset"]')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(159);
  });

  it('выбор упражнения меняет видео в карточке: snatch → brick/snatch.mp4', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    const snatch = q<HTMLButtonElement>(container, '[data-ss="library-item"][data-ex-id="snatch"]')!;
    fireEvent.click(snatch);
    const media = q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media"]');
    expect(media?.getAttribute('data-kind')).toBe('brick');
    expect(q(container, '[data-ss="library-detail-media"] [data-ss="exercise-media-video"]')?.getAttribute('src')).toBe(
      '/exercise-media/brick/snatch.mp4',
    );
  });
});
