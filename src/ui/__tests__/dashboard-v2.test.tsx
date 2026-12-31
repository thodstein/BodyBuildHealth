/**
 * dashboard-v2.test.tsx — «Сегодня» (волна 18 / UI-W2a): hero-обложка + ScreenHeader,
 * линейка показаний StatRuler, 4 секции (чек-ин/тренировка/питание/здоровье),
 * плитки быстрых действий Quick Sheet и разделы (Профиль/Магазин/Статьи).
 * Проверяет честные пустые состояния, живые данные из localStorage, переходы
 * onNavigate и реальную запись воды +250 мл.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DashboardScreen } from '../screens/DashboardScreen';
import { resetAppPlatformCache } from '../../core/app-platform';
import { localIsoDate } from '../../core/local-date';
import { setLocale } from '../../data/interactions-labels';
import { saveSessions, type WorkoutSession } from '../../engines/workout-logger.engine';

function seedSession(date: string): WorkoutSession {
  return {
    sessionId: 'sess-1',
    date,
    startTime: '18:00',
    endTime: '19:00',
    durationMin: 60,
    focus: 'Грудь',
    exercises: [],
    totalVolume: 0,
    totalSets: 0,
    totalReps: 0,
    avgIntensity: 0,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
  };
}

beforeEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  resetAppPlatformCache();
  try {
    localStorage.clear();
    setLocale('ru');
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
    setLocale('ru');
  } catch {
    /* ignore */
  }
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
  vi.clearAllMocks();
});

describe('DashboardScreen v2 — пустое хранилище', () => {
  it('обложка + линейка + 4 секции + быстрые плитки + разделы; пустые состояния честные', () => {
    const { container } = render(<DashboardScreen onNavigate={() => {}} />);
    // Hero-обложка: HeroImg webp/png и ScreenHeader (h1).
    const img = container.querySelector('.lx-home__cover img');
    expect(img?.getAttribute('src')).toContain('hero-main.png');
    expect(container.querySelector('h1')?.textContent).toContain('Точные данные');
    expect(container.querySelector('[data-lx-header]')).not.toBeNull();
    // Линейка показаний: 4 базовых показания (приверженность скрыта без назначений).
    const rulerEl = container.querySelector('[data-lx-ruler]') as HTMLElement;
    expect(rulerEl).not.toBeNull();
    expect(rulerEl.getAttribute('tabindex')).toBe('0');
    expect(container.querySelectorAll('[data-lx-ruler] .lx-ruler__item').length).toBe(4);
    // 4 секции дня.
    for (const id of ['checkin', 'training', 'nutrition', 'health']) {
      expect(container.querySelector(`[data-home-section="${id}"]`)).not.toBeNull();
    }
    expect(screen.getByText('Чек-ин не заполнен')).not.toBeNull();
    expect(screen.getByText('Тренировок сегодня нет')).not.toBeNull();
    expect(screen.getByText('Пока не записано')).not.toBeNull();
    // Здоровье без данных: «нет» для симптомов и взаимодействий, пустые показания хаба.
    const health = container.querySelector('[data-home-section="health"]') as HTMLElement;
    expect(within(health).getAllByText('нет').length).toBe(2);
    expect(within(health).getByText('Пока нет записей')).not.toBeNull();
    // Быстрые действия: 6 плиток Quick Sheet.
    expect(container.querySelectorAll('[data-home-quick]').length).toBe(6);
    // Разделы: Профиль/Магазин/Статьи (существующий контракт dashboard-native web-ветки).
    expect(screen.getByText('Профиль')).not.toBeNull();
    expect(screen.getByText('Магазин')).not.toBeNull();
    expect(screen.getByText('Статьи')).not.toBeNull();
    expect(container.querySelectorAll('[data-home-link]').length).toBe(3);
  });

  it('переходы: разделы, быстрые действия, секции и хаб здоровья', () => {
    const calls: string[] = [];
    const { container } = render(<DashboardScreen onNavigate={(s) => calls.push(s)} />);
    fireEvent.click(container.querySelector('[data-home-link="profile"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-link="marketplace"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-link="articles"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-quick="meal"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-quick="workout"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-quick="measure"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-quick="note"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-quick="event"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-hub="labs"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-hub="risks"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-hub="pharma"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-home-hub="support"]') as HTMLElement);
    const training = container.querySelector('[data-home-section="training"]') as HTMLElement;
    fireEvent.click(within(training).getByText('Открыть тренировку'));
    fireEvent.click(within(training).getByText('Дневник'));
    const checkin = container.querySelector('[data-home-section="checkin"]') as HTMLElement;
    fireEvent.click(within(checkin).getByText('Заполнить чек-ин'));
    const nutrition = container.querySelector('[data-home-section="nutrition"]') as HTMLElement;
    fireEvent.click(within(nutrition).getByText('Добавить еду'));
    fireEvent.click(within(nutrition).getByText('Дневник'));
    const health = container.querySelector('[data-home-section="health"]') as HTMLElement;
    fireEvent.click(within(health).getByText('Открыть здоровье'));
    expect(calls).toEqual([
      'profile',
      'marketplace',
      'articles',
      'add-meal',
      'workout-log',
      'profile-diary-measurements',
      'notes',
      'calendar',
      'labs',
      'risks',
      'pharma',
      'support',
      'training',
      'workout-log',
      'profile-diaries',
      'add-meal',
      'nutrition-diary',
      'health',
    ]);
  });
});

