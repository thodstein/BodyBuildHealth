/**
 * recovery-body-profile.test.tsx — D-17 (BodyTrack): сохранение замера из
 * StudioRecoveryMetabolicSection привязывается к активному профилю (profileId
 * в he_body_comp), а список замеров показывает только записи активного
 * профиля; legacy-записи без profileId остаются у первого профиля «Я».
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StudioRecoveryMetabolicSection } from '../StudioRecoveryMetabolicSection';
import { loadEntries, saveEntry, type BodyCompEntry } from '../../../../engines/body-composition.engine';
import { BODY_PROFILES_ACTIVE_KEY, listBodyProfiles } from '../../../../engines/studios/body-profiles';

interface StoredBodyCompEntry extends BodyCompEntry {
  profileId?: string;
}

function clearStorage(): void {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
}

beforeEach(clearStorage);

afterEach(() => {
  cleanup();
  clearStorage();
  try {
    delete (window as unknown as { showToast?: unknown }).showToast;
  } catch {
    /* ignore */
  }
});

async function renderSection(): Promise<void> {
  await act(async () => {
    render(<StudioRecoveryMetabolicSection />);
  });
}

function bodytrack(): HTMLElement {
  const el = document.querySelector('[data-bodytrack]');
  if (!el) throw new Error('Нет блока [data-bodytrack]');
  return el as HTMLElement;
}

function addMeasurement(date: string, weight: string): void {
  fireEvent.change(screen.getByLabelText('Дата'), { target: { value: date } });
  fireEvent.change(screen.getByLabelText('Вес'), { target: { value: weight } });
  fireEvent.click(screen.getByRole('button', { name: 'Добавить замер' }));
}

function measurementRowTexts(): string[] {
  const list = screen.getByRole('list', { name: 'Записи замеров' });
  return within(list)
    .getAllByRole('listitem')
    .map((row) => row.textContent || '');
}

describe('StudioRecoveryMetabolicSection — привязка замеров к профилю BodyTrack', () => {
  it('замер для второго профиля получает его profileId; переключение фильтрует legacy и профильные записи', async () => {
    saveEntry({ date: '2026-12-01', weightKg: 85, measurements: { waistCm: 82 } });
    await renderSection();

    expect(measurementRowTexts()).toHaveLength(1);
    expect(measurementRowTexts()[0]).toContain('01.12.2026');

    const track = bodytrack();
    fireEvent.change(within(track).getByLabelText('Новый профиль'), { target: { value: 'Зал' } });
    fireEvent.click(within(track).getByRole('button', { name: '+ Профиль' }));
    fireEvent.click(within(track).getByRole('button', { name: 'Зал' }));
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_2');
    expect(listBodyProfiles().map((profile) => profile.name)).toEqual(['Я', 'Зал']);

    // У нового профиля замеров ещё нет.
    expect(screen.queryByRole('list', { name: 'Записи замеров' })).toBeNull();
    expect(document.body.textContent).toContain('Замеров для профиля пока нет');

    addMeasurement('2026-12-10', '79.5');

    const stored = loadEntries() as StoredBodyCompEntry[];
    expect(stored).toHaveLength(2);
    const legacy = stored.find((entry) => entry.date === '2026-12-01');
    const added = stored.find((entry) => entry.date === '2026-12-10');
    expect(legacy?.profileId).toBeUndefined();
    expect(legacy?.weightKg).toBe(85);
    expect(added?.profileId).toBe('p_2');
    expect(added?.weightKg).toBe(79.5);

    // Активный «Зал» видит только свой замер.
    let rows = measurementRowTexts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('10.12.2026');
    expect(rows[0]).not.toContain('01.12.2026');

    // Профиль «Я» видит legacy-замер (без profileId) и не видит чужой.
    fireEvent.click(within(bodytrack()).getByRole('button', { name: 'Я' }));
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_1');
    rows = measurementRowTexts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('01.12.2026');
    expect(rows[0]).not.toContain('10.12.2026');

    // Обратно на «Зал» — снова только его запись.
    fireEvent.click(within(bodytrack()).getByRole('button', { name: 'Зал' }));
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_2');
    rows = measurementRowTexts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('10.12.2026');
    expect(rows[0]).not.toContain('01.12.2026');
  });

  it('замер, добавленный в активном «Я», получает profileId p_1 и не попадает к другому профилю', async () => {
    saveEntry({ date: '2026-12-01', weightKg: 85 });
    await renderSection();

    const track = bodytrack();
    fireEvent.change(within(track).getByLabelText('Новый профиль'), { target: { value: 'Зал' } });
    fireEvent.click(within(track).getByRole('button', { name: '+ Профиль' }));
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBeNull();

    addMeasurement('2026-12-12', '84.5');

    const stored = loadEntries() as StoredBodyCompEntry[];
    const added = stored.find((entry) => entry.date === '2026-12-12');
    expect(added?.profileId).toBe('p_1');
    expect(stored.find((entry) => entry.date === '2026-12-01')?.profileId).toBeUndefined();

    let rows = measurementRowTexts();
    expect(rows).toHaveLength(2);
    expect(rows.join(' ')).toContain('01.12.2026');
    expect(rows.join(' ')).toContain('12.12.2026');

    // Второй профиль не видит ни legacy, ни запись p_1.
    fireEvent.click(within(bodytrack()).getByRole('button', { name: 'Зал' }));
    expect(screen.queryByRole('list', { name: 'Записи замеров' })).toBeNull();
    expect(document.body.textContent).toContain('Замеров для профиля пока нет');

    fireEvent.click(within(bodytrack()).getByRole('button', { name: 'Я' }));
    rows = measurementRowTexts();
    expect(rows).toHaveLength(2);
  });
});
