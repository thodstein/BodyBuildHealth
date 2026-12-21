/**
 * combat-two-paths-modes.test.tsx — два пути планировщика единоборств и режимы мастера.
 *
 * Проверяем:
 * 1) дефолт (путь «Генерация по данным», режим «Обычный») сохраняет 7 шагов и панели;
 * 2) путь «Готовые программы»: поиск, карточки, «Подробнее», сравнение, заметки адаптации;
 * 3) режим «Про» показывает PRO-детали только в pro; «Быстрый» — один экран старта без
 *    ленты шагов и обычных CbSec-блоков, «Обычный» возвращает всё назад;
 * 4) workMode/planPath — UI-состояние и не попадают в CombatInput;
 * 5) ПЕД-карточка читает he_profile_v2, показывает вещества и дисклеймер без мг-рекомендаций.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import { CbPedContextCard } from '../cb-ped-context';
import { COMBAT_PED_DISCLAIMER } from '../../../../engines/combat/combat-explanations';
import { COMBAT_READY_PROGRAMS } from '../../../../engines/combat/combat-ready-programs';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('Combat two paths: default render', () => {
  it('путь-кнопки и режимы есть, 7 шагов и обычные панели не тронуты', () => {
    const { container } = render(<CombatConstructor />);

    const pathReady = container.querySelector('[data-cb="path-ready"]') as HTMLButtonElement | null;
    const pathData = container.querySelector('[data-cb="path-data"]') as HTMLButtonElement | null;
    expect(pathReady).toBeTruthy();
    expect(pathData).toBeTruthy();
    expect(pathReady!.textContent).toContain('📚 Готовые программы');
    expect(pathData!.textContent).toContain('⚙ Генерация по данным');
    expect(pathData!.getAttribute('aria-pressed')).toBe('true');
    expect(pathReady!.getAttribute('aria-pressed')).toBe('false');
    expect(pathData!.style.minHeight).toBe('44px');
    expect(pathReady!.style.minHeight).toBe('44px');

    const modeGroup = screen.getByRole('group', { name: 'Режим мастера' });
    expect(within(modeGroup).getByRole('button', { name: '⚡ Быстрый' })).toBeTruthy();
    const normalBtn = within(modeGroup).getByRole('button', { name: 'Обычный' });
    expect(normalBtn).toBeTruthy();
    expect(normalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(within(modeGroup).getByRole('button', { name: 'Про' })).toBeTruthy();

    for (const stepLabel of ['1 Параметры', '2 Атлет', '3 Вне зала', '4 Сплит', '5 План', '6 Качество', '📤 Экспорт']) {
      expect(screen.getByRole('button', { name: stepLabel }), stepLabel).toBeTruthy();
    }
    expect(container.querySelector('.cb-steps')).toBeTruthy();
    expect(container.querySelectorAll('.cb-sec-head').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    const ped = container.querySelector('[data-cb="ped-context"]');
    expect(ped).toBeTruthy();
    expect(ped!.textContent).toContain('ПЕД-контекст');
  }, 25000);
});

describe('Combat ready path', () => {
  it('библиотека: поиск режет карточки, «Подробнее» и «Сравнить» работают, заметки видны', () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="path-ready"]')!);
    expect(container.querySelector('[data-cb="path-ready"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.cb-steps')).toBeNull();
    expect(container.querySelector('.cb-hero-step')!.textContent).toContain('Готовые программы');

    const search = screen.getByPlaceholderText('Поиск: бокс, кэмп, 8 нед…') as HTMLInputElement;
    expect(search).toBeTruthy();
    expect(search.style.minHeight).toBe('44px');
    const total = COMBAT_READY_PROGRAMS.length;
    expect(container.querySelectorAll('.cb-cycle-card').length).toBe(total);
    expect(container.querySelector('[data-cb="ready-count"]')!.textContent).toContain(`из ${total}`);

    fireEvent.change(search, { target: { value: 'бокс' } });
    const reduced = container.querySelectorAll('.cb-cycle-card').length;
    expect(reduced).toBeGreaterThan(0);
    expect(reduced).toBeLessThan(total);

    const firstCard = container.querySelector('.cb-ready-card') as HTMLElement;
    expect(firstCard).toBeTruthy();
    const moreBtn = within(firstCard).getByRole('button', { name: 'Подробнее' });
    const detailId = moreBtn.getAttribute('aria-controls');
    expect(detailId).toBeTruthy();
    fireEvent.click(moreBtn);
    const detail = firstCard.querySelector('[data-cb="ready-detail"]');
    expect(detail).toBeTruthy();
    expect(detail!.id).toBe(detailId);
    expect(detail!.textContent).toContain('Авторская школа');
    expect(detail!.textContent).toContain('Фазы');

    const cards = Array.from(container.querySelectorAll('.cb-ready-card')) as HTMLElement[];
    expect(cards.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(within(cards[0]!).getByRole('button', { name: 'Сравнить' }));
    expect(container.querySelector('.cb-ready-compare')).toBeNull();
    fireEvent.click(within(cards[1]!).getByRole('button', { name: 'Сравнить' }));
    const cmp = container.querySelector('.cb-ready-compare');
    expect(cmp).toBeTruthy();
    expect(cmp!.textContent).toContain('Дисциплина');
    expect(cmp!.textContent).toContain('Цель');
    expect(cmp!.textContent).toContain('Автор/школа');
    fireEvent.click(screen.getByRole('button', { name: 'Очистить сравнение' }));
    expect(container.querySelector('.cb-ready-compare')).toBeNull();

    // По умолчанию — faithful: параметры шаблона не переписываются скрытым визардом.
    const faithfulBtn = screen.getByRole('button', { name: 'Точно по шаблону' });
    const adaptBtn = screen.getByRole('button', { name: 'Адаптировать под атлета' });
    expect(faithfulBtn.getAttribute('aria-pressed')).toBe('true');
    expect(adaptBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(cards[0]!).getByRole('button', { name: 'Применить' }));
    const notes = container.querySelector('[data-cb="ready-notes"]');
    expect(notes).toBeTruthy();
    expect(notes!.textContent).toContain('точно по шаблону');

    // Явный выбор адаптации открывает выбор цели (по умолчанию «Цель шаблона»).
    fireEvent.click(adaptBtn);
    expect(adaptBtn.getAttribute('aria-pressed')).toBe('true');
    const goalGroup = screen.getByRole('group', { name: 'Цель для адаптации' });
    expect(within(goalGroup).getByRole('button', { name: 'Цель шаблона' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(cards[0]!).getByRole('button', { name: 'Применить' }));
    expect(container.querySelector('[data-cb="ready-notes"]')!.textContent).toContain('адаптировано под атлета');
  }, 25000);

  it('Быстрый: сборка в 1 клик и возврат «← Параметры» к быстрому старту', async () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '⚡ Быстрый' }));
    expect(container.querySelector('[data-cb="fast-start"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Собрать план за 1 клик/ }));
    await screen.findByText('Сводка плана', {}, { timeout: 25000 });
    expect(container.querySelector('.cb-fast-planbar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '← Параметры' }));
    expect(container.querySelector('[data-cb="fast-start"]')).toBeTruthy();
  }, 30000);

  it('failure-path: сборка по программе всегда уходит на путь data (ошибки плана видны)', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const m = ctor.match(/const buildReadyProgram = async[\s\S]*?\n  \};/);
    expect(m).toBeTruthy();
    const body = m![0];
    const dataPos = body.indexOf("setPlanPath('data')");
    expect(dataPos).toBeGreaterThan(0);
    expect(body.indexOf('if (!ok) return')).toBeGreaterThan(dataPos);
    expect(body).toContain('weightCutKg: 0');
    expect(body).toContain('weightCutProtocol: null');
  });

  it('one-click сборка по программе переводит на путь data и показывает план', async () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="path-ready"]')!);
    const card = container.querySelector('.cb-ready-card') as HTMLElement;
    expect(card).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: /Собрать план по программе/ }));

    await screen.findByText('Сводка плана', {}, { timeout: 25000 });
    expect(container.querySelector('[data-cb="path-data"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-cb="ready-library"]')).toBeNull();
    expect(container.querySelector('.cb-plan-actions')).toBeTruthy();
    expect(container.querySelector('.cb-steps')).toBeTruthy();
    expect(container.querySelector('.cb-msg')?.textContent || '').toContain('Бокс · база 8 нед');
  }, 30000);
});

describe('Combat data path modes', () => {
  it('Про: PRO-детали только в pro; Быстрый: один экран старта без ленты и CbSec', () => {
    const { container } = render(<CombatConstructor />);
    expect(container.querySelector('[data-cb="pro-details"]')).toBeNull();
    expect(container.querySelectorAll('.cb-sec-head').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Про' }));
    const pro = container.querySelector('[data-cb="pro-details"]');
    expect(pro).toBeTruthy();
    expect(pro!.textContent).toContain('PRO-детали параметров');
    expect(pro!.textContent).toContain('Методика');
    expect(pro!.textContent).toContain('Интенсивность курса');

    fireEvent.click(screen.getByRole('button', { name: 'Обычный' }));
    expect(container.querySelector('[data-cb="pro-details"]')).toBeNull();
    expect(container.querySelector('.cb-steps')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '⚡ Быстрый' }));
    expect(container.querySelector('.cb-hero-step')!.textContent).toContain('Быстрый старт');
    const fast = container.querySelector('[data-cb="fast-start"]');
    expect(fast).toBeTruthy();
    expect(fast!.className).toContain('cb-fast-start');
    expect(fast!.textContent).toContain('Собрать план за 1 клик');
    expect(container.querySelector('.cb-steps')).toBeNull();
    expect(screen.queryByRole('button', { name: '1 Параметры' })).toBeNull();
    expect(container.querySelectorAll('.cb-sec-head').length).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Обычный' }));
    expect(container.querySelector('[data-cb="fast-start"]')).toBeNull();
    expect(container.querySelector('.cb-steps')).toBeTruthy();
    expect(screen.getByRole('button', { name: '1 Параметры' })).toBeTruthy();
    expect(container.querySelectorAll('.cb-sec-head').length).toBeGreaterThan(0);
  }, 25000);
});

describe('Combat UI state is UI-only', () => {
  it('workMode/planPath не входят в input (CombatInput) и в литерал сборки', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const wizard = read('src/ui/screens/combat/useCombatWizard.ts');
    const blockMatch = ctor.match(/let input: CombatInput = \{[\s\S]*?\n    \} as any;/);
    expect(blockMatch).toBeTruthy();
    const block = blockMatch![0];
    expect(block).not.toContain('workMode');
    expect(block).not.toContain('planPath');
    expect(block.indexOf('...extra')).toBeGreaterThan(0);
    expect(block.indexOf('...extra')).toBeLessThan(block.indexOf('overrides?.inputs'));
    expect(ctor).not.toContain('workMode:');
    expect(ctor).not.toContain('planPath:');
    expect(wizard).not.toContain('workMode:');
    expect(wizard).not.toContain('planPath:');
    expect(wizard).toContain('he_combat_ui_mode_v1');
    expect(wizard).toContain('he_combat_ui_path_v1');
  });

  it('ready build: при ошибке валидации путь всё равно переключается на data (план с ошибками виден), весогонка шаблона не протекает', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const start = ctor.indexOf('const buildReadyProgram');
    expect(start).toBeGreaterThan(0);
    const seg = ctor.slice(start, start + 1800);
    expect(seg).toContain("setPlanPath('data');");
    expect(seg.indexOf("setPlanPath('data');")).toBeLessThan(seg.indexOf('if (!ok) return;'));
    expect(seg).toContain('weightCutKg: 0, weightCutProtocol: null');
  });
});

describe('CbPedContextCard', () => {
  it('читает he_profile_v2, показывает вещества и дисклеймер, не выводит мг', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ pharma: { currentSubstances: [{ id: 'testosterone', doseMg: 500 }] } }),
    );
    const seeded = render(<CbPedContextCard />);
    const card = seeded.container.querySelector('[data-cb="ped-context"]');
    expect(card).toBeTruthy();
    expect(card!.textContent).toContain('testosterone');
    expect(card!.textContent).toContain(COMBAT_PED_DISCLAIMER);
    expect(card!.textContent).not.toContain('500');
    seeded.unmount();

    cleanup();
    localStorage.clear();
    const empty = render(<CbPedContextCard />);
    expect(empty.container.textContent).toContain('профиль не содержит активных веществ');
    expect(empty.container.textContent).toContain(COMBAT_PED_DISCLAIMER);
  });

  it('fallback pharma.doses учитывается в счётчике доз без вывода мг', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        pharma: { currentSubstances: [{ id: 'testosterone' }], doses: { testosterone: 200 } },
      }),
    );
    const r = render(<CbPedContextCard />);
    const card = r.container.querySelector('[data-cb="ped-context"]');
    expect(card!.textContent).toContain('доз указано: 1');
    expect(card!.textContent).not.toContain('200');
  });
});
