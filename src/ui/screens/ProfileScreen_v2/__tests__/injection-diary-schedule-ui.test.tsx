/**
 * injection-diary-schedule-ui.test.tsx — расписание инъекций не дублируется:
 * «Сегодня по плану» и «Соблюдение» рендерятся один раз (на вкладке расписания),
 * а не на каждой вкладке дневника.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { InjectionDiary } from '../diaries/InjectionDiary/InjectionDiary';
import { addScheduleItem } from '../../../../engines/injection-schedule.engine';
import { addInjection } from '../../../../engines/injection-diary.engine';

const noop = () => {};

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const jsDay = new Date().getDay();
const mondayDay = (jsDay + 6) % 7;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => cleanup());

describe('InjectionDiary — расписание без дублей', () => {
  it('на вкладке «Расписание» один блок «Сегодня по плану» и одно «Соблюдение»', () => {
    addScheduleItem({
      substance: 'Тестостерон энантат',
      dose: '250 мг',
      daysOfWeek: [mondayDay],
      active: true,
    } as any);
    addInjection({
      date: todayLocal(),
      substance: 'Тестостерон энантат',
      dose: '250 мг',
      zone: 'glute_dorsal',
      side: 'left',
      volumeMl: 1,
      needleGauge: '23G',
      technique: 'im',
      painLevel: 0,
      pipLevel: 0,
      swelling: 0,
      redness: false,
      lump: false,
      bruise: false,
    });

    render(
      <InjectionDiary
        open
        onClose={noop}
        diaryKey="injection"
        goals={{ sleepHours: 8, weightKg: 80, systolicTarget: 120 }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Расписание/ }));

    expect(screen.getAllByText(/Сегодня по плану/)).toHaveLength(1);
    expect(screen.getAllByText(/Соблюдение/)).toHaveLength(1);
    expect(screen.getAllByText('📅 Расписание инъекций')).toHaveLength(1);
  });

  it('на вкладке «Журнал» нет дублирующего блока расписания', () => {
    addScheduleItem({
      substance: 'Тестостерон энантат',
      dose: '250 мг',
      daysOfWeek: [mondayDay],
      active: true,
    } as any);
    render(
      <InjectionDiary
        open
        onClose={noop}
        diaryKey="injection"
        goals={{ sleepHours: 8, weightKg: 80, systolicTarget: 120 }}
      />,
    );
    expect(screen.queryByText(/Сегодня по плану/)).toBeNull();
    expect(screen.queryByText('📅 Расписание инъекций')).toBeNull();
  });
});
