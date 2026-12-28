/**
 * arm-constructor-program-library-2026-12.test.tsx — wave 9 round 2 (ARM-конструктор):
 *  - библиотека программ смонтирована в шаге «Сплит и цикл» (AdSec hook="program-library");
 *  - выбор сплита подставляет patternId/недели/уровень/дисциплину и сбрасывает цикл;
 *  - выбор цикла ставит cycleId/недели/дисциплину (patternId не трогает);
 *  - сборка плана реально использует выбранный сплит/цикл.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { ARM_PROGRAM_LIBRARY, type ArmProgramEntry } from '../../../../engines/arm/arm-program-library';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

function openSplitStep(): HTMLElement {
  const { container } = render(<ArmAutoConstructor />);
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  return container;
}

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

function pickProgram(container: HTMLElement, entry: ArmProgramEntry) {
  const row = Array.from(container.querySelectorAll<HTMLElement>('[data-arm="program-row"]')).find(
    (r) => r.getAttribute('data-program-id') === entry.id,
  );
  expect(row, `строка ${entry.id}`).toBeTruthy();
  const btn = row!.querySelector<HTMLButtonElement>('[data-arm="program-pick"]');
  expect(btn, `кнопка выбора ${entry.id}`).not.toBeNull();
  fireEvent.click(btn!);
}

function flashText(): string {
  return document.querySelector('[data-arm="msg"]')?.textContent || '';
}

function storedPlan(): any {
  const raw = localStorage.getItem('he_arm_last_plan') || '{}';
  const parsed = JSON.parse(raw);
  return parsed.plan || parsed;
}

describe('ARM wave 9 round 2: source-guard', () => {
  it('пикер импортирован, секция program-library с onPick, выбор обрабатывается честно', () => {
    expect(SRC).toContain("from './ArmProgramLibraryPicker'");
    expect(SRC).toContain("from '../../../engines/arm/arm-program-library'");
    expect(SRC).toContain('armProgramToPlanInput(entry)');
    expect(SRC).toContain('hook="program-library"');
    expect(SRC).toContain("title={armL('📚 Библиотека программ')}");
    expect(SRC).toContain('27 циклов + 20 сплитов');
    expect(SRC).toContain('lazyMount');
    expect(SRC).toContain(
      '<ArmProgramLibraryPicker onPick={handleProgramPick} onPickBuild={handleProgramPickBuild} />',
    );
    expect(SRC).toContain('const handleProgramPick = (entry: ArmProgramEntry) => {');
    expect(SRC).toContain('setPatternId(pid)');
    expect(SRC).toContain('setCycId(cid)');
    expect(SRC).toContain("setCycId('')");
    expect(SRC).toContain('📚 Выбрано:');
    expect(SRC).toContain('📚 Выбран цикл:');
    expect(SRC).toContain('сплит не найден');
    expect(SRC).toContain('цикл не найден');
  });
});

describe('ARM wave 9 round 2: выбор программы из библиотеки', () => {
  it('сплит: patternId/недели/уровень применены, цикл сброшен, сборка использует выбранный сплит', () => {
    const entry = ARM_PROGRAM_LIBRARY.find((e) => e.kind === 'split' && e.patternId === 'arm_5_specialized')!;
    expect(entry, 'запись сплита arm_5_specialized').toBeTruthy();
    const cycle = ARM_PROGRAM_LIBRARY.find((e) => e.kind === 'cycle' && e.cycleId === 'axle_pinch_10')!;
    expect(cycle, 'запись цикла axle_pinch_10').toBeTruthy();

    const container = openSplitStep();
    // Закрытая секция не монтирует пикер (названия сплитов не дублируются в DOM).
    expect(container.querySelectorAll('[data-arm="program-row"]').length).toBe(0);
    openSec(/Библиотека программ/);
    const rows = container.querySelectorAll('[data-arm="program-row"]');
    expect(rows.length).toBe(ARM_PROGRAM_LIBRARY.length);

    // Сначала выбираем цикл, затем сплит — сплит обязан сбросить цикл.
    pickProgram(container, cycle);
    expect(flashText()).toContain(`📚 Выбран цикл: ${cycle.title}`);
    expect(container.querySelector('[data-arm="cycle-picker"] [aria-pressed="true"]')).not.toBeNull();

    pickProgram(container, entry);
    expect(flashText()).toContain(`📚 Выбрано: ${entry.title} · ${entry.weeks} нед`);
    expect(container.querySelector('[data-arm="cycle-picker"] [aria-pressed="true"]')).toBeNull();
    const summaries = Array.from(container.querySelectorAll('.ad-sec-sum')).map((el) => el.textContent || '');
    expect(summaries.some((t) => t.includes('Обычный план'))).toBe(true);

    // Параметры реально подставлены.
    fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
    expect(container.querySelector<HTMLInputElement>('input[type="number"][max="52"]')!.value).toBe(
      String(entry.weeks),
    );
    expect(screen.getByRole('button', { name: 'Продвинутый' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Армрестлинг' }).getAttribute('aria-pressed')).toBe('true');

    // Сборка плана идёт по выбранному сплиту и неделям.
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByRole('button', { name: /Собрать план/ }));
    const plan = storedPlan();
    expect(plan.pattern?.id).toBe('arm_5_specialized');
    expect(plan.weeks?.length).toBe(entry.weeks);
  }, 30000);

  it('цикл: cycleId/недели/дисциплина применены, patternId не тронут, сборка идёт по циклу', () => {
    const entry = ARM_PROGRAM_LIBRARY.find((e) => e.kind === 'cycle' && e.cycleId === 'axle_pinch_10')!;
    expect(entry, 'запись цикла axle_pinch_10').toBeTruthy();
    expect(entry.discipline).toBe('armlifting');

    const container = openSplitStep();
    openSec(/Библиотека программ/);
    pickProgram(container, entry);

    expect(flashText()).toContain(`📚 Выбран цикл: ${entry.title} · ${entry.weeks} нед`);
    const activeCycle = container.querySelector<HTMLElement>('[data-arm="cycle-picker"] [aria-pressed="true"]');
    expect(activeCycle).not.toBeNull();
    expect(activeCycle!.textContent || '').toContain(entry.title);
    const summaries = Array.from(container.querySelectorAll('.ad-sec-sum')).map((el) => el.textContent || '');
    expect(summaries.some((t) => t.includes(entry.title))).toBe(true);

    // Дисциплина (армлифтинг) и недели подставлены в параметры.
    fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
    expect(container.querySelector<HTMLInputElement>('input[type="number"][max="52"]')!.value).toBe(
      String(entry.weeks),
    );
    expect(screen.getByRole('button', { name: 'Армлифтинг' }).getAttribute('aria-pressed')).toBe('true');

    // Сборка плана применяет именной цикл (rationale + длина).
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByRole('button', { name: /Собрать план/ }));
    const plan = storedPlan();
    expect(plan.weeks?.length).toBe(entry.weeks);
    const rationale = Array.isArray(plan.rationale) ? plan.rationale.join('\n') : String(plan.rationale || '');
    expect(rationale).toContain(`Цикл ${entry.title}`);
  }, 30000);
});
