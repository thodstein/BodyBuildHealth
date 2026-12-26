import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { ArmExerciseMedia } from '../arm-exercise-media';
import { ArmExerciseLibraryV2 } from '../arm-exercise-library-v2';
import { ARM_EXERCISE_MEDIA_MAP } from '../../../../data/exercise-arm-media';

describe('ArmExerciseMedia: точное лицензированное демо или техническая анимация (P1-5)', () => {
  beforeEach(() => {
    cleanup();
    act(() => setLocale('ru'));
  });
  afterEach(() => {
    act(() => setLocale('ru'));
    cleanup();
  });

  it('licensed-демо: два постера, бейдж «лицензированное демо», видео по кнопке', () => {
    const { container } = render(<ArmExerciseMedia exerciseId="wrist_curl_bb" />);
    const root = container.querySelector('[data-arm="arm-exercise-media"]')!;
    expect(root.getAttribute('data-source-type')).toBe('licensed');
    expect(root.textContent).toContain('Лицензированное видео-демо');
    expect(root.textContent).toContain('лицензированное демо (точное)');
    const imgs = root.querySelectorAll('img');
    expect(imgs.length).toBe(2);
    for (const img of Array.from(imgs)) {
      expect(img.getAttribute('src')).toMatch(/^\/exercise-arm-media\/posters\//);
      expect(img.getAttribute('alt')).toMatch(/демо, кадр/);
    }
    expect(container.querySelector('[data-arm="arm-media-source-note"]')).toBeNull();
    expect(container.querySelector('[data-arm="arm-media-video"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Показать видео-демо' }));
    const video = container.querySelector('[data-arm="arm-media-video"]') as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.getAttribute('src')).toMatch(/^\/exercise-catalog-media\//);
    expect(video.getAttribute('poster')).toMatch(/^\/exercise-arm-media\/posters\//);
    expect(video.getAttribute('aria-label')).toMatch(/лицензированное демо/);
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть видео' }));
    expect(container.querySelector('[data-arm="arm-media-video"]')).toBeNull();
  });

  it('tech_animation: собственная анимация-схема, честная пометка RU/EN, без «variant»', () => {
    const { container, rerender } = render(<ArmExerciseMedia exerciseId="rolling_thunder" />);
    const root = container.querySelector('[data-arm="arm-exercise-media"]')!;
    expect(root.getAttribute('data-source-type')).toBe('tech_animation');
    expect(root.textContent).toContain('Техническая анимация (схема движения)');
    expect(root.textContent).toContain('техническая анимация');
    const note = container.querySelector('[data-arm="arm-media-source-note"]')?.textContent || '';
    expect(note).toContain('не видео-съёмка');
    expect(note).toContain('не норматив');
    fireEvent.click(screen.getByRole('button', { name: 'Показать видео-демо' }));
    const video = container.querySelector('[data-arm="arm-media-video"]') as HTMLVideoElement;
    expect(video.getAttribute('src')).toBe('/exercise-arm-media/tech/rolling_thunder.mp4');
    expect(video.getAttribute('poster')).toBe('/exercise-arm-media/tech/rolling_thunder-0.webp');
    act(() => setLocale('en'));
    rerender(<ArmExerciseMedia exerciseId="rolling_thunder" />);
    expect(container.textContent).toContain('Technical animation (movement schematic)');
    expect(container.textContent).toContain('technical animation');
    const noteEn = container.querySelector('[data-arm="arm-media-source-note"]')?.textContent || '';
    expect(noteEn).toContain('not live footage');
    expect(container.textContent).toContain('Hide video');
    expect(container.textContent).toContain('local technical animation');
    expect(container.textContent).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('compact-режим: превью и метка «схема» для анимации, fallback при ошибке', () => {
    const { container, rerender } = render(<ArmExerciseMedia exerciseId="rolling_thunder" compact />);
    const root = container.querySelector('[data-arm="arm-exercise-media"]')!;
    expect(root.classList.contains('av2-exercise-card-media')).toBe(true);
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.textContent).toContain('схема');
    expect(root.getAttribute('data-source-type')).toBe('tech_animation');
    const img = root.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/exercise-arm-media/tech/rolling_thunder-0.webp');
    fireEvent.error(img);
    expect(root.textContent).toContain('Демо-медиа');
    expect(root.querySelector('img')).toBeNull();
    rerender(<ArmExerciseMedia exerciseId="wrist_curl_bb" compact />);
    expect(container.querySelector('[data-arm="arm-exercise-media"]')?.textContent).not.toContain('схема');
  });

  it('full: ошибка кадра даёт fallback «Фото недоступно», ошибка видео — сообщение', () => {
    const { container } = render(<ArmExerciseMedia exerciseId="rolling_thunder" />);
    const imgs = container.querySelectorAll('img');
    fireEvent.error(imgs[0]);
    expect(container.textContent).toContain('Фото недоступно');
    expect(container.querySelectorAll('img').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Показать видео-демо' }));
    const video = container.querySelector('[data-arm="arm-media-video"]') as HTMLVideoElement;
    fireEvent.error(video);
    expect(container.textContent).toContain('Видео-демо не загрузилось');
    expect(container.querySelector('[data-arm="arm-media-video"]')).toBeNull();
  });

  it('неизвестный id — ничего не рендерит', () => {
    const { container } = render(<ArmExerciseMedia exerciseId="unknown_arm_ex" />);
    expect(container.querySelector('[data-arm="arm-exercise-media"]')).toBeNull();
  });

  it('каталог ARM: 167 карточек с превью; деталь показывает медиа и тип источника', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    const cards = container.querySelectorAll('[data-arm="v2-exercise-card"]');
    expect(cards.length).toBe(167);
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"] [data-arm="arm-exercise-media"]').length).toBe(
      167,
    );
    expect(Object.keys(ARM_EXERCISE_MEDIA_MAP).length).toBe(167);
    const techCard = Array.from(cards).find((c) => /Rolling Thunder/i.test(c.textContent || '')) as HTMLButtonElement;
    expect(techCard).toBeTruthy();
    fireEvent.click(techCard);
    const detail = container.querySelector('[data-arm="v2-exercise-detail"]')!;
    expect(detail.querySelector('[data-arm="arm-exercise-media"]')?.getAttribute('data-source-type')).toBe(
      'tech_animation',
    );
    expect(detail.textContent).toContain('Техническая анимация');
    expect(detail.textContent).toContain('Показать видео-демо');
  });
});
