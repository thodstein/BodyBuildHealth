/**
 * session-player-memo.test.tsx — регресс-гард мемоизации SessionPlayer.
 *
 * Плеер — самое большое дерево экрана тренировки (~2.4k строк JSX в фазе main).
 * Родитель (ExecutionZone/TrainingScreen) перерисовывается на каждое событие
 * дневника и живой сессии; без `React.memo` каждый такой рендер заново собирал
 * дерево плеера — это и ощущалось как «переключение дня/подход тормозит».
 *
 * Как считаем рендеры: `React.Profiler.onRender` для этого не годится (коммит
 * поддерева случается и при bailout'е memo-компонента), а `useMemo` подменять
 * нельзя. Поэтому оборачиваем реальный хук профиля, который плеер зовёт ПЕРВОЙ
 * строкой своего тела: каждый вызов = один настоящий рендер SessionPlayer.
 * Пропсы при этом стабильны (`useMemo`/`useCallback` в обёртке), меняется только
 * её собственный state — ровно как у ExecutionZone.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

// Уведомления об отдыхе в jsdom не нужны: статус «web» держит баннер скрытым,
// чтобы асинхронные эффекты не добавляли рендеров вне проверяемого окна.
vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    scheduleLocalNotificationAt: vi.fn(async () => true),
    cancelLocalNotification: vi.fn(async () => true),
    restAlarmStatus: vi.fn(async () => ({ permission: 'unsupported', exact: 'unknown' })),
    openRestAlarmSettings: vi.fn(async () => true),
  };
});

// Счётчик рендеров плеера. `vi.hoisted` — фабрика vi.mock поднимается выше
// объявлений модуля, поэтому бокс с счётчиком создаём тем же хойстом.
const { playerRenders } = vi.hoisted(() => ({ playerRenders: { n: 0 } }));

vi.mock('../../TrainingScreen_parts/training-profile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../TrainingScreen_parts/training-profile')>();
  return {
    ...actual,
    useTrainingProfile: () => {
      playerRenders.n += 1;
      return actual.useTrainingProfile();
    },
  };
});

/** Стабильная ссылка на план: identity дней не меняется между рендерами обёртки. */
const DAYS: PlayerDay[] = [
  {
    label: 'День 1 · жим',
    exercises: [
      {
        name: 'Жим штанги лёжа',
        muscleGroup: 'chest',
        restSec: 90,
        targetSets: [{ weight: 80, reps: 8, rir: 2 }],
      },
    ],
  },
];

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

/** Прокрутить микрозадачи эффектов плеера, чтобы «тихий» фон установился до замера. */
const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

/**
 * Обёртка-«родитель»: меняет только свой счётчик, а пропсы плеера держит
 * стабильными (`useMemo`/`useCallback`) — ровно как ExecutionZone.
 */
const Harness: React.FC = () => {
  const [tick, setTick] = useState(0);
  const days = useMemo(() => DAYS, []);
  const onSaved = useCallback(() => {}, []);
  return (
    <div>
      <button type="button" data-testid="bump" onClick={() => setTick((t) => t + 1)}>
        тик {tick}
      </button>
      <SessionPlayer days={days} weekNumber={1} focus="PL" onSaved={onSaved} />
    </div>
  );
};

const mountHarness = () => render(<Harness />);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  playerRenders.n = 0;
  vi.useFakeTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('SessionPlayer — мемоизация', () => {
  it('контракт: экспортируемый компонент — React.memo', () => {
    expect((SessionPlayer as unknown as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
  });

  it('рендер родителя со стабильными пропсами не перерисовывает плеер', async () => {
    const { container } = mountHarness();
    await settle();

    const root = container.querySelector('.session-player') as HTMLElement;
    expect(root).not.toBeNull();
    // Плеер действительно рендерился — счётчик живой (иначе проверка ниже пустая).
    expect(playerRenders.n).toBeGreaterThan(0);
    const baseline = playerRenders.n;

    const bump = container.querySelector('[data-testid="bump"]') as HTMLButtonElement;
    for (let i = 0; i < 5; i += 1) fireEvent.click(bump);
    await settle();

    // Пять смен state родителя — ни одного рендера плеера (memo сработал).
    expect(playerRenders.n - baseline).toBe(0);
    // И DOM плеера не пересоздан: узел тот же.
    expect(container.querySelector('.session-player')).toBe(root);
    expect(container.querySelector('[data-testid="bump"]')?.textContent).toContain('тик 5');
  });

  it('фокус и черновик поля ввода переживают рендер родителя', async () => {
    const { container } = mountHarness();
    fireEvent.click(btn(container, 'Начать тренировку')!);
    fireEvent.click(btn(container, 'К основной части')!);
    await settle();

    const weight = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(weight).not.toBeNull();
    act(() => weight.focus());
    fireEvent.change(weight, { target: { value: '85.5' } });
    expect(document.activeElement).toBe(weight);

    const playerRoot = container.querySelector('.session-player') as HTMLElement;
    const baseline = playerRenders.n;

    const bump = container.querySelector('[data-testid="bump"]') as HTMLButtonElement;
    for (let i = 0; i < 5; i += 1) fireEvent.click(bump);
    await settle();

    // Ни одного рендера плеера: недописанный вес и фокус на месте.
    expect(playerRenders.n - baseline).toBe(0);
    expect(container.querySelector('.session-player')).toBe(playerRoot);
    expect(container.querySelector('input[aria-label="вес"]')).toBe(weight);
    expect(weight.value).toBe('85.5');
    expect(document.activeElement).toBe(weight);
  });
});
