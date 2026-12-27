/**
 * arm-exercise-library-guide.test.tsx — UI-гайд в шите детали библиотеки ARM:
 * блок ex-guide (summary/шаги/безопасность/источники), видео-описание
 * рядом с ArmExerciseMedia, RU-дефолт и реактивное EN-переключение.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { armExerciseGuide } from '../../../../engines/arm/arm-exercise-guide';
import { ArmExerciseLibraryV2 } from '../arm-exercise-library-v2';

const CYR_RE = /[А-Яа-яЁё]/;
const RAW_SNAKE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;
const PLACEHOLDER_RE = /TODO|FIXME|TBD|\bundefined\b|\bnull\b|\[object Object\]/;

const norm = (el: Element | null | undefined) =>
  String(el?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

function openExercise(container: HTMLElement, query: string, locale: 'ru' | 'en' = 'ru') {
  const search = screen.getByLabelText(
    locale === 'en' ? 'Search ARM exercises' : 'Поиск по упражнениям ARM',
  ) as HTMLInputElement;
  fireEvent.change(search, { target: { value: query } });
  const cards = container.querySelectorAll('[data-arm="v2-exercise-card"]');
  expect(cards.length, `search "${query}"`).toBe(1);
  fireEvent.click(cards[0] as HTMLButtonElement);
  const dialog = screen.getByRole('dialog');
  expect(dialog.querySelector('[data-arm="v2-exercise-detail"]')).toBeTruthy();
  return dialog;
}

describe('ArmExerciseLibraryV2: ex-guide и видео-описание (RU-дефолт)', () => {
  it('показывает summary, целевые мышцы, шаги, дыхание/темп/отдых, подсказки, ошибки, безопасность, альтернативы, прогрессию/регрессию, источники', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    const dialog = openExercise(container, 'Rolling Thunder (вращающаяся ручка)');
    const detail = dialog.querySelector('[data-arm="v2-exercise-detail"]')!;
    const guideNode = detail.querySelector('[data-arm="ex-guide"]') as HTMLElement;
    expect(guideNode).toBeTruthy();
    const g = armExerciseGuide('rolling_thunder', 'ru')!;

    expect(guideNode.textContent).toContain(g.summary);
    expect(norm(guideNode.querySelector('[data-arm="guide-target-muscles"]'))).toContain(g.targetMuscles[0]);
    const badges = Array.from(guideNode.querySelectorAll('.av2-badge')).map((b) => norm(b));
    expect(badges).toContain(g.equipmentLabel);
    expect(badges).toContain(g.movementLabel);
    expect(badges).toContain(g.difficultyLabel);

    const steps = guideNode.querySelectorAll('[data-arm="guide-steps"] li');
    expect(steps.length).toBe(g.executionSteps.length);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (const step of g.executionSteps) expect(guideNode.textContent).toContain(step);

    expect(norm(guideNode.querySelector('[data-arm="guide-breathing"]'))).toBe(g.breathing);
    expect(norm(guideNode.querySelector('[data-arm="guide-tempo"]'))).toBe(g.tempo);
    expect(norm(guideNode.querySelector('[data-arm="guide-rest"]'))).toBe(g.rest);
    expect(guideNode.querySelectorAll('[data-arm="guide-cues"] li').length).toBe(g.cues.length);
    expect(guideNode.querySelectorAll('[data-arm="guide-mistakes"] li').length).toBe(g.mistakes.length);
    const safetyItems = Array.from(guideNode.querySelectorAll('[data-arm="guide-safety"] li')).map((li) => norm(li));
    expect(safetyItems.length).toBe(g.safety.length);
    expect(safetyItems.join(' ')).toMatch(/врач/i);
    expect(safetyItems.join(' ')).toMatch(/юниор|подрост/i);
    expect(guideNode.querySelectorAll('[data-arm="guide-alternatives"] li').length).toBe(g.alternatives.length);
    expect(guideNode.querySelectorAll('[data-arm="guide-alternatives"] li').length).toBeGreaterThanOrEqual(3);
    expect(norm(guideNode.querySelector('[data-arm="guide-progression"]'))).toContain('Прогрессия');
    expect(norm(guideNode.querySelector('[data-arm="guide-regression"]'))).toContain('Регрессия');
    expect(norm(guideNode.querySelector('[data-arm="guide-evidence"]'))).toContain('не медицинская норма');
    expect(norm(guideNode.querySelector('[data-arm="guide-sources"]'))).toContain('каталог ARM');

    expect(RAW_SNAKE_RE.test(guideNode.textContent || '')).toBe(false);
    expect(PLACEHOLDER_RE.test(guideNode.textContent || '')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Понятно' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('видео-описание стоит рядом с ArmExerciseMedia и показывает kind, фазы, whatToWatch, disclaimer', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    const dialog = openExercise(container, 'Rolling Thunder (вращающаяся ручка)');
    const detail = dialog.querySelector('[data-arm="v2-exercise-detail"]')!;
    const media = detail.querySelector('[data-arm="arm-exercise-media"]') as HTMLElement;
    const videoNode = detail.querySelector('[data-arm="guide-video-description"]') as HTMLElement;
    expect(media).toBeTruthy();
    expect(videoNode).toBeTruthy();
    expect(media.nextElementSibling).toBe(videoNode);

    const g = armExerciseGuide('rolling_thunder', 'ru')!;
    expect(g.video.kind).toBe('tech_animation');
    expect(norm(videoNode)).toContain('техническая анимация');
    expect(videoNode.textContent).toContain(g.video.title);
    expect(videoNode.textContent).toContain(g.video.description);
    const chapters = Array.from(videoNode.querySelectorAll('[data-arm="guide-video-chapters"] li')).map((li) =>
      norm(li),
    );
    expect(chapters.length).toBe(g.video.chapters.length);
    expect(chapters[0]).toContain('Исходное положение');
    expect(chapters[1]).toContain('Рабочая фаза');
    expect(chapters[2]).toContain('Фиксация / пик');
    expect(chapters[3]).toContain('Возврат');
    const watch = Array.from(videoNode.querySelectorAll('[data-arm="guide-video-watch"] li')).map((li) => norm(li));
    expect(watch.length).toBeGreaterThanOrEqual(2);
    for (const item of g.video.whatToWatch) expect(videoNode.textContent).toContain(item);
    expect(norm(videoNode.querySelector('[data-arm="guide-video-disclaimer"]'))).toContain('не видео-съёмка');
    expect(norm(videoNode.querySelector('[data-arm="guide-video-disclaimer"]'))).toContain('не норматив');
    expect(RAW_SNAKE_RE.test(videoNode.textContent || '')).toBe(false);
    expect(PLACEHOLDER_RE.test(videoNode.textContent || '')).toBe(false);
  });

  it('видео-демонстрация (biceps_curl_barbell) показывает бейдж «видео-демонстрация» и описание демо', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    const dialog = openExercise(container, 'Сгибание рук со штангой');
    const videoNode = dialog.querySelector('[data-arm="guide-video-description"]') as HTMLElement;
    const g = armExerciseGuide('biceps_curl_barbell', 'ru')!;
    expect(g.video.kind).toBe('licensed');
    expect(norm(videoNode)).toContain('видео-демонстрация');
    expect(videoNode.textContent).toContain(g.video.title);
    expect(videoNode.textContent).toContain(g.video.description);
    expect(g.video.description).toMatch(/Видео-демонстрация/);
    expect(g.video.description).toContain('движение');
    const disclaimer = norm(videoNode.querySelector('[data-arm="guide-video-disclaimer"]'));
    expect(disclaimer).toMatch(/не медицинская рекомендация/);
    expect(disclaimer).not.toMatch(/лиценз|TalkToFit|namnq|MIT|CC0/i);
    expect(norm(videoNode)).not.toMatch(/TalkToFit|namnq|MIT|CC0|лиценз/i);
  });

  it('3D-анимация (wrist_curl_bb) показывает бейдж «3D-анимация» и заголовок «3D-анимация упражнения»', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    const dialog = openExercise(container, 'Сгибание кисти со штангой');
    const videoNode = dialog.querySelector('[data-arm="guide-video-description"]') as HTMLElement;
    const g = armExerciseGuide('wrist_curl_bb', 'ru')!;
    expect(g.video.kind).toBe('licensed');
    expect(g.video.title).toContain('3D-анимация упражнения');
    expect(norm(videoNode)).toContain('3D-анимация');
    expect(videoNode.textContent).toContain(g.video.title);
    expect(videoNode.textContent).not.toMatch(/видео-демонстрация/i);
    expect(videoNode.textContent).not.toMatch(/TalkToFit|namnq|MIT|CC0|лиценз/i);
  });
});

describe('ArmExerciseLibraryV2: реактивный EN-гайд и видео-описание', () => {
  it('переключает EN/RU на лету: EN summary/шаги/видео без кириллицы, возврат на RU', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    openExercise(container, 'Rolling Thunder (вращающаяся ручка)');
    const gRu = armExerciseGuide('rolling_thunder', 'ru')!;
    const gEn = armExerciseGuide('rolling_thunder', 'en')!;
    expect(screen.getByRole('dialog').querySelector('[data-arm="ex-guide"]')?.textContent).toContain(gRu.summary);

    act(() => setLocale('en'));
    try {
      const dialog = screen.getByRole('dialog');
      const guideNode = dialog.querySelector('[data-arm="ex-guide"]') as HTMLElement;
      const videoNode = dialog.querySelector('[data-arm="guide-video-description"]') as HTMLElement;
      expect(guideNode.textContent).toContain(gEn.summary);
      expect(guideNode.textContent).not.toContain(gRu.summary);
      for (const step of gEn.executionSteps) expect(guideNode.textContent).toContain(step);
      expect(norm(guideNode.querySelector('[data-arm="guide-target-muscles"]'))).toContain('Target muscles and links:');
      expect(norm(guideNode.querySelector('[data-arm="guide-safety"]'))).toMatch(/consult a doctor/i);
      expect(norm(guideNode.querySelector('[data-arm="guide-progression"]'))).toContain('Progression for');
      expect(norm(guideNode.querySelector('[data-arm="guide-evidence"]'))).toContain('not a medical norm');

      expect(norm(videoNode)).toContain('technical animation');
      expect(videoNode.textContent).toContain(gEn.video.title);
      expect(videoNode.textContent).toContain(gEn.video.description);
      expect(norm(videoNode.querySelector('[data-arm="guide-video-watch"]'))).toContain(gEn.video.whatToWatch[0]);
      expect(norm(videoNode.querySelector('[data-arm="guide-video-disclaimer"]'))).toContain('not video footage');
      expect(norm(videoNode.querySelector('[data-arm="guide-video-disclaimer"]'))).toContain('not a norm');

      expect(CYR_RE.test(guideNode.textContent || '')).toBe(false);
      expect(CYR_RE.test(videoNode.textContent || '')).toBe(false);
      expect(RAW_SNAKE_RE.test(guideNode.textContent || '')).toBe(false);
      expect(PLACEHOLDER_RE.test(guideNode.textContent || '')).toBe(false);
    } finally {
      act(() => setLocale('ru'));
    }

    const dialogRu = screen.getByRole('dialog');
    const guideRu = dialogRu.querySelector('[data-arm="ex-guide"]') as HTMLElement;
    const videoRu = dialogRu.querySelector('[data-arm="guide-video-description"]') as HTMLElement;
    expect(guideRu.textContent).toContain(gRu.summary);
    expect(guideRu.textContent).not.toContain(gEn.summary);
    expect(norm(videoRu)).toContain('техническая анимация');
    expect(videoRu.textContent).toContain(gRu.video.title);
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Понятно' })).toBeTruthy();
  });

  it('видео-демонстрация переключает бейдж на «video demonstration» и EN-описание', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    openExercise(container, 'Сгибание рук со штангой');
    act(() => setLocale('en'));
    try {
      const dialog = screen.getByRole('dialog');
      const videoNode = dialog.querySelector('[data-arm="guide-video-description"]') as HTMLElement;
      const gEn = armExerciseGuide('biceps_curl_barbell', 'en')!;
      expect(norm(videoNode)).toContain('video demonstration');
      expect(videoNode.textContent).toContain(gEn.video.title);
      expect(videoNode.textContent).toContain(gEn.video.description);
      expect(norm(videoNode.querySelector('[data-arm="guide-video-watch"]'))).toContain(gEn.video.whatToWatch[0]);
      expect(norm(videoNode.querySelector('[data-arm="guide-video-disclaimer"]'))).toMatch(
        /not individual coaching or medical advice/i,
      );
      expect(norm(videoNode)).not.toMatch(/TalkToFit|namnq|MIT|CC0|licensed|лиценз/i);
      expect(CYR_RE.test(videoNode.textContent || '')).toBe(false);
    } finally {
      act(() => setLocale('ru'));
    }
    expect(norm(screen.getByRole('dialog').querySelector('[data-arm="guide-video-description"]'))).toContain(
      'видео-демонстрация',
    );
  });
});
