import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ExerciseMedia } from '../ExerciseMedia';
import { setLocale } from '../../../../data/interactions-labels';

afterEach(() => {
  cleanup();
  setLocale('ru');
});

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null =>
  root.querySelector(sel) as T | null;

describe('ExerciseMedia fallback из основного каталога: 38 упражнений ТА (2026-12-27)', () => {
  it('clip (heaving_balance): видео из /exercise-catalog-media/clip, data-fallback=catalog, обобщённая подпись', () => {
    const { container } = render(<ExerciseMedia exerciseId="heaving_balance" exerciseName="Heaving Balance" />);
    const root = q(container, '[data-ss="exercise-media"]')!;
    expect(root.getAttribute('data-kind')).toBe('clip');
    expect(root.getAttribute('data-fallback')).toBe('catalog');
    expect(root.getAttribute('data-ex-id')).toBe('heaving_balance');
    expect(root.getAttribute('data-variant')).toBe('false');

    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v).toBeTruthy();
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/clip/heaving_balance_rt.mp4');
    expect(v.getAttribute('width')).toBe('854');
    expect(v.getAttribute('height')).toBe('480');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.playsInline).toBe(true);
    expect(v.controls).toBe(true);
    expect(v.autoplay).toBe(true);
    expect(v.getAttribute('preload')).toBe('metadata');
    expect(v.hasAttribute('poster')).toBe(false);
    expect(v.getAttribute('aria-label')).toContain('Видеофрагмент (реальная съёмка)');
    expect(v.getAttribute('aria-label')).toContain('Heaving Balance');

    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видеофрагмент (реальная съёмка)');
    expect(caption).not.toMatch(/Rutube|The Curiosity Corner|https?:/i);
    expect(caption).not.toContain('базовая демонстрация');
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('talktofit (z_press): 3D-анимация 720×720 из /exercise-catalog-media/talktofit, обобщённая подпись', () => {
    const { container } = render(<ExerciseMedia exerciseId="z_press" exerciseName="Z-жим" />);
    const root = q(container, '[data-ss="exercise-media"]')!;
    expect(root.getAttribute('data-kind')).toBe('talktofit');
    expect(root.getAttribute('data-fallback')).toBe('catalog');
    expect(root.getAttribute('data-variant')).toBe('false');

    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/talktofit/z-press.mp4');
    expect(v.getAttribute('width')).toBe('720');
    expect(v.getAttribute('height')).toBe('720');
    expect(v.getAttribute('aria-label')).toContain('3D-анимация упражнения');
    expect(v.getAttribute('aria-label')).not.toContain('Видео-демонстрация');

    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('3D-анимация упражнения');
    expect(caption).not.toMatch(/TalkToFit|MIT|https?:/i);
    expect(caption).toContain('не эталон техники');
    expect(caption).not.toContain('базовая демонстрация');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('variant: clip (push_jerk_pause) и brick (pin_press_high) — «базовая демонстрация» + note', () => {
    const clip = render(<ExerciseMedia exerciseId="push_jerk_pause" exerciseName="Толчковый жим с паузой" />);
    const clipRoot = q(clip.container, '[data-ss="exercise-media"]')!;
    expect(clipRoot.getAttribute('data-kind')).toBe('clip');
    expect(clipRoot.getAttribute('data-fallback')).toBe('catalog');
    expect(clipRoot.getAttribute('data-variant')).toBe('true');
    const cv = q<HTMLVideoElement>(clip.container, '[data-ss="exercise-media-video"]')!;
    expect(cv.getAttribute('src')).toBe('/exercise-catalog-media/clip/push_jerk_rt.mp4');
    expect(cv.getAttribute('width')).toBe('1280');
    expect(cv.getAttribute('height')).toBe('720');
    const clipCaption = q(clip.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(clipCaption).toContain('Видеофрагмент (реальная съёмка)');
    expect(clipCaption).not.toMatch(/Rutube|https?:/i);
    expect(clipCaption).toContain('базовая демонстрация');
    expect(clipCaption).toContain('push jerk без паузы в подседе');
    expect(clipCaption).toContain('не эталон техники');
    expect(clip.container.innerHTML).not.toMatch(/https?:\/\//);
    cleanup();

    const brick = render(<ExerciseMedia exerciseId="pin_press_high" exerciseName="Жим с высоких пинов" />);
    const brickRoot = q(brick.container, '[data-ss="exercise-media"]')!;
    expect(brickRoot.getAttribute('data-kind')).toBe('brick');
    expect(brickRoot.getAttribute('data-fallback')).toBe('catalog');
    expect(brickRoot.getAttribute('data-variant')).toBe('true');
    const bv = q<HTMLVideoElement>(brick.container, '[data-ss="exercise-media-video"]')!;
    expect(bv.getAttribute('src')).toBe('/exercise-catalog-media/brick/barbell-pin-press.mp4');
    expect(bv.getAttribute('width')).toBe('720');
    expect(bv.getAttribute('height')).toBe('720');
    expect(bv.getAttribute('aria-label')).toContain('3D-анимация упражнения');
    const brickCaption = q(brick.container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(brickCaption).toContain('3D-анимация упражнения');
    expect(brickCaption).not.toMatch(/Brick|brickgym|https?:/i);
    expect(brickCaption).toContain('базовая демонстрация');
    expect(brickCaption).toContain('высота упоров варьируется');
    expect(brickCaption).toContain('не эталон техники');
    expect(brick.container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('musclewiki (pallof_hold): 1280×720, «Видео-демонстрация (реальная съёмка)» + обобщённая подпись', () => {
    const { container } = render(<ExerciseMedia exerciseId="pallof_hold" exerciseName="Палоф-холд" />);
    const root = q(container, '[data-ss="exercise-media"]')!;
    expect(root.getAttribute('data-kind')).toBe('musclewiki');
    expect(root.getAttribute('data-fallback')).toBe('catalog');
    expect(root.getAttribute('data-variant')).toBe('true');

    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/musclewiki/cables-cable-pallof-press-front.mp4');
    expect(v.getAttribute('width')).toBe('1280');
    expect(v.getAttribute('height')).toBe('720');
    expect(v.getAttribute('aria-label')).toContain('Видео-демонстрация (реальная съёмка)');
    expect(v.getAttribute('aria-label')).not.toContain('3D-анимация');

    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-демонстрация (реальная съёмка)');
    expect(caption).not.toMatch(/MuscleWiki|watermark|https?:/i);
    expect(caption).toContain('базовая демонстрация');
    expect(caption).toContain('динамический Pallof Press');
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('photos (clean_shrug): 2 кадра WebP «старт → финиш», lazy/async, обобщённая подпись', () => {
    const { container } = render(<ExerciseMedia exerciseId="clean_shrug" exerciseName="Шрага в взятии" />);
    const root = q(container, '[data-ss="exercise-media"]')!;
    expect(root.getAttribute('data-kind')).toBe('photos');
    expect(root.getAttribute('data-fallback')).toBe('catalog');
    expect(root.getAttribute('data-ex-id')).toBe('clean_shrug');
    expect(q(container, '[data-ss="exercise-media-video"]')).toBeNull();

    const imgs = Array.from(container.querySelectorAll<HTMLImageElement>('[data-ss="exercise-media-photo"]'));
    expect(imgs).toHaveLength(2);
    expect(imgs.map((img) => img.getAttribute('src'))).toEqual([
      '/exercise-catalog-media/photos/clean_shrug/0.webp',
      '/exercise-catalog-media/photos/clean_shrug/1.webp',
    ]);
    for (const img of imgs) {
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('decoding')).toBe('async');
      expect(img.getAttribute('width')).toBe('560');
      expect(img.getAttribute('height')).toBe('370');
      expect(img.getAttribute('alt')).toContain('Шрага в взятии');
    }
    expect(imgs[0].getAttribute('alt')).toContain('кадр 1/2');
    expect(imgs[1].getAttribute('alt')).toContain('кадр 2/2');

    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('2 кадра (старт → финиш)');
    expect(caption).not.toMatch(/LibreFit|AI-generated|https?:/i);
    expect(caption).toContain('не эталон техники');
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
  });

  it('EN: fallback-подпись переводит тип материала, variant и noteEn', () => {
    setLocale('en');
    const { container } = render(<ExerciseMedia exerciseId="push_jerk_pause" exerciseName="Paused push jerk" />);
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('aria-label')).toContain('Video clip (real footage)');
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Video clip (real footage)');
    expect(caption).toContain('base demonstration');
    expect(caption).toContain('push jerk without dip pause (catalog: paused push jerk)');
    expect(caption).toContain('not a technique standard');
    expect(caption).not.toContain('не эталон');
  });

  it('ошибка видео/фото → data-ss=exercise-media-fallback; смена упражнения сбрасывает ошибку', () => {
    const { container, rerender } = render(
      <ExerciseMedia exerciseId="heaving_balance" exerciseName="Heaving Balance" />,
    );
    fireEvent.error(q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!);
    expect(q(container, '[data-ss="exercise-media-fallback"]')).toBeTruthy();
    expect(q(container, '[data-ss="exercise-media-video"]')).toBeNull();

    rerender(<ExerciseMedia exerciseId="tall_snatch" exerciseName="Tall Snatch" />);
    expect(q(container, '[data-ss="exercise-media-fallback"]')).toBeNull();
    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-catalog-media/clip/tall_snatch_rt.mp4');
    expect(v.getAttribute('width')).toBe('1280');
    expect(v.getAttribute('height')).toBe('720');
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).toContain(
      'Видеофрагмент (реальная съёмка)',
    );
    expect(q(container, '[data-ss="exercise-media-caption"]')?.textContent).not.toMatch(/Rutube|How To|https?:/i);
    cleanup();

    const photos = render(<ExerciseMedia exerciseId="jerk_balance" exerciseName="Jerk Balance" />);
    const imgs = photos.container.querySelectorAll<HTMLImageElement>('[data-ss="exercise-media-photo"]');
    expect(imgs).toHaveLength(2);
    fireEvent.error(imgs[0]);
    expect(q(photos.container, '[data-ss="exercise-media-fallback"]')).toBeTruthy();
    expect(photos.container.querySelectorAll('[data-ss="exercise-media-photo"]')).toHaveLength(0);
  });

  it('старый id (back_squat) по-прежнему идёт через /exercise-media/... без data-fallback', () => {
    const { container } = render(<ExerciseMedia exerciseId="back_squat" exerciseName="Присед со штангой" />);
    const root = q(container, '[data-ss="exercise-media"]')!;
    expect(root.getAttribute('data-kind')).toBe('namnq');
    expect(root.getAttribute('data-ex-id')).toBe('back_squat');
    expect(root.hasAttribute('data-fallback')).toBe(false);
    expect(container.querySelector('[data-fallback]')).toBeNull();
    expect(container.innerHTML).not.toContain('data-fallback');
    expect(container.innerHTML).not.toContain('/exercise-catalog-media/');

    const v = q<HTMLVideoElement>(container, '[data-ss="exercise-media-video"]')!;
    expect(v.getAttribute('src')).toBe('/exercise-media/namnq/barbell-back-squat.mp4');
    expect(v.getAttribute('poster')).toBe('/exercise-media/posters/back_squat.webp');
    const caption = q(container, '[data-ss="exercise-media-caption"]')?.textContent || '';
    expect(caption).toContain('Видео-демонстрация');
    expect(caption).not.toMatch(/CC0|namnq|https?:/i);
    expect(caption).toContain('не эталон техники');
  });
});
