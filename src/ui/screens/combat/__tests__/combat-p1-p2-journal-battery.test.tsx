/**
 * combat-p1-p2-journal-battery.test.tsx — P1/P2: variant-тесты в UI замера
 * и честные состояния журнала боёв (пустая синхронизация, сбой записи).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CbCampMeasurementsCard } from '../cb-camp-measurements';
import { CbFightJournalCard } from '../cb-fight-journal-card';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { COMBAT_TESTS_KEY } from '../../../../engines/combat/combat-measurements.engine';
import { COMBAT_FIGHTS_KEY } from '../../../../engines/combat/combat-fight-journal';
import { localIsoDateOffset } from '../../../../core/local-date';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const mkPlan = (over: Record<string, unknown> = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('P1: variant-тест доступен в журнале замеров', () => {
  it('пикер показывает TKD-кик-тест для kickboxing_full и запись сохраняется/видна', () => {
    const plan = mkPlan({ discipline: 'kickboxing', styleVariant: 'kickboxing_full' });
    const { container } = render(<CbCampMeasurementsCard plan={plan} />);

    fireEvent.click(screen.getByLabelText('Тест'));
    expect(screen.getByText('TKD-кик-тест (10с/30с)')).toBeTruthy();
    expect(document.querySelectorAll('.cb-pop-opt')).toHaveLength(8);

    fireEvent.click(screen.getByText('TKD-кик-тест (10с/30с)'));
    fireEvent.change(container.querySelector('[data-cb="test-date"]')!, { target: { value: '2026-09-10' } });
    fireEvent.change(container.querySelector('[data-cb="test-value"]')!, { target: { value: '42' } });
    fireEvent.click(container.querySelector('[data-cb="test-add"]')!);

    const stored = JSON.parse(localStorage.getItem(COMBAT_TESTS_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ date: '2026-09-10', testId: 'field_tkd_kick', value: 42 });
    const row = container.querySelector('[data-cb="test-row"]');
    expect(row?.textContent).toContain('TKD-кик-тест (10с/30с): 42 раз');
  });

  it('чужой styleVariant (mma + kickboxing_full) не добавляет вариант в пикер', () => {
    const base = mkPlan({ discipline: 'mma' });
    const mismatch: CombatPlan = {
      ...base,
      inputSnapshot: { ...(base.inputSnapshot as any), styleVariant: 'kickboxing_full' },
    };
    render(<CbCampMeasurementsCard plan={mismatch} />);
    fireEvent.click(screen.getByLabelText('Тест'));
    expect(screen.queryByText('TKD-кик-тест (10с/30с)')).toBeNull();
    expect(document.querySelectorAll('.cb-pop-opt')).toHaveLength(7);
  });
});

describe('P2: журнал боёв — пустая синхронизация и честные ошибки', () => {
  it('пустой журнал: синхронизация не сохраняет год и не зовёт onSynced', () => {
    const onSynced = vi.fn();
    const { container } = render(<CbFightJournalCard plan={mkPlan()} onSynced={onSynced} />);
    fireEvent.click(container.querySelector('[data-cb="fight-journal-sync"]')!);

    expect(container.querySelector('[data-cb="fight-journal-msg"]')!.textContent).toContain(
      'Журнал пуст — синхронизировать нечего',
    );
    expect(localStorage.getItem('he_combat_annual_v1')).toBeNull();
    expect(onSynced).not.toHaveBeenCalled();
  });

  it('сбой записи в журнал: сообщение про хранилище, запись не появляется', () => {
    const { container } = render(<CbFightJournalCard plan={mkPlan()} />);
    fireEvent.change(screen.getByLabelText('Дата боя'), { target: { value: localIsoDateOffset(10) } });
    fireEvent.change(screen.getByLabelText('Название боя'), { target: { value: 'Кубок хранилища' } });

    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === COMBAT_FIGHTS_KEY) throw new Error('QuotaExceededError');
      origSet(key, value);
    });
    try {
      fireEvent.click(container.querySelector('[data-cb="fight-journal-add"]')!);
      const msg = container.querySelector('[data-cb="fight-journal-msg"]')!.textContent || '';
      expect(msg).toContain('не удалось сохранить журнал (хранилище недоступно/переполнено)');
      expect(container.querySelectorAll('[data-cb="fight-entry"]')).toHaveLength(0);
      expect(localStorage.getItem(COMBAT_FIGHTS_KEY)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('невалидная дата: сообщение валидации (проверьте дату и название)', () => {
    const { container } = render(<CbFightJournalCard plan={mkPlan()} />);
    const dateInput = screen.getByLabelText('Дата боя') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2027-02-30' } });
    fireEvent.change(screen.getByLabelText('Название боя'), { target: { value: 'Кубок' } });
    // jsdom/браузер отбрасывают невозможную календарную дату в type=date в '';
    // тогда карточка обязана честно назвать проверку даты/названия.
    fireEvent.click(container.querySelector('[data-cb="fight-journal-add"]')!);
    const msg = container.querySelector('[data-cb="fight-journal-msg"]')!.textContent || '';
    expect(msg).toContain('проверьте дату (ГГГГ-ММ-ДД) и название');
    expect(localStorage.getItem(COMBAT_FIGHTS_KEY)).toBeNull();
  });
});
