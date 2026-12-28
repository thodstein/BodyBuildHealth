/**
 * arm-constructor-wave11-2026-12.test.tsx — wave 11 (ARM-конструктор):
 *  - пикер программ: опциональный onPickBuild добавляет кнопку «⚡ Выбрать и собрать»
 *    (data-arm="program-pick-build"), без пропа поведение «Выбрать» не меняется;
 *  - one-click сборка плана из библиотеки (сплит и цикл) через applyProgramEntry +
 *    отложенный handleBuild после коммита параметров;
 *  - профиль оборудования (зал/дом/поездка) сохраняется в he_arm_gym_profile_v1,
 *    переживает remount, битое значение → безопасный дефолт full_gym.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { ArmProgramLibraryPicker } from '../ArmProgramLibraryPicker';
import { ARM_PROGRAM_LIBRARY } from '../../../../engines/arm/arm-program-library';

const CONSTRUCTOR_SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');
const PICKER_SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmProgramLibraryPicker.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

function flashText(): string {
  return document.querySelector('[data-arm="msg"]')?.textContent || '';
}

function storedPlan(): any {
  const raw = localStorage.getItem('he_arm_last_plan') || '{}';
  const parsed = JSON.parse(raw);
  return parsed.plan || parsed;
}

function rowFor(container: HTMLElement, id: string): HTMLElement {
  const row = Array.from(container.querySelectorAll<HTMLElement>('[data-arm="program-row"]')).find(
    (r) => r.getAttribute('data-program-id') === id,
  );
  expect(row, `строка ${id}`).toBeTruthy();
  return row!;
}

function openSplitStep() {
  const utils = render(<ArmAutoConstructor />);
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  return utils;
}

describe('ARM wave 11: source-guard', () => {
  it('пикер: onPickBuild и кнопка «⚡ Выбрать и собрать» добавлены, дефолт не сломан', () => {
    expect(PICKER_SRC).toContain('onPickBuild?: (entry: ArmProgramEntry) => void;');
    expect(PICKER_SRC).toContain('data-arm="program-pick-build"');
    expect(PICKER_SRC).toContain("`Выбрать и собрать ${locale === 'ru' ? entry.title : title}`");
    expect(PICKER_SRC).toContain('onClick={() => onPickBuild(entry)}');
    expect(PICKER_SRC).toContain('⚡ Выбрать и собрать');
    expect(PICKER_SRC).toContain('data-arm="program-pick"');
    expect(PICKER_SRC).toContain('onClick={() => onPick?.(entry)}');
  });

  it('конструктор: one-click сборка и персист профиля оборудования подключены', () => {
    expect(CONSTRUCTOR_SRC).toContain("from './ArmProgramLibraryPicker'");
    expect(CONSTRUCTOR_SRC).toContain('onPick={handleProgramPick}');
    expect(CONSTRUCTOR_SRC).toContain('onPickBuild={handleProgramPickBuild}');
    expect(CONSTRUCTOR_SRC).toContain('const applyProgramEntry = (entry: ArmProgramEntry): boolean => {');
    expect(CONSTRUCTOR_SRC).toContain('const handleProgramPick = (entry: ArmProgramEntry) => {');
    expect(CONSTRUCTOR_SRC).toContain('const handleProgramPickBuild = (entry: ArmProgramEntry) => {');
    expect(CONSTRUCTOR_SRC).toContain('applyProgramEntry(entry)');
    expect(CONSTRUCTOR_SRC).toContain('if (!applyProgramEntry(entry)) return;');
    expect(CONSTRUCTOR_SRC).toContain('pendingProgramBuildRef');
    expect(CONSTRUCTOR_SRC).toContain('programBuildNonce');
    expect(CONSTRUCTOR_SRC).toContain('handleBuildRef');
    expect(CONSTRUCTOR_SRC).toContain('setWeeksInput(String(weeksSafe))');
    // Flash-таймер один: новый message отменяет предыдущий (P2 reviewer — «Выбрано…» не стирает «План собран…»).
    expect(CONSTRUCTOR_SRC).toContain('flashTimerRef');
    expect(CONSTRUCTOR_SRC).toContain('clearTimeout(flashTimerRef.current)');

    expect(CONSTRUCTOR_SRC).toContain("from '../../../engines/arm/arm-gym-profiles'");
    expect(CONSTRUCTOR_SRC).toContain("const ARM_GYM_PROFILE_KEY = 'he_arm_gym_profile_v1';");
    expect(CONSTRUCTOR_SRC).toContain('he_arm_gym_profile_v1');
    expect(CONSTRUCTOR_SRC).toContain('armGymProfile(raw)');
    expect(CONSTRUCTOR_SRC).toContain('localStorage.setItem(ARM_GYM_PROFILE_KEY, p.id)');
    expect(CONSTRUCTOR_SRC).toContain('localStorage.getItem(ARM_GYM_PROFILE_KEY)');
  });
});

describe('ArmProgramLibraryPicker — onPickBuild (wave 11)', () => {
  it('кнопка «⚡ Выбрать и собрать» зовёт onPickBuild(entry) и не подменяет onPick; без пропа кнопки нет', () => {
    const onPick = vi.fn();
    const onPickBuild = vi.fn();
    const { container, unmount } = render(<ArmProgramLibraryPicker onPick={onPick} onPickBuild={onPickBuild} />);
    const firstRow = container.querySelector<HTMLElement>('[data-arm="program-row"]')!;
    const buildBtn = firstRow.querySelector<HTMLButtonElement>('[data-arm="program-pick-build"]');
    expect(buildBtn).toBeTruthy();
    expect(buildBtn!.textContent || '').toContain('⚡ Выбрать и собрать');
    expect(buildBtn!.getAttribute('type')).toBe('button');
    expect(buildBtn!.getAttribute('aria-label')).toBe(`Выбрать и собрать ${ARM_PROGRAM_LIBRARY[0].title}`);
    fireEvent.click(buildBtn!);
    expect(onPickBuild).toHaveBeenCalledTimes(1);
    expect(onPickBuild).toHaveBeenLastCalledWith(ARM_PROGRAM_LIBRARY[0]);
    expect(onPick).not.toHaveBeenCalled();
    unmount();

    const defaultView = render(<ArmProgramLibraryPicker onPick={onPick} />);
    expect(defaultView.container.querySelector('[data-arm="program-pick-build"]')).toBeNull();
    expect(defaultView.container.querySelector('[data-arm="program-pick"]')).toBeTruthy();
  });
});

describe('ARM wave 11: one-click сборка и персист профиля оборудования', () => {
  it('сплит: «⚡ Выбрать и собрать» применяет запись и сразу собирает план по выбранному сплиту', async () => {
    const entry = ARM_PROGRAM_LIBRARY.find((e) => e.kind === 'split')!;
    expect(entry, 'запись сплита в библиотеке').toBeTruthy();
    expect(entry.patternId).toBeTruthy();

    const { container } = openSplitStep();
    openSec(/Библиотека программ/);
    const row = rowFor(container, entry.id);
    expect(row.getAttribute('data-kind')).toBe('split');
    const btn = row.querySelector<HTMLButtonElement>('[data-arm="program-pick-build"]');
    expect(btn, 'кнопка «⚡ Выбрать и собрать»').toBeTruthy();
    expect(btn!.textContent || '').toContain('Выбрать и собрать');
    expect(btn!.getAttribute('aria-label')).toBe(`Выбрать и собрать ${entry.title}`);

    fireEvent.click(btn!);
    await screen.findByText(/План собран/, {}, { timeout: 90000 });

    const plan = storedPlan();
    expect(plan.pattern?.id).toBe(entry.patternId);
    expect(plan.pattern?.name).toBe(entry.title);
    expect(plan.weeks?.length).toBe(entry.weeks);
    expect(flashText()).toContain(entry.title);
  }, 120000);

  it('цикл: «⚡ Выбрать и собрать» собирает план по именному циклу (rationale + длина)', async () => {
    const entry = ARM_PROGRAM_LIBRARY.find((e) => e.kind === 'cycle')!;
    expect(entry, 'запись цикла в библиотеке').toBeTruthy();

    const { container } = openSplitStep();
    openSec(/Библиотека программ/);
    const row = rowFor(container, entry.id);
    expect(row.getAttribute('data-kind')).toBe('cycle');
    const btn = row.querySelector<HTMLButtonElement>('[data-arm="program-pick-build"]');
    expect(btn, 'кнопка «⚡ Выбрать и собрать»').toBeTruthy();

    fireEvent.click(btn!);
    await screen.findByText(/План собран/, {}, { timeout: 90000 });

    const plan = storedPlan();
    expect(plan.weeks?.length).toBe(entry.weeks);
    const rationale = Array.isArray(plan.rationale) ? plan.rationale.join('\n') : String(plan.rationale || '');
    expect(rationale).toContain(`Цикл ${entry.title}`);
  }, 120000);

  it('профиль оборудования: выбор пишется в he_arm_gym_profile_v1, переживает remount, битое значение → full_gym', () => {
    const first = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Зал и поездки/);
    const travelChip = first.container.querySelector<HTMLButtonElement>('[data-arm="gym-profile-travel"]');
    expect(travelChip, 'чип Поездка/отель').toBeTruthy();
    expect(travelChip!.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(travelChip!);
    expect(localStorage.getItem('he_arm_gym_profile_v1')).toBe('travel');
    expect(travelChip!.getAttribute('aria-pressed')).toBe('true');
    first.unmount();

    // Повторный монтаж: в шапке закрытой секции summary «Поездка/отель», чип travel активен.
    const second = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    const gymSec = second.container.querySelector<HTMLElement>('[data-arm="gym-profile"]');
    expect(gymSec, 'секция Зал и поездки').toBeTruthy();
    expect(gymSec!.querySelector('.ad-sec-sum')?.textContent || '').toBe('Поездка/отель');
    openSec(/Зал и поездки/);
    expect(second.container.querySelector('[data-arm="gym-profile-travel"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(second.container.querySelector('[data-arm="gym-profile-full_gym"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(second.container.querySelector('[data-arm="gym-profile-desc"]')?.textContent || '').toContain('отеле');
    second.unmount();

    // Битое значение и prototype-мусор → безопасный дефолт full_gym, без исключений.
    for (const bad of ['nope', '__proto__']) {
      localStorage.setItem('he_arm_gym_profile_v1', bad);
      const third = render(<ArmAutoConstructor />);
      fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
      openSec(/Зал и поездки/);
      expect(third.container.querySelector('[data-arm="gym-profile-full_gym"]')?.getAttribute('aria-pressed')).toBe(
        'true',
      );
      expect(third.container.querySelector('[data-arm="gym-profile-travel"]')?.getAttribute('aria-pressed')).toBe(
        'false',
      );
      third.unmount();
    }
  }, 60000);
});
