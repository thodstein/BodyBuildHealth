/**
 * exercise-lab-sportsreflector.test.tsx — VX-02/VX-03: UI-блок справочника SportsReflector Open
 * в каталоге ExerciseLabCatalog (data-sr-reference).
 *
 * Проверяем: блок и дисклеймер рендерятся; поиск фильтрует 108 упражнений; выбор barbell-squat
 * показывает golden ROM, ошибки (правило/коррекция/зона риска/регрессия) и до 5 замен со
 * сходством и тегами; полный локальный набор медиа (108 оригинальных video+poster, preload=none,
 * без автоплея, fallback-постер loading="lazy"); пустой результат поиска; тап-цели ≥44px;
 * существующий каталог не сломан.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ExerciseLabCatalog from '../ExerciseLabCatalog';
import {
  listSportsReflectorExercises,
  listSportsReflectorMedia,
} from '../../../../engines/studios/sportsreflector-reference.engine';

afterEach(() => {
  cleanup();
});

function renderReference() {
  const view = render(<ExerciseLabCatalog />);
  const block = view.container.querySelector('[data-sr-reference]') as HTMLElement;
  expect(block).not.toBeNull();
  return { ...view, block };
}

describe('ExerciseLabCatalog: справочник SportsReflector Open (VX-02/VX-03)', () => {
  it('блок data-sr-reference рендерится с дисклеймером и 108 упражнениями', () => {
    const { block } = renderReference();
    expect(within(block).getByText(/Справочник SportsReflector Open: 108 упражнений/)).toBeTruthy();
    expect(block.textContent).toContain(
      'Ориентир SportsReflector Open (CC BY 4.0); не диагноз и не автоматическая оценка техники',
    );
    expect(block.textContent).toContain('304 правил ошибок');
    expect(block.textContent).toContain('648 замен');
    expect(block.textContent).toContain('17 паттернов движения');
    expect(listSportsReflectorMedia()).toHaveLength(108);
    expect(block.textContent).toContain('Локальное медиа: 108 клипов');
    expect(block.textContent).toContain('вне PWA precache');
    expect(within(block).getByText('Найдено: 108 из 108')).toBeTruthy();
    const options = block.querySelectorAll('[data-sr-slug]');
    expect(options).toHaveLength(108);
    expect(block.querySelector('[data-sr-placeholder]')).toBeTruthy();
    expect(block.querySelector('[data-sr-detail]')).toBeNull();
  });

  it('кнопки выбора упражнения — type=button, aria-pressed и тап-цель ≥44px', () => {
    const { block } = renderReference();
    const options = Array.from(block.querySelectorAll('[data-sr-slug]')) as HTMLButtonElement[];
    expect(options.length).toBe(108);
    for (const btn of options) {
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(Number.parseInt(btn.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }
    const barbell = screen.getByTestId('sr-ex-barbell-squat');
    fireEvent.click(barbell);
    expect(barbell.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('sr-ex-barbell-squat').getAttribute('aria-pressed')).toBe('true');
  });

  it('поиск фильтрует список (регистр/дефис), пустой запрос возвращает 108, неизвестный — пустое состояние', () => {
    const { block } = renderReference();
    const input = block.querySelector('[data-sr-search]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.getAttribute('aria-label')).toContain('SportsReflector Open');

    fireEvent.change(input, { target: { value: 'BARBELL SQUAT' } });
    const filtered = block.querySelectorAll('[data-sr-slug]');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.length).toBeLessThan(108);
    expect(screen.getByTestId('sr-ex-barbell-squat')).toBeTruthy();
    expect(block.textContent).toContain(`Найдено: ${filtered.length} из 108`);

    fireEvent.change(input, { target: { value: 'db goblet' } });
    expect(block.querySelectorAll('[data-sr-slug]')).toHaveLength(1);
    expect(screen.getByTestId('sr-ex-db-goblet-squat')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'zzzz-nothing' } });
    expect(block.querySelectorAll('[data-sr-slug]')).toHaveLength(0);
    const empty = block.querySelector('[data-sr-empty]') as HTMLElement;
    expect(empty).not.toBeNull();
    expect(empty.textContent).toContain('Ничего не найдено');
    expect(empty.textContent).toContain('108 упражнений');

    fireEvent.change(input, { target: { value: '' } });
    expect(block.querySelectorAll('[data-sr-slug]')).toHaveLength(108);
    expect(block.querySelector('[data-sr-empty]')).toBeNull();
  });

  it('выбор barbell-squat: golden ROM, ошибки (правило/коррекция/зона риска/регрессия), 5 замен с тегами', () => {
    const { block } = renderReference();
    fireEvent.click(screen.getByTestId('sr-ex-barbell-squat'));

    const detail = block.querySelector('[data-sr-detail]') as HTMLElement;
    expect(detail).not.toBeNull();
    expect(block.querySelector('[data-sr-placeholder]')).toBeNull();

    // Golden ROM: сустав → min–max, ROM°
    const rom = detail.querySelector('[data-sr-rom]') as HTMLElement;
    expect(rom).not.toBeNull();
    expect(rom.textContent).toContain('Golden ROM');
    const leftKnee = rom.querySelector('[data-sr-rom-joint="left_knee"]') as HTMLElement;
    expect(leftKnee.textContent).toContain('Левое колено');
    expect(leftKnee.textContent).toContain('80.5–159.3°');
    expect(leftKnee.textContent).toContain('ROM 78.8°');
    expect(rom.textContent).toContain('Наклон корпуса');

    // Ошибки: 3 у barbell-squat, реальные поля донора.
    const faultsEl = detail.querySelector('[data-sr-faults]') as HTMLElement;
    expect(faultsEl).not.toBeNull();
    const faults = faultsEl.querySelectorAll('[data-sr-fault]');
    expect(faults).toHaveLength(3);
    const shallow = faultsEl.querySelector('[data-sr-fault="shallow_depth"]') as HTMLElement;
    expect(shallow).not.toBeNull();
    expect(shallow.textContent).toContain('Insufficient Squat Depth');
    expect(shallow.textContent).toContain('тяжесть: средняя');
    expect(shallow.textContent).toContain('Правило детекции (ориентир):');
    expect(shallow.textContent).toContain('knee_min_deg > 88.3');
    expect(shallow.textContent).toContain('Коррекция:');
    expect(shallow.textContent).toContain('Slow the eccentric to 3 seconds');
    expect(shallow.textContent).toContain('Зона риска (ориентир):');
    expect(shallow.textContent).toContain('patellar_tendon_underload');
    expect(shallow.textContent).toContain('Регрессия (ориентир):');
    expect(shallow.textContent).toContain('db-goblet-squat');

    const highFault = faultsEl.querySelector('[data-sr-fault="knee_valgus_asymmetry"]') as HTMLElement;
    expect(highFault).not.toBeNull();
    expect(highFault.textContent).toContain('тяжесть: высокая');

    // Замены: топ-5 из 6 (bw-squat 6-й не показан), сходство и теги.
    const subsEl = detail.querySelector('[data-sr-subs]') as HTMLElement;
    expect(subsEl).not.toBeNull();
    const subs = subsEl.querySelectorAll('[data-sr-sub]');
    expect(subs).toHaveLength(5);
    const front = subsEl.querySelector('[data-sr-sub="barbell-front-squat"]') as HTMLElement;
    expect(front).not.toBeNull();
    expect(front.textContent).toContain('Front Squat');
    expect(front.textContent).toContain('сходство 0.999');
    expect(front.textContent).toContain('ROM 0.994');
    expect(front.textContent).toContain('мышцы 1.000');
    expect(front.textContent).toContain('тот же паттерн');
    const goblet = subsEl.querySelector('[data-sr-sub="db-goblet-squat"]') as HTMLElement;
    expect(goblet).not.toBeNull();
    expect(goblet.textContent).toContain('регрессия для новичка');
    expect(subsEl.querySelector('[data-sr-sub="bw-squat"]')).toBeNull();
  });

  it('локальное медиа: полный набор 108 клипов, video preload=none без автоплея, постер loading=lazy при ошибке', () => {
    const media = listSportsReflectorMedia();
    const exercises = listSportsReflectorExercises();
    expect(media).toHaveLength(108);
    expect(exercises).toHaveLength(108);
    expect(new Set(media.map((m) => m.slug))).toEqual(new Set(exercises.map((e) => e.slug)));
    const first = media[0];
    const second = media[1];

    const { block } = renderReference();
    fireEvent.click(screen.getByTestId(`sr-ex-${first.slug}`));
    const mediaEl = block.querySelector('[data-sr-media]') as HTMLElement;
    expect(mediaEl).not.toBeNull();
    const video = mediaEl.querySelector('video[data-sr-media-video]') as HTMLVideoElement | null;
    expect(video).not.toBeNull();
    expect(video!.getAttribute('src')).toBe(`/exercise-media/sportsreflector/videos/${first.slug}.mp4`);
    expect(video!.getAttribute('poster')).toBe(`/exercise-media/sportsreflector/posters/${first.slug}.jpg`);
    expect(video!.hasAttribute('controls')).toBe(true);
    expect(video!.getAttribute('preload')).toBe('none');
    expect(video!.muted).toBe(true);
    expect(video!.loop).toBe(true);
    expect(video!.playsInline).toBe(true);
    expect(video!.autoplay).toBe(false);
    expect(video!.hasAttribute('autoplay')).toBe(false);
    expect(mediaEl.querySelector('img')).toBeNull();
    expect(mediaEl.textContent).toContain('3D Exercise Animations by SportsReflector');
    expect(video!.getAttribute('aria-label')).toContain(first.exercise);

    // Ошибка загрузки видео → fallback-постер с loading="lazy" (без предзагрузки всех постеров).
    fireEvent.error(video!);
    const poster = mediaEl.querySelector('img[data-sr-media-poster]') as HTMLImageElement | null;
    expect(poster).not.toBeNull();
    expect(poster!.getAttribute('src')).toBe(`/exercise-media/sportsreflector/posters/${first.slug}.jpg`);
    expect(poster!.getAttribute('loading')).toBe('lazy');
    expect(poster!.getAttribute('decoding')).toBe('async');
    expect(mediaEl.querySelector('video')).toBeNull();

    // Переход на другое упражнение снова монтирует video (preload=none), постер-ошибка не липнет.
    fireEvent.click(screen.getByTestId(`sr-ex-${second.slug}`));
    const mediaEl2 = block.querySelector('[data-sr-media]') as HTMLElement;
    const video2 = mediaEl2.querySelector('video[data-sr-media-video]') as HTMLVideoElement | null;
    expect(video2).not.toBeNull();
    expect(video2!.getAttribute('src')).toBe(`/exercise-media/sportsreflector/videos/${second.slug}.mp4`);
    expect(video2!.getAttribute('preload')).toBe('none');

    // Основной каталог Lab остаётся на месте и продолжает работать рядом со справочником.
    expect(document.querySelectorAll('.lib-excard').length).toBeGreaterThan(0);
  });

  it('выбор другого упражнения обновляет детали (barbell-bench: другая ROM и ошибки)', () => {
    const { block } = renderReference();
    fireEvent.click(screen.getByTestId('sr-ex-barbell-bench'));
    const detail = block.querySelector('[data-sr-detail]') as HTMLElement;
    expect(detail).not.toBeNull();
    expect(detail.textContent).toContain('Bench Press');
    expect(detail.querySelectorAll('[data-sr-fault]').length).toBeGreaterThanOrEqual(1);
    const firstRom = detail.querySelector('[data-sr-rom]')?.textContent || '';
    fireEvent.click(screen.getByTestId('sr-ex-barbell-squat'));
    const secondRom = block.querySelector('[data-sr-rom]')?.textContent || '';
    expect(secondRom).not.toBe(firstRom);
  });
});
