/**
 * ss-wave16-misc-ui.test.tsx — волна 16, аудит (UI ТА/стронг):
 *  - P2-4: карточка прогресса показывает плановый лифт без факта (0/0, adherence 0%);
 *  - P3: сброс замера боли возвращает «не заполнено», формат SS_PAIN_LOG_KEY не меняется;
 *  - P3: MeetDay — пауза 90 с при 2:00 → переключение на 1:00 не даёт ложное «Время вышло»;
 *  - P3: хук визарда — очищенный дневник сбрасывает stale ACWR/diaryLoad, новые записи пересчитываются.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import React from 'react';
import { StrengthPainAdvisoryCard } from '../StrengthPainAdvisoryCard';
import { StrengthMeetDay } from '../StrengthMeetDay';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import { useStrengthSportWizard } from '../useStrengthSportWizard';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { MEET_SESSION_KEY } from '../../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import type { SSessionSetLog } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

function sectionByTitle(container: HTMLElement, title: string): HTMLElement {
  const sections = Array.from(container.querySelectorAll<HTMLElement>('section[data-ss="section"]'));
  const found = sections.find((s) => (s.textContent || '').includes(title));
  if (!found) throw new Error(`Секция не найдена: ${title}`);
  return found;
}

describe('P3: карточка боли — сброс замера', () => {
  it('кнопки «Сбросить замер» (type=button, 44px) возвращают null/«не заполнено»; сохранение — прежняя структура', () => {
    const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
    const during = screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement;
    const morning = screen.getByLabelText('Боль на следующее утро, 0–10') as HTMLInputElement;
    expect(during.value).toBe('0');
    expect(morning.value).toBe('0');
    expect(container.textContent).toContain('Боль-мониторинг: не заполнен');

    // Первое касание слайдера действительно делает «измерено».
    fireEvent.change(during, { target: { value: '3' } });
    expect(during.value).toBe('3');
    expect(container.textContent).toContain('3/10');
    expect(container.textContent).toMatch(/утро не замерено/i);
    expect(container.querySelector('[data-ss="pain-advice"]')?.textContent || '').toMatch(/Утро не замерено/i);

    fireEvent.change(morning, { target: { value: '4' } });
    expect(morning.value).toBe('4');
    expect(container.textContent).toContain('4/10');
    expect(container.querySelector('[data-ss="pain-advice"]')?.textContent || '').not.toMatch(/не замерено/i);

    const resetMorning = screen.getByRole('button', {
      name: 'Сбросить замер боли на следующее утро',
    }) as HTMLButtonElement;
    expect(resetMorning.getAttribute('type')).toBe('button');
    expect(parseFloat(resetMorning.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    fireEvent.click(resetMorning);
    expect(morning.value).toBe('0');
    expect(container.textContent).toContain('не заполнено (0–10)');
    expect(container.querySelector('[data-ss="pain-advice"]')?.textContent || '').toMatch(/Утро не замерено/i);

    const resetDuring = screen.getByRole('button', {
      name: 'Сбросить замер боли во время нагрузки',
    }) as HTMLButtonElement;
    expect(resetDuring.getAttribute('type')).toBe('button');
    expect(parseFloat(resetDuring.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    fireEvent.click(resetDuring);
    expect(during.value).toBe('0');
    expect(container.textContent).toContain('Боль-мониторинг: не заполнен');
    expect(container.querySelector('[data-ss="pain-advice"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
    const saved = JSON.parse(localStorage.getItem(SS_PAIN_LOG_KEY) || 'null');
    expect(saved).toEqual({
      location: '',
      during010: null,
      nextMorning010: null,
      nightPain: false,
      sharp: false,
      weeksRising: false,
      flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
      morningStiffness: null,
      plyoTolerated: null,
    });
  });
});

describe('P2-4: карточка прогресса — плановый лифт без факта', () => {
  function logPlan(): StrengthSportPlan {
    return {
      id: 'p-w16-log-ui',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'pattern-3',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              day: 1,
              sessionTag: 'snatch_day',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  sets: 2,
                  reps: '3',
                  workSets: [
                    { weight: 80, reps: 3 },
                    { weight: 80, reps: 3 },
                  ],
                },
                {
                  id: 'cleanJerk',
                  name: 'Толчок',
                  sets: 3,
                  reps: '2',
                  workSets: [
                    { weight: 100, reps: 2 },
                    { weight: 100, reps: 2 },
                    { weight: 100, reps: 2 },
                  ],
                },
              ],
            },
          ],
        },
      ],
      workMax: { snatch: 100, cleanJerk: 120 },
      rationale: [],
      inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 2 },
    } as any;
  }

  function logEntry(): SSessionSetLog {
    return {
      id: 'l1',
      planId: 'p-w16-log-ui',
      date: '2026-12-01',
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      actualWeightKg: 80,
      actualReps: 3,
      missedReps: 0,
      made: true,
      ts: Date.now() - 86_400_000,
    } as any;
  }

  it('пропущенный плановый лифт рендерится после лифтов с фактом: «0/0», «—», adherence 0%', () => {
    const { container } = render(<StrengthLogProgressCard plan={logPlan()} logs={[logEntry()]} defaultOpen />);
    const liftRows = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="log-progress-lift"]'));
    expect(liftRows.map((el) => el.getAttribute('data-ex'))).toEqual(['snatch', 'cleanJerk']);

    const cleanLift = container.querySelector(
      '[data-ss="log-progress-lift"][data-ex="cleanJerk"]',
    ) as HTMLElement | null;
    expect(cleanLift).toBeTruthy();
    const liftText = (cleanLift!.textContent || '').replace(/\s+/g, ' ').trim();
    expect(liftText).toContain('Толчок');
    expect(liftText).toContain('Сделано: 0/0 · make —');
    expect(liftText).toContain('Лучший e1RM: — · лучший вес: —');
    expect(liftText).not.toContain('0 кг');
    expect(cleanLift!.querySelector('[data-ss="log-progress-lift-weeks"]')).toBeNull();

    const row = container.querySelector(
      '[data-ss="log-progress-adherence-row"][data-ex="cleanJerk"]',
    ) as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.getAttribute('data-adherence')).toBe('0');
    expect((row!.textContent || '').replace(/\s+/g, ' ').trim()).toContain(
      'план 3 сетов / 600 кг · факт 0 сетов / 0 кг · adherence 0%',
    );
  });
});

describe('P3: MeetDay — смена 2:00→1:00 на паузе', () => {
  function meetPlan(): StrengthSportPlan {
    return {
      id: 'plan-w16-meet-ui',
      mode: 'weightlifting',
      goal: 'peaking',
      wlMeetPlan: {
        strategy: 'balanced',
        snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
        cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
        total: 200,
      },
    } as unknown as StrengthSportPlan;
  }

  function readSaved(): any {
    const raw = localStorage.getItem(MEET_SESSION_KEY);
    if (!raw) throw new Error('Сессия старта не сохранена в localStorage');
    return JSON.parse(raw);
  }

  it('пауза на 90 с при 2:00 → 1:00: нет «Время вышло», elapsed в 0..60, «Старт» работает', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<StrengthMeetDay plan={meetPlan()} />);
    const section = sectionByTitle(container, 'Таймер попытки');

    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    expect(readSaved().followingSelf).toBe(true);
    fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('0:30');

    fireEvent.click(within(section).getByRole('button', { name: 'Пауза' }));
    let saved = readSaved();
    expect(saved.timerRunning).toBe(false);
    expect(saved.timerElapsedSec).toBe(90);

    fireEvent.click(screen.getByRole('button', { name: '1:00' }));
    saved = readSaved();
    expect(saved.followingSelf).toBe(false);
    expect(saved.timerRunning).toBe(false);
    expect(saved.timerElapsedSec).toBeGreaterThanOrEqual(0);
    expect(saved.timerElapsedSec).toBeLessThanOrEqual(60);
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('1:00');
    expect(section.textContent || '').not.toContain('Время вышло');

    fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('0:59');
    expect(readSaved().timerRunning).toBe(true);
    unmount();
  });

  it('пауза на 30 с при 1:00 → 2:00 сохраняет elapsed и не показывает «Время вышло»', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<StrengthMeetDay plan={meetPlan()} />);
    const section = sectionByTitle(container, 'Таймер попытки');
    fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('0:30');
    fireEvent.click(within(section).getByRole('button', { name: 'Пауза' }));
    expect(readSaved().timerElapsedSec).toBe(30);

    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    const saved = readSaved();
    expect(saved.followingSelf).toBe(true);
    expect(saved.timerElapsedSec).toBe(30);
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('1:30');
    expect(section.textContent || '').not.toContain('Время вышло');
    unmount();
  });

  it('2:00 на ходу, elapsed 90 с → 1:00: нет «Время вышло», новый лимит стартует с 0, таймер идёт', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<StrengthMeetDay plan={meetPlan()} />);
    const section = sectionByTitle(container, 'Таймер попытки');

    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    expect(readSaved().followingSelf).toBe(true);
    fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('0:30');

    // Без паузы переключаем лимит на 1:00: накопленные 90 с превышают новый лимит.
    fireEvent.click(screen.getByRole('button', { name: '1:00' }));
    const saved = readSaved();
    expect(saved.followingSelf).toBe(false);
    expect(saved.timerRunning).toBe(true);
    expect(saved.timerElapsedSec).toBeGreaterThanOrEqual(0);
    expect(saved.timerElapsedSec).toBeLessThanOrEqual(60);
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('1:00');
    expect(section.textContent || '').not.toContain('Время вышло');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector('[data-meet-timer]')?.textContent).toBe('0:59');
    expect(readSaved().timerElapsedSec).toBe(1);
    expect(readSaved().timerRunning).toBe(true);
    unmount();
  });
});

describe('P3: хук визарда — ACWR/diaryLoad без stale', () => {
  function diarySessions(n = 10) {
    return Array.from({ length: n }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg: 80, reps: 2 }] }],
    }));
  }

  it('очищенный дневник сбрасывает acwr/diaryLoad (смена плана/событие), новые записи пересчитываются', () => {
    localStorage.setItem('he_workout_log_v2', JSON.stringify(diarySessions(10)));
    const { result, unmount } = renderHook(() => useStrengthSportWizard());
    expect(result.current.diaryLoad).toBe(1120);
    expect(result.current.acwr).toEqual({ ratio: 1.06, zone: 'optimal' });

    // Дневник очищен → смена плана пересчитывает и сбрасывает stale-значения.
    localStorage.removeItem('he_workout_log_v2');
    act(() => {
      result.current.setPlan({ id: 'p-w16-next', mode: 'weightlifting' } as any);
    });
    expect(result.current.diaryLoad).toBeNull();
    expect(result.current.acwr).toBeNull();

    // Новые записи без смены плана подхватываются по событию завершения тренировки.
    localStorage.setItem('he_workout_log_v2', JSON.stringify(diarySessions(10)));
    act(() => {
      window.dispatchEvent(new Event('he-workout-finished'));
    });
    expect(result.current.diaryLoad).toBe(1120);
    expect(result.current.acwr).toEqual({ ratio: 1.06, zone: 'optimal' });

    // Очистка + storage-событие (другая вкладка) → снова null, без stale.
    localStorage.removeItem('he_workout_log_v2');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_workout_log_v2' }));
    });
    expect(result.current.diaryLoad).toBeNull();
    expect(result.current.acwr).toBeNull();
    unmount();

    // Ремаунт с пустым дневником — тоже честные null.
    localStorage.clear();
    const second = renderHook(() => useStrengthSportWizard());
    expect(second.result.current.diaryLoad).toBeNull();
    expect(second.result.current.acwr).toBeNull();
    second.unmount();
  });
});