describe('DashboardScreen v2 — живые данные', () => {
  it('секции показывают реальные показания, критические взаимодействия дают алерт', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        {
          date: today,
          sleepHours: 7.5,
          sleepQuality: 4,
          restingHR: 0,
          hrvMs: 0,
          weightKg: 81.2,
          waterLiters: 0,
          steps: 8400,
          subjectiveEnergy: 4,
          subjectiveSoreness: 0,
          subjectiveStress: 2,
          notes: '',
        },
      ]),
    );
    saveSessions([seedSession(today)]);
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        [today]: {
          meals: {
            breakfast: [
              { name: 'Овсянка', kcal: 420, p: 18, f: 8, c: 60, qty: 100 },
              { name: 'Яйцо', kcal: 78, p: 6, f: 5, c: 1, qty: 50 },
            ],
          },
        },
      }),
    );
    localStorage.setItem('custom_targets_v1', JSON.stringify({ kcal: 2600, protein: 180, water: 3000 }));
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 750 }]));
    localStorage.setItem(
      'he_drug_warnings',
      JSON.stringify({ date: today, count: 3, highCount: 2, warnings: ['A + B', 'C + D'] }),
    );
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([{ date: today, markers: [{ inRange: false }], totalMarkers: 1, abnormalCount: 1 }]),
    );

    const calls: string[] = [];
    const { container } = render(<DashboardScreen onNavigate={(s) => calls.push(s)} />);

    const checkin = container.querySelector('[data-home-section="checkin"]') as HTMLElement;
    expect(checkin.textContent).toContain('7.5 ч');
    expect(checkin.textContent).toContain('81.2 кг');
    expect(checkin.textContent).toContain('8 400');
    expect(checkin.textContent).toContain('4/5');
    expect(checkin.textContent).toContain('Сохранён');

    const training = container.querySelector('[data-home-section="training"]') as HTMLElement;
    expect(training.textContent).toContain('Сессий сегодня');
    expect(training.textContent).toContain('1');

    const nutrition = container.querySelector('[data-home-section="nutrition"]') as HTMLElement;
    expect(nutrition.textContent).toContain('498');
    expect(nutrition.textContent).toContain('2 600');
    expect(nutrition.textContent).toContain('24');
    expect(nutrition.textContent).toContain('180');
    expect(nutrition.textContent).toContain('750');
    expect(nutrition.textContent).toContain('3 000');
    expect(nutrition.textContent).toContain('2 позиции');

    const health = container.querySelector('[data-home-section="health"]') as HTMLElement;
    expect(health.textContent).toContain('Критических: 2');
    expect(health.textContent).toContain('3 · 2 крит.');
    expect(health.textContent).toContain('1 маркер');

    // Алерт критических взаимодействий над линейкой → риски.
    const alert = container.querySelector('[data-home-alert="drugs"]') as HTMLElement;
    expect(alert).not.toBeNull();
    expect(alert.textContent).toContain('Лекарственные взаимодействия');
    expect(alert.textContent).toContain('A + B');
    fireEvent.click(alert);
    expect(calls).toEqual(['risks']);

    // Линейка: тренировки 1, ккал 498 из 2 600, вода 750 из 3 000, симптомы 0.
    const ruler = container.querySelector('[data-lx-ruler]') as HTMLElement;
    expect(ruler.textContent).toContain('498');
    expect(ruler.textContent).toContain('из 2 600');
    expect(ruler.textContent).toContain('750');
    expect(ruler.textContent).toContain('из 3 000');
  });

  it('живая тренировка: «Идёт» и кнопка «Продолжить» ведут в runtime', async () => {
    const { saveActiveSession } = await import('../../engines/workout-logger.engine');
    saveActiveSession(
      {
        ...seedSession(localIsoDate()),
        exercises: [
          { exerciseName: 'Присед', sets: [{ setNumber: 1, weight: 100, reps: 5, done: true }], totalVolume: 500 },
        ],
      } as unknown as WorkoutSession,
      4,
    );
    const calls: string[] = [];
    const { container } = render(<DashboardScreen onNavigate={(s) => calls.push(s)} />);
    const training = container.querySelector('[data-home-section="training"]') as HTMLElement;
    expect(training.textContent).toContain('Идёт');
    expect(training.textContent).toContain('1/4');
    fireEvent.click(within(training).getByText('Продолжить'));
    expect(calls).toEqual(['training:runtime']);
  });

  it('вода +250 мл: плитка пишет в he_water_log, показание обновляется', async () => {
    const { container } = render(<DashboardScreen onNavigate={() => {}} />);
    fireEvent.click(container.querySelector('[data-home-quick="water"]') as HTMLElement);
    await waitFor(() => {
      const raw = localStorage.getItem('he_water_log');
      expect(raw).not.toBeNull();
      expect(JSON.parse(raw as string)[0].amountMl).toBe(250);
    });
    await waitFor(() => {
      const nutrition = container.querySelector('[data-home-section="nutrition"]') as HTMLElement;
      expect(nutrition.textContent).toContain('250');
    });
  });

  it('живые обновления: событие дневника и focus перечитывают показания; слушатели снимаются', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const today = localIsoDate();
    const { container, unmount } = render(<DashboardScreen onNavigate={() => {}} />);
    expect(container.querySelector('[data-home-section="checkin"]')?.textContent).toContain('Чек-ин не заполнен');

    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        {
          date: today,
          sleepHours: 7.5,
          sleepQuality: 0,
          restingHR: 0,
          hrvMs: 0,
          weightKg: 0,
          waterLiters: 0,
          steps: 0,
          subjectiveEnergy: 0,
          subjectiveSoreness: 0,
          subjectiveStress: 0,
          notes: '',
        },
      ]),
    );
    act(() => {
      window.dispatchEvent(new Event('he-diary-updated'));
    });
    expect(container.querySelector('[data-home-section="checkin"]')?.textContent).toContain('7.5 ч');
    expect(container.querySelector('[data-home-section="checkin"]')?.textContent).toContain('Сохранён');

    // focus тоже обновляет (например, после возврата из другого приложения).
    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 400 }]));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.querySelector('[data-home-section="nutrition"]')?.textContent).toContain('400');

    // Снятие слушателей при unmount: тот же handler снят с he-diary-updated и focus.
    unmount();
    const addedDiary = addSpy.mock.calls.find((c) => c[0] === 'he-diary-updated')?.[1];
    expect(addedDiary).toBeTypeOf('function');
    expect(removeSpy.mock.calls.some((c) => c[0] === 'he-diary-updated' && c[1] === addedDiary)).toBe(true);
    const addedFocus = addSpy.mock.calls.find((c) => c[0] === 'focus')?.[1];
    expect(removeSpy.mock.calls.some((c) => c[0] === 'focus' && c[1] === addedFocus)).toBe(true);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('5 показаний с приверженностью: только по фактическим отметкам; EN-алерт взаимодействий', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_symptom_assignments',
      JSON.stringify([{ id: 'as1', symptomId: 'ache1', status: 'active', drug: 'X' }]),
    );
    setLocale('en');
    // Активное назначение без отметок: процент не выдумывается (4 показания).
    const { container, rerender } = render(<DashboardScreen onNavigate={() => {}} />);
    expect(container.querySelectorAll('[data-lx-ruler] .lx-ruler__item').length).toBe(4);

    localStorage.setItem(
      'he_symptom_intake_log',
      JSON.stringify([{ id: 'l1', assignmentId: 'as1', date: today, taken: true }]),
    );
    localStorage.setItem(
      'he_drug_warnings',
      JSON.stringify({ date: today, count: 2, highCount: 1, warnings: ['X + Y'] }),
    );
    rerender(<DashboardScreen onNavigate={() => {}} />);
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });
    const ruler = container.querySelector('[data-lx-ruler]') as HTMLElement;
    expect(ruler.querySelectorAll('.lx-ruler__item').length).toBe(5);
    expect(ruler.textContent).toContain('Adherence');
    expect(ruler.textContent).toContain('100%');
    const alert = container.querySelector('[data-home-alert="drugs"]') as HTMLElement;
    expect(alert.textContent).toContain('Drug interactions');
    expect(alert.textContent).toContain('1 critical');
  });

  it('частичный чек-ин (только вода): «Check-in saved» без пустой карточки', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([{ date: today, sleepHours: 0, weightKg: 0, waterLiters: 1.5, steps: 0 }]),
    );
    const { container } = render(<DashboardScreen onNavigate={() => {}} />);
    const checkin = container.querySelector('[data-home-section="checkin"]') as HTMLElement;
    expect(checkin.textContent).toContain('Чек-ин сохранён');
    expect(checkin.textContent).toContain('Вода, пульс и заметки дня — в профиле');
    expect(checkin.querySelector('.lx-home-sec__readings')).toBeNull();
  });
});

describe('DashboardScreen v2 — EN-локаль', () => {
  it('строки экрана переключаются на английский', () => {
    setLocale('en');
    const { container } = render(<DashboardScreen onNavigate={() => {}} />);
    expect(screen.getByText('Daily check-in')).not.toBeNull();
    expect(screen.getByText('Nutrition')).not.toBeNull();
    expect(screen.getByText('Health')).not.toBeNull();
    expect(screen.getByText('Quick actions')).not.toBeNull();
    expect(screen.getByText('No check-in yet')).not.toBeNull();
    expect(screen.getByText('Add food')).not.toBeNull();
    expect(container.querySelector('h1')?.textContent).toContain('Exact data');
  });
});
