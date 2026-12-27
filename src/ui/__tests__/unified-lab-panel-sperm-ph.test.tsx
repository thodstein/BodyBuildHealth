/**
 * unified-lab-panel-sperm-ph.test.tsx — регрессия: pH спермограммы 7.2–8.0.
 * Раньше `parseFloat('7.2-8.0')` давал только 7.2, и 8.5/9.0 показывались зелёными.
 * Теперь обе границы обязательны (`low <= n <= high`), пустой/неразобранный диапазон — нейтрально.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { parseSpermRange, UnifiedLabPanel } from '../components/UnifiedLabPanel';

afterEach(() => cleanup());

const dotFor = async (value: string, code = 'SPERM_PH') => {
  render(<UnifiedLabPanel hidePhase externalValues={{ [code]: value }} />);
  const input = await screen.findByDisplayValue(value);
  const dot = input.parentElement?.querySelector('span') as HTMLElement | null;
  return { input, dot, style: dot?.getAttribute('style') || '' };
};

const isRed = (style: string) => /#ef4444|rgb\(239,\s*68,\s*68\)/i.test(style);
const isGreen = (style: string) => /#22c55e|rgb\(34,\s*197,\s*94\)/i.test(style);

describe('parseSpermRange', () => {
  it('интервал a-b — обе границы; ≥ и < — односторонние; пустое и мусор — null', () => {
    expect(parseSpermRange('7.2-8.0')).toEqual({ low: 7.2, high: 8.0 });
    expect(parseSpermRange('7,2–8,0')).toEqual({ low: 7.2, high: 8.0 });
    expect(parseSpermRange('≥1.5')).toEqual({ low: 1.5 });
    expect(parseSpermRange('<50')).toEqual({ high: 50 });
    expect(parseSpermRange('—')).toBeNull();
    expect(parseSpermRange('')).toBeNull();
    expect(parseSpermRange('abc')).toBeNull();
    expect(parseSpermRange('8.0-7.2')).toBeNull();
  });
});

describe('UnifiedLabPanel: pH спермограммы — обе границы 7.2–8.0', () => {
  it.each(['7.2', '7.5', '8.0'])('pH %s — в норме (зелёный)', async (value) => {
    const { dot, style } = await dotFor(value);
    expect(dot).not.toBeNull();
    expect(isGreen(style), style).toBe(true);
  });

  it.each(['8.5', '9.0', '10', '7.1', '6.9'])('pH %s — вне 7.2–8.0 (красный)', async (value) => {
    const { dot, style } = await dotFor(value);
    expect(dot).not.toBeNull();
    expect(isRed(style), style).toBe(true);
  });

  it('неразобранный/пустой диапазон (SPERM_NP: «—») — нейтрально, точки статуса нет', async () => {
    const { dot } = await dotFor('5', 'SPERM_NP');
    expect(dot).toBeNull();
  });
});
