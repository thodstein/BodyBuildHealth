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
});
