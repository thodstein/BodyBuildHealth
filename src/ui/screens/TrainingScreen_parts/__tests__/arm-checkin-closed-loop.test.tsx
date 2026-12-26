/**
 * arm-checkin-closed-loop.test.tsx — P1-2: замкнутый контур боли в карточке чек-ина.
 *
 * Проверяет: две недели боли ≥4 → панель с действиями; decline сохраняется под
 * согласием и подавляет повтор в ту же неделю; красный флаг даёт превью «Стоп,
 * к врачу» без кнопок снижения объёма и сохраняется в чек-ине; EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmCheckinCard } from '../arm-checkin-card';
import { setLocale } from '../../../../data/interactions-labels';
import { ARM_PAIN_DECISION_KEY, loadArmPainDecisions } from '../../../../engines/arm/arm-pain-feedback.engine';
import { ARM_CHECKIN_KEY } from '../../../../engines/arm/arm-weekly-checkin.engine';

const PAIN_CHECKINS = [
  { id: 'ci-1', week: 1, dateIso: '2026-01-06', energy010: 7, elbowPain010: 6 },
  { id: 'ci-2', week: 2, dateIso: '2026-01-13', energy010: 7, elbowPain010: 7 },
];

function seedPainCheckins() {
  localStorage.setItem('he_arm_consent_v1', '1');
  localStorage.setItem(ARM_CHECKIN_KEY, JSON.stringify(PAIN_CHECKINS));
}

describe('ArmCheckinCard: замкнутый контур боли', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('две недели боли ≥4 → панель и действия; «Отклонить» сохраняет решение и подавляет повтор', () => {
    seedPainCheckins();
    const { unmount } = render(<ArmCheckinCard week={3} />);

    const panel = document.querySelector('[data-arm="pain-closed-loop"]');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('data-severity')).toBe('warn');
    expect(panel?.textContent).toContain('сигнал разгрузки');
    expect(panel?.textContent).toContain('42741895');
    expect(panel?.textContent).toContain('не диагноз');
    expect(screen.getByRole('button', { name: /Снизить объём/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Заменить упражнение' })).toBeTruthy();
    const declineBtn = screen.getByRole('button', { name: 'Отклонить' });

    fireEvent.click(declineBtn);
    const stored = JSON.parse(localStorage.getItem(ARM_PAIN_DECISION_KEY) || '[]');
    expect(stored.length).toBe(1);
    expect(stored[0]).toMatchObject({ week: 3, action: 'decline', painAvgLast2: 6.5 });
    expect(stored[0].dateIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(loadArmPainDecisions()[0].action).toBe('decline');

    const savedChoice = document.querySelector('[data-arm="pain-decision-saved"]');
    expect(savedChoice?.textContent).toContain('Отклонено (сохранено)');
    expect(screen.queryByRole('button', { name: 'Отклонить' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Снизить объём/ })).toBeNull();

    // Новый рендер в ту же неделю: решение сохранено, предложение не повторяется.
    unmount();
    render(<ArmCheckinCard week={3} />);
    expect(document.querySelector('[data-arm="pain-decision-saved"]')?.textContent).toContain('Отклонено (сохранено)');
    expect(screen.queryByRole('button', { name: 'Отклонить' })).toBeNull();
  });

  it('красный флаг в форме → превью «Стоп, к врачу»; сохранение пишет поля, кнопок разгрузки нет', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    const { container } = render(<ArmCheckinCard week={3} />);
    expect(container.querySelector('[data-arm="pain-closed-loop"]')?.getAttribute('data-severity')).toBe('none');

    fireEvent.click(screen.getByRole('button', { name: 'Во время' }));
    fireEvent.click(screen.getByRole('button', { name: 'Локоть' }));
    const night = screen.getByRole('button', { name: 'Ночная боль' });
    expect(night.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(night);
    expect(night.getAttribute('aria-pressed')).toBe('true');

    const preview = container.querySelector('[data-arm="pain-closed-loop"]')!;
    expect(preview.getAttribute('data-severity')).toBe('stop');
    expect(preview.textContent).toContain('Стоп, к врачу');
    expect(preview.textContent).toContain('не диагноз');
    expect(preview.querySelector('.av2-notice-danger')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Снизить объём/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Заменить упражнение' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Понятно, к врачу' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить чек-ин' }));
    const stored = JSON.parse(localStorage.getItem(ARM_CHECKIN_KEY) || '[]');
    expect(stored.length).toBe(1);
    expect(stored[0]).toMatchObject({
      week: 3,
      painTiming: 'during',
      painRegion: 'elbow',
      redFlags: ['night_pain'],
    });

    const after = container.querySelector('[data-arm="pain-closed-loop"]')!;
    expect(after.getAttribute('data-severity')).toBe('stop');
    expect(after.textContent).toContain('Стоп, к врачу');
    expect(screen.queryByRole('button', { name: /Снизить объём/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Понятно, к врачу' }));
    const decisions = loadArmPainDecisions();
    expect(decisions.length).toBe(1);
    expect(decisions[0]).toMatchObject({ week: 3, action: 'decline', redFlags: ['night_pain'] });
    expect(container.querySelector('[data-arm="pain-decision-saved"]')?.textContent).toContain(
      'Понятно, к врачу (сохранено)',
    );
  });

  it('EN-локаль показывает английские заголовок/кнопки/поля', () => {
    seedPainCheckins();
    setLocale('en');
    try {
      render(<ArmCheckinCard week={3} />);
      const panel = document.querySelector('[data-arm="pain-closed-loop"]')!;
      expect(panel.getAttribute('data-severity')).toBe('warn');
      expect(panel.textContent).toContain('Elbow pain: deload signal');
      expect(panel.textContent).toContain('not a diagnosis');
      expect(screen.getByRole('button', { name: /Reduce volume/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Swap exercise' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy();
      expect(screen.getByText('Sources and limitations')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Before training' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Elbow' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Night pain' })).toBeTruthy();
      // Форма/подписи/aria карточки чек-ина в EN (RU-дефолт проверяется RU-тестами).
      expect(screen.getByText('Readiness check-in · wk 3')).toBeTruthy();
      expect(screen.getByText('Records: 2')).toBeTruthy();
      expect(screen.getByText(/Feeds the closed loop and tendon warnings/)).toBeTruthy();
      expect(screen.getByText('Check-in trend')).toBeTruthy();
      const trendText = document.querySelector('[data-arm="checkin-trend"]')?.textContent || '';
      expect(trendText).toContain('Elbow pain 6.5/10 for two weeks');
      expect(trendText).not.toMatch(/[А-Яа-яЁё]/);
      expect(screen.getByText('Energy (0–10): 7')).toBeTruthy();
      expect(screen.getByText('Elbow / tendon pain (0–10): 0')).toBeTruthy();
      expect(screen.getByRole('group', { name: 'When it hurts' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Where it hurts' })).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Red flags' })).toBeTruthy();
      expect(screen.getByText('Sleep, h')).toBeTruthy();
      expect(screen.getByText('Body weight, kg')).toBeTruthy();
      expect(screen.getByLabelText('Sleep hours')).toBeTruthy();
      expect(screen.getByLabelText('Check-in body weight')).toBeTruthy();
      expect(screen.getByPlaceholderText('optional')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Save check-in' })).toBeTruthy();
      expect(screen.getAllByRole('button', { name: /Delete check-in for week/ }).length).toBeGreaterThan(0);
      expect(screen.getByText(/Red flags \(stop loading\)/)).toBeTruthy();
    } finally {
      cleanup();
      setLocale('ru');
    }
  });

  it('EN-локаль: сообщение об отсутствии согласия и ошибки формы — на английском', () => {
    setLocale('en');
    try {
      render(<ArmCheckinCard week={3} />);
      fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
      expect(screen.getByText('Enable health-data consent in Arm Diagnostics to save check-ins.')).toBeTruthy();
      expect(screen.queryByText(/Включите согласие/)).toBeNull();
    } finally {
      cleanup();
      setLocale('ru');
    }
  });
});
