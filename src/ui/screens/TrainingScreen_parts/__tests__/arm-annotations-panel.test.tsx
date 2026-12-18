/**
 * arm-annotations-panel.test.tsx — PRO-7 P2: заметки/видео к упражнениям плана.
 *
 * Панель берёт упражнения из плана, пишет заметку/видео в localStorage,
 * показывает привязку (неделя/сессия/упражнение) и отдаёт строки для печати.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmAnnotationsPanel } from '../arm-annotations-panel';
import { loadArmAnnotations, clearArmAnnotations } from '../../../../engines/arm/arm-annotations.engine';

const PLAN: any = {
  weeks: [
    {
      week: 1,
      sessions: [{ exercises: [{ name: 'Жим лёжа' }, { name: 'Тяга' }] }, { exercises: [{ name: 'Сгибания' }] }],
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
  // Панель пишет health-заметки только при явном согласии (marker '1').
  localStorage.setItem('he_arm_consent_v1', '1');
  clearArmAnnotations();
});

describe('ArmAnnotationsPanel', () => {
  it('без упражнений — честная подсказка, без записи', () => {
    const { container } = render(<ArmAnnotationsPanel plan={{ weeks: [] }} lines={[]} />);
    expect(container.querySelector("[data-arm='annotations']")).not.toBeNull();
    expect(container.textContent).toMatch(/Собери план/);
    expect(loadArmAnnotations()).toEqual([]);
  });

  it('заметка пишется с привязкой и появляется в списке', () => {
    const { container } = render(<ArmAnnotationsPanel plan={PLAN} lines={[]} />);
    fireEvent.change(screen.getByLabelText('Текст заметки'), { target: { value: 'сорвался' } });
    fireEvent.click(screen.getByText('💬 Добавить заметку'));
    const stored = loadArmAnnotations();
    expect(stored).toHaveLength(1);
    expect(stored[0].exerciseName).toBe('Жим лёжа');
    expect(stored[0].text).toBe('сорвался');
    const list = container.querySelector("[data-arm='annotations-list']")!;
    expect(list.textContent).toMatch(/Н1 · с1 · Жим лёжа/);
    expect(list.textContent).toMatch(/сорвался/);
  });

  it('видео сохраняет ссылку, удаление убирает запись', () => {
    const { container } = render(<ArmAnnotationsPanel plan={PLAN} lines={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Упражнение для заметки' }));
    fireEvent.click(screen.getByRole('option', { name: /с2 · Сгибания/ }));
    expect(screen.getByRole('button', { name: 'Упражнение для заметки' })).toHaveTextContent('Сгибания');
    fireEvent.change(screen.getByLabelText('Ссылка на видео'), { target: { value: 'clip-7' } });
    fireEvent.click(screen.getByText('🎬 Привязать видео'));
    const stored = loadArmAnnotations();
    expect(stored).toHaveLength(1);
    expect(stored[0].videoRef).toBe('clip-7');
    expect(stored[0].exerciseName).toBe('Сгибания');
    fireEvent.click(screen.getByLabelText('Удалить заметку Сгибания'));
    expect(loadArmAnnotations()).toEqual([]);
  });

  it('пустая заметка не создаётся', () => {
    render(<ArmAnnotationsPanel plan={PLAN} lines={[]} />);
    fireEvent.click(screen.getByText('💬 Добавить заметку'));
    fireEvent.click(screen.getByText('🎬 Привязать видео'));
    expect(loadArmAnnotations()).toEqual([]);
  });

  it('план стал короче: выбор зажимается к валидному упражнению, commit работает', () => {
    const { rerender } = render(<ArmAnnotationsPanel plan={PLAN} lines={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Упражнение для заметки' }));
    fireEvent.click(screen.getByRole('option', { name: /с2 · Сгибания/ }));
    expect(screen.getByRole('button', { name: 'Упражнение для заметки' })).toHaveTextContent('Сгибания');

    const shorter: any = {
      weeks: [{ week: 1, sessions: [{ exercises: [{ name: 'Жим лёжа' }] }] }],
    };
    rerender(<ArmAnnotationsPanel plan={shorter} lines={[]} />);
    expect(screen.getByRole('button', { name: 'Упражнение для заметки' })).toHaveTextContent('Жим лёжа');
    fireEvent.change(screen.getByLabelText('Текст заметки'), { target: { value: 'короткий план' } });
    fireEvent.click(screen.getByText('💬 Добавить заметку'));
    const stored = loadArmAnnotations();
    expect(stored).toHaveLength(1);
    expect(stored[0].exerciseName).toBe('Жим лёжа');
    expect(stored[0].text).toBe('короткий план');
  });

  it('пустой ввод при согласии — тихий no-op без ложной ошибки «Не сохранено»', () => {
    const { container } = render(<ArmAnnotationsPanel plan={PLAN} lines={[]} />);
    const setSpy = vi.spyOn(localStorage, 'setItem');
    try {
      fireEvent.click(screen.getByText('💬 Добавить заметку'));
      fireEvent.click(screen.getByText('🎬 Привязать видео'));
      expect(container.querySelector("[data-arm='annotations-error']")).toBeNull();
      expect(setSpy.mock.calls.some(([key]) => key === 'he_arm_annotations_v1')).toBe(false);
      expect(loadArmAnnotations()).toEqual([]);
    } finally {
      setSpy.mockRestore();
    }
  });
});
