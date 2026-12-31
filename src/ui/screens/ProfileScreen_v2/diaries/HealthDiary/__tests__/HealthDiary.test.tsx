/**
 * HealthDiary.test.tsx — компонентные тесты UI дневника здоровья (Aug 11 2026):
 * план улучшений, чекбоксы выполнения, индекс здоровья, пустое состояние.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HealthDiary, miniChartFill } from '../HealthDiary';
import { defaultGoals } from '../../../diary-helpers';
import { resetUnifiedHealthDiary, type UnifiedHealthEntry } from '../../../../../../engines/health-diary.engine';
import { loadPlanDone } from '../../../../../../engines/health-improvement-plan.engine';

const isoDaysAgo = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const entry = (date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry => ({
  id: `${date}_x`,
  date,
  pain: null,
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  createdAt: '',
  updatedAt: '',
  ...over,
});

const seedTwoDays = () => {
  const rows = [
    entry(isoDaysAgo(1), { pain: { zones: { shoulders: 3 }, totalScore: 3 } }),
    entry(isoDaysAgo(0), {
      pain: { zones: { shoulders: 9 }, totalScore: 9 },
      symptoms: [{ id: 's1', name: 'Головная боль', severity: 4 }],
      hemato: { symptoms: { nosebleeds: true, bruising: true }, totalScore: 2 },
    }),
  ];
  localStorage.setItem('he_health_diary', JSON.stringify(rows));
};

const renderDiary = () =>
  render(<HealthDiary open onClose={() => {}} diaryKey="health" goals={defaultGoals()} onDataChange={() => {}} />);

describe('HealthDiary UI', () => {
  beforeEach(() => {
    localStorage.clear();
    resetUnifiedHealthDiary();
  });

  it('рендерит план улучшений с критическими пунктами', () => {
    seedTwoDays();
    renderDiary();
    expect(screen.getByText(/План улучшений/)).toBeTruthy();
    expect(screen.getByText(/Критическая боль: Плечи/)).toBeTruthy();
    expect(screen.getByText(/Перегенерировать/)).toBeTruthy();
  });

  it('показывает индекс здоровья в шапке', () => {
    seedTwoDays();
    renderDiary();
    expect(screen.getByTitle(/Дневник \d+\/100/)).toBeTruthy();
  });

  it('переключатель плана (role=switch) сохраняет выполнение в localStorage', () => {
    seedTwoDays();
    renderDiary();
    const switches = screen.getAllByRole('switch');
    expect(switches.length).toBeGreaterThan(0);
    fireEvent.click(switches[0]);
    expect(loadPlanDone().length).toBe(1);
    expect(screen.getAllByRole('switch')[0].getAttribute('aria-checked')).toBe('true');
  });

  it('пустой дневник — без секции плана, с пустой таблицей', () => {
    renderDiary();
    expect(screen.queryByText(/План улучшений/)).toBeNull();
    expect(screen.getByText('Нет записей')).toBeTruthy();
  });

  it('кнопка «Протокол поддержки» вызывает onNavigate("support")', () => {
    seedTwoDays();
    const spy = vi.fn();
    render(
      <HealthDiary
        open
        onClose={() => {}}
        diaryKey="health"
        goals={defaultGoals()}
        onDataChange={() => {}}
        onNavigate={spy}
      />,
    );
    const btn = screen.getAllByText('Протокол поддержки');
    expect(btn.length).toBeGreaterThan(0);
    fireEvent.click(btn[0]);
    expect(spy).toHaveBeenCalledWith('support');
  });

  it('прогресс выполнения плана обновляется после отметки', () => {
    seedTwoDays();
    renderDiary();
    expect(screen.getByText(/Выполнено: 0 из \d+/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('switch')[0]);
    expect(screen.getByText(/Выполнено: 1 из \d+/)).toBeTruthy();
  });

  it('заливка мини-чарта: hex без изменений, var()-цвет не склеивается в var(...)12', () => {
    expect(miniChartFill('#ef4444')).toBe('#ef444412');
    const varFill = miniChartFill('var(--profile-accent, #34d399)');
    expect(varFill).not.toMatch(/var\([^)]*\)12/);
    expect(varFill).toBe('rgba(var(--profile-accent-rgb, 52, 211, 153), 0.071)');
  });
});
