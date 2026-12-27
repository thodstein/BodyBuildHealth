/**
 * arm-ped-ui-en.test.tsx — EN-локализация PED-карточки/консоли ARM:
 * сводка, строка честности, флаги безопасности и подписи UI без кириллицы
 * в EN-режиме; переключение на RU возвращает русские тексты (RU-дефолт).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmPedCard, ArmPedConsole } from '../arm-ped-ui';
import { setLocale } from '../../../../data/interactions-labels';

const CYRILLIC = /[А-Яа-яЁё]/;

const KNOWN_TEST = { name: 'Testosterone', class: 'AAS', matched: true, id: 'test_enan' };
const UNKNOWN_SUB = { name: 'mystery_peptide_xyz', class: 'unknown', matched: false };

function assertNoCyrillic(container: HTMLElement): void {
  expect(container.textContent || '').not.toMatch(CYRILLIC);
  for (const el of Array.from(container.querySelectorAll('[aria-label],[placeholder],[title]'))) {
    const attrs = ['aria-label', 'placeholder', 'title'].map((a) => el.getAttribute(a) || '').join(' ');
    expect(attrs, `${el.tagName} attrs`).not.toMatch(CYRILLIC);
  }
}

beforeEach(() => {
  cleanup();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('arm-ped-ui EN: статусы none/declined и возрастной гейт', () => {
  it('(a) ArmPedCard: none → EN без кириллицы; declined → EN без кириллицы', () => {
    act(() => setLocale('en'));
    const { container } = render(<ArmPedCard ageYears={28} sex="male" />);
    assertNoCyrillic(container);
    expect(container.textContent).toContain('Pharma context (optional)');
    expect(container.textContent).toContain('PED context: no drugs taken — plan without PED assumptions.');
    expect(container.textContent).toContain('not medical advice');

    fireEvent.click(screen.getByRole('button', { name: 'Prefer not to answer' }));
    assertNoCyrillic(container);
    expect(container.textContent).toContain('prefers not to answer');
    expect(container.textContent).toContain('plan without PED assumptions');
  });

  it('(a) age < 18: ArmPedCard и ArmPedConsole в EN без кириллицы', () => {
    act(() => setLocale('en'));
    const card = render(<ArmPedCard ageYears={16} sex="male" />);
    assertNoCyrillic(card.container);
    expect(card.container.textContent).toContain('Under 18: PED context is unavailable in the planner.');
    expect(card.container.textContent).toContain('Pharma context');
    card.unmount();

    const consoleView = render(<ArmPedConsole ageYears={16} sex="male" />);
    assertNoCyrillic(consoleView.container);
    expect(consoleView.container.textContent).toContain('PED and pharma context (Pro)');
    expect(consoleView.container.textContent).toContain('Under 18: PED context is unavailable in the planner.');
    expect(screen.queryByRole('button', { name: /Taking/ })).toBeNull();
  });
});

describe('arm-ped-ui EN: declared с веществом и флагами', () => {
  it('(b) ArmPedCard: declared + testosterone (AAS) on_course → EN без кириллицы', () => {
    act(() => setLocale('en'));
    const { container } = render(
      <ArmPedCard ageYears={28} sex="male" initial={{ pedStatus: 'declared', pharmaPhase: 'on_course' }} />,
    );
    expect(container.textContent).toContain('Pharma context (optional)');
    fireEvent.change(screen.getByLabelText('Substance name'), { target: { value: 'testosterone' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    assertNoCyrillic(container);
    const text = container.textContent || '';
    expect(text).toContain('AAS');
    expect(text).toContain('PED context: phase on cycle; substances: 1 (recognized 1); flags: cardio risk.');
    expect(text).toContain('Baranov 2026, PMID 42881983');
    expect(text).toContain('not medical advice');
    expect(text).not.toContain('Тестостерон');
    expect(text).not.toContain('arm_ped:');
    expect(text).not.toContain('on_course');
  });

  it('(b) ArmPedConsole: declared female + AAS on_course → cardio/female флаги EN без кириллицы', () => {
    act(() => setLocale('en'));
    const { container } = render(
      <ArmPedConsole
        ageYears={26}
        sex="female"
        initial={{ pedStatus: 'declared', pharmaPhase: 'on_course', linkedSubstances: [KNOWN_TEST] }}
      />,
    );
    assertNoCyrillic(container);
    const text = container.textContent || '';
    expect(text).toContain('PED and pharma context (Pro)');
    expect(text).toContain(
      'PED context: phase on cycle; substances: 1 (recognized 1); flags: cardio risk, female risk.',
    );
    expect(text).toContain('Female-specific risks flagged');
    expect(text).toContain('AAS/PEDs are associated with cardiovascular risks');
    expect(text).toContain('Baranov 2026, PMID 42881983');
    expect(text).toContain('WAF Anti-Doping — prohibited substances');
    expect(text).toContain('Impact on plan:');
    expect(text).toContain('not medical advice');
    expect(text).not.toContain('arm_ped:');
    expect(text).not.toContain('on_course');
  });

  it('(b) ArmPedConsole: unknown substance, PCT и interaction флаги EN без кириллицы', () => {
    act(() => setLocale('en'));

    const unknownView = render(
      <ArmPedConsole
        ageYears={25}
        sex="male"
        initial={{ pedStatus: 'declared', pharmaPhase: 'on_course', linkedSubstances: [UNKNOWN_SUB] }}
      />,
    );
    assertNoCyrillic(unknownView.container);
    const unknownText = unknownView.container.textContent || '';
    expect(unknownText).toContain('flags: unknown substance');
    expect(unknownText).toContain('Unrecognized/unsupported substances present');
    expect(unknownText).toContain('not recognized');
    expect(unknownText).toContain('unknown substance — boost blocked');
    unknownView.unmount();

    const pctView = render(
      <ArmPedConsole
        ageYears={25}
        sex="male"
        initial={{ pedStatus: 'declared', pharmaPhase: 'pct', linkedSubstances: [KNOWN_TEST] }}
      />,
    );
    assertNoCyrillic(pctView.container);
    const pctText = pctView.container.textContent || '';
    expect(pctText).toContain('PED context: phase PCT (recovery)');
    expect(pctText).toContain('PCT recovery');
    expect(pctText).toContain('PCT phase (recovery): do not increase training volume');
    pctView.unmount();

    const interactionView = render(
      <ArmPedConsole
        ageYears={25}
        sex="male"
        initial={{
          pedStatus: 'declared',
          pharmaPhase: 'on_course',
          linkedSubstances: [
            { name: 'trenbolone', class: 'AAS', matched: true, id: 'tren_enan' },
            { name: 'Nandrolone', class: 'AAS', matched: true, id: 'deca' },
          ],
        }}
      />,
    );
    assertNoCyrillic(interactionView.container);
    const interactionText = interactionView.container.textContent || '';
    expect(interactionText).toContain('substances: 2 (recognized 2)');
    expect(interactionText).toContain('interactions');
    expect(interactionText).toContain('Possible interaction between substances in the pharma context');
  });
});

describe('arm-ped-ui: переключение EN ↔ RU реактивно', () => {
  it('(c) RU по умолчанию → EN без кириллицы → снова RU-текст', () => {
    const { container } = render(
      <ArmPedConsole
        ageYears={26}
        sex="male"
        initial={{ pedStatus: 'declared', pharmaPhase: 'on_course', linkedSubstances: [KNOWN_TEST] }}
      />,
    );
    const ruBefore = container.textContent || '';
    expect(ruBefore).toContain('ПЭД и фарма-контекст (Про)');
    expect(ruBefore).toContain('ПЭД-контекст: фаза курс; веществ: 1 (распознано 1); флаги: кардио-риск.');
    expect(ruBefore).toContain('не медицинская рекомендация');
    expect(ruBefore).toContain('ААС/ПЭД связаны с сердечно-сосудистыми рисками');
    expect(screen.getByRole('group', { name: 'ПЭД-контекст: статус' })).toBeTruthy();

    try {
      act(() => setLocale('en'));
      assertNoCyrillic(container);
      expect(container.textContent).toContain(
        'PED context: phase on cycle; substances: 1 (recognized 1); flags: cardio risk.',
      );
      expect(container.textContent).toContain(
        'This is information and training context (a heuristic), not medical advice',
      );
      expect(screen.getByRole('group', { name: 'PED context: status' })).toBeTruthy();
    } finally {
      act(() => setLocale('ru'));
    }

    const ruAfter = container.textContent || '';
    expect(ruAfter).toContain('ПЭД и фарма-контекст (Про)');
    expect(ruAfter).toContain('ПЭД-контекст: фаза курс; веществ: 1 (распознано 1); флаги: кардио-риск.');
    expect(ruAfter).toContain('не медицинская рекомендация');
    expect(ruAfter).toContain('ААС/ПЭД связаны с сердечно-сосудистыми рисками');
    expect(ruAfter).not.toContain('PED context: phase on cycle');
    expect(screen.getByRole('group', { name: 'ПЭД-контекст: статус' })).toBeTruthy();
  });
});
