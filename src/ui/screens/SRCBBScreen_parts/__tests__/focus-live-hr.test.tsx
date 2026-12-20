/**
 * focus-live-hr.test.tsx — живой пульс в «Зал-фокусе»:
 *  - чип в верхней панели только при live/stale;
 *  - честный статус в шите «Ещё».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const hrControl = vi.hoisted(() => ({
  state: {
    status: 'live',
    bpm: 132,
    sampleAt: 0,
    source: 'Health Connect',
    ageSec: 0,
    updatedAt: 0,
  } as Record<string, unknown>,
  requestAccess: vi.fn(),
}));

vi.mock('../session-player/useLiveHeartRate', () => ({
  useLiveHeartRate: () => ({ state: hrControl.state, requestAccess: hrControl.requestAccess }),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const dayPlan = (): PlayerDay => ({
  label: 'День 1 · верх',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'Грудь',
      restSec: 90,
      targetSets: [{ weight: 80, reps: 8, rir: 2 }],
    },
  ],
});

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('he_focus_mode_v1', '1');
  vi.restoreAllMocks();
  vi.clearAllMocks();
  hrControl.state = {
    status: 'live',
    bpm: 132,
    sampleAt: Date.now(),
    source: 'Health Connect',
    ageSec: 0,
    updatedAt: Date.now(),
  };
  hrControl.requestAccess.mockReset();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('FocusSessionView — живой пульс', () => {
  it('показывает live-чип ♥ 132 в верхней панели и статус «Пульс 132» в шите «Ещё»', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    const chip = document.querySelector('[data-session="focus-hr"]') as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute('data-hr-status')).toBe('live');
    expect(chip?.getAttribute('aria-label')).toBe('Пульс 132');
    expect(chip?.textContent).toContain('♥ 132');

    fireEvent.click(document.querySelector('[data-act="focus-more"]') as HTMLElement);
    const status = document.querySelector('[data-session="focus-hr-status"]');
    expect(status).not.toBeNull();
    expect(status?.textContent).toContain('Пульс 132');
    expect(document.querySelector('[data-act="focus-hr-enable"]')).toBeNull();
    unmount();
  });

  it('permission_denied: чипа нет, в «Ещё» кнопка «Включить пульс» запускает явный запрос', () => {
    hrControl.state = {
      status: 'permission_denied',
      bpm: null,
      sampleAt: null,
      source: null,
      ageSec: null,
      updatedAt: null,
    };
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    expect(document.querySelector('[data-session="focus-hr"]')).toBeNull();
    fireEvent.click(document.querySelector('[data-act="focus-more"]') as HTMLElement);
    const status = document.querySelector('[data-session="focus-hr-status"]');
    expect(status).not.toBeNull();
    expect(status?.textContent).toContain('Пульс — нет доступа');
    const enable = document.querySelector('[data-act="focus-hr-enable"]') as HTMLElement | null;
    expect(enable).not.toBeNull();
    fireEvent.click(enable!);
    expect(hrControl.requestAccess).toHaveBeenCalledTimes(1);
    unmount();
  });
});
