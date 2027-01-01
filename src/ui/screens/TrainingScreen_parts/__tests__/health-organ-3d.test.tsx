/**
 * health-organ-3d.test.tsx — HS-1 P1: 3D-организм (плитки 8 систем, выбор системы,
 * фолбэк без WebGL в jsdom) в разделе «Пульт» студии «Здоровье».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../../../core/data-link', async () => {
  const actual = await vi.importActual<typeof import('../../../../core/data-link')>('../../../../core/data-link');
  return {
    ...actual,
    notifyDataChange: vi.fn(),
    useDataLink: () => ({
      labs: [],
      profile: { settings: { personal: { sex: 'female', age: 32 } } },
      course: [],
      labAnalysis: null,
    }),
  };
});

import { StudioHealthPulseSection } from '../StudioHealthPulseSection';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('HS-1 P1 — 3D-организм в Пульте', () => {
  it('8 плиток систем; выбор системы показывает статус и основание; без WebGL — фолбэк', async () => {
    const { container } = render(<StudioHealthPulseSection />);
    const tiles = container.querySelectorAll('[data-health3d-system]');
    expect(tiles.length).toBe(8);
    expect(container.textContent).toContain('3D-организм · статусы систем');
    expect(container.textContent).toContain('Выберите орган на 3D-модели или плитку системы');

    const cardio = container.querySelector('[data-health3d-system="cardio"]') as HTMLElement;
    fireEvent.click(cardio);
    expect(cardio.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Сердце и сосуды:');
    expect(container.textContent).toContain('Нет данных');
    expect(container.textContent).toContain('Органы системы на 3D-модели: 1.');

    const muscle = container.querySelector('[data-health3d-system="musculoskeletal"]') as HTMLElement;
    fireEvent.click(muscle);
    expect(muscle.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Отдельного органа у системы нет');

    // jsdom: WebGL недоступен → 3D-компонент показывает фолбэк, без падений
    await waitFor(() => expect(container.querySelector('[data-health3d="fallback"]')).toBeTruthy(), {
      timeout: 10000,
    });
  });
});
