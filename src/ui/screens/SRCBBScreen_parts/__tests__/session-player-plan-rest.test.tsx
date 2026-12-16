/**
 * session-player-plan-rest.test.tsx — отдых из плана по умолчанию (`plan`) и явные пресеты.
 *
 * Режим по умолчанию — `plan`: таймер берёт `restSeconds` подхода / `restSec`
 * упражнения, а без планового отдыха падает в фолбэк 180/90. Явно выбранные
 * «Силовой / Изоляция / Пампинг» перекрывают план (ручной выбор пользователя),
 * `custom` перекрывает всё. Старый дефолт `{preset:'compound'}` без
 * `presetPicked: true` мигрирует в `plan`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { resolveRestSeconds } from '../session-player/plan-guards';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import * as nativeBridge from '../../../../core/native-bridge';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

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

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const presetBtn = (root: ParentNode, preset: string) =>
  root.querySelector(`[data-session="timer-preset"][data-preset="${preset}"]`) as HTMLButtonElement | null;

const presets = (root: ParentNode) =>
  Array.from(root.querySelectorAll('[data-session="timer-preset"]')) as HTMLButtonElement[];

const timerText = (container: HTMLElement): string | null =>
  container.querySelector('[data-session="rest-floating"]')?.textContent ?? null;

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

const plannedDay = (): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'chest',
      restSec: 60,
      targetSets: [{ weight: 80, reps: 8, rir: 2 }],
    },
  ],
});

describe('resolveRestSeconds: plan по умолчанию и явные пресеты', () => {
  it('plan: отдых подхода важнее отдыха упражнения (включая явный 0)', () => {
    expect(
      resolveRestSeconds({
        preset: 'plan',
        customRestSec: 75,
        setRestSeconds: 60,
        exerciseRestSec: 120,
        isCompound: true,
      }),
    ).toBe(60);
    expect(
      resolveRestSeconds({
        preset: 'plan',
        customRestSec: 75,
        setRestSeconds: 0,
        exerciseRestSec: 120,
        isCompound: true,
      }),
    ).toBe(0);
  });

  it('plan: отдых упражнения важнее фолбэка', () => {
    expect(
      resolveRestSeconds({
        preset: 'plan',
        customRestSec: 75,
        setRestSeconds: undefined,
        exerciseRestSec: 45,
        isCompound: true,
      }),
    ).toBe(45);
  });

  it('plan без планового отдыха: фолбэк как у compound 180/90', () => {
    expect(resolveRestSeconds({ preset: 'plan', customRestSec: 75, isCompound: true })).toBe(180);
    expect(resolveRestSeconds({ preset: 'plan', customRestSec: 75, isCompound: false })).toBe(90);
  });

  it('явно выбранные пресеты перекрывают план', () => {
    const plan = { customRestSec: 75, setRestSeconds: 60, exerciseRestSec: 120 };
    expect(resolveRestSeconds({ ...plan, preset: 'compound', isCompound: true })).toBe(180);
    expect(resolveRestSeconds({ ...plan, preset: 'compound', isCompound: false })).toBe(90);
    expect(resolveRestSeconds({ ...plan, preset: 'isolation', isCompound: true })).toBe(120);
    expect(resolveRestSeconds({ ...plan, preset: 'isolation', isCompound: false })).toBe(60);
    expect(resolveRestSeconds({ ...plan, preset: 'pump', isCompound: true })).toBe(45);
  });

  it('явный ручной таймер (custom) перекрывает план', () => {
    expect(
      resolveRestSeconds({
        preset: 'custom',
        customRestSec: 75,
        setRestSeconds: 60,
        exerciseRestSec: 120,
        isCompound: true,
      }),
    ).toBe(75);
  });
});

describe('SessionPlayer — таймер отдыха: plan и миграция настроек', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
    vi.mocked(nativeBridge.restAlarmStatus).mockResolvedValue({ permission: 'unsupported', exact: 'unknown' });
    vi.mocked(nativeBridge.openRestAlarmSettings).mockResolvedValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('новый пользователь: по умолчанию выбран «📋 План», таймер берёт restSec 60 вместо 180', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const planBtn = presetBtn(container, 'plan');
    expect(planBtn?.textContent).toContain('📋 План');
    expect(planBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(planBtn?.getAttribute('aria-label')).toBe('Таймер отдыха: по плану');
    expect(presets(container)[0].getAttribute('data-preset')).toBe('plan');

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('01:00');
    unmount();
  });

  it('явное нажатие «Силовой» перекрывает план: 180с и сохраняется presetPicked: true', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    fireEvent.click(btn(container, 'Силовой')!);
    expect(presetBtn(container, 'compound')?.getAttribute('aria-pressed')).toBe('true');
    expect(presetBtn(container, 'plan')?.getAttribute('aria-pressed')).toBe('false');
    const saved = JSON.parse(localStorage.getItem('he_timer_settings') || '{}');
    expect(saved.preset).toBe('compound');
    expect(saved.presetPicked).toBe(true);

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('03:00');
    expect(container.querySelector('[data-session="rest-preset-note"]')?.textContent).toContain('перекрывает план');
    unmount();
  });

  it('миграция старого {preset:"compound"} без presetPicked → plan (60с из плана)', () => {
    vi.useFakeTimers();
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'compound', customRest: 90, autoStart: true }));
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    expect(presetBtn(container, 'plan')?.getAttribute('aria-pressed')).toBe('true');
    expect(presetBtn(container, 'compound')?.getAttribute('aria-pressed')).toBe('false');
    const saved = JSON.parse(localStorage.getItem('he_timer_settings') || '{}');
    expect(saved.preset).toBe('plan');
    expect(saved.presetPicked).toBe(false);

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('01:00');
    unmount();
  });

  it('сохранённый явный выбор compound (presetPicked: true) не мигрирует и перекрывает план', () => {
    vi.useFakeTimers();
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'compound', presetPicked: true }));
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    expect(presetBtn(container, 'compound')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('03:00');
    unmount();
  });

  it('custom перекрывает план своим значением и сохраняет выбор', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    expect(presetBtn(container, 'custom')?.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(presetBtn(container, 'custom')!);
    expect(presetBtn(container, 'custom')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(container.querySelector('input[aria-label="свой таймер"]') as HTMLInputElement, {
      target: { value: '75' },
    });
    const saved = JSON.parse(localStorage.getItem('he_timer_settings') || '{}');
    expect(saved.preset).toBe('custom');
    expect(saved.presetPicked).toBe(true);
    expect(saved.customRest).toBe(75);

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('01:15');
    unmount();
  });
});
