/**
 * combat-top-tier-2026-12-25.test.tsx — топ-слой планировщика единоборств:
 * главная (hero/«Мой план»/пресеты), библиотека упражнений, база знаний,
 * RU-подписи и HUD плана, порядок «недели раньше аналитики».
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import { CombatPlanView } from '../CombatPlanView';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { COMBAT_READY_PROGRAMS } from '../../../../engines/combat/combat-ready-programs';
import { listCombatExerciseLibraryIds } from '../../../../engines/combat/combat-exercise-library';
import { COMBAT_GLOSSARY, COMBAT_PRINCIPLES } from '../../../../engines/combat/combat-knowledge';
import { COMBAT_START_PRESETS } from '../../../../engines/combat/combat-start-presets';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

const noop = () => undefined;
const PLAN: CombatPlan = buildCombatPlan({
  discipline: 'boxing',
  goal: 'power',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  startDate: '2020-01-06',
} as any);

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('Combat top home', () => {
  it('главная показывает статистику, «С чего начать», 8 пресетов и быстрые действия', () => {
    const { container } = render(<CombatConstructor />);
    const home = container.querySelector('[data-cb="top-home"]') as HTMLElement | null;
    expect(home).toBeTruthy();
    expect(home!.textContent).toContain('Быстрый старт и обзор');
    expect(home!.textContent).toContain('ТОП-уровень');
    expect(home!.textContent).toContain(String(COMBAT_READY_PROGRAMS.length));
    expect(home!.textContent).toContain(String(listCombatExerciseLibraryIds().length));
    expect(home!.textContent).toContain(String(COMBAT_PRINCIPLES.length));
    expect(home!.textContent).toContain(String(COMBAT_GLOSSARY.length));
    expect(home!.textContent).toContain('С чего начать');
    const presets = home!.querySelectorAll('[data-cb="home-preset"]');
    expect(presets.length).toBe(COMBAT_START_PRESETS.length);
    for (const sel of ['home-ready', 'home-fast', 'home-wizard', 'home-exercises', 'home-knowledge']) {
      const btn = home!.querySelector(`[data-cb="${sel}"]`) as HTMLButtonElement | null;
      expect(btn, sel).toBeTruthy();
      expect(btn!.style.minHeight, sel).toBe('44px');
    }
  }, 25000);

  it('кнопки главной переключают путь/режим, не ломая существующий мастер', () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="home-ready"]')!);
    expect(container.querySelector('[data-cb="path-ready"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-cb="ready-library"]')).toBeTruthy();
    expect(container.querySelector('[data-cb="top-home"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-cb="path-data"]')!);
    fireEvent.click(container.querySelector('[data-cb="home-fast"]')!);
    expect(container.querySelector('[data-cb="fast-start"]')).toBeTruthy();
    expect(container.querySelector('[data-cb="top-home"]')).toBeNull();
  }, 25000);

  it('пресет с главной собирает план за 1 клик и показывает RU-сводку', async () => {
    const { container } = render(<CombatConstructor />);
    const first = container.querySelector('[data-cb="home-preset"]') as HTMLButtonElement;
    fireEvent.click(first);
    await screen.findByText('Сводка плана', {}, { timeout: 30000 });
    expect(container.querySelector('.cb-plan-actions')).toBeTruthy();
    const summary = container.querySelector('.cb-plan-summary')!.textContent || '';
    expect(summary).toContain('Бокс');
    expect(summary).toContain('Взрывная сила');
    expect(summary).toContain('Средний');
    expect(summary).not.toContain('boxing');
    expect(summary).not.toContain('intermediate');
    expect(container.querySelectorAll('.cb-plan-week').length).toBeGreaterThan(0);
  }, 40000);
});

describe('Combat exercise library', () => {
  it('открывается с главной: 120 упражнений, поиск, фильтр, подробности, возврат', async () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="home-exercises"]')!);
    await waitFor(() => expect(container.querySelector('[data-cb="exercise-library"]')).toBeTruthy(), {
      timeout: 15000,
    });
    const lib = container.querySelector('[data-cb="exercise-library"]') as HTMLElement;
    expect(lib).toBeTruthy();
    const total = listCombatExerciseLibraryIds().length;
    expect(total).toBe(120);
    expect(lib.textContent).toContain(`Показано ${total} из ${total}`);
    const search = lib.querySelector('[data-cb="exercise-search"]') as HTMLInputElement;
    expect(search).toBeTruthy();
    fireEvent.change(search, { target: { value: 'жим' } });
    const cardsAfter = lib.querySelectorAll('[data-cb="exercise-card"]').length;
    expect(cardsAfter).toBeGreaterThan(0);
    expect(cardsAfter).toBeLessThan(total);
    const card = lib.querySelector('[data-cb="exercise-card"]') as HTMLElement;
    const more = within(card).getByRole('button', { name: /Подробнее/ });
    fireEvent.click(more);
    const detailId = more.getAttribute('aria-controls')!;
    const detail = card.querySelector(`#${detailId}`) as HTMLElement;
    expect(detail).toBeTruthy();
    expect(detail.textContent).toContain('Мышцы');
    expect(detail.textContent).toContain('Доказательность');
    expect(detail.textContent).not.toMatch(/undefined|NaN|\[object Object\]/);
    fireEvent.change(search, { target: { value: '' } });
    const neckFilter = lib.querySelector('[data-cb="exercise-filter"][data-group="neck"]') as HTMLButtonElement;
    expect(neckFilter).toBeTruthy();
    fireEvent.click(neckFilter);
    const neckCards = Array.from(lib.querySelectorAll('[data-cb="exercise-card"]')) as HTMLElement[];
    expect(neckCards.length).toBeGreaterThan(0);
    expect(neckCards.every((c) => /Шея/.test(c.textContent || ''))).toBe(true);
    fireEvent.click(lib.querySelector('[data-cb="exercise-back"]')!);
    expect(container.querySelector('[data-cb="top-home"]')).toBeTruthy();
  }, 30000);
});

describe('Combat knowledge hub', () => {
  it('принципы с уровнями/источниками и глоссарий с поиском; возврат на главную', async () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="home-knowledge"]')!);
    await waitFor(() => expect(container.querySelector('[data-cb="knowledge-hub"]')).toBeTruthy(), { timeout: 15000 });
    const hub = container.querySelector('[data-cb="knowledge-hub"]') as HTMLElement;
    expect(hub).toBeTruthy();
    const principles = hub.querySelectorAll('[data-cb="principle-card"]');
    expect(principles.length).toBe(COMBAT_PRINCIPLES.length);
    expect(principles[0]!.textContent).toMatch(/SR\/MA|К|RCT|Г|Э/);
    expect(principles[0]!.querySelector('a[href^="https://pubmed.ncbi.nlm.nih.gov/"]')).toBeTruthy();
    fireEvent.click(hub.querySelector('[data-cb="knowledge-tab"][data-tab="glossary"]')!);
    const items = hub.querySelectorAll('[data-cb="glossary-item"]');
    expect(items.length).toBe(COMBAT_GLOSSARY.length);
    const search = hub.querySelector('[data-cb="knowledge-search"]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'RIR' } });
    const filtered = hub.querySelectorAll('[data-cb="glossary-item"]');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.length).toBeLessThan(COMBAT_GLOSSARY.length);
    expect(filtered[0]!.textContent).toContain('RIR');
    fireEvent.click(hub.querySelector('[data-cb="knowledge-back"]')!);
    expect(container.querySelector('[data-cb="top-home"]')).toBeTruthy();
  }, 30000);
});

describe('CombatPlanView top layer', () => {
  const renderPlan = (plan: CombatPlan = PLAN) =>
    render(
      <CombatPlanView plan={plan} historyLen={0} onUndo={noop} onUpdateEx={noop} onMoveEx={noop} onSwapEx={noop} />,
    );

  it('RU-подписи в сводке, HUD прогресса и недели раньше аналитики', () => {
    const { container } = renderPlan();
    const summary = container.querySelector('.cb-plan-summary')!.textContent || '';
    expect(summary).toContain('Бокс · Взрывная сила · Средний');
    expect(summary).not.toMatch(/boxing|intermediate/);
    expect(container.querySelector('[data-cb="plan-hud"]')).toBeTruthy();
    const week = container.querySelector('.cb-plan-week') as HTMLElement;
    const analytics = container.querySelector('[data-cb="plan-analytics"]') as HTMLElement;
    expect(week).toBeTruthy();
    expect(analytics).toBeTruthy();
    expect(week.compareDocumentPosition(analytics) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // аналитика остаётся в DOM (закрытый details), существующие маркеры не потеряны
    expect(analytics.querySelector('[data-cb="plan-fact"]')).toBeTruthy();
    expect(analytics.textContent).toContain('Аналитика и лагерь');
  }, 30000);

  it('главная «Мой план» показывает прогресс сохранённого плана', () => {
    localStorage.setItem('he_combat_plans_v1', JSON.stringify([PLAN]));
    const { container } = render(<CombatConstructor />);
    const home = container.querySelector('[data-cb="home-plan"]') as HTMLElement | null;
    expect(home).toBeTruthy();
    expect(home!.textContent).toContain('Мой план');
    expect(home!.textContent).toContain('Бокс');
    expect(home!.textContent).toContain('4 нед');
    expect(home!.querySelector('[role="progressbar"]')).toBeTruthy();
    fireEvent.click(home!.querySelector('[data-cb="home-open-plan"]')!);
    expect(container.querySelector('.cb-plan-actions')).toBeTruthy();
  }, 30000);
});

describe('Top-tier source guards', () => {
  it('новые UI-файлы без нативных контролов и браузерных API-ловушек', () => {
    for (const f of ['cb-top-home.tsx', 'cb-exercise-library.tsx', 'cb-knowledge-hub.tsx']) {
      const src = read(`src/ui/screens/combat/${f}`);
      for (const banned of [
        '<select',
        'type="checkbox"',
        "type='checkbox'",
        'window.confirm',
        'window.open',
        'a.download',
        'navigator.clipboard',
      ]) {
        expect(src, `${f}: ${banned}`).not.toContain(banned);
      }
    }
  });

  it('интеграция: главная, экраны библиотеки/методики и HUD в исходниках', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const view = read('src/ui/screens/combat/CombatPlanView.tsx');
    const css = read('src/ui/screens/combat/combat-athletic.css');
    for (const marker of ['<CbTopHome', '<CbExerciseLibrary', '<CbCombatKnowledgeHub', 'applyStartPreset']) {
      expect(ctor, marker).toContain(marker);
    }
    for (const marker of [
      'combatPlanProgress',
      'data-cb="plan-hud"',
      'data-cb="plan-analytics"',
      'READY_DISC_LABEL',
      'READY_GOAL_LABEL',
      'READY_LEVEL_LABEL',
    ]) {
      expect(view, marker).toContain(marker);
    }
    expect(css).toContain('.cb-top-home button:focus-visible');
    expect(css).toContain('.cb-plan-analytics > summary');
  });
});
