import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CheckInSheet, CheckInSummaryCard, buildCheckInRecommendation, type CheckInInput } from '../CheckInSheet';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const GOOD: CheckInInput = {
  sleepHours: 8,
  sleepQuality: 5,
  stress: 1,
  doms: 1,
  pain: 0,
  readiness: 85,
};

describe('buildCheckInRecommendation — движки готовности', () => {
  it('хороший сон и готовность → тренироваться по движку', () => {
    const rec = buildCheckInRecommendation(GOOD);
    expect(rec.verdict).toBe('train');
    expect(rec.verdictLabel).toBe('Тренироваться');
    expect(rec.trainToday).toBe(true);
    expect(rec.readinessScore).toBe(85);
    expect(rec.pri).toBeGreaterThanOrEqual(0);
    expect(rec.pri).toBeLessThanOrEqual(100);
    expect(rec.volumeMultiplier).toBeGreaterThanOrEqual(0.5);
    expect(rec.volumeMultiplier).toBeLessThanOrEqual(1.05);
    expect(rec.rirShift).toBeGreaterThanOrEqual(0);
    expect(rec.reason).toContain('Готовность 85/100');
  });

  it('средняя готовность → снизить нагрузку (RIR+ и топ-сет меньше)', () => {
    const rec = buildCheckInRecommendation({ ...GOOD, sleepQuality: 4, stress: 2, doms: 2, readiness: 55 });
    expect(rec.verdict).toBe('reduce');
    expect(rec.verdictLabel).toBe('Снизить нагрузку');
    expect(rec.trainToday).toBe(true);
    expect(rec.rirShift).toBeGreaterThan(0);
    expect(rec.rirShift).toBeGreaterThanOrEqual(0);
    expect(rec.reason).toMatch(/RIR\+\d/);
  });

  it('высокая боль (≥7) → отдых, причина упоминает боль и врача', () => {
    const rec = buildCheckInRecommendation({ ...GOOD, sleepQuality: 4, stress: 2, pain: 8 });
    expect(rec.verdict).toBe('rest');
    expect(rec.verdictLabel).toBe('Отдых');
    expect(rec.trainToday).toBe(false);
    expect(rec.reason).toContain('Боль 8/10');
    expect(rec.reason).toMatch(/врач/i);
    expect(rec.volumeMultiplier).toBeGreaterThanOrEqual(0.5);
    expect(rec.volumeMultiplier).toBeLessThanOrEqual(1.05);
  });

  it('высокий DOMS (≥8) → отдых, причина упоминает DOMS', () => {
    const rec = buildCheckInRecommendation({
      ...GOOD,
      sleepQuality: 4,
      stress: 2,
      doms: 8,
      readiness: 70,
    });
    expect(rec.verdict).toBe('rest');
    expect(rec.trainToday).toBe(false);
    expect(rec.reason).toContain('DOMS 8/10');
    expect(rec.rirShift).toBeGreaterThanOrEqual(0);
  });

  it('клампит экстремальные входы и детерминирован', () => {
    const low = buildCheckInRecommendation({
      sleepHours: 0,
      sleepQuality: 1,
      stress: 10,
      doms: 10,
      pain: 10,
      readiness: 0,
    });
    expect(low.verdict).toBe('rest');
    expect(low.readinessScore).toBe(0);
    expect(low.pri).toBeGreaterThanOrEqual(0);
    expect(low.pri).toBeLessThanOrEqual(100);
    expect(low.volumeMultiplier).toBeGreaterThanOrEqual(0.5);
    expect(low.volumeMultiplier).toBeLessThanOrEqual(1.05);
    expect(low.rirShift).toBeGreaterThanOrEqual(0);

    const high = buildCheckInRecommendation({
      sleepHours: 24,
      sleepQuality: 99,
      stress: -5,
      doms: -3,
      pain: -1,
      readiness: 150,
    });
    expect(high.verdict).toBe('train');
    expect(high.readinessScore).toBe(100);
    expect(high.volumeMultiplier).toBeGreaterThanOrEqual(0.5);
    expect(high.volumeMultiplier).toBeLessThanOrEqual(1.05);
    expect(high.rirShift).toBeGreaterThanOrEqual(0);

    expect(buildCheckInRecommendation(GOOD)).toEqual(buildCheckInRecommendation(GOOD));
  });
});

describe('CheckInSheet — лист чек-ина', () => {
  it('рендерит поля и вердикт без нативных select/checkbox', () => {
    const { container } = render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);
    expect(screen.getByRole('dialog', { name: 'Чек-ин восстановления' })).toBeInTheDocument();
    expect(screen.getByText('Тренироваться')).toBeInTheDocument();
    expect(screen.getByLabelText('Сон')).toBeInTheDocument();
    expect(screen.getByLabelText('Качество сна')).toBeInTheDocument();
    expect(screen.getByLabelText('Стресс')).toBeInTheDocument();
    expect(screen.getByLabelText('DOMS')).toBeInTheDocument();
    expect(screen.getByLabelText('Боль')).toBeInTheDocument();
    expect(screen.getByLabelText('Готовность')).toBeInTheDocument();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('изменение боли обновляет вердикт вживую; onApply вызывается только по «Применить»', () => {
    const onClose = vi.fn();
    const onApply = vi.fn();
    render(<CheckInSheet open onClose={onClose} onApply={onApply} initial={GOOD} />);

    expect(screen.getByText('Тренироваться')).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Боль'), { target: { value: '8' } });
    expect(screen.getByText('Отдых')).toBeInTheDocument();
    expect(screen.queryByText('Тренироваться')).toBeNull();
    expect(screen.getByText(/Боль 8\/10/)).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const payload = onApply.mock.calls[0][0];
    expect(payload.verdict).toBe('rest');
    expect(payload.trainToday).toBe(false);
    expect(payload.input).toEqual(expect.objectContaining({ pain: 8, sleepHours: 8, readiness: 85 }));

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('предзаполнение сна через initial (из носимых): значение видно, рекомендация не применяется до «Применить»', () => {
    const onApply = vi.fn();
    render(<CheckInSheet open onClose={() => {}} onApply={onApply} initial={{ ...GOOD, sleepHours: 8.5 }} />);
    expect(screen.getByLabelText('Сон')).toHaveValue(8.5);
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0].input).toEqual(expect.objectContaining({ sleepHours: 8.5 }));
  });
});

describe('CheckInSummaryCard — сводка', () => {
  it('без рекомендации показывает кнопку открытия', () => {
    const onOpen = vi.fn();
    render(<CheckInSummaryCard rec={null} onOpen={onOpen} />);
    expect(screen.getByText('Чек-ин ещё не пройден')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Пройти чек-ин' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('с рекомендацией показывает вердикт/причину и опциональные действия', () => {
    const rec = buildCheckInRecommendation(GOOD);
    const onOpen = vi.fn();
    const onApply = vi.fn();
    const onDismiss = vi.fn();
    render(<CheckInSummaryCard rec={rec} onOpen={onOpen} onApply={onApply} onDismiss={onDismiss} />);
    expect(screen.getByText('Тренироваться')).toBeInTheDocument();
    expect(screen.getByText(rec.reason)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть чек-ин' }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
