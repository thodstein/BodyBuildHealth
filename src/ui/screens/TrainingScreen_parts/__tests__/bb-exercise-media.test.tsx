import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ExerciseMedia } from '../ExerciseMedia';
import { EXERCISE_CATALOG_MEDIA_MAP } from '../../../../data/exercise-catalog-media';

afterEach(() => cleanup());

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null =>
  root.querySelector(sel) as T | null;

// В видимой подписи не должно быть названий источников/платформ/лицензий.
const SOURCE_NAME_RE =
  /TalkToFit|Brick|brickgym|MuscleWiki|wger|Goulart|namnq|CC0|MIT|CC BY|LibreFit|JEFIT|Open Exercises|Rutube|VK Video|Internet Archive|Bilibili|Odysee|watermark|лиценз/i;

describe('ExerciseMedia (основной каталог): видео / 2 кадра / SVG-fallback', () => {
  it('namnq: локальный mp4, muted/loop/playsInline/preload=none, обобщённая подпись + «не эталон», без внешних URL', () => {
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
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('резолв по имени каталога (BB-план): exerciseName → медиа без exerciseId', () => {
    const { container } = render(<ExerciseMedia exerciseName="Жим штанги лёжа" muscle="chest" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('namnq');
    expect(q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')?.getAttribute('src')).toContain(
      'namnq/barbell-bench-press.mp4',
    );
  });

  it('talktofit: 3D-анимация 720×720, data-kind=talktofit, подпись «3D-анимация» + «не эталон техники»', () => {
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
    expect(caption).toContain('3D-анимация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('photos: 2 кадра «старт → финиш», переключение по нажатию, lazy/decoding, подпись «не эталон»', () => {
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
    expect(caption).toContain('2 кадра (старт → финиш)');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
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

  it('clip: реальный видеофрагмент — обобщённая подпись «Видео-демонстрация», data-kind="clip"', () => {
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
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('musclewiki: MP4 1280×720, data-kind=musclewiki, обобщённая подпись без источника + «не эталон техники»', () => {
    const { container } = render(<ExerciseMedia exerciseId="bench_spoto" exerciseName="Жим Спото" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('musclewiki');
    const v = q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/musclewiki/barbell-spoto-press-side.mp4');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.getAttribute('width')).toBe('1280');
    expect(v.getAttribute('height')).toBe('720');
    expect(v.getAttribute('aria-label')).toContain('Видео-демонстрация');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('wger: MP4 1280×720 (transcode), data-kind=wger, обобщённая подпись без источника + «не эталон техники»', () => {
    const { container } = render(<ExerciseMedia exerciseId="leg_press_wide" exerciseName="Жим ногами широко" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('wger');
    const v = q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/wger/leg-presses-wide.mp4');
    expect(v.getAttribute('width')).toBe('1280');
    expect(v.getAttribute('height')).toBe('720');
    expect(v.muted).toBe(true);
    expect(v.getAttribute('preload')).toBe('none');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('jefit: GIF-анимация через <img loading=lazy decoding=async>, data-kind=jefit, подпись «GIF-анимация» + note', () => {
    const { container } = render(<ExerciseMedia exerciseId="pancake_stretch" exerciseName="Растяжка блин" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('jefit');
    expect(q(container, '[data-bb="exercise-media-video"]')).toBeNull();
    const img = q<HTMLImageElement>(container, '[data-bb="exercise-media-image"]')!;
    expect(img.getAttribute('src')).toBe('/exercise-catalog-media/jefit/956.gif');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.getAttribute('width')).toBe('960');
    expect(img.getAttribute('height')).toBe('540');
    expect(img.getAttribute('alt')).toContain('GIF-анимация');
    expect(img.getAttribute('alt')).toContain('Растяжка блин');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('GIF-анимация');
    expect(caption).toContain('Straddle Stretch');
    expect(caption).not.toContain('базовая демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('oed: 2D-анимация WebP через <img loading=lazy>, data-kind=oed, подпись «2D-анимация» + «не эталон техники»', () => {
    const { container } = render(<ExerciseMedia exerciseId="spider_pushup" exerciseName="Отжимания Человек-паук" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('oed');
    const img = q<HTMLImageElement>(container, '[data-bb="exercise-media-image"]')!;
    expect(img.getAttribute('src')).toBe('/exercise-catalog-media/oed/spiderman-push-up.webp');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.getAttribute('width')).toBe('512');
    expect(img.getAttribute('height')).toBe('384');
    expect(img.getAttribute('alt')).toContain('2D-анимация');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('2D-анимация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('вариант musclewiki: подпись показывает «базовая демонстрация» и note', () => {
    const { container } = render(<ExerciseMedia exerciseId="db_hex_press" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('musclewiki');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).toContain('базовая демонстрация');
    expect(caption).toContain('squeeze press');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
  });

  it('clip: новый фрагмент — обобщённая подпись без источника/watermark', () => {
    const { container } = render(<ExerciseMedia exerciseId="squat_ssb" />);
    expect(q(container, '[data-bb="exercise-media"]')?.getAttribute('data-kind')).toBe('clip');
    const v = q<HTMLVideoElement>(container, '[data-bb="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/clip/squat_ssb_bili.mp4');
    expect(v.getAttribute('width')).toBe('720');
    expect(v.getAttribute('height')).toBe('720');
    const caption = q(container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toContain('安全杆深蹲');
    expect(caption).not.toMatch(SOURCE_NAME_RE);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('clip с variant/note и clip с note без variant: подпись показывает нюанс', () => {
    const variant = render(<ExerciseMedia exerciseId="bridge_walkout" />);
    const cap1 = q(variant.container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(cap1).toContain('базовая демонстрация');
    expect(cap1).toContain('фитболе');
    expect(cap1).toContain('не эталон техники');
    expect(cap1).not.toMatch(SOURCE_NAME_RE);
    variant.unmount();
    const plainNote = render(<ExerciseMedia exerciseId="floor_tricep_extension" />);
    const cap2 = q(plainNote.container, '[data-bb="exercise-media-caption"]')?.textContent || '';
    expect(cap2).toContain('источник ниже 720p');
    expect(cap2).not.toContain('базовая демонстрация');
    expect(cap2).toContain('не эталон техники');
    expect(cap2).not.toMatch(SOURCE_NAME_RE);
  });

  it('ошибка анимации (jefit/oed) → SVG-fallback; смена упражнения сбрасывает ошибку', () => {
    const { container, rerender } = render(<ExerciseMedia exerciseId="pancake_stretch" />);
    fireEvent.error(q<HTMLImageElement>(container, '[data-bb="exercise-media-image"]')!);
    expect(q(container, '[data-bb="exercise-media-fallback"]')).toBeTruthy();
    expect(container.querySelector('svg[data-bb="exercise-illustration"]')).toBeTruthy();
    expect(q(container, '[data-bb="exercise-media-caption"]')).toBeNull();
    rerender(<ExerciseMedia exerciseId="spider_pushup" />);
    expect(q(container, '[data-bb="exercise-media-fallback"]')).toBeNull();
    expect(q<HTMLImageElement>(container, '[data-bb="exercise-media-image"]')?.getAttribute('src')).toBe(
      '/exercise-catalog-media/oed/spiderman-push-up.webp',
    );
  });
});
