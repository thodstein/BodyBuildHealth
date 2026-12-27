/**
 * coach-persistence-ui.test.tsx — честная запись в режиме тренера.
 *
 * Проверяем то, что видит тренер при нехватке места/сбое хранилища:
 *  • карточка/режим не меняются, если запись состояния не прошла;
 *  • «Забыть всех атлетов» сначала сохраняет/бэкапит записи тренера и только
 *    потом трогает пространства атлетов; при квоте пространства целы;
 *  • после «забыли всех» устаревшие напоминания снимаются/пересобираются;
 *  • назначения/анализы не показывают успех без успешной записи;
 *  • выдача назначения при квоте откатывает уже записанные ключи атлета.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';

const notify = vi.hoisted(() => ({
  master: false,
  cancelDue: vi.fn(async () => {}),
  sync: vi.fn(async () => ({ scheduled: 0, platform: 'web' as const, permission: 'unsupported' as const })),
  queue: vi.fn(),
  cancelAll: vi.fn(async () => {}),
}));

const native = vi.hoisted(() => ({
  cancelScheduled: vi.fn(async (_ids: number[]) => {}),
}));

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    isMasterNotificationsEnabled: () => notify.master,
    cancelDueNotifications: notify.cancelDue,
    syncDueNotifications: notify.sync,
    queueDueNotificationSync: notify.queue,
    cancelAllUserNotifications: notify.cancelAll,
  };
});

vi.mock('../../../../core/native-bridge', () => ({
  isBiometricAvailable: vi.fn(async () => false),
  authenticateWithBiometrics: vi.fn(async () => false),
  registerBackInterceptor: () => () => {},
  cancelScheduledReminders: native.cancelScheduled,
}));

vi.mock('../../../../core/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/db')>();
  return {
    ...actual,
    spaceDbRecordCount: vi.fn(async () => 0),
    listSpaceDatabaseIds: vi.fn(async () => null),
    writeSpaceStores: vi.fn(async () => undefined),
    deleteSpaceDatabases: vi.fn(async () => undefined),
  };
});

vi.mock('../../../../data/support-names', () => ({
  supportNameRu: (id: string) => id,
}));

import { ProfileCoachTab } from '../ProfileCoachTab';
import { CoachAssignmentsCard } from '../CoachAssignmentsCard';
import {
  COACH_STORE_KEY,
  addCoachAthlete,
  emptyCoachState,
  readCoachState,
  setCoachEnabled,
  writeCoachState,
  type CoachAthlete,
} from '../../../../engines/coach/coach-mode.engine';
import {
  COACH_NOTES_KEY,
  COACH_NOTES_HISTORY_KEY,
  COACH_NOTE_FOLDERS_KEY,
  addCoachNote,
  emptyCoachNotes,
  readCoachNoteFolders,
  readCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import {
  COACH_PLANNER_KEY,
  addCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import { readCoachAudit } from '../../../../engines/coach/coach-audit.engine';
import {
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  readRegistryFromStorage,
  toPhysicalKey,
  upsertSpace,
  writeRegistryToStorage,
} from '../../../../core/data-space';
import {
  COACH_ASSIGNMENTS_KEY,
  addCoachAssignment,
  emptyCoachAssignments,
  readCoachAssignments,
  writeCoachAssignments,
} from '../../../../engines/coach/coach-assignment-library.engine';
import { COACH_LAB_ORDERS_KEY, readCoachLabOrders } from '../../../../engines/coach/coach-lab-order.engine';
import { COACH_LOCK_KEY, readCoachLock } from '../../../../engines/coach/coach-lock.engine';
import { COACH_PROGRAMS_KEY, readCoachPrograms } from '../../../../engines/coach/coach-program-library.engine';

const PLANS = 'he_saved_nutrition_plans';
const ACTIVE_PLAN = 'he_nutrition_active_plan_v1';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetDataSpaceCache();
  notify.master = false;
  notify.cancelDue.mockClear();
  notify.sync.mockClear();
  notify.queue.mockClear();
  notify.cancelAll.mockClear();
  native.cancelScheduled.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetDataSpaceCache();
});

const seed = (names: string[]) => {
  let s = setCoachEnabled(emptyCoachState(), true);
  names.forEach((name, i) => {
    s = addCoachAthlete(s, { name }, { id: `a${i + 1}`, now: '2026-11-05T10:00:00.000Z' }).state;
  });
  writeCoachState(localStorage, s);
  return s;
};

const athleteCards = (c: HTMLElement) => c.querySelectorAll('[data-coach="athlete"]');

/**
 * Подменяет localStorage.setItem: остальное читает/пишет в настоящий.
 * Если задан shouldThrowRemove — removeItem тоже может бросать; счётчики
 * вызовов раздельные: counts (setItem) и removeCounts (removeItem).
 */
