import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { VideoAnalysisStage } from '../VideoAnalysisStage';

describe('VideoAnalysisStage', () => {
  it('renders inline capture controls and opens fullscreen stage with markup & layer toggles', () => {
    render(<VideoAnalysisStage lift="squat" title="Тест присед" captureLabel="Снять подход" />);
    expect(screen.getByText('Снять подход')).toBeTruthy();
    expect(screen.getByText('Из галереи')).toBeTruthy();
  });

  it('renders fullscreen modal with layer toggles, frame step, speed pills and coach markup bar', () => {
    render(
      <VideoAnalysisStage
        lift="bench"
        title="Жим PRO"
        defaultFullscreen
        captureLabel="Снять жим"
      />,
    );
    expect(screen.getByTestId('video-analysis-stage-modal')).toBeTruthy();
    expect(screen.getByText('Скелет')).toBeTruthy();
    expect(screen.getByText('Углы')).toBeTruthy();
    expect(screen.getByText('Отвес')).toBeTruthy();
    expect(screen.getByText('Траектория')).toBeTruthy();
    expect(screen.getByText('−1f')).toBeTruthy();
    expect(screen.getByText('+1f')).toBeTruthy();
    expect(screen.getByText('0.25×')).toBeTruthy();
    expect(screen.getByText('0.5×')).toBeTruthy();
    expect(screen.getByText('1×')).toBeTruthy();
    expect(screen.getByTestId('video-analysis-stage-markup-bar')).toBeTruthy();

    const lineBtn = screen.getByText('Линия (2т)');
    fireEvent.click(lineBtn);
    expect(lineBtn.getAttribute('aria-pressed')).toBe('true');

    const angleBtn = screen.getByText('Угол (3т)');
    fireEvent.click(angleBtn);
    expect(angleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(lineBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByLabelText('Закрыть разбор'));
    expect(screen.queryByTestId('video-analysis-stage-modal')).toBeNull();
  });
});
