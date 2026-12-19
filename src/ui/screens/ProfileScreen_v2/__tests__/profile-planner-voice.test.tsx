/**
 * profile-planner-voice.test.tsx — голосовой быстрый ввод задачи в планёре:
 * распознанный текст дописывается в поле (NLP сам разбирает «завтра 18:30»),
 * кнопка честно показывает старт/прослушивание/стоп/ошибку, микрофон
 * останавливается при добавлении и размонтировании, без движка — disabled-подсказка.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const speech = vi.hoisted(() => ({
  supportSync: vi.fn(() => ({ dictation: 'native' as 'native' | 'web' | 'none', speak: 'none' })),
  support: vi.fn(async () => ({ dictation: 'native' as 'native' | 'web' | 'none', speak: 'none' })),
  startDictation: vi.fn(),
}));

vi.mock('../../../../engines/note-speech', () => ({
  speechSupportSync: speech.supportSync,
  speechSupport: speech.support,
  startDictation: speech.startDictation,
}));

import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { emptyCoachPlanner, readCoachPlanner, writeCoachPlanner } from '../../../../engines/coach/coach-planner.engine';

const today = localIsoDate();
const tomorrow = shiftIsoDate(today, 1);

type DictOpts = {
  lang?: string;
  onText: (text: string, final: boolean) => void;
  onError: (message: string) => void;
  onEnd: () => void;
};

function mockSession() {
  const stop = vi.fn(() => opts?.onEnd());
  let opts: DictOpts | undefined;
  speech.startDictation.mockImplementation(async (o: DictOpts) => {
    opts = o;
    return { source: 'native', stop };
  });
  return { stop, getOpts: () => opts };
}

beforeEach(() => {
  localStorage.clear();
  speech.supportSync.mockReturnValue({ dictation: 'native', speak: 'none' });
  speech.support.mockResolvedValue({ dictation: 'native', speak: 'none' });
  speech.startDictation.mockReset();
  writeCoachPlanner(localStorage, emptyCoachPlanner());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('ProfilePlannerTab — голосовой быстрый ввод задачи', () => {
  it('распознанный текст дописывается в title, NLP разбирает «завтра 18:30», задача сохраняется', async () => {
    const { stop, getOpts } = mockSession();
    const { container } = render(<ProfilePlannerTab />);
    const btn = container.querySelector('[data-planner="quick-voice"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toContain('Голосовой ввод задачи');
    expect(btn.disabled).toBe(false);

    fireEvent.click(btn);
    await waitFor(() =>
      expect(container.querySelector('[data-planner="quick-voice"]')?.getAttribute('data-voice-state')).toBe(
        'listening',
      ),
    );
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(getOpts()?.lang).toBe('ru-RU');

    getOpts()!.onText('завтра в 18:30 ', false);
    await waitFor(() =>
      expect(container.querySelector('[data-planner="quick-voice-status"]')?.textContent).toContain('Слышу'),
    );
    expect(container.querySelector('[data-planner="quick-voice-status"]')?.textContent).toContain('завтра в 18:30');

    getOpts()!.onText('завтра в 18:30 тренировка спины', true);
    const input = container.querySelector('[data-planner="title"]') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('завтра в 18:30 тренировка спины'));
    expect(container.querySelector('[data-planner="quick-voice-status"]')?.textContent).not.toContain('Слышу');

    // Повторный финальный кусок дописывается, а не заменяет текст.
    getOpts()!.onText('#здоровье', true);
    await waitFor(() => expect(input.value).toBe('завтра в 18:30 тренировка спины #здоровье'));
    expect(input.value.length).toBeLessThanOrEqual(200);

    fireEvent.click(container.querySelector('[data-planner="add"]') as HTMLElement);
    expect(stop).toHaveBeenCalled();
    const saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ title: 'тренировка спины', date: tomorrow, time: '18:30' });
    expect(saved[0].tags ?? []).toContain('здоровье');
  });

  it('повторный клик по микрофону останавливает прослушивание, состояние возвращается в idle', async () => {
    const { stop } = mockSession();
    const { container } = render(<ProfilePlannerTab />);
    const btn = container.querySelector('[data-planner="quick-voice"]') as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(btn.getAttribute('data-voice-state')).toBe('listening'));
    expect(btn.getAttribute('aria-label')).toContain('Остановить');
    fireEvent.click(btn);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute('data-voice-state')).toBe('idle');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('ошибка распознавания показывается честно, состояние error, текст не портится', async () => {
    speech.startDictation.mockImplementation(async (o: DictOpts) => {
      o.onError('Ничего не расслышал. Попробуйте ещё раз, ближе к микрофону.');
      return null;
    });
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="quick-voice"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-planner="quick-voice-status"]')?.textContent).toContain(
        'Ничего не расслышал',
      ),
    );
    expect(container.querySelector('[data-planner="quick-voice"]')?.getAttribute('data-voice-state')).toBe('error');
    expect((container.querySelector('[data-planner="title"]') as HTMLInputElement).value).toBe('');
  });

  it('без движка распознавания кнопка приглушена и показывает честную подсказку', async () => {
    speech.supportSync.mockReturnValue({ dictation: 'none', speak: 'none' });
    speech.support.mockResolvedValue({ dictation: 'none', speak: 'none' });
    const { container } = render(<ProfilePlannerTab />);
    await waitFor(() => expect(container.querySelector('[data-planner="quick-voice-hint"]')).not.toBeNull());
    const btn = container.querySelector('[data-planner="quick-voice"]') as HTMLButtonElement;
    expect(btn.title).toContain('недоступен');
    fireEvent.click(btn);
    await waitFor(() =>
      expect(container.querySelector('[data-planner="quick-voice-status"]')?.textContent).toContain('недоступен'),
    );
    expect(speech.startDictation).not.toHaveBeenCalled();
  });

  it('размонтирование останавливает активную сессию распознавания', async () => {
    const { stop } = mockSession();
    const { container, unmount } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="quick-voice"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-planner="quick-voice"]')?.getAttribute('data-voice-state')).toBe(
        'listening',
      ),
    );
    unmount();
    expect(stop).toHaveBeenCalled();
  });
});
