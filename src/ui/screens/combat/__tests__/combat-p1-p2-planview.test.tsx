/**
 * combat-p1-p2-planview.test.tsx — P1/P2: провенанс плана, JSON-бэкап,
 * копирование объяснений, пересборка остатка и журнал боёв в CombatPlanView.
 *
 * Проверяем DOM (источник шаблона, кнопки экспорта, форма журнала, напоминания,
 * синхронизация с годом, удаление, библиотечные строки «Почему так») и
 * source-guard по нативным контролам/браузерным API.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import type { CombatPlan, CombatPlanSource } from '../../../../engines/combat/combat.types';
import { COMBAT_FIGHTS_KEY, addCombatFight } from '../../../../engines/combat/combat-fight-journal';
import { localIsoDateOffset } from '../../../../core/local-date';
import { CombatPlanView } from '../CombatPlanView';

const ROOT = resolve(__dirname, '../../../../..');
const PLAN_VIEW = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatPlanView.tsx'), 'utf8');
const JOURNAL_CARD = readFileSync(resolve(ROOT, 'src/ui/screens/combat/cb-fight-journal-card.tsx'), 'utf8');
const ANNUAL_KEY = 'he_combat_annual_v1';

const noop = () => undefined;

const SOURCE: CombatPlanSource = {
  kind: 'ready_template',
  templateId: 'cb-box-base-8',
  templateName: 'Бокс · база 8 нед',
  author: 'Boxing Science',
  mode: 'faithful',
  notes: ['Параметры шаблона без изменений'],
};

const mkPlan = (source?: CombatPlanSource): CombatPlan => {
  const plan = finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
    } as any),
  );
  if (source) plan.source = source;
  return plan;
};

const renderPlan = (plan: CombatPlan, onReplan?: () => void, onAnnualRefresh?: () => void) =>
  render(
    <CombatPlanView
      plan={plan}
      historyLen={0}
      onUndo={noop}
      onUpdateEx={noop}
      onMoveEx={noop}
      onSwapEx={noop}
      onReplanRemainder={onReplan}
      onAnnualRefresh={onAnnualRefresh}
      startDate="2026-01-05"
    />,
  );

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('P1: провенанс плана в сводке', () => {
  it('показывает шаблон, автора, режим «точно по шаблону» и заметки', () => {
    const { container } = renderPlan(mkPlan(SOURCE));
    const src = container.querySelector('[data-cb="plan-source"]') as HTMLElement | null;
    expect(src).not.toBeNull();
    expect(src!.textContent).toContain('Источник программы');
    expect(src!.textContent).toContain('Бокс · база 8 нед');
    expect(src!.textContent).toContain('Boxing Science');
    expect(src!.textContent).toContain('точно по шаблону');
    expect(src!.textContent).toContain('Параметры шаблона без изменений');
  }, 30000);

  it('adapted → «адаптировано под атлета», kind=data без шаблона → «Генерация по данным»', () => {
    const adapted = renderPlan(
      mkPlan({
        kind: 'ready_template',
        templateId: 'cb-box-base-8',
        templateName: 'Бокс · база 8 нед',
        mode: 'adapted',
      }),
    );
    const a = adapted.container.querySelector('[data-cb="plan-source"]')!;
    expect(a.textContent).toContain('адаптировано под атлета');
    adapted.unmount();
    cleanup();

    const data = renderPlan(mkPlan({ kind: 'data' }));
    const d = data.container.querySelector('[data-cb="plan-source"]')!;
    expect(d.textContent).toContain('Генерация по данным');
  }, 30000);
});

describe('P1/P2: экспорт и пересборка остатка', () => {
  it('есть JSON, «Объяснения» и «Пересобрать остаток»; клик зовёт onReplanRemainder', () => {
    const onReplan = vi.fn();
    const { container } = renderPlan(mkPlan(SOURCE), onReplan);
    expect(container.querySelector('[data-cb="plan-json"]')).not.toBeNull();
    expect(container.querySelector('[data-cb="copy-why"]')).not.toBeNull();
    const replan = container.querySelector('[data-cb="replan-remainder"]') as HTMLButtonElement | null;
    expect(replan).not.toBeNull();
    expect(replan!.disabled).toBe(false);
    expect(replan!.title).toContain('Прожитые и текущая недели сохраняются; пересборка — со следующей недели');
    expect(container.textContent).toContain('Прожитые и текущая недели сохраняются; пересборка — со следующей недели');
    fireEvent.click(replan!);
    expect(onReplan).toHaveBeenCalledTimes(1);
  }, 30000);

  it('без колбэка пересборка остатка disabled', () => {
    const { container } = renderPlan(mkPlan(SOURCE));
    const replan = container.querySelector('[data-cb="replan-remainder"]') as HTMLButtonElement;
    expect(replan.disabled).toBe(true);
  }, 30000);
});

describe('P2: журнал боёв и напоминания', () => {
  it('добавление, напоминание, синхронизация с годом и удаление', () => {
    const onRefresh = vi.fn();
    const { container } = renderPlan(mkPlan(SOURCE), undefined, onRefresh);
    const journal = container.querySelector('[data-cb="fight-journal"]')!;
    expect(journal).not.toBeNull();
    expect(container.querySelector('[data-cb="fight-journal-reminders"]')!.textContent).toContain(
      'Ближайших событий нет',
    );

    // пустое название — честное сообщение, запись не добавляется
    fireEvent.click(container.querySelector('[data-cb="fight-journal-add"]')!);
    expect(journal.textContent).toContain('Укажите дату и название боя');
    expect(localStorage.getItem(COMBAT_FIGHTS_KEY)).toBeNull();

    const future = localIsoDateOffset(10);
    fireEvent.change(screen.getByLabelText('Дата боя'), { target: { value: future } });
    fireEvent.change(screen.getByLabelText('Название боя'), { target: { value: 'Кубок города' } });
    fireEvent.change(screen.getByLabelText('Результат'), { target: { value: 'победа' } });
    fireEvent.change(screen.getByLabelText('Вес, кг'), { target: { value: '77.5' } });
    fireEvent.change(screen.getByLabelText('Заметки'), { target: { value: 'первый бой' } });
    fireEvent.click(container.querySelector('[data-cb="fight-journal-add"]')!);

    const list = container.querySelector('[data-cb="fight-journal-list"]')!;
    expect(list.textContent).toContain('Кубок города');
    expect(list.textContent).toContain(future);
    expect(list.textContent).toContain('победа');
    expect(list.textContent).toContain('77.5');
    expect(list.textContent).toContain('первый бой');

    const reminders = container.querySelector('[data-cb="fight-journal-reminders"]')!;
    expect(reminders.textContent).toContain('Бой: Кубок города');
    expect(reminders.textContent).toMatch(/через \d+ дн\./);

    const stored = JSON.parse(localStorage.getItem(COMBAT_FIGHTS_KEY) || '[]');
    expect(stored).toHaveLength(1);

    fireEvent.click(container.querySelector('[data-cb="fight-journal-sync"]')!);
    expect(journal.textContent).toContain('Бои добавлены в годовой план (ручные соревнования сохранены)');
    expect(onRefresh).toHaveBeenCalledTimes(1);
    const annual = JSON.parse(localStorage.getItem(ANNUAL_KEY) || 'null');
    expect(
      Array.isArray(annual?.competitions) &&
        annual.competitions.some((c: any) => c.name === 'Кубок города' && c.date === future),
    ).toBe(true);

    fireEvent.click(container.querySelector('[data-cb="fight-journal-remove"]')!);
    expect(container.querySelector('[data-cb="fight-journal-list"]')!.textContent).not.toContain('Кубок города');
    expect(container.querySelector('[data-cb="fight-journal-reminders"]')!.textContent).not.toContain('Кубок города');
  }, 30000);

  it('синхронизация: ошибка записи в годовой план — честное сообщение, onSynced не вызывается', () => {
    const entry = addCombatFight({ date: localIsoDateOffset(10), name: 'Кубок хранилища' });
    expect(entry).toBeTruthy();
    const onRefresh = vi.fn();
    const { container } = renderPlan(mkPlan(SOURCE), undefined, onRefresh);
    const journal = container.querySelector('[data-cb="fight-journal"]')!;
    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === ANNUAL_KEY) throw new Error('QuotaExceededError');
      origSet(key, value);
    });
    try {
      fireEvent.click(container.querySelector('[data-cb="fight-journal-sync"]')!);
      expect(journal.textContent).toContain('Не удалось сохранить бои в годовой план');
      expect(journal.textContent).not.toContain('Бои добавлены в годовой план');
      expect(onRefresh).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  }, 30000);
});

describe('P1: «Почему так» упражнения — библиотечные строки', () => {
  it('раскрытая карточка содержит «Мышцы» и «Доказательность»', () => {
    const { container } = renderPlan(mkPlan(SOURCE));
    const btns = container.querySelectorAll('[data-cb="ex-why"]');
    expect(btns.length).toBeGreaterThan(0);
    fireEvent.click(btns[0]!);
    const body = container.querySelector('.cb-ex-why-body');
    expect(body).toBeTruthy();
    expect(body!.textContent).toContain('Мышцы');
    expect(body!.textContent).toContain('Доказательность');
    expect(body!.textContent).not.toMatch(/undefined|\[object Object\]/);
  }, 30000);
});

describe('P1/P2 source-guard', () => {
  it('CombatPlanView проводит провенанс, JSON, объяснения, пересборку и журнал', () => {
    for (const marker of [
      "from './cb-fight-journal-card'",
      '<CbFightJournalCard plan={shown} onSynced={onAnnualRefresh} />',
      'buildCombatPlanJson(shown)',
      'saveTextFileApk(',
      'combatExplanationSummary(shown)',
      'onReplanRemainder',
      'onAnnualRefresh',
      'Прожитые и текущая недели сохраняются; пересборка — со следующей недели',
      'data-cb="plan-source"',
      'data-cb="plan-json"',
      'data-cb="copy-why"',
      'data-cb="replan-remainder"',
    ]) {
      expect(PLAN_VIEW, marker).toContain(marker);
    }
  });

  it('порядок сводки сохранён: источник → rationale → CbWhyPanel → отчёт; журнал после CbFightWeekCard', () => {
    const sourceAt = PLAN_VIEW.indexOf('data-cb="plan-source"');
    const rationaleAt = PLAN_VIEW.indexOf('{shown.rationale?.length ?');
    const whyAt = PLAN_VIEW.indexOf('<CbWhyPanel plan={shown} />');
    const reportAt = PLAN_VIEW.indexOf('📄 Подробный отчёт');
    expect(sourceAt).toBeGreaterThan(0);
    expect(rationaleAt).toBeGreaterThan(sourceAt);
    expect(whyAt).toBeGreaterThan(rationaleAt);
    expect(reportAt).toBeGreaterThan(whyAt);

    const weekCardAt = PLAN_VIEW.indexOf('<CbFightWeekCard plan={shown} />');
    const journalAt = PLAN_VIEW.indexOf('<CbFightJournalCard plan={shown} onSynced={onAnnualRefresh} />');
    expect(weekCardAt).toBeGreaterThanOrEqual(0);
    expect(journalAt).toBeGreaterThan(weekCardAt);
  });

  it('новая карточка журнала без нативных контролов и браузерных API', () => {
    for (const banned of [
      '<select',
      'type="checkbox"',
      "type='checkbox'",
      'window.confirm',
      'a.download',
      'window.open',
      'navigator.clipboard.writeText',
      'window.print',
    ]) {
      expect(JOURNAL_CARD, banned).not.toContain(banned);
    }
  });
});
