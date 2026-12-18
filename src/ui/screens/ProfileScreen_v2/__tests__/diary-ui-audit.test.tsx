/**
 * diary-ui-audit.test.tsx — регрессии DiaryCard:
 * 1) extra выводится один раз, а не дважды;
 * 2) история показывает 5 САМЫХ СВЕЖИХ записей (вход может быть по возрастанию);
 * 3) пустая карточка с unit показывает «Ещё нет записей», а единицы — отдельной строкой.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DiaryCard } from '../diary-ui';

const noop = () => {};

afterEach(() => cleanup());

describe('DiaryCard — аудит рендера', () => {
  it('extra выводится один раз', () => {
    render(
      <DiaryCard
        diaryKey="health"
        count={1}
        last="2026-09-01"
        daysSinceLast={1}
        loggedToday
        onAdd={noop}
        onOpen={noop}
        extra="5/70 · боль"
        history={[]}
      />,
    );
    expect(screen.getAllByText('5/70 · боль')).toHaveLength(1);
  });

  it('история показывает последние 5 дат при ascending-входе', () => {
    const history = Array.from({ length: 7 }, (_, i) => ({
      date: `2026-09-0${i + 1}`,
    }));
    render(
      <DiaryCard
        diaryKey="sleep"
        count={7}
        last="2026-09-07"
        daysSinceLast={0}
        loggedToday
        onAdd={noop}
        onOpen={noop}
        history={history}
      />,
    );
    expect(screen.getByText('2026-09-07')).toBeTruthy();
    expect(screen.getByText('2026-09-06')).toBeTruthy();
    expect(screen.getByText('2026-09-05')).toBeTruthy();
    expect(screen.getByText('2026-09-04')).toBeTruthy();
    expect(screen.getByText('2026-09-03')).toBeTruthy();
    expect(screen.queryByText('2026-09-02')).toBeNull();
    expect(screen.queryByText('2026-09-01')).toBeNull();
  });

  it('пустая карточка: «Ещё нет записей» + отдельная строка «Единицы: …»', () => {
    render(
      <DiaryCard
        diaryKey="weight"
        count={0}
        last=""
        daysSinceLast={null}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
      />,
    );
    expect(screen.getByText('Ещё нет записей')).toBeTruthy();
    expect(screen.getByText('Единицы: кг / см')).toBeTruthy();
  });

  it('карточки веса/кардио используют акцент профиля, без сырого #22c55e/#4ade80', () => {
    const { container, unmount } = render(
      <DiaryCard
        diaryKey="weight"
        count={2}
        last="2026-09-01"
        daysSinceLast={1}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
        history={[{ date: '2026-09-01' }]}
      />,
    );
    const html = container.innerHTML;
    expect(html).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(html).toContain('var(--profile-accent, #34d399)');
    expect(html).not.toContain('#22c55e');
    expect(html).not.toContain('rgba(34,197,94');
    expect(html).not.toMatch(/var\(--profile-accent[^)]*\)[0-9a-f]{2}/i);
    unmount();

    const large = render(
      <DiaryCard
        diaryKey="weight"
        count={0}
        last=""
        daysSinceLast={null}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
      />,
    );
    expect(large.container.innerHTML).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(large.container.innerHTML).not.toContain('#22c55e');
    expect(large.container.innerHTML).not.toContain('rgba(34,197,94');
    unmount();

    const cardio = render(
      <DiaryCard
        diaryKey="cardio"
        count={1}
        last="2026-09-01"
        daysSinceLast={1}
        loggedToday
        onAdd={noop}
        onOpen={noop}
      />,
    );
    expect(cardio.container.innerHTML).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(cardio.container.innerHTML).not.toContain('#4ade80');
    expect(cardio.container.innerHTML).not.toContain('rgba(74,222,128');
  });

  it('stale-карточка сохраняет семантический янтарный/оранжевый цвет', () => {
    const { container } = render(
      <DiaryCard
        diaryKey="weight"
        count={2}
        last="2026-09-01"
        daysSinceLast={3}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
      />,
    );
    expect(container.innerHTML).toContain('#f59e0b');
  });

  it('нет вложенных интерактивных элементов: карточка — контейнер, действия — отдельные кнопки 44px', () => {
    const { container, unmount } = render(
      <DiaryCard
        diaryKey="sleep"
        count={2}
        last="2026-09-01"
        daysSinceLast={1}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
        history={[{ date: '2026-09-01' }]}
      />,
    );
    const card = container.querySelector('.diary-card') as HTMLElement;
    expect(card.tagName).toBe('DIV');
    expect(card.getAttribute('role')).toBeNull();
    expect(container.querySelectorAll('[role="button"]')).toHaveLength(0);
    expect(container.querySelectorAll('button button')).toHaveLength(0);
    expect(container.querySelectorAll('a button, button a')).toHaveLength(0);
    const main = container.querySelector('.diary-card-main') as HTMLElement;
    expect(main.tagName).toBe('BUTTON');
    expect(main.getAttribute('aria-label')).toContain('Открыть дневник «Сон»');
    const add = container.querySelector('.diary-card-add') as HTMLElement;
    const open = container.querySelector('.diary-card-open') as HTMLElement;
    expect(add.style.minHeight).toBe('44px');
    expect(open.style.minHeight).toBe('44px');
    // Карточка не содержит кнопку внутри кнопки: main — сиблинг нижнего ряда.
    expect(main.contains(add)).toBe(false);
    expect(main.contains(open)).toBe(false);
    unmount();

    const large = render(
      <DiaryCard
        diaryKey="weight"
        count={0}
        last=""
        daysSinceLast={null}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
      />,
    );
    expect(large.container.querySelectorAll('button button')).toHaveLength(0);
    expect(large.container.querySelectorAll('[role="button"]')).toHaveLength(0);
    expect((large.container.querySelector('.diary-card') as HTMLElement).getAttribute('role')).toBeNull();
  });
});
