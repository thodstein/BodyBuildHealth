import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { ArmLoading, ArmModeSwitch, ArmOfflinePill, ArmSheet } from '../arm-ui-states';

describe('arm-ui-states: RU/EN подписи и aria', () => {
  beforeEach(() => {
    cleanup();
    act(() => setLocale('ru'));
  });
  afterEach(() => {
    act(() => setLocale('ru'));
    cleanup();
  });

  it('RU по умолчанию сохраняет прежние подписи', () => {
    render(<ArmLoading />);
    expect(screen.getByText('Сборка')).toBeTruthy();
    expect(screen.getByText('Собираем план…')).toBeTruthy();
    render(<ArmModeSwitch value="fast" onChange={() => {}} />);
    expect(screen.getByRole('group', { name: 'Режим планировщика' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Быстрый' })).toBeTruthy();
    render(<ArmOfflinePill />);
    expect(screen.getByText('Офлайн · локально')).toBeTruthy();
    render(
      <ArmSheet open title="Тест" onClose={() => {}}>
        <div>body</div>
      </ArmSheet>,
    );
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeTruthy();
  });

  it('EN-локаль переводит подписи, aria закрытия и режимы', () => {
    act(() => setLocale('en'));
    const { container } = render(
      <div>
        <ArmLoading />
        <ArmModeSwitch value="pro" onChange={() => {}} />
        <ArmOfflinePill />
        <ArmSheet open title="Sheet" onClose={() => {}}>
          <div>body</div>
        </ArmSheet>
      </div>,
    );
    expect(screen.getByText('Building')).toBeTruthy();
    expect(screen.getByText('Building the plan…')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Planner mode' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fast' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Standard' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pro' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.getByText('Offline · on-device')).toBeTruthy();
    expect(container.textContent || '').not.toMatch(/Сборка|Собираем|Режим планировщика|Закрыть|Офлайн/);
  });
});
