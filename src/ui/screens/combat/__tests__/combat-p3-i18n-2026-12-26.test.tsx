/**
 * combat-p3-i18n-2026-12-26.test.tsx — P1-1 (продолжение): RU/EN-слой для
 * P1-поверхностей без i18n — таймер раундов, A/B варианты, журнал боёв и
 * карточка готовности.
 *
 * Проверяем: RU по умолчанию остаётся байт-в-байт (стабильные строки), а при
 * he_locale_v1=en до рендера появляются честные EN-строки хрома.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CbRoundTimer } from '../cb-round-timer';
import { CbVariants } from '../cb-variants';
import { CbFightJournalCard } from '../cb-fight-journal-card';
import { CombatReadinessCard } from '../combat-readiness-card';
import { setLocale } from '../combat-i18n';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { addCombatVariant } from '../../../../engines/combat/combat-variants';
import { localIsoDateOffset } from '../../../../core/local-date';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const setTestLocale = (loc: 'ru' | 'en') => {
  if (loc === 'en') {
    try {
      localStorage.setItem('he_locale_v1', 'en');
    } catch {
      /* ignore */
    }
    setLocale('en');
  } else {
    setLocale('ru');
    try {
      localStorage.removeItem('he_locale_v1');
    } catch {
      /* ignore */
    }
  }
};

const mkPlan = (over: Record<string, unknown> = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      ...over,
    } as any),
  );

const REMINDER_PLAN = {
  id: 'cb_p3_i18n',
  discipline: 'mma',
  goal: 'camp',
  level: 'intermediate',
  weeks: 6,
  patternId: 'combat_3',
  rationale: [],
  weeksData: [],
  inputSnapshot: {
    discipline: 'mma',
    goal: 'camp',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    fightDate: localIsoDateOffset(10),
    taperWeeks: 1,
    weightCutProtocol: { weighInType: 'day_before_24h' },
  },
} as unknown as CombatPlan;

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  setTestLocale('ru');
});

