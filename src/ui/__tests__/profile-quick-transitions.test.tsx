/**
 * profile-quick-transitions.test.tsx — быстрый переход «Записать приём пищи»
 * (FAB «＋» / профиль): флаг he:nut-diary-tab='add' открывает дневник питания
 * сразу на вкладке «Добавить», а не на «Дне».
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import React from 'react';
import { NutritionDiary } from '../screens/NutritionScreen_parts/NutritionDiary';

beforeEach(() => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('быстрый переход «приём пищи»', () => {
  it('без флага дневник открывается на «Дне», а не на добавлении', () => {
    render(<NutritionDiary foodEntries={[]} />);
    expect(screen.queryByText('Добавление еды')).toBeNull();
  });

  it('флаг he:nut-diary-tab=add открывает вкладку «Добавить» и снимается', () => {
    sessionStorage.setItem('he:nut-diary-tab', 'add');
    render(<NutritionDiary foodEntries={[]} />);
    expect(screen.getByText('Добавление еды')).not.toBeNull();
    expect(sessionStorage.getItem('he:nut-diary-tab')).toBeNull();
  });

  it('событие he-nutrition-diary-tab переключает уже открытый дневник на добавление', () => {
    render(<NutritionDiary foodEntries={[]} />);
    expect(screen.queryByText('Добавление еды')).toBeNull();
    act(() => {
      window.dispatchEvent(new Event('he-nutrition-diary-tab'));
    });
    expect(screen.getByText('Добавление еды')).not.toBeNull();
  });
});
