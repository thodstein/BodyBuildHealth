import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getMuscles } from 'js-rich-body-highlighter';
import { BodyMuscleMap } from '../BodyMuscleMap';
import { buildWorkoutSummary, MUSCLE_COLORS } from '../../../../engines/workout-summary.engine';
import type { StrengthLogEntry, WorkoutLog } from '../../../../core/types';

function mkWorkout(date: string, weight = 80): WorkoutLog {
  const exercise: StrengthLogEntry = {
    id: `${date}_bench`,
    date,
    exerciseId: 'bench_press',
    exerciseName: 'Жим штанги лёжа',
    sets: [
      { weight, reps: 8, rir: 2 },
      { weight, reps: 8, rir: 1 },
      { weight, reps: 7, rir: 1 },
    ],
    totalVolume: weight * 23,
    estimated1RM: 101,
    isCompound: true,
  };
  return {
    id: `w_${date}`,
    date,
    duration: 60,
    exercises: [exercise],
    overallRPE: 8,
    recoveryBefore: 5,
    split: 'Upper',
  };
}

const summary = buildWorkoutSummary([mkWorkout('2026-12-15')]);

afterEach(() => {
  cleanup();
  try {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-apk-theme');
  } catch {
    /* ignore */
  }
});

describe('BodyMuscleMap — SSR-разметка', () => {
  it('renderToStaticMarkup отдаёт заголовок/переключатель/легенду без SVG', () => {
    const html = renderToStaticMarkup(<BodyMuscleMap summary={summary} />);
    expect(html).toContain('Карта мышц');
    expect(html).toContain('Спереди');
    expect(html).toContain('Сзади');
    expect(html).toContain('Грудь');
    expect(html).toContain('подх/нед');
    // MuscleMap создаёт SVG в useEffect — в статической разметке путей нет.
    expect(html).not.toContain('data-muscle-id');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
  });

  it('пустое состояние рендерится и в SSR, без нулей и NaN', () => {
    const html = renderToStaticMarkup(<BodyMuscleMap summary={null} />);
    expect(html).toContain('Пока нет данных для карты мышц — запишите тренировку');
    expect(html).not.toContain('0 подх');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
  });
});

describe('BodyMuscleMap — jsdom render', () => {
  it('рисует модель и доступную легенду; клик по мышце выбирает её и показывает упражнения', () => {
    const { container, getByRole, getByText, getAllByText, queryByText } = render(<BodyMuscleMap summary={summary} />);

    const img = getByRole('img');
    expect(img.getAttribute('aria-label')).toContain('Модель тела');
    expect(img.getAttribute('aria-label')).toContain('Грудь');

    const frontMasks = container.querySelectorAll('path[data-muscle-id]');
    expect(frontMasks.length).toBe(getMuscles('male', 'front').length);
    expect(frontMasks.length).toBeGreaterThan(0);

    const chestBtn = getByRole('button', { name: /^Грудь:/ });
    expect(chestBtn).toHaveAttribute('aria-pressed', 'false');
    expect(chestBtn.getAttribute('aria-label')).toMatch(/подх\/нед/);
    expect(chestBtn.getAttribute('aria-label')).toMatch(/ниже MEV|в норме|выше MRV|близко к MRV/);

    // Сначала упражнений нет в панели выбранной мышцы.
    expect(queryByText('Упражнения')).toBeNull();

    fireEvent.click(chestBtn);
    expect(chestBtn).toHaveAttribute('aria-pressed', 'true');
    expect(getByText('Упражнения')).toBeInTheDocument();
    expect(getByText('Жим штанги лёжа')).toBeInTheDocument();
    expect(getAllByText('Грудь').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(chestBtn);
    expect(chestBtn).toHaveAttribute('aria-pressed', 'false');
    expect(queryByText('Упражнения')).toBeNull();
  });

  it('переключатель front/back меняет вид, aria-pressed и набор масок', () => {
    const { container, getByRole } = render(<BodyMuscleMap summary={summary} gender="female" />);
    const section = container.querySelector('[data-muscle-map]') as HTMLElement;
    expect(section.getAttribute('data-body-gender')).toBe('female');
    expect(container.querySelector('[data-body-view]')?.getAttribute('data-body-view')).toBe('front');
    expect(container.querySelectorAll('path[data-muscle-id]').length).toBe(getMuscles('female', 'front').length);

    const frontBtn = getByRole('button', { name: 'Спереди' });
    const backBtn = getByRole('button', { name: 'Сзади' });
    expect(frontBtn).toHaveAttribute('aria-pressed', 'true');
    expect(backBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(backBtn);
    expect(frontBtn).toHaveAttribute('aria-pressed', 'false');
    expect(backBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('[data-body-view]')?.getAttribute('data-body-view')).toBe('back');
    expect(container.querySelectorAll('path[data-muscle-id]').length).toBe(getMuscles('female', 'back').length);
  });

  it('клик по маске тела (onMuscleClick) выбирает соответствующую мышцу', () => {
    const { container, getByRole } = render(<BodyMuscleMap summary={summary} />);
    const mask = getMuscles('male', 'front').find((m) => m.group === 'chest');
    expect(mask).toBeTruthy();
    const path = container.querySelector(`path[data-muscle-id="${mask!.id}"]`) as SVGPathElement;
    expect(path).toBeTruthy();
    fireEvent.click(path);
    const chestBtn = getByRole('button', { name: /^Грудь:/ });
    expect(chestBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('пустое состояние: сообщение, нейтральная модель, без нулей и кнопок-мышц', () => {
    const { container, getByText, queryByRole } = render(<BodyMuscleMap summary={null} />);
    expect(getByText('Пока нет данных для карты мышц — запишите тренировку')).toBeInTheDocument();
    expect(queryByRole('button', { name: /^Грудь:/ })).toBeNull();
    expect(container.textContent || '').not.toContain('0 подх');
    expect(container.textContent || '').not.toContain('NaN');
    expect(container.textContent || '').not.toContain('undefined');
    // Нейтральное тело всё равно нарисовано (все маски с opacity 0).
    expect(container.querySelectorAll('path[data-muscle-id]').length).toBe(getMuscles('male', 'front').length);
    const img = queryByRole('img');
    expect(img?.getAttribute('aria-label')).toContain('нет данных');
  });

  it('highlights без сводки: легенда по display-группам с интенсивностью (без выдуманных подходов)', () => {
    const highlights = [{ group: 'chest' as const, intensity: 70, color: MUSCLE_COLORS.chest }];
    const { getByRole, getByText } = render(<BodyMuscleMap highlights={highlights} />);
    const btn = getByRole('button', { name: /^Грудь: интенсивность, 70%$/ });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(getByText(/интенсивность 70%/)).toBeInTheDocument();
  });

  it('тема: auto читает data-theme на <html> (дефолт dark), prop theme перекрывает', () => {
    const dark = render(<BodyMuscleMap summary={summary} />);
    expect(dark.container.querySelector('[data-muscle-map]')?.getAttribute('data-body-theme')).toBe('dark');
    dark.unmount();

    document.documentElement.setAttribute('data-theme', 'light');
    const light = render(<BodyMuscleMap summary={summary} />);
    expect(light.container.querySelector('[data-muscle-map]')?.getAttribute('data-body-theme')).toBe('light');
    light.unmount();

    const forced = render(<BodyMuscleMap summary={summary} theme="dark" />);
    expect(forced.container.querySelector('[data-muscle-map]')?.getAttribute('data-body-theme')).toBe('dark');
  });
});
