/**
 * training-library-zone-2026-12.test.tsx — приёмка волны «Библиотека 2.0»
 * (зона «Библиотека» тренировок: навигация, багфиксы, фичи, честность данных).
 *
 * Покрывает:
 *  - «Мои тренировки» принадлежат зоне library (клик не уводит в дневник);
 *  - hero зоны показывает русское название раздела, а не сырой ключ вкладки;
 *  - MyTrainingTab синхронизирует список упражнений с myTrainingExercises и валидирует ввод;
 *  - CycleCatalog: сброс фильтров (female/named/favOnly), кламп при смене раздела,
 *    честное избранное при отказе localStorage;
 *  - ProgramsTab: поиск, сохранение многонедельной структуры (weeksPlan);
 *  - MethodsTab: прогрессия по ISO-неделям, честное RIR-распределение (без выдуманного RIR 3);
 *  - ExerciseLabCatalog: поиск виден без раскрытия фильтров, сброс фильтров;
 *  - CSS-контракт library-zone.css (токены/44px/светлая тема).
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { ZONES, zoneForTab } from '../nav';
import { LibraryZone } from '../LibraryZone';
import { CycleCatalog } from '../CycleCatalog';
import { ProgramsTab } from '../ProgramsTab';
import { MyTrainingTab, computeProgressSummary, exercisesOfPlanWeek } from '../MyTrainingTab';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { MethodsTab, computeProgressionTrends, computeIntensityDistribution } from '../MethodsTab';
import ExerciseLabCatalog from '../ExerciseLabCatalog';

const zoneProps = (over: Record<string, unknown> = {}) => {
  const noop = () => undefined;
  return {
    tab: 'library' as const,
    linked: {} as never,
    trainingOutput: null,
    diaryStats: [],
    historyWorkouts: [],
    goal: 'strength',
    level: 'II-KMS',
    daysPerWeek: 3,
    recovery: 70,
    fatigue: 20,
    appliedMethods: {},
    setAppliedMethods: (() => undefined) as never,
    applyMethodComposition: noop,
    goPlannerManual: noop,
    selectedProgram: null,
    setSelectedProgram: noop,
    customExercises: [],
    setCustomExercises: (() => undefined) as never,
    mesoLength: 8,
    ...over,
  };
};

function mkLog(date: string, exerciseName: string, sets: Array<Record<string, unknown>>) {
  return {
    id: `log-${date}-${exerciseName}`,
    date,
    duration: 60,
    overallRPE: 8,
    recoveryBefore: 70,
    split: 'full',
    exercises: [
      {
        id: `ex-${date}`,
        date,
        exerciseId: 'bench',
        exerciseName,
        sets,
        totalVolume: 0,
        estimated1RM: 0,
        isCompound: true,
      },
    ],
  } as never;
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  cleanup();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Библиотека 2.0 — навигация и hero', () => {
  it('«Мои тренировки» — раздел зоны library, а не дневника', () => {
    expect(zoneForTab('mytraining')).toBe('library');
    expect(ZONES.library.tabs).toContain('mytraining');
    expect(ZONES.diary.tabs).not.toContain('mytraining');
    const inCat = ZONES.library.categories?.some((c) => c.tabs.includes('mytraining'));
    expect(inCat).toBe(true);
  });

  it('LibraryZone(tab=mytraining) рендерит MyTrainingTab и русский заголовок hero', () => {
    const { container } = render(
      <LibraryZone
        {...zoneProps({
          tab: 'mytraining',
          customExercises: [{ name: 'Жим лёжа', sets: 4, reps: 8, rir: 2 }],
        })}
      />,
    );
    expect(screen.getByText(/Моя тренировка/)).toBeTruthy();
    expect(screen.getByText('Жим лёжа')).toBeTruthy();
    const chip = container.querySelector('.lib-hero-chip');
    expect(chip?.textContent).toContain('Мои тренировки');
    expect(chip?.textContent).not.toContain('mytraining');
    expect(container.querySelector('.train-library')?.getAttribute('data-lib-tab')).toBe('mytraining');
  });

  it('hero DOM сохраняет APK-хуки и дедуплицированный счётчик программ', () => {
    const { container } = render(<LibraryZone {...zoneProps({ tab: 'library' })} />);
    expect(container.querySelector('.lib-hero > div:first-child > span:first-child')).not.toBeNull();
    expect(container.querySelector('.lib-hero > div:first-child > div > div:first-child')).not.toBeNull();
    expect(container.querySelector('.lib-hero > div:first-child > div > div:last-child')).not.toBeNull();
    expect(container.querySelector('.lib-hero > span.lib-hero-chip')).not.toBeNull();
    expect(container.querySelector('.lib-hero-title')?.getAttribute('role')).toBe('heading');
    const statTexts = [...container.querySelectorAll('.lib-hero-stat')].map((e) => e.textContent || '');
    expect(statTexts.some((t) => /117\s*программ/.test(t))).toBe(true);
  });

  it('hero показывает русское название раздела вместо сырого ключа', () => {
    const { container } = render(<LibraryZone {...zoneProps({ tab: 'library' })} />);
    const chip = container.querySelector('.lib-hero-chip');
    expect(chip?.textContent).toContain('Каталог циклов');
    expect(chip?.textContent).not.toMatch(/\blibrary\b/);
    expect(container.querySelector('.lib-hero-stats')).not.toBeNull();
  });
});

describe('MyTrainingTab — синхронизация и валидация', () => {
  it('подхватывает myTrainingExercises при пустом пропе и сохраняет изменения', async () => {
    localStorage.setItem('myTrainingExercises', JSON.stringify([{ name: 'Присед', sets: 3, reps: 5, rir: 2 }]));
    const Wrap: React.FC = () => {
      const [exs, setExs] = React.useState<{ name: string; sets: number; reps: number; rir: number }[]>([]);
      return <MyTrainingTab customExercises={exs} setCustomExercises={setExs} />;
    };
    render(<Wrap />);
    expect(await screen.findByText('Присед')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Название упражнения'), { target: { value: 'Тяга' } });
    fireEvent.change(screen.getByLabelText('Подходы'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Повторы'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('RIR'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('myTrainingExercises') || '[]');
      expect(saved.map((e: { name: string }) => e.name)).toEqual(['Присед', 'Тяга']);
    });
  });

  it('не добавляет упражнение с пустым именем или нулевыми подходами — честный toast', () => {
    const Wrap: React.FC = () => {
      const [exs, setExs] = React.useState<{ name: string; sets: number; reps: number; rir: number }[]>([]);
      return <MyTrainingTab customExercises={exs} setCustomExercises={setExs} />;
    };
    const { container } = render(<Wrap />);
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    expect(container.querySelectorAll('.lib-myex').length).toBe(0);
    expect(screen.getByRole('status').textContent).toMatch(/Укажите|назван/i);

    fireEvent.change(screen.getByLabelText('Название упражнения'), { target: { value: 'Тяга' } });
    fireEvent.change(screen.getByLabelText('Подходы'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    expect(container.querySelectorAll('.lib-myex').length).toBe(0);
    expect(screen.getByRole('status').textContent).toMatch(/подход|1|некоррект/i);
  });
});

describe('CycleCatalog — сброс/кламп фильтров и честное избранное', () => {
  const PROPS = { goal: 'strength', level: 'II-KMS', daysPerWeek: 3 };

  it('«Показать всё» из пустого состояния сбрасывает ВСЕ фильтры (включая female/named)', () => {
    const { container } = render(<CycleCatalog {...PROPS} />);
    fireEvent.click(screen.getByRole('button', { name: /Показать фильтры/ }));
    const filters = container.querySelector('.lib-filters') as HTMLElement;
    fireEvent.click(within(filters).getByText('🏛 Именные'));
    // Комбинация именных + избранное заведомо пуста
    fireEvent.click(within(filters).getByText(/Избранное \(0\)/));
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    fireEvent.click(screen.getByText(/Показать всё \(/));
    expect(screen.queryByText('Ничего не найдено')).toBeNull();
    const namedChip = within(container.querySelector('.lib-filters') as HTMLElement).getByText('🏛 Именные');
    expect(namedChip.closest('button')?.getAttribute('data-active')).toBe('false');
    expect(container.querySelector('.lib-empty')).toBeNull();
    expect(container.querySelector('.lib-rec')).not.toBeNull();
  });

  it('при переходе в «Арм» stale-период не остаётся активным фильтром', () => {
    const { container } = render(<CycleCatalog {...PROPS} />);
    fireEvent.click(screen.getByRole('button', { name: /Показать фильтры/ }));
    const filters = container.querySelector('.lib-filters') as HTMLElement;
    fireEvent.click(within(filters).getByText('Выносливость'));
    fireEvent.click(screen.getByText('Арм'));
    const toggle = container.querySelector('.lib-filter-toggle') as HTMLElement;
    expect(toggle.textContent).not.toMatch(/акт\./);
    expect(screen.queryByText('Ничего не найдено')).toBeNull();
  });

  it('отказ localStorage при добавлении в избранное: звезда не загорается, есть сообщение', () => {
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_cycle_fav') throw new Error('QuotaExceededError');
    });
    render(<CycleCatalog {...PROPS} />);
    const star = screen.getByLabelText('В избранное Силовой цикл 1 (троеборье)');
    fireEvent.click(star);
    expect(screen.getByLabelText('В избранное Силовой цикл 1 (троеборье)').getAttribute('data-fav')).toBe('false');
    expect(screen.getByRole('status').textContent).toMatch(/избранн/i);
    spy.mockRestore();
  });
});

describe('ProgramsTab — поиск и многонедельное сохранение', () => {
  it('поиск фильтрует программы, сохранение в «Мои программы» пишет weeksPlan', () => {
    const Wrap: React.FC = () => {
      const [sel, setSel] = React.useState<string | null>(null);
      return <ProgramsTab selectedProgram={sel} setSelectedProgram={setSel} />;
    };
    const { container } = render(<Wrap />);
    const search = container.querySelector('.lib-search') as HTMLInputElement;
    expect(search).not.toBeNull();
    fireEvent.change(search, { target: { value: 'Starting Strength' } });
    const cards = container.querySelectorAll('.lib-card');
    expect(cards.length).toBeGreaterThan(0);
    expect(container.textContent).toContain('Starting Strength');
    expect(container.textContent).not.toContain('5/3/1 Boring But Big');

    fireEvent.click(cards[0]);
    fireEvent.click(screen.getByText('📋 В мои программы'));
    const saved = JSON.parse(localStorage.getItem('myTrainingPlans') || '[]');
    expect(saved.length).toBe(1);
    expect(Array.isArray(saved[0].weeksPlan)).toBe(true);
    expect(saved[0].weeksPlan.length).toBeGreaterThan(1);
    expect(saved[0].weekCount).toBe(saved[0].weeksPlan.length);
    // exercises — неделя 1, а не все недели свалены в кучу
    expect(saved[0].exercises.length).toBe(saved[0].weeksPlan[0].exercises.length);
    expect(saved[0].exercises.length).toBeLessThan(
      saved[0].weeksPlan.reduce((s: number, w: { exercises: unknown[] }) => s + w.exercises.length, 0),
    );
  });
});

describe('MethodsTab — прогрессия по неделям и честный RIR', () => {
  it('computeProgressionTrends группирует по ISO-неделям и считает тренд', () => {
    const logs = [
      mkLog('2026-11-30', 'Жим лёжа', [{ weight: 80, reps: 8, rir: 2 }]),
      // вторая тренировка той же недели — не должна создавать «вторую неделю»
      mkLog('2026-12-02', 'Жим лёжа', [{ weight: 80, reps: 8, rir: 2 }]),
      mkLog('2026-12-07', 'Жим лёжа', [{ weight: 90, reps: 8, rir: 2 }]),
    ];
    const trends = computeProgressionTrends(logs);
    const bench = trends.find((t) => t.name === 'Жим лёжа');
    expect(bench).toBeTruthy();
    expect(bench!.trend).toBeGreaterThan(3);
    expect(bench!.status).toBe('progressing');
    // одна неделя — тренда нет
    expect(computeProgressionTrends([logs[0]])).toEqual([]);
  });

  it('computeIntensityDistribution не выдумывает RIR для неизмеренных сетов', () => {
    const unmeasured = [mkLog('2026-12-01', 'Присед', [{ weight: 100, reps: 5, rir: 0, rirMissing: true }])];
    expect(computeIntensityDistribution(unmeasured)).toBeNull();

    const measured = [
      mkLog('2026-12-01', 'Присед', [
        { weight: 100, reps: 5, rir: 1 },
        { weight: 100, reps: 5, rir: 2 },
        { weight: 100, reps: 5, rir: 5 },
        { weight: 100, reps: 5, rpe: 9 },
        { weight: 100, reps: 5, rir: 0, rirMissing: true },
      ]),
    ];
    const dist = computeIntensityDistribution(measured);
    expect(dist).toEqual({ low: 50, mid: 25, high: 25, total: 4 });
  });

  it('UI: статус прогрессии появляется, а при отсутствии RIR показывается честный баннер', () => {
    const history = [
      mkLog('2026-11-30', 'Жим лёжа', [{ weight: 80, reps: 8, rir: 2 }]),
      mkLog('2026-12-07', 'Жим лёжа', [{ weight: 90, reps: 8, rir: 2 }]),
    ];
    const linked = { readiness: {} };
    render(
      <MethodsTab
        linked={linked as never}
        trainingOutput={null}
        diaryStats={[]}
        historyWorkouts={history}
        goal="bulk"
        level="intermediate"
        daysPerWeek={3}
        recovery={70}
        fatigue={20}
        appliedMethods={{}}
        onToggleMethod={() => undefined}
        onApplyComposition={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Использовать мои данные/ }));
    expect(screen.getByText(/Статус прогрессии/)).toBeTruthy();
    expect(screen.getAllByText(/Жим лёжа/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/↑ Прогресс/).length).toBeGreaterThan(0);
    cleanup();

    const noRir = [mkLog('2026-12-01', 'Присед', [{ weight: 100, reps: 5, rir: 0, rirMissing: true }])];
    render(
      <MethodsTab
        linked={linked as never}
        trainingOutput={null}
        diaryStats={[]}
        historyWorkouts={noRir}
        goal="bulk"
        level="intermediate"
        daysPerWeek={3}
        recovery={70}
        fatigue={20}
        appliedMethods={{}}
        onToggleMethod={() => undefined}
        onApplyComposition={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Использовать мои данные/ }));
    expect(screen.getByText(/Нет данных RIR/i)).toBeTruthy();
    expect(screen.queryByText(/RIR 4\+: 100%/)).toBeNull();
  });
});

describe('ExerciseLabCatalog — поиск всегда виден', () => {
  it('поле поиска вне свёрнутых фильтров и реально фильтрует список', () => {
    const { container } = render(<ExerciseLabCatalog />);
    const search = container.querySelector('.lib-search') as HTMLInputElement;
    expect(search).not.toBeNull();
    expect(container.querySelector('.lib-filters .lib-search')).toBeNull();
    const before = container.querySelectorAll('.lib-excard').length;
    expect(before).toBeGreaterThan(0);
    fireEvent.change(search, { target: { value: 'жим лёжа' } });
    const after = container.querySelectorAll('.lib-excard').length;
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
    const reset = screen.queryByRole('button', { name: /Сбросить фильтры/ });
    if (reset) {
      fireEvent.click(reset);
      expect(container.querySelectorAll('.lib-excard').length).toBe(before);
    }
  });
});

describe('MyTrainingTab — ревью-фиксы (прогресс/недели/гидратация)', () => {
  it('computeProgressSummary читает реальный WorkoutLog (sets/estimated1RM)', () => {
    const logs = [
      mkLog('2026-11-30', 'Жим лёжа', [{ weight: 80, reps: 8, rir: 2 }]),
      mkLog('2026-12-07', 'Жим лёжа', [{ weight: 90, reps: 8, rir: 2 }]),
    ];
    const summary = computeProgressSummary(logs);
    expect(summary.total).toBe(2);
    expect(summary.topExercises.length).toBe(1);
    expect(summary.topExercises[0].exercise).toBe('Жим лёжа');
    expect(summary.topExercises[0].best).toBe(Math.round(90 * (1 + 8 / 30)));
    expect(summary.totalTonnageAll).toBe(80 * 8 + 90 * 8);
    expect(summary.weeks.length).toBe(2);
  });

  it('UI «Прогресс» показывает топ-3 по реальным логам дневника', async () => {
    const spy = vi
      .spyOn(StrengthDiary.prototype, 'getWorkoutLogs')
      .mockResolvedValue([mkLog('2026-12-07', 'Жим лёжа', [{ weight: 90, reps: 8, rir: 2 }])] as never);
    render(<MyTrainingTab customExercises={[]} setCustomExercises={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /Прогресс/ }));
    expect(await screen.findByText(/Жим лёжа/)).toBeTruthy();
    expect(screen.queryByText(/Недостаточно данных/)).toBeNull();
    spy.mockRestore();
  });

  it('exercisesOfPlanWeek ищет по номеру недели, а не по индексу ([1,2,7,8])', () => {
    const plan = {
      exercises: [{ name: 'W1', sets: 3, reps: 5, rir: 2 }],
      weeksPlan: [
        { week: 1, exercises: [{ name: 'W1', sets: 3, reps: 5, rir: 2 }] },
        { week: 2, exercises: [{ name: 'W2', sets: 3, reps: 5, rir: 2 }] },
        { week: 7, exercises: [{ name: 'W7', sets: 3, reps: 5, rir: 2 }] },
        { week: 8, exercises: [{ name: 'W8', sets: 3, reps: 5, rir: 2 }] },
      ],
    };
    expect(exercisesOfPlanWeek(plan, 7)[0].name).toBe('W7');
    expect(exercisesOfPlanWeek(plan, 8)[0].name).toBe('W8');
    expect(exercisesOfPlanWeek(plan)[0].name).toBe('W1');
  });

  it('UI планов: клик «нед 7» показывает и загружает неделю 7, а не 8', () => {
    const plan = {
      id: 'p_gaps',
      name: 'ПЛ с разрывами',
      date: '2026-12-01T00:00:00.000Z',
      exercises: [{ name: 'W1-упр', sets: 3, reps: 5, rir: 2 }],
      weekCount: 4,
      weeksPlan: [
        { week: 1, exercises: [{ name: 'W1-упр', sets: 3, reps: 5, rir: 2 }] },
        { week: 2, exercises: [{ name: 'W2-упр', sets: 3, reps: 5, rir: 2 }] },
        { week: 7, exercises: [{ name: 'W7-упр', sets: 3, reps: 5, rir: 2 }] },
        { week: 8, exercises: [{ name: 'W8-упр', sets: 3, reps: 5, rir: 2 }] },
      ],
    };
    localStorage.setItem('myTrainingPlans', JSON.stringify([plan]));
    const setter = vi.fn();
    render(<MyTrainingTab customExercises={[]} setCustomExercises={setter as never} />);
    fireEvent.click(screen.getByRole('button', { name: /Планы/ }));
    fireEvent.click(screen.getByText('нед 7'));
    expect(screen.getByText(/W7-упр 3×5/)).toBeTruthy();
    expect(screen.queryByText(/W8-упр/)).toBeNull();
    fireEvent.click(screen.getByText('Загрузить'));
    expect(setter).toHaveBeenCalledWith([{ name: 'W7-упр', sets: 3, reps: 5, rir: 2 }]);
  });

  it('гидратация предпочитает свежий myTrainingExercises устаревшему пропу', async () => {
    localStorage.setItem(
      'myTrainingExercises',
      JSON.stringify([
        { name: 'A', sets: 3, reps: 5, rir: 2 },
        { name: 'B', sets: 4, reps: 8, rir: 1 },
      ]),
    );
    const Wrap: React.FC = () => {
      const [exs, setExs] = React.useState<{ name: string; sets: number; reps: number; rir: number }[]>([
        { name: 'A', sets: 3, reps: 5, rir: 2 },
      ]);
      return <MyTrainingTab customExercises={exs} setCustomExercises={setExs} />;
    };
    render(<Wrap />);
    expect(await screen.findByText('B')).toBeTruthy();
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('myTrainingExercises') || '[]');
      expect(saved.map((e: { name: string }) => e.name)).toEqual(['A', 'B']);
    });
  });

  it('битый myTrainingExercises (не массив) не роняет вкладку', () => {
    localStorage.setItem('myTrainingExercises', '{"a":1}');
    render(<MyTrainingTab customExercises={[]} setCustomExercises={() => undefined} />);
    expect(screen.getByText(/Моя тренировка/)).toBeTruthy();
  });
});

describe('CycleCatalog — честный мост при отказе хранилища', () => {
  it('ошибка записи he_planner_apply показывает ошибку, а не успех', () => {
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_planner_apply') throw new Error('QuotaExceededError');
    });
    render(<CycleCatalog goal="strength" level="II-KMS" daysPerWeek={3} />);
    fireEvent.click(screen.getByText('Арм'));
    fireEvent.click(screen.getByText('Синглы KTA (Кинни/Хорн, 6д/нед)'));
    fireEvent.click(screen.getByText('💪 Собрать в арм-конструкторе →'));
    const status = screen.getByRole('status').textContent || '';
    expect(status).toMatch(/Не удалось/);
    expect(status).not.toContain('✅');
    spy.mockRestore();
  });
});

describe('library-zone.css — контракт дизайна', () => {
  it('содержит токены темы, классы зоны, 44px и светлую тему', () => {
    const cssPath = path.join(__dirname, '..', 'library-zone.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    for (const token of [
      '.train-library',
      '.lib-hero',
      '.lib-search',
      '.lib-chip',
      '.lib-card',
      '.lib-empty',
      '.lib-banner',
      '.lib-bottom-space',
      // Волна 19 / W3c: токены зоны — алиасы v2 (--ink/--surface-*/--rule), темы
      // переключаются глобальными токенами; light-переопределения — только pink/violet/amber.
      '--lz-text: var(--ink',
      '--lz-surface: var(--surface-1',
      '--lz-border: var(--rule',
      "[data-theme='light'] :is(.train-library",
      "html.app-native[data-apk-theme='light'] :is(.train-library",
      '--mh-text',
      '--lz-accent-grad',
      'html:not(.app-native)',
      'min-height: 44px',
      'focus-visible',
    ]) {
      expect(css, token).toContain(token);
    }
  });
});
