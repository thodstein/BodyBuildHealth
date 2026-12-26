import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ExerciseMedia } from '../ExerciseMedia';
import { EXERCISE_CATALOG_MEDIA_MAP } from '../../../../data/exercise-catalog-media';

afterEach(() => cleanup());

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null =>
  root.querySelector(sel) as T | null;

describe('ExerciseMedia (основной каталог): видео namnq / 2 кадра / SVG-fallback', () => {
  it('namnq: локальный mp4, muted/loop/playsInline/preload=none, подпись CC0 + «не эталон», без внешних URL', () => {
    const { container } = render(<ExerciseMedia exerciseId="bench_bar" exerciseName="Жим штанги лёжа" />);
    const wrap = q(container, '[data-bb="exercise-media"]');
    expect(wrap?.getAttribute('data-kind')).toBe('namnq');
    const v = q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/namnq/barbell-bench-press.mp4');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.getAttribute('aria-label')).toContain('Видео-демонстрация');
    expect(v.getAttribute('aria-label')).toContain('Жим штанги лёжа');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('CC0-1.0');
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('резолв по имени каталога (BB-план): exerciseName → медиа без exerciseId', () => {
    const { container } = render(<ExerciseMedia exerciseName="Жим штанги лёжа" muscle="chest" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('namnq');
    expect(q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')?.getAttribute('src')).toContain(
      'namnq/barbell-bench-press.mp4',
    );
  });

  it('talktofit: 3D-анимация 720×720, data-kind=talktofit, подпись MIT + «не эталон техники»', () => {
    const id = Object.keys(EXERCISE_CATALOG_MEDIA_MAP).find((k) => EXERCISE_CATALOG_MEDIA_MAP[k].kind === 'talktofit')!;
    expect(id).toBeTruthy();
    const media = EXERCISE_CATALOG_MEDIA_MAP[id];
    const { container } = render(<ExerciseMedia exerciseId={id} />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('talktofit');
    const v = q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe(`/exercise-catalog-media/${media.video}`);
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.getAttribute('aria-label')).toContain('3D-анимация');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('TalkToFit');
    expect(caption).toContain('MIT');
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('photos: 2 кадра LibreFit, переключение по нажатию, lazy/decoding, подпись «не эталон»', () => {
    const { container } = render(<ExerciseMedia exerciseId="adductor" exerciseName="Приведение бедра" />);
    const wrap = q(container, '[data-bb="exercise-media"]');
    expect(wrap?.getAttribute('data-kind')).toBe('photos');
    expect(wrap?.getAttribute('data-frames')).toBe('2');
    const btn = q<HTMLButtonElement>(container, '[data-bb="exercise-media-photos"]')!;
    const img1 = q<HTMLImageElement>(container, '[data-bb="exercise-media-photo"]')!;
    expect(img1.getAttribute('src')).toBe('/exercise-catalog-media/photos/adductor/0.webp');
    expect(img1.getAttribute('loading')).toBe('lazy');
    expect(img1.getAttribute('decoding')).toBe('async');
    expect(btn.getAttribute('aria-label')).toContain('Кадр 1 из 2');
    fireEvent.click(btn);
    const img2 = q<HTMLImageElement>(container, '[data-bb="exercise-media-photo"]')!;
    expect(img2.getAttribute('src')).toBe('/exercise-catalog-media/photos/adductor/1.webp');
    expect(img2.getAttribute('alt')).toContain('кадр 2 из 2');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('LibreFit');
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('fallback: упражнение без медиа → SVG-схема BbExerciseIllustration', () => {
    const { container } = render(<ExerciseMedia exerciseId="nonexistent_exercise_xyz" muscle="chest" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('svg');
    expect(container.querySelector('svg[data-bb="exercise-illustration"]')).toBeTruthy();
  });

  it('ошибка видео → fallback на SVG; смена упражнения сбрасывает ошибку', () => {
    const { container, rerender } = render(<ExerciseMedia exerciseId="bench_bar" />);
    fireEvent.error(q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!);
    expect(q(container, '[data-bb="exercise-media-fallback"]')).toBeTruthy();
    expect(container.querySelector('svg[data-bb="exercise-illustration"]')).toBeTruthy();
    rerender(<ExerciseMedia exerciseId="squat" />);
    expect(q(container, '[data-bb="exercise-media-fallback"]')).toBeNull();
    expect(q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')).toBeTruthy();
  });

  it('ленивая загрузка: без пересечения — placeholder, после IntersectionObserver — видео', () => {
    let trigger: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
    const orig = (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
    class MockIO {
      cb: (entries: { isIntersecting: boolean }[]) => void;
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        this.cb = cb;
        trigger = cb;
      }
      observe() {}
      disconnect() {}
    }
    (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = MockIO;
    try {
      const { container } = render(<ExerciseMedia exerciseId="bench_bar" />);
      expect(q(container, '[data-bb="exercise-media-placeholder"]')).toBeTruthy();
      expect(q(container, '[data-bb="exercise-media-video"]')).toBeNull();
      act(() => trigger?.([{ isIntersecting: true }]));
      expect(q(container, '[data-bb="exercise-media-placeholder"]')).toBeNull();
      expect(q(container, '[data-bb="exercise-media-video"]')).toBeTruthy();
    } finally {
      if (orig === undefined) delete (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
      else (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = orig;
    }
  });

  it('3D-разбор: чип есть для упражнения из 3D-каталога биомеханики и шлёт deep-link biomechanics_lab', () => {
    const events: string[] = [];
    const listener = (e: Event) => events.push(String((e as CustomEvent).detail));
    window.addEventListener('training-open-tab', listener);
    try {
      const { container } = render(<ExerciseMedia exerciseId="bench_bar" />);
      const chip = q<HTMLButtonElement>(container, '[data-bb="exercise-media-3d"]');
      expect(chip).toBeTruthy();
      expect(chip?.getAttribute('aria-label')).toContain('3D-разбор');
      fireEvent.click(chip!);
      expect(events).toContain('biomechanics_lab');
      cleanup();
      const plain = render(<ExerciseMedia exerciseId="adductor" />);
      expect(q(plain.container, '[data-bb="exercise-media-3d"]')).toBeNull();
    } finally {
      window.removeEventListener('training-open-tab', listener);
    }
  });

  it('clip: реальный видеофрагмент (Rutube/VK Video) — подпись с атрибуцией, data-kind="clip"', () => {
    const { container } = render(<ExerciseMedia exerciseId="truck_pull" exerciseName="Тяга грузовика" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('clip');
    const v = q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/clip/truck_pull_tula.mp4');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.getAttribute('width')).toBe('848');
    expect(v.getAttribute('height')).toBe('480');
    expect(v.getAttribute('aria-label')).toContain('Видео-демонстрация');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Rutube');
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });
});