function installThrowingStorage(
  shouldThrow: (key: string, counts: Record<string, number>) => boolean,
  shouldThrowRemove?: (key: string, counts: Record<string, number>) => boolean,
) {
  const real = window.localStorage;
  const counts: Record<string, number> = {};
  const removeCounts: Record<string, number> = {};
  const fake = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      counts[key] = (counts[key] ?? 0) + 1;
      if (shouldThrow(key, counts)) throw new Error('QuotaExceededError');
      real.setItem(key, value);
    },
    removeItem: (key: string) => {
      removeCounts[key] = (removeCounts[key] ?? 0) + 1;
      if (shouldThrowRemove?.(key, removeCounts)) throw new Error('QuotaExceededError');
      real.removeItem(key);
    },
    clear: () => real.clear(),
    key: (i: number) => real.key(i),
    get length() {
      return real.length;
    },
  } as unknown as Storage;
  const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
  return { spy, counts, removeCounts };
}

describe('ProfileCoachTab: сбой записи состояния', () => {
  it('добавление атлета при квоте: карточка не появляется, форма и ошибка на месте', () => {
    seed(['Иван']);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLInputElement, {
      target: { value: 'Новый' },
    });
    const { spy } = installThrowingStorage((key) => key === COACH_STORE_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);
      expect(container.querySelector('[data-coach="error"]')?.textContent).toContain('Не хватило места');
      expect(athleteCards(container)).toHaveLength(1);
      expect(athleteCards(container)[0].textContent).not.toContain('Новый');
      expect((container.querySelector('[data-coach="name"]') as HTMLInputElement).value).toBe('Новый');
    } finally {
      spy.mockRestore();
    }
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).not.toContain('athlete-added');
  });

  it('переключатель режима при квоте остаётся выключенным и показывает ошибку', () => {
    seed([]);
    const { container } = render(<ProfileCoachTab />);
    const toggle = container.querySelector('[data-coach="toggle"]') as HTMLElement;
    fireEvent.click(toggle); // выключили (запись прошла)
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    const { spy } = installThrowingStorage((key) => key === COACH_STORE_KEY);
    try {
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      expect(container.querySelector('[data-coach="state-error"]')?.textContent).toContain('Не хватило места');
    } finally {
      spy.mockRestore();
    }
    expect(readCoachState(localStorage).enabled).toBe(false);
  });

  it('настройка доступа (PIN/автовыход) при квоте не меняется и показывает ошибку', () => {
    seed(['Иван']);
    const { container } = render(<ProfileCoachTab />);
    const option = (value: string) =>
      container.querySelector(`[data-coach="space-exit-option"][data-value="${value}"]`) as HTMLElement;
    expect(option('0').getAttribute('aria-pressed')).toBe('true');
    const { spy } = installThrowingStorage((key) => key === COACH_LOCK_KEY);
    try {
      fireEvent.click(option('5'));
      expect(container.querySelector('[data-coach="state-error"]')?.textContent).toContain('Не хватило места');
      expect(option('0').getAttribute('aria-pressed')).toBe('true');
      expect(option('5').getAttribute('aria-pressed')).toBe('false');
    } finally {
      spy.mockRestore();
    }
    expect(readCoachLock(localStorage).autoExitSpaceMin).toBe(0);
  });

  it('сохранение программы в библиотеку при квоте не добавляет шаблон и показывает ошибку', () => {
    seed(['Иван']);
    const sid = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(sid, 'he_pl_macro'), JSON.stringify({ v: 7, b: ['присед'], t: 12 }));
    const { container } = render(<ProfileCoachTab />);
    const { spy } = installThrowingStorage((key) => key === COACH_PROGRAMS_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="save-program"]') as HTMLElement);
      expect(container.querySelector('[data-coach="program-error"]')?.textContent).toContain('Не хватило места');
      expect(container.querySelector('[data-coach="program-notice"]')).toBeNull();
      expect(container.querySelectorAll('[data-coach="program"]')).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
    expect(readCoachPrograms(localStorage).items).toHaveLength(0);
    expect(readCoachAudit(localStorage).items.map((e) => e.kind)).not.toContain('program-saved');
  });
});

