/**
 * risk-screen-subtab.test.tsx — RiskScreen учитывает initialSubTab='reports':
 * открывается страница «Отчёты по рискам» с кнопкой генерации, а не hero.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { RiskScreen } from '../../RiskScreen';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('RiskScreen — initialSubTab', () => {
  it('без initialSubTab — hero-страница', () => {
    render(<RiskScreen />);
    expect(screen.getByText('Оценка рисков')).toBeTruthy();
  });

  it("'reports' — открывает страницу отчётов по рискам с кнопкой генерации", async () => {
    render(<RiskScreen initialSubTab="reports" />);
    await waitFor(() => {
      expect(screen.getByText(/Отчёты по рискам/)).toBeTruthy();
    });
    expect(screen.getAllByText(/Сгенерировать отчёт/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Оценка рисков')).toBeNull();
  });
});

describe('RiskScreen — сброс подстраниц расчётов', () => {
  it('«← Обзор» и повторный вход в «Другие методы расчёта» открывают sub-hero, а не прошлую подстраницу', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({
      settings: { personal: { sex: 'male', weight: 80, age: 30 } },
    }));
    localStorage.setItem('he_nav_risks', '1');
    const { container } = render(<RiskScreen />);
    await waitFor(() => expect(screen.getByText('Вероятностная модель')).toBeTruthy());
    fireEvent.click(screen.getByText('Вероятностная модель'));
    await waitFor(() => expect(screen.getByText('История и пороги препаратов')).toBeTruthy());
    fireEvent.click(screen.getByText('История и пороги препаратов'));
    await waitFor(() => expect(screen.getByText(/История рисков/)).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Назад к обзору рисков'));
    await waitFor(() => expect(screen.getByText('Оценка рисков')).toBeTruthy());

    fireEvent.click(container.querySelector('[data-id="calculations"]') as HTMLElement);
    await waitFor(() => expect(screen.getByText('Средний риск курса')).toBeTruthy());
    expect(screen.queryByText(/История рисков/)).toBeNull();
  });
});