afterEach(() => {
  cleanup();
  setTestLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('P3 i18n: CbRoundTimer', () => {
  it('RU по умолчанию: фаза, кнопки и итог — как раньше', () => {
    setTestLocale('ru');
    const { container } = render(<CbRoundTimer />);
    expect(container.querySelector('[data-cb="rt-phase"]')?.textContent).toBe('Работа');
    expect(container.querySelector('[data-cb="rt-start"]')?.textContent).toBe('▶ Старт');
    expect(container.querySelector('[data-cb="rt-pause"]')?.textContent).toBe('⏸ Пауза');
    expect(container.querySelector('[data-cb="rt-reset"]')?.textContent).toBe('↺ Сброс');
    expect(container.querySelector('[data-cb="rt-round"]')?.textContent).toBe('Раунд 1 из 5');
    expect(container.querySelector('[data-cb="rt-total"]')?.textContent).toBe('Всего осталось 19:00');
  });

  it('EN: кнопки Start/Pause/Reset, фаза Work и счётчик раундов', () => {
    setTestLocale('en');
    const { container } = render(<CbRoundTimer />);
    expect(container.querySelector('[data-cb="rt-phase"]')?.textContent).toBe('Work');
    expect(container.querySelector('[data-cb="rt-start"]')?.textContent).toBe('▶ Start');
    expect(container.querySelector('[data-cb="rt-pause"]')?.textContent).toBe('⏸ Pause');
    expect(container.querySelector('[data-cb="rt-reset"]')?.textContent).toBe('↺ Reset');
    expect(container.querySelector('[data-cb="rt-round"]')?.textContent).toBe('Round 1 of 5');
    expect(container.querySelector('[data-cb="rt-total"]')?.textContent).toBe('Total left 19:00');
    expect(container.querySelector('[data-cb="round-timer"]')?.getAttribute('aria-label')).toBe('Round timer');
  });
});

describe('P3 i18n: CbVariants', () => {
  it('RU по умолчанию: заголовок, кнопка сравнения и шапка таблицы', () => {
    setTestLocale('ru');
    const p1 = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const p2 = mkPlan({ weeks: 8, daysPerWeek: 4 });
    addCombatVariant(p1, 'База');
    addCombatVariant(p2, 'Дольше');
    render(<CbVariants plan={p1} onRestore={() => {}} />);
    expect(screen.getByText('A/B варианты сборки')).toBeTruthy();
    expect(screen.getByRole('button', { name: /⚖ Сравнить метрики A\/B/ })).toBeTruthy();
    const all = document.querySelector('[data-cb="variant-metrics-all"]') as HTMLElement;
    expect(all).toBeTruthy();
    expect(all.textContent).toContain('Сводка метрик всех вариантов');
    expect(all.querySelector('[role="columnheader"]')?.textContent).toBe('Метрика');
  });

  it('EN: заголовок, Compare A/B metrics, таблица и группы метрик', () => {
    setTestLocale('en');
    const p1 = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const p2 = mkPlan({ weeks: 8, daysPerWeek: 4 });
    addCombatVariant(p1, 'Base');
    addCombatVariant(p2, 'Longer');
    render(<CbVariants plan={p1} onRestore={() => {}} />);
    expect(screen.getByText('A/B build variants')).toBeTruthy();
    expect(screen.getByText(/2 of \d+ saved/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /⚖ Compare A\/B metrics/ })).toBeTruthy();
    const all = document.querySelector('[data-cb="variant-metrics-all"]') as HTMLElement;
    expect(all).toBeTruthy();
    expect(all.textContent).toContain('Metrics summary of all variants');
    expect(all.querySelector('[role="columnheader"]')?.textContent).toBe('Metric');
    expect(all.querySelector('[data-cb="variant-metric-group"]')?.textContent).toBe('Summary');
  });

  it('EN: выбор A/B переводит сводку A/B и направление «more»', () => {
    setTestLocale('en');
    const p1 = mkPlan({ weeks: 6, daysPerWeek: 3 });
    const p2 = mkPlan({ weeks: 8, daysPerWeek: 4 });
    addCombatVariant(p1, 'Base');
    addCombatVariant(p2, 'Longer');
    render(<CbVariants plan={p1} onRestore={() => {}} />);
    fireEvent.click(screen.getByLabelText('Compare Base as A'));
    fireEvent.click(screen.getByLabelText('Compare Longer as B'));
    const metrics = document.querySelector('[data-cb="variant-metrics"]') as HTMLElement;
    expect(metrics).toBeTruthy();
    expect(metrics.textContent).toContain('A/B metrics summary');
    const weeksRow = metrics.querySelector('[data-metric="weeks"]') as HTMLElement;
    expect(weeksRow.textContent).toContain('more');
  });
});

describe('P3 i18n: CbFightJournalCard', () => {
  it('RU по умолчанию: заголовок, напоминания и кнопка планирования', () => {
    setTestLocale('ru');
    const { container } = render(<CbFightJournalCard plan={REMINDER_PLAN} />);
    expect(screen.getByText('Журнал боёв и напоминания')).toBeTruthy();
    expect(screen.getByText('Напоминания и календарь')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Окно напоминаний' })).toBeTruthy();
    expect(container.querySelector('[data-cb="fight-reminder-schedule"]')?.textContent).toBe(
      'Запланировать напоминания',
    );
  });

  it('EN: заголовок, карточка напоминаний, окна и кнопка Schedule reminders', () => {
    setTestLocale('en');
    const { container } = render(<CbFightJournalCard plan={REMINDER_PLAN} />);
    expect(screen.getByText('Fight journal & reminders')).toBeTruthy();
    expect(screen.getByText('Reminders & calendar')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Reminder window' })).toBeTruthy();
    expect(container.querySelector('[data-cb="fight-reminder-schedule"]')?.textContent).toBe('Schedule reminders');
    expect(container.querySelector('[data-cb="fight-reminder-ics"]')?.textContent).toBe('Download reminders .ics');
    expect(container.querySelector('[data-cb="fight-reminder-hint"]')?.textContent).toContain('Upcoming reminders:');
  });
});

describe('P3 i18n: CombatReadinessCard', () => {
  it('RU по умолчанию: заголовок, кнопки и пустое состояние', () => {
    setTestLocale('ru');
    render(<CombatReadinessCard />);
    expect(screen.getByText('Готовность на сегодня')).toBeTruthy();
    expect(screen.getByRole('button', { name: /💾 Сохранить чек-ин/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Очистить' })).toBeTruthy();
    expect(screen.getByText('чек-ина на сегодня нет — вчерашний не действует')).toBeTruthy();
  });

  it('EN: заголовок, поля, кнопки Save check-in/Clear и вердикт', () => {
    setTestLocale('en');
    render(<CombatReadinessCard />);
    expect(screen.getByText('Readiness for today')).toBeTruthy();
    expect(screen.getByLabelText('Sleep, hours')).toBeTruthy();
    expect(screen.getByRole('button', { name: /💾 Save check-in/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
    expect(screen.getByText(/no check-in for today/)).toBeTruthy();
    expect(screen.getByText(/Readiness: green/)).toBeTruthy();
  });
});