describe('ProfileCoachTab: «Забыть всех атлетов»', () => {
  const seedNotesAndTasks = () => {
    const notes = addCoachNote(
      emptyCoachNotes(),
      { title: 'Колено', athleteId: 'a1' },
      { id: 'n1', now: '2026-11-05T10:00:00.000Z' },
    ).store;
    localStorage.setItem(COACH_NOTES_KEY, JSON.stringify(notes));
    const planner = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Сдать ферритин', date: '2026-12-20' },
      { id: 't1', now: '2026-11-05T10:00:00.000Z' },
    ).store;
    localStorage.setItem(COACH_PLANNER_KEY, JSON.stringify(planner));
  };

  it('квота на задачах: прежние записи восстановлены, пространства атлетов не тронуты', async () => {
    seed(['Иван']);
    seedNotesAndTasks();
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Иван' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');
    const notesRaw = localStorage.getItem(COACH_NOTES_KEY);
    const plannerRaw = localStorage.getItem(COACH_PLANNER_KEY);

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    const { spy } = installThrowingStorage((key) => key === COACH_PLANNER_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
      );
      expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toMatch(/не тронуты/i);
      expect(container.querySelector('[data-coach="forget-all-done"]')).toBeNull();
      expect(notify.cancelAll).not.toHaveBeenCalled();
      expect(notify.cancelDue).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(COACH_NOTES_KEY)).toBe(notesRaw);
    expect(localStorage.getItem(COACH_PLANNER_KEY)).toBe(plannerRaw);
    expect(readCoachNotes(localStorage).items).toHaveLength(1);
    expect(readCoachPlanner(localStorage).items).toHaveLength(1);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBe('{"name":"Иван"}');
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    expect(container.querySelectorAll('[data-coach="forget-all-done"]')).toHaveLength(0);
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
  });

  it('если откат записей тренера не удался — сообщение честно говорит о частичном состоянии', async () => {
    seed(['Иван']);
    seedNotesAndTasks();
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Иван' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');
    const notesRaw = localStorage.getItem(COACH_NOTES_KEY);

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    const { spy } = installThrowingStorage((key, counts) => {
      if (key === COACH_PLANNER_KEY) return true;
      // Первая запись заметок (очистка) проходит, восстановление — уже нет.
      if (key === COACH_NOTES_KEY) return (counts[key] ?? 0) >= 2;
      return false;
    });
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
      );
      const msg = container.querySelector('[data-coach="forget-all-error"]')?.textContent ?? '';
      expect(msg).not.toMatch(/не тронуты/i);
      expect(msg).toContain('восстановить полностью не удалось');
    } finally {
      spy.mockRestore();
    }
    // Атлеты и их пространство не удалялись (удаление ещё не начиналось).
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBe('{"name":"Иван"}');
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
    expect(notesRaw).toBeTruthy();
  });

  it('успешное «забыли всех» при включённом мастере снимает due/coach напоминания и пересобирает sync', async () => {
    seed(['Иван']);
    seedNotesAndTasks();
    notify.master = true;
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Иван' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull());

    expect(notify.cancelDue).toHaveBeenCalledTimes(1);
    expect(native.cancelScheduled).toHaveBeenCalled();
    expect(notify.sync).toHaveBeenCalledTimes(1);
    expect(notify.cancelAll).not.toHaveBeenCalled();
    expect(readCoachNotes(localStorage).items).toHaveLength(0);
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBeNull();
  });

  it('при выключенном мастере уведомлений снимает всё через cancelAllUserNotifications', async () => {
    seed(['Иван']);
    notify.master = false;
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull());
    expect(notify.cancelAll).toHaveBeenCalledTimes(1);
    expect(notify.cancelDue).not.toHaveBeenCalled();
    expect(notify.sync).not.toHaveBeenCalled();
  });
  it('forgetAll чистит реестр папок заметок и историю версий вместе с заметками', async () => {
    seed(['Атлет']);
    notify.master = false;
    localStorage.setItem('he_coach_notes_history_v1', JSON.stringify({ version: 1, notes: { n1: [] } }));
    localStorage.setItem(
      'he_coach_notes_folders',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'f1',
            name: 'Атлет Иванов',
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ],
      }),
    );
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull());
    const folders = JSON.parse(localStorage.getItem('he_coach_notes_folders') || '{"version":1,"items":[]}') as {
      items: unknown[];
    };
    expect(folders.items).toEqual([]);
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(0);
    expect(localStorage.getItem('he_coach_notes_history_v1')).toBeNull();
  });

  it('квота на задачах после очистки папок: реестр папок восстановлен откатом', async () => {
    seed(['Иван']);
    seedNotesAndTasks();
    localStorage.setItem(
      COACH_NOTE_FOLDERS_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'f1',
            name: 'Атлет Иванов',
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ],
      }),
    );
    const notesRaw = localStorage.getItem(COACH_NOTES_KEY);
    const foldersRaw = localStorage.getItem(COACH_NOTE_FOLDERS_KEY);
    const historyRaw = JSON.stringify({
      version: 1,
      notes: { n1: [{ at: '2026-11-01T10:00:00.000Z', title: 'Старая' }] },
    });
    localStorage.setItem('he_coach_notes_history_v1', historyRaw);

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    const { spy } = installThrowingStorage((key) => key === COACH_PLANNER_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
      );
      expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toMatch(/не тронуты/i);
      expect(container.querySelector('[data-coach="forget-all-done"]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(COACH_NOTES_KEY)).toBe(notesRaw);
    expect(localStorage.getItem(COACH_NOTE_FOLDERS_KEY)).toBe(foldersRaw);
    expect(localStorage.getItem('he_coach_notes_history_v1')).toBe(historyRaw);
    expect(readCoachNotes(localStorage).items).toHaveLength(1);
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(1);
  });

  it('квота на реестре папок: заметки и папки восстановлены, ошибка называет папки', async () => {
    seed(['Иван']);
    seedNotesAndTasks();
    localStorage.setItem(
      COACH_NOTE_FOLDERS_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'f1',
            name: 'Атлет Иванов',
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ],
      }),
    );
    const notesRaw = localStorage.getItem(COACH_NOTES_KEY);
    const foldersRaw = localStorage.getItem(COACH_NOTE_FOLDERS_KEY);

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    const { spy } = installThrowingStorage((key) => key === COACH_NOTE_FOLDERS_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
      );
      const msg = container.querySelector('[data-coach="forget-all-error"]')?.textContent ?? '';
      expect(msg).toContain('папки заметок');
      expect(msg).toMatch(/не тронуты/i);
      expect(container.querySelector('[data-coach="forget-all-done"]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(COACH_NOTES_KEY)).toBe(notesRaw);
    expect(localStorage.getItem(COACH_NOTE_FOLDERS_KEY)).toBe(foldersRaw);
    expect(readCoachNotes(localStorage).items).toHaveLength(1);
    expect(readCoachNoteFolders(localStorage).items).toHaveLength(1);
  });

  it('сбой removeItem на истории заметок: заметки, папки, задачи и история восстановлены', async () => {
    seed(['Иван']);
    seedNotesAndTasks();
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Иван' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');
    const foldersRaw = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'f1',
          name: 'Атлет Иванов',
          createdAt: '2026-11-01T10:00:00.000Z',
          updatedAt: '2026-11-01T10:00:00.000Z',
        },
      ],
    });
    localStorage.setItem(COACH_NOTE_FOLDERS_KEY, foldersRaw);
    const historyRaw = JSON.stringify({
      version: 1,
      notes: { n1: [{ at: '2026-11-01T10:00:00.000Z', title: 'Старая' }] },
    });
    localStorage.setItem(COACH_NOTES_HISTORY_KEY, historyRaw);
    const notesRaw = localStorage.getItem(COACH_NOTES_KEY);
    const plannerRaw = localStorage.getItem(COACH_PLANNER_KEY);
    const notesBefore = readCoachNotes(localStorage);
    const foldersBefore = readCoachNoteFolders(localStorage);

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    const { spy, removeCounts } = installThrowingStorage(
      () => false,
      (key) => key === COACH_NOTES_HISTORY_KEY,
    );
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
      );
      const msg = container.querySelector('[data-coach="forget-all-error"]')?.textContent ?? '';
      expect(msg).toMatch(/не тронуты/i);
      expect(msg).toContain('история заметок');
      expect(container.querySelector('[data-coach="forget-all-done"]')).toBeNull();
      expect(removeCounts[COACH_NOTES_HISTORY_KEY]).toBe(1);
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(COACH_NOTES_KEY)).toBe(notesRaw);
    expect(localStorage.getItem(COACH_NOTE_FOLDERS_KEY)).toBe(foldersRaw);
    expect(localStorage.getItem(COACH_PLANNER_KEY)).toBe(plannerRaw);
    expect(localStorage.getItem(COACH_NOTES_HISTORY_KEY)).toBe(historyRaw);
    expect(readCoachNotes(localStorage)).toEqual(notesBefore);
    expect(readCoachNoteFolders(localStorage)).toEqual(foldersBefore);
    expect(readCoachPlanner(localStorage).items).toHaveLength(1);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBe('{"name":"Иван"}');
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
  });
});

