/**
 * bb-interactive-2026-12-21.test.tsx — интерактивные (jsdom) тесты новых ББ-компонентов
 * (D-04/D-05/M-06/D-03): работают без рендера всего монолитного BbAutoConstructor.
 */
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import { BbWorkModeBar, BbQuickModePanel } from '../BbWorkModePanel';
import { BbGuardrailsCard } from '../BbGuardrailsCard';
import { BbWhySourcesCard } from '../BbWhySourcesCard';
import { BbExerciseIllustration } from '../BbExerciseIllustration';

describe('Интерактив: BbWorkModeBar / BbQuickModePanel', () => {
  it('клик по режиму вызывает onChange; быстрый экран вызывает onBuild и меняет фокус разовой', () => {
    const onChange = vi.fn();
    render(<BbWorkModeBar workMode="normal" onChange={onChange} />);
    fireEvent.click(screen.getByText('⚡ Быстрый'));
    expect(onChange).toHaveBeenCalledWith('quick');
    fireEvent.click(screen.getByText('Про'));
    expect(onChange).toHaveBeenCalledWith('pro');

    const onBuild = vi.fn();
    const onStandalone = vi.fn();
    render(
      <BbQuickModePanel
        planMode="generic_split"
        setPlanMode={() => {}}
        bbGoal="mass"
        setBbGoal={() => {}}
        bbDays={4}
        setBbDays={() => {}}
        bbLevel="intermediate"
        setBbLevel={() => {}}
        bbWeeks={8}
        setBbWeeks={() => {}}
        programName={null}
        isBuilding={false}
        onBuild={onBuild}
        onStandalone={onStandalone}
      />,
    );
    fireEvent.click(screen.getByTestId ? screen.getByText('⚡ Собрать план в 1 клик') : document.body);
    expect(onBuild).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Ноги'));
    fireEvent.click(screen.getByText('⚡ Собрать разовую и начать'));
    expect(onStandalone).toHaveBeenCalledWith('legs');
  });
});

describe('Интерактив: guardrails, WhySources, иллюстрация', () => {
  it('guardrails: cut показывает дефицит/белок/кардио и передаёт в питание', () => {
    const onSend = vi.fn();
    render(<BbGuardrailsCard plan={{ goal: 'cut' }} onSendToNutrition={onSend} />);
    expect(screen.getAllByText(/Темп снижения веса/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Белок/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText(/Передать калораж\/белок/));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('WhySources: глоссарий открывается и фильтруется', () => {
    const { container } = render(
      <BbWhySourcesCard plan={{ goal: 'mass', methodology: 'compound_first', weeks: [], rationale: [] }} />,
    );
    expect(container.querySelector('[data-bb="why-sources-card"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Глоссарий/ }));
    const input = screen.getByLabelText(/Поиск по глоссарию/i);
    fireEvent.change(input, { target: { value: 'RIR' } });
    expect(screen.getByText(/Повторы в запасе/)).toBeTruthy();
  });

  it('иллюстрация: статичный SVG без внешних ассетов', () => {
    const { container } = render(<BbExerciseIllustration muscle="chest" />);
    const svg = container.querySelector('svg[data-bb="exercise-illustration"]');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('data-zone')).toBe('chest');
    expect(svg?.getAttribute('aria-label')).toMatch(/грудь/i);
  });
});
