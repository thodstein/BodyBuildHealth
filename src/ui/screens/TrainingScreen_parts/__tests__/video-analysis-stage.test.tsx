import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { VideoAnalysisStage } from '../VideoAnalysisStage';

describe('VideoAnalysisStage', () => {
  it('renders inline capture controls cleanly', () => {
    render(<VideoAnalysisStage lift="squat" title="Тест присед" captureLabel="Снять подход" />);
    expect(screen.getByText('Снять подход')).toBeTruthy();
    expect(screen.getByText('Из галереи')).toBeTruthy();
  });

  it('renders fullscreen empty state with clear camera & gallery actions (never blank)', () => {
    render(
      <VideoAnalysisStage
        lift="squat"
        title="Присед PRO"
        defaultFullscreen
        hideControlsWhenEmpty
      />,
    );
    expect(screen.getByTestId('video-analysis-stage-modal')).toBeTruthy();
    expect(screen.getByTestId('video-analysis-stage-empty')).toBeTruthy();
    expect(screen.getByText('Из галереи')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Закрыть разбор'));
    expect(screen.queryByTestId('video-analysis-stage-modal')).toBeNull();
  });

  it('shows full controls, zoom pills, depth/grid layers, and OnForm markup tools with color swatches when video loaded', () => {
    render(
      <VideoAnalysisStage
        lift="bench"
        title="Жим PRO"
        initialUrl="blob:test-video"
        captureLabel="Снять жим"
      />,
    );
    expect(screen.getByTestId('video-analysis-stage-modal')).toBeTruthy();
    expect(screen.getByText('Скелет')).toBeTruthy();
    expect(screen.getByText('Углы')).toBeTruthy();
    expect(screen.getAllByText('Отвес').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Глубина')).toBeTruthy();
    expect(screen.getByText('Сетка')).toBeTruthy();
    expect(screen.getByText('ЦМ/баланс')).toBeTruthy();
    expect(screen.getByText('Вектор v')).toBeTruthy();
    expect(screen.getByText('Траектория')).toBeTruthy();
    expect(screen.getByText('PNG кадра')).toBeTruthy();
    expect(screen.getByText('Трек блина')).toBeTruthy();
    expect(screen.getByText('Сравнение')).toBeTruthy();
    expect(screen.getByText('−1f')).toBeTruthy();
    expect(screen.getByText('+1f')).toBeTruthy();
    expect(screen.getByTestId('video-analysis-stage-zoom')).toBeTruthy();
    expect(screen.getByTestId('video-analysis-stage-markup-bar')).toBeTruthy();

    const arrowBtn = screen.getByText('Стрелка');
    fireEvent.click(arrowBtn);
    expect(arrowBtn.getAttribute('aria-pressed')).toBe('true');

    const horizonBtn = screen.getByText('Горизонт');
    fireEvent.click(horizonBtn);
    expect(horizonBtn.getAttribute('aria-pressed')).toBe('true');
    expect(arrowBtn.getAttribute('aria-pressed')).toBe('false');

    const redSwatch = screen.getByLabelText('Цвет разметки: Красный');
    fireEvent.click(redSwatch);
    expect(redSwatch.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByText('Сравнение'));
    expect(screen.getByTestId('video-analysis-stage-compare')).toBeTruthy();
    expect(screen.getByText('2 видео рядом (эталон)')).toBeTruthy();

    fireEvent.click(screen.getByText('1.5×z'));
    expect(screen.getByText('1.5×z').getAttribute('aria-pressed')).toBe('true');

    // Trim, Mirror & Freehand Pen controls
    expect(screen.getByTestId('video-analysis-stage-trim')).toBeTruthy();
    expect(screen.getByText('[A')).toBeTruthy();
    expect(screen.getByText('B]')).toBeTruthy();

    const mirrorBtn = screen.getByLabelText('Отразить видео');
    fireEvent.click(mirrorBtn);
    expect(mirrorBtn.getAttribute('aria-pressed')).toBe('true');

    const penBtn = screen.getByText('Маркер');
    fireEvent.click(penBtn);
    expect(penBtn.getAttribute('aria-pressed')).toBe('true');

    // Escape closes fullscreen modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('video-analysis-stage-modal')).toBeNull();
  });
});