describe('CoachAssignmentsCard: честная запись', () => {
  const list = (): CoachAthlete[] => {
    let state = emptyCoachState();
    state = addCoachAthlete(state, { name: 'Иван' }, { id: 'a1', now: '2026-11-01T10:00:00.000Z' }).state;
    state = addCoachAthlete(state, { name: 'Пётр' }, { id: 'a2', now: '2026-11-01T10:00:00.000Z' }).state;
    return state.athletes;
  };

  it('«Взять у атлета» при квоте: шаблон не добавлен, успеха и журнала нет', () => {
    const athletes = list();
    const from = athleteSpaceId('a1');
    const planJson = JSON.stringify([{ id: 1, name: 'База 2500' }]);
    localStorage.setItem(toPhysicalKey(from, PLANS), planJson);
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes} activeAthleteId="a1" onAudit={onAudit} />);

    const { spy } = installThrowingStorage((key) => key === COACH_ASSIGNMENTS_KEY);
    try {
      fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('Не хватило места');
      expect(container.querySelector('[data-coach="assign-template"]')).toBeNull();
      expect(container.querySelector('[data-coach="assign-notice"]')).toBeNull();
      expect(onAudit).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
    expect(readCoachAssignments(localStorage).items).toHaveLength(0);
  });

  it('назначения анализов при квоте: создание/отметка/удаление не меняют состояние', async () => {
    const athletes = list();
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes} activeAthleteId="a1" onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-tab="labs"]') as HTMLElement);
    const marker = container.querySelector('[data-coach="assign-lab-marker"]') as HTMLElement;

    const { spy } = installThrowingStorage((key) => key === COACH_LAB_ORDERS_KEY);
    try {
      fireEvent.click(marker);
      fireEvent.click(container.querySelector('[data-coach="assign-lab-create"]') as HTMLElement);
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('Не хватило места');
      expect(container.querySelector('[data-coach="assign-lab-order"]')).toBeNull();
      expect(container.querySelector('[data-coach="assign-notice"]')).toBeNull();
      expect(onAudit).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
    expect(readCoachLabOrders(localStorage).items).toHaveLength(0);

    // Теперь создаём нормально и проверяем, что сбой на «Сдано»/удалении не меняет заказ.
    fireEvent.click(container.querySelector('[data-coach="assign-lab-create"]') as HTMLElement);
    expect(readCoachLabOrders(localStorage).items).toHaveLength(1);
    const order = container.querySelector('[data-coach="assign-lab-order"]') as HTMLElement;
    const doneBtn = Array.from(order.querySelectorAll('button')).find((b) => b.textContent === 'Сдано') as HTMLElement;
    const { spy: spy2 } = installThrowingStorage((key) => key === COACH_LAB_ORDERS_KEY);
    try {
      fireEvent.click(doneBtn);
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('Не хватило места');
      expect(
        (container.querySelector('[data-coach="assign-lab-order"]') as HTMLElement).getAttribute('data-state'),
      ).toBe('open');
    } finally {
      spy2.mockRestore();
    }
    expect(readCoachLabOrders(localStorage).items[0].doneAt).toBeNull();
  });

  it('выдача назначения при квоте откатывает записанные ключи и не считает выдачу', async () => {
    const athletes = list();
    const to = athleteSpaceId('a2');
    const toPlans = toPhysicalKey(to, PLANS);
    localStorage.setItem(toPlans, '[{"old":true}]');
    const assignmentBundle = {
      app: 'bodybuildhealth' as const,
      kind: 'coach-assignment' as const,
      version: 1 as const,
      assignmentKind: 'nutrition' as const,
      createdAt: '2026-11-01T10:00:00.000Z',
      keys: {
        [PLANS]: '[{"new":1}]',
        [ACTIVE_PLAN]: '[{"newActive":1}]',
      },
    };
    const built = addCoachAssignment(
      emptyCoachAssignments(),
      { name: 'Рацион', bundle: assignmentBundle, sourceLabel: 'Иван' },
      { id: 'as1', now: '2026-11-01T10:00:00.000Z' },
    );
    expect(built.error).toBeNull();
    writeCoachAssignments(localStorage, built.store);

    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes} activeAthleteId="a1" onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    const picks = Array.from(container.querySelectorAll('[data-coach="assign-pick"]')) as HTMLElement[];
    fireEvent.click(picks[1]); // Пётр
    const { spy } = installThrowingStorage((key) => key === toPhysicalKey(to, ACTIVE_PLAN));
    try {
      fireEvent.click(container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('не удалось: 1'),
      );
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).not.toMatch(/данные не тронуты/i);
      expect(container.querySelector('[data-coach="assign-notice"]')).toBeNull();
      expect(onAudit).not.toHaveBeenCalledWith('nutrition-issued', 'a2');
    } finally {
      spy.mockRestore();
    }
    // PLANS успел записаться до сбоя на ACTIVE_PLAN — откат вернул прежний рацион.
    expect(localStorage.getItem(toPlans)).toBe('[{"old":true}]');
    expect(localStorage.getItem(toPhysicalKey(to, ACTIVE_PLAN))).toBeNull();
    expect(readCoachAssignments(localStorage).items[0].issuedCount).toBe(0);
  });
});
