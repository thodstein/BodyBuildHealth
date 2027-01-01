/**
 * labs-risks-canonical-link.test.tsx — S-03 (волна 21, UI-W5): «Риски и индексы» —
 * канонический вход в RiskScreen хаба «Здоровье». В приложении (передан onNavigate)
 * карточка/диплинк `risks` уводит на канонический экран; вне App (onNavigate нет) —
 * легаси-просмотр остаётся (функции не удалены). embedded — без hero и «Назад».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';

let labsState: Array<Record<string, unknown>> = [];

vi.mock('../../core/data-link', async () => {
  const actual = await vi.importActual<typeof import('../../core/data-link')>('../../core/data-link');
  return {
    ...actual,
    notifyDataChange: vi.fn(),
    useDataLink: () => ({ labs: labsState, profile: { settings: {} }, course: [] }),
  };
});

import { LabsScreen } from '../screens/LabsScreen';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  labsState = [];
});

afterEach(cleanup);

describe('S-03: «Риски и индексы» — канонический вход в RiskScreen', () => {
  it('с onNavigate карточка рисков вызывает onNavigate("risks") и не открывает локальную вкладку', () => {
    const onNavigate = vi.fn();
    const { container } = render(<LabsScreen onNavigate={onNavigate} />);
    const card = container.querySelector('.labs-hero-card[data-id="risks"]') as HTMLElement | null;
    expect(card).not.toBeNull();
    fireEvent.click(card!);
    expect(onNavigate).toHaveBeenCalledWith('risks');
    expect(container.querySelector('[data-lab-index]')).toBeNull();
  });

  it('initialSubTab="risks" с onNavigate — переход на канонический экран', () => {
    const onNavigate = vi.fn();
    const { container } = render(<LabsScreen onNavigate={onNavigate} initialSubTab="risks" />);
    expect(onNavigate).toHaveBeenCalledWith('risks');
    expect(container.querySelector('[data-lab-index]')).toBeNull();
  });

  it('без onNavigate легаси-просмотр рисков остаётся (функции не удалены)', () => {
    labsState = [
      { id: 'ALT-30', code: 'ALT', name: 'ALT', value: 30, unit: '', phase: 'baseline', date: '2026-11-01' },
    ];
    const { container } = render(<LabsScreen />);
    expect(container.querySelectorAll('.labs-hero-card').length).toBe(2);
    const card = container.querySelector('.labs-hero-card[data-id="risks"]') as HTMLElement;
    fireEvent.click(card);
    expect(container.querySelector('[data-lab-index]')).not.toBeNull();
  });

  it('embedded: старт с рабочих вкладок — без hero и без кнопки «Назад в Лабораторию»', () => {
    const { container } = render(<LabsScreen embedded />);
    expect(container.querySelector('.labs-hero')).toBeNull();
    expect(container.querySelector('button[aria-label="Назад в Лабораторию"]')).toBeNull();
    expect(container.querySelector('.labs-topnav')).not.toBeNull();
  });
});
