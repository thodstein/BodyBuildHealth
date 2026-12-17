/**
 * arm-constructor-wave9-2026-12.test.tsx — wave 9 (ARM-конструктор):
 *  - эвристический профиль качества упражнений (`arm-exercise-quality`)
 *    подключён в план-вью конструктора (`data-arm="ex-quality"`);
 *  - после сборки плана строка качества содержит SFR/Tier/эвристику и не роняет экран.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor } from '../ArmAutoConstructor';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

describe('ARM wave 9: source-guard', () => {
  it('профиль качества подключён и рисуется строкой ex-quality в блоке why', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-exercise-quality'");
    expect(SRC).toContain('armExerciseQuality(why.id)');
    expect(SRC).toContain('armExerciseQualityLine(q)');
    expect(SRC).toContain('data-arm="ex-quality"');
    expect(SRC).toContain("fontVariantNumeric: 'tabular-nums'");
    expect(SRC).toContain('className="ad-muted"');
  });
});

describe('ARM wave 9: строка качества упражнений в план-вью', () => {
  it('после сборки плана рендерится ≥1 ex-quality с SFR и эвристикой, без падения', () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));

    const lines = container.querySelectorAll('[data-arm="ex-quality"]');
    expect(lines.length).toBeGreaterThan(0);
    const text = lines[0].textContent || '';
    expect(text).toContain('SFR');
    expect(text).toContain('/5');
    expect(text).toContain('Tier');
    expect(text).toContain('эвристика');

    // Строка качества не рисуется без why-short и не плодится сверх него.
    const whyShorts = container.querySelectorAll('[data-arm="ex-why-short"]');
    expect(whyShorts.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(whyShorts.length);
    for (const line of Array.from(lines)) {
      expect(line.textContent || '').toContain('SFR');
      expect(line.textContent || '').toContain('эвристика');
    }
  });
});
