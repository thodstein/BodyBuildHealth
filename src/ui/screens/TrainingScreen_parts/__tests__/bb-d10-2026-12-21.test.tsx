/**
 * bb-d10-2026-12-21.test.tsx — D-10 (2026-12-21): напоминания ББ-авто,
 * картинка плана и deep-link в редактор программ.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BbRemindersCard } from '../BbRemindersCard';
import { BbWhySourcesCard } from '../BbWhySourcesCard';
import { buildBBPlan } from '../../../../engines/bb/bb-builder.engine';
import { localIsoDateOffset } from '../../../../core/local-date';
import { resetAppPlatformCache } from '../../../../core/app-platform';

const DIR = resolve(__dirname, '..');
const read = (name: string) => readFileSync(resolve(DIR, name), 'utf8');

function samplePlan() {
  return buildBBPlan({
    patternId: 'upper_lower_4',
    level: 'intermediate',
    goal: 'mass',
    weeks: 2,
    workMax: {
      chest: 100,
      back: 120,
      quads: 140,
      hamstrings: 100,
      glutes: 120,
      shoulders: 70,
      biceps: 50,
      triceps: 60,
      forearms: 35,
      calves: 80,
      abs: 40,
    },
    equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
    planStartWeek: localIsoDateOffset(1),
  });
}

describe('D-10: BbRemindersCard', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    delete (window as unknown as { heDesktop?: unknown }).heDesktop;
    resetAppPlatformCache();
    localStorage.clear();
  });

  it('показывает превью тренировок/чек-инов и вызывает sync/cancel с планом', async () => {
    const plan = samplePlan();
    const syncImpl = vi.fn(async (_plan: unknown) => ({
      status: 'scheduled' as const,
      scheduled: 3,
      ids: [650000, 650001, 650002],
      note: 'Запланировано: 3',
      reminders: [],
    }));
    const cancelImpl = vi.fn(async () => ({ cancelled: 3 }));
    const { container } = render(
      <BbRemindersCard plan={plan} syncImpl={syncImpl as any} cancelImpl={cancelImpl as any} />,
    );
    expect(container.querySelector('[data-bb="reminders-card"]')).toBeTruthy();
    expect(container.querySelectorAll('[role="listitem"]').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Недельный чек-ин/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Включить напоминания'));
    await waitFor(() => expect(screen.getByText('Запланировано: 3')).toBeTruthy());
    expect(syncImpl).toHaveBeenCalledTimes(1);
    expect(syncImpl.mock.calls[0][0]).toBe(plan);

    fireEvent.click(screen.getByText('Выключить'));
    await waitFor(() => expect(screen.getByText('Отменено: 3')).toBeTruthy());
    expect(cancelImpl).toHaveBeenCalledTimes(1);
  });

  it('без плана кнопка включения заблокирована; в веб-режиме показывает честное превью', async () => {
    render(<BbRemindersCard plan={null} />);
    expect((screen.getByText('Включить напоминания') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const plan = samplePlan();
    render(<BbRemindersCard plan={plan} />);
    fireEvent.click(screen.getByText('Включить напоминания'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/веб|APK/));
    expect(localStorage.getItem('he_bb_reminder_ids_v1')).toBeNull();
  });

  it('на Windows desktop — копирайт про планировщик Windows вместо APK/превью', () => {
    (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
    resetAppPlatformCache();
    const { container } = render(<BbRemindersCard plan={samplePlan()} />);
    const text = container.textContent || '';
    expect(text).toContain('планировщик Windows');
    expect(text).toContain('при закрытом приложении');
    expect(text).not.toContain('APK');
    expect(text).not.toContain('превью');
    expect((screen.getByText('Включить напоминания') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('D-10: WhySources — картинка, программы и редактор', () => {
  afterEach(cleanup);

  it('есть кнопки картинки плана и открытия редактора; редактор шлёт planning-track-open=manual', () => {
    const plan = samplePlan();
    const events: unknown[] = [];
    const listener = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener('planning-track-open', listener);
    try {
      const { container } = render(<BbWhySourcesCard plan={plan} />);
      expect(container.querySelector('[data-bb="why-share-image"]')).toBeTruthy();
      fireEvent.click(screen.getByText(/Открыть в редакторе/));
      expect(events).toEqual(['manual']);
    } finally {
      window.removeEventListener('planning-track-open', listener);
    }
  });

  it('картинка плана: при отсутствии canvas честно сообщает об ошибке, не бросает', () => {
    const plan = samplePlan();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as any);
    try {
      render(<BbWhySourcesCard plan={plan} />);
      fireEvent.click(screen.getByText(/Картинка плана/));
      expect(screen.getByRole('status').textContent).toMatch(/Не удалось собрать картинку/);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('D-10: source-guard встройки', () => {
  it('шаг коррекции рендерит BbRemindersCard; TrainingScreen обрабатывает programs/library deep-link', () => {
    expect(read('bb-step-adjust.tsx')).toContain('<BbRemindersCard plan={builtPlan} />');
    const screenSrc = readFileSync(resolve(DIR, '..', 'TrainingScreen.tsx'), 'utf8');
    expect(screenSrc).toContain("else if (t === 'programs' || t === 'library') goTab(t as TrainingTab);");
  });

  it('новые UI-файлы без «голых» hex и с 44px-кнопками', () => {
    for (const f of ['BbRemindersCard.tsx', 'BbWhySourcesCard.tsx']) {
      const src = read(f).replace(/var\(--[a-z0-9-]+,\s*#[0-9a-fA-F]{3,8}\)/g, 'VAR');
      const bare = src.match(/#[0-9a-fA-F]{3,8}\b/g);
      expect(bare, f).toBeNull();
      expect(src, f).toContain('minHeight: 44');
    }
  });
});
