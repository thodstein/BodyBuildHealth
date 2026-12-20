/**
 * profile-notes-wave26.test.tsx — волна 26 для вкладки «Заметки» и «Забыть всех»:
 *  • таблицы в редакторе (`tables-editor`): добавление/строки/колонки/ячейки,
 *    лимиты с честным сообщением, сохранение таблицы (в т.ч. заметки только с
 *    таблицей), рендер в карточке (`note-table`), locked-карточка таблицу скрывает;
 *  • несколько напоминаний: список `remind-times`, add/remove 44px, лимит 3,
 *    сохранение `remindTime` (первое) + `remindTimes`, бейдж со всеми временами,
 *    snooze по всем временам и чистка устаревших ключей при смене списка;
 *  • повтор: сегменты Всегда/Ежедневно/Еженедельно/Ежемесячно (`data-notes="repeat"`),
 *    очистка срока очищает повтор, бейдж `repeat-badge`, у повторяющейся заметки
 *    с якорем в прошлом бейдж срока показывает ближайшее срабатывание;
 *  • PIN: закрытие/повторное открытие панели настроек очищает введённые цифры и
 *    ошибки; успешное сохранение PIN тоже очищает поля;
 *  • ProfileCoachTab forgetAll очищает `he_coach_notes_lock` и откатывает его при сбое.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const notify = vi.hoisted(() => ({
  queue: vi.fn(),
  master: false,
  cancelDue: vi.fn(async () => {}),
  sync: vi.fn(async () => ({ scheduled: 0, platform: 'web' as const, permission: 'unsupported' as const })),
  cancelAll: vi.fn(async () => {}),
}));

const native = vi.hoisted(() => ({
  cancelScheduled: vi.fn(async (_ids: number[]) => {}),
}));

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    queueDueNotificationSync: notify.queue,
    isMasterNotificationsEnabled: () => notify.master,
    cancelDueNotifications: notify.cancelDue,
    syncDueNotifications: notify.sync,
    cancelAllUserNotifications: notify.cancelAll,
  };
});

vi.mock('../../../../core/native-bridge', () => ({
  pickPhoto: vi.fn(async () => null),
  registerBackInterceptor: () => () => {},
  runBackInterceptors: () => false,
  isBiometricAvailable: vi.fn(async () => false),
  authenticateWithBiometrics: vi.fn(async () => false),
  cancelScheduledReminders: native.cancelScheduled,
}));

vi.mock('../../../../core/apk-share', () => ({
  saveBlobApk: vi.fn(async () => 'saved' as const),
  copyOrShareText: vi.fn(async () => 'copied' as const),
  saveTextFileApk: vi.fn(async () => 'saved' as const),
  shareOutcomeLabel: (outcome: string) => (outcome === 'saved' ? '💾 Сохранено' : '⚠ Не удалось'),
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

// Чужой WIP волны 26 (profile-i18n / CoachAssignmentsCard) сейчас ломает рендер
// вложенных карточек тренера (`tr`/`pick` не функции) — для проверки forgetAll
// в ProfileCoachTab подменяем только эти дочерние вьюхи; сам ProfileCoachTab и
// его очистка ключей рендерятся по-настоящему.
vi.mock('../CoachWeekView', () => ({ CoachWeekView: () => null }));
vi.mock('../CoachAssignmentsCard', () => ({ CoachAssignmentsCard: () => null }));

import { ProfileNotesTab } from '../ProfileNotesTab';
import { ProfileCoachTab } from '../ProfileCoachTab';
import {
  COACH_NOTE_LOCK_KEY,
  COACH_NOTE_TABLE_COLS_MAX,
  COACH_NOTE_TABLES_MAX,
  addCoachNote,
  emptyCoachNotes,
  readCoachNoteLockSettings,
  readCoachNotes,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import { COACH_PLANNER_KEY } from '../../../../engines/coach/coach-planner.engine';
import { _resetDataSpaceCache } from '../../../../core/data-space';
import {
  noteSnoozeKey,
  readNotifySnooze,
  saveFeatureNotifyPrefs,
  setNotifySnooze,
} from '../../../../core/notifications';

const localDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const ruDate = (y: number, mo0: number, d: number): string =>
  new Date(y, mo0, d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });

const seedCoach = () => {
  let state = setCoachEnabled(emptyCoachState(), true);
  state = addCoachAthlete(state, { name: 'Иван' }, { id: 'a1', now: '2026-11-05T10:00:00.000Z' }).state;
  writeCoachState(localStorage, state);
  return state;
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  notify.queue.mockClear();
  notify.master = false;
  notify.cancelDue.mockClear();
  notify.sync.mockClear();
  notify.cancelAll.mockClear();
  native.cancelScheduled.mockClear();
  _resetDataSpaceCache();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetDataSpaceCache();
});

describe('таблицы в редакторе и карточке', () => {
  it('добавляет/удаляет строки и колонки, сохраняет таблицу (даже без текста) и рендерит в карточке', async () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('[data-notes="tables-editor"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-notes="table-add"]') as HTMLElement);
    expect(container.querySelectorAll('[data-notes="table-item"]')).toHaveLength(1);

    const cells = () => Array.from(container.querySelectorAll<HTMLInputElement>('[data-notes="table-cell"]'));
    expect(cells()).toHaveLength(4); // 2 заголовка + 2 ячейки строки по умолчанию
    expect(parseInt(cells()[0].style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    const setCell = (row: string | number, col: number, value: string) => {
      const el = container.querySelector(
        `[data-notes="table-cell"][data-table-index="0"][data-row="${row}"][data-col-index="${col}"]`,
      ) as HTMLInputElement;
      fireEvent.change(el, { target: { value } });
    };
    setCell('header', 0, 'Показатель');
    setCell('header', 1, 'Норма');
    setCell(0, 0, 'Ферритин');
    setCell(0, 1, '30-300');

    fireEvent.click(container.querySelector('[data-notes="table-row-add"]') as HTMLElement);
    expect(container.querySelectorAll('[data-notes="table-row"][data-row="1"]')).toHaveLength(1);
    expect(cells()).toHaveLength(2 + 2 * 2);

    fireEvent.click(container.querySelector('[data-notes="table-col-add"]') as HTMLElement);
    expect(cells()).toHaveLength(3 + 2 * 3);

    fireEvent.click(container.querySelector('[data-notes="table-row-remove"][data-row="1"]') as HTMLElement);
    expect(cells()).toHaveLength(3 + 1 * 3);
    fireEvent.click(container.querySelector('[data-notes="table-col-remove"][data-col-index="2"]') as HTMLElement);
    expect(cells()).toHaveLength(2 + 1 * 2);

    // Удалить и создать заново — заметка только с таблицей валидна.
    fireEvent.click(container.querySelector('[data-notes="table-remove"]') as HTMLElement);
    expect(container.querySelectorAll('[data-notes="table-item"]')).toHaveLength(0);
    fireEvent.click(container.querySelector('[data-notes="table-add"]') as HTMLElement);
    setCell('header', 0, 'Показатель');
    setCell('header', 1, 'Норма');
    setCell(0, 0, 'Ферритин');
    setCell(0, 1, '30-300');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    await waitFor(() => expect(container.querySelectorAll('[data-notes="item"]')).toHaveLength(1));
    const saved = readCoachNotes(localStorage).items[0];
    expect(saved).toMatchObject({ title: '', body: '' });
    expect(saved.tables).toHaveLength(1);
    expect(saved.tables?.[0]).toMatchObject({
      header: ['Показатель', 'Норма'],
      rows: [['Ферритин', '30-300']],
    });

    const cardTable = container.querySelector('[data-notes="item"] [data-notes="note-table"]') as HTMLElement;
    expect(cardTable).not.toBeNull();
    expect(cardTable.textContent).toContain('Показатель');
    expect(cardTable.textContent).toContain('Ферритин');

    // Правка: ячейки заполнены, изменение сохраняется.
    fireEvent.click(container.querySelector('[data-notes="edit"]') as HTMLElement);
    expect(
      (container.querySelector('[data-notes="table-cell"][data-row="0"][data-col-index="0"]') as HTMLInputElement)
        .value,
    ).toBe('Ферритин');
    setCell(0, 0, 'Трансферрин');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(readCoachNotes(localStorage).items[0].tables?.[0].rows[0][0]).toBe('Трансферрин'));
  });

  it('лимиты таблиц и колонок: кнопки блокируются, подсказка честная', () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    const addTable = () => container.querySelector('[data-notes="table-add"]') as HTMLButtonElement;
    for (let i = 0; i < COACH_NOTE_TABLES_MAX; i++) fireEvent.click(addTable());
    expect(container.querySelectorAll('[data-notes="table-item"]')).toHaveLength(COACH_NOTE_TABLES_MAX);
    expect(addTable().disabled).toBe(true);
    expect(container.querySelector('[data-notes="tables-limit"]')?.textContent).toContain(
      String(COACH_NOTE_TABLES_MAX),
    );
    fireEvent.click(addTable());
    expect(container.querySelectorAll('[data-notes="table-item"]')).toHaveLength(COACH_NOTE_TABLES_MAX);

    const colAdd = container.querySelector('[data-notes="table-col-add"]') as HTMLButtonElement;
    for (let i = 0; i < COACH_NOTE_TABLE_COLS_MAX; i++) fireEvent.click(colAdd);
    expect(
      container.querySelectorAll('[data-notes="table-cell"][data-row="header"][data-table-index="0"]'),
    ).toHaveLength(COACH_NOTE_TABLE_COLS_MAX);
    expect(colAdd.disabled).toBe(true);
    expect(container.querySelector('[data-notes="table-limit"]')?.textContent).toContain('колонок');
  });

  it('locked-заметка не показывает таблицу в карточке и не раскрывает содержимое', () => {
    const store = addCoachNote(
      emptyCoachNotes(),
      {
        title: 'Секретная',
        locked: true,
        tables: [{ id: 't1', header: ['СекретныйЗаголовок'], rows: [['СекретнаяЯчейка']] }],
      },
      { id: 'n1', now: '2026-12-20T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, store);
    const { container } = render(<ProfileNotesTab />);
    const card = container.querySelector('[data-note-id="n1"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelector('[data-notes="note-table"]')).toBeNull();
    expect(card.querySelector('[data-notes="body-preview"]')).toBeNull();
    expect(container.textContent).not.toContain('СекретныйЗаголовок');
    expect(container.textContent).not.toContain('СекретнаяЯчейка');
  });
});

describe('несколько напоминаний в UI', () => {
  it('список времён: add/remove 44px, лимит 3, сохранение первого как remindTime, бейдж со всеми', async () => {
    const future = localDay(2);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('[data-notes="remind-times"]')).toBeNull();
    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Приём' },
    });
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: future },
    });
    expect(container.querySelector('[data-notes="remind-times"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-notes="remind-time"]')).toHaveLength(1);

    fireEvent.click(container.querySelector('[data-notes="remind-time-add"]') as HTMLElement);
    const inputs = () => Array.from(container.querySelectorAll<HTMLInputElement>('[data-notes="remind-time"]'));
    expect(inputs()).toHaveLength(2);
    expect(inputs()[0].getAttribute('aria-label')).toBe('Время напоминания');
    expect(inputs()[1].getAttribute('aria-label')).toContain('2');
    const removeButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-notes="remind-time-remove"]'),
    );
    expect(removeButtons).toHaveLength(2);
    for (const b of removeButtons) {
      expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(b.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    }

    fireEvent.change(inputs()[0], { target: { value: '14:00' } });
    fireEvent.change(inputs()[1], { target: { value: '09:00' } });

    // Третий слот — предел; кнопка добавления блокируется, подсказка честная.
    fireEvent.click(container.querySelector('[data-notes="remind-time-add"]') as HTMLElement);
    expect(inputs()).toHaveLength(3);
    expect((container.querySelector('[data-notes="remind-time-add"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-notes="remind-times-limit"]')?.textContent).toContain('3');
    fireEvent.click(container.querySelectorAll('[data-notes="remind-time-remove"]')[2] as HTMLElement);
    expect(inputs()).toHaveLength(2);

    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll('[data-notes="item"]')).toHaveLength(1));
    const saved = readCoachNotes(localStorage).items[0];
    expect(saved.remindTime).toBe('09:00');
    expect(saved.remindTimes).toEqual(['09:00', '14:00']);

    const dueBadge = container.querySelector('[data-note-id="' + saved.id + '"] [data-notes="due"]') as HTMLElement;
    expect(dueBadge.getAttribute('data-remind-time')).toBe('09:00, 14:00');
    expect(dueBadge.textContent).toContain('09:00');
    expect(dueBadge.textContent).toContain('14:00');
    expect(dueBadge.getAttribute('aria-label')).toContain('09:00, 14:00');

    // Правка: времена подгружены отсортированными; удаление первого оставляет одно.
    fireEvent.click(container.querySelector('[data-notes="edit"]') as HTMLElement);
    expect(inputs().map((i) => i.value)).toEqual(['09:00', '14:00']);
    fireEvent.click(container.querySelectorAll('[data-notes="remind-time-remove"]')[0] as HTMLElement);
    expect(inputs().map((i) => i.value)).toEqual(['14:00']);
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(readCoachNotes(localStorage).items[0].remindTime).toBe('14:00'));
    const afterEdit = readCoachNotes(localStorage).items[0];
    expect(afterEdit.remindTimes).toBeUndefined();
  });

  it('snooze по нескольким временам пишет ключи на каждое время и сбрасывается', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    notify.master = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    const due = localDay(0);
    const store = addCoachNote(
      emptyCoachNotes(),
      { title: 'Два времени', dueAt: due, remindTimes: ['09:00', '14:00'] },
      { id: 'n1', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, store);

    const { container } = render(<ProfileNotesTab />);
    const snoozeBtn = () => container.querySelector('[data-note-id="n1"] [data-notes="snooze"]') as HTMLButtonElement;
    expect(snoozeBtn()).not.toBeNull();
    expect(snoozeBtn().getAttribute('aria-label')).toBe('Отложить напоминание (09:00, 14:00)');
    fireEvent.click(snoozeBtn());
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

    const until = new Date(2026, 11, 15, 11, 0, 0, 0).getTime();
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '09:00')]: until,
      [noteSnoozeKey('n1', due, '14:00')]: until,
    });

    fireEvent.click(snoozeBtn());
    const clear = container.querySelector('[data-notes="snooze-clear"]') as HTMLElement;
    expect(clear).not.toBeNull();
    fireEvent.click(clear);
    expect(readNotifySnooze(localStorage)).toEqual({});
  });

  it('удаление одного времени снимает устаревший snooze-ключ и legacy-ключ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    notify.master = true;
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false });
    const due = localDay(0);
    const store = addCoachNote(
      emptyCoachNotes(),
      { title: 'Два времени', dueAt: due, remindTimes: ['09:00', '14:00'] },
      { id: 'n1', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, store);
    const oldKey = noteSnoozeKey('n1', due, '09:00');
    const keepKey = noteSnoozeKey('n1', due, '14:00');
    const legacyKey = noteSnoozeKey('n1', due);
    const until = new Date(2026, 11, 15, 11, 0, 0, 0).getTime();
    setNotifySnooze(oldKey, until, localStorage);
    setNotifySnooze(keepKey, until, localStorage);
    setNotifySnooze(legacyKey, until, localStorage);

    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    fireEvent.click(container.querySelectorAll('[data-notes="remind-time-remove"]')[0] as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(readCoachNotes(localStorage).items[0].remindTime).toBe('14:00');
    expect(readCoachNotes(localStorage).items[0].remindTimes).toBeUndefined();
    expect(readNotifySnooze(localStorage)).toEqual({ [keepKey]: until });
  });
});

describe('повторяющиеся заметки в UI', () => {
  it('сегменты повтора видны со сроком; сохранение, бейдж и очистка срока очищают повтор', async () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('[data-notes="repeat"]')).toBeNull();
    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'План' },
    });
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: localDay(2) },
    });
    const repeatButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-notes="repeat"]'));
    expect(repeatButtons.map((b) => b.textContent)).toEqual(['Всегда', 'Ежедневно', 'Еженедельно', 'Ежемесячно']);
    fireEvent.click(container.querySelector('[data-notes="repeat"][data-repeat="daily"]') as HTMLElement);
    expect(container.querySelector('[data-notes="repeat"][data-repeat="daily"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll('[data-notes="item"]')).toHaveLength(1));
    const saved = readCoachNotes(localStorage).items[0];
    expect(saved.repeat).toBe('daily');
    expect(saved.dueAt).toBe(localDay(2));
    expect(container.querySelector('[data-notes="repeat-badge"]')?.textContent).toContain('Ежедневно');

    // Очистка срока убирает и контрол повтора, и поле у заметки.
    fireEvent.click(container.querySelector('[data-notes="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: '' },
    });
    expect(container.querySelector('[data-notes="repeat"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(readCoachNotes(localStorage).items[0].dueAt).toBeNull());
    const cleared = readCoachNotes(localStorage).items[0];
    expect(cleared.repeat).toBeUndefined();
    expect(container.querySelector('[data-notes="repeat-badge"]')).toBeNull();
  });

  it('якорь повтора в прошлом: бейдж срока показывает ближайшее срабатывание (сегодня), snooze доступен', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    const store = addCoachNote(
      emptyCoachNotes(),
      { title: 'Повтор', dueAt: '2026-12-01', repeat: 'daily', remindTime: '14:00' },
      { id: 'n1', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, store);
    const { container } = render(<ProfileNotesTab />);
    const dueEl = container.querySelector('[data-note-id="n1"] [data-notes="due"]') as HTMLElement;
    expect(dueEl).not.toBeNull();
    expect(dueEl.getAttribute('data-overdue')).toBeNull();
    expect(dueEl.textContent).toContain(ruDate(2026, 11, 15));
    expect(dueEl.textContent).not.toContain(ruDate(2026, 11, 1));
    expect(container.querySelector('[data-notes="repeat-badge"]')?.textContent).toContain('Ежедневно');
    expect(container.querySelector('[data-note-id="n1"] [data-notes="snooze"]')).not.toBeNull();
  });

  it('locked-заметка скрывает бейдж повтора и срок', () => {
    const store = addCoachNote(
      emptyCoachNotes(),
      { title: 'Секрет', dueAt: '2026-12-25', repeat: 'weekly', locked: true },
      { id: 'n1', now: '2026-12-20T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, store);
    const { container } = render(<ProfileNotesTab />);
    const card = container.querySelector('[data-note-id="n1"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.querySelector('[data-notes="repeat-badge"]')).toBeNull();
    expect(card.querySelector('[data-notes="due"]')).toBeNull();
  });
});

describe('PIN-панель: черновики не переживают закрытие', () => {
  it('закрытие без сохранения и повторное открытие дают пустые поля и без ошибки; сохранение тоже очищает', async () => {
    const { container } = render(<ProfileNotesTab />);
    const toggle = () => container.querySelector('[data-notes="lock-setup"]') as HTMLButtonElement;
    const pinInput = () => container.querySelector('[data-notes="lock-setup-pin"]') as HTMLInputElement;
    const currentInput = () => container.querySelector('[data-notes="lock-setup-current"]') as HTMLInputElement;

    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle());
    expect(container.querySelector('[data-notes="lock-settings"]')).not.toBeNull();
    fireEvent.change(pinInput(), { target: { value: '1234' } });
    expect(pinInput().value).toBe('1234');

    // Закрыли панель без сохранения — поля и ошибки не помнятся.
    fireEvent.click(toggle());
    expect(container.querySelector('[data-notes="lock-settings"]')).toBeNull();
    fireEvent.click(toggle());
    expect(pinInput().value).toBe('');
    expect(container.querySelector('[data-notes="lock-setup-error"]')).toBeNull();

    // Ошибка тоже не переживает закрытие/открытие.
    fireEvent.click(container.querySelector('[data-notes="lock-setup-save"]') as HTMLElement);
    expect(container.querySelector('[data-notes="lock-setup-error"]')?.textContent).toContain('ровно 4');
    fireEvent.change(pinInput(), { target: { value: '5678' } });
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(pinInput().value).toBe('');
    expect(container.querySelector('[data-notes="lock-setup-error"]')).toBeNull();

    // Успешное сохранение PIN очищает поле.
    fireEvent.change(pinInput(), { target: { value: '1234' } });
    fireEvent.click(container.querySelector('[data-notes="lock-setup-save"]') as HTMLElement);
    await waitFor(() => expect(readCoachNoteLockSettings(localStorage).enabled).toBe(true));
    expect(pinInput().value).toBe('');
    expect(container.querySelector('[data-notes="lock-setup-error"]')).toBeNull();

    // С текущим PIN: оба поля очищаются при закрытии/повторном открытии.
    fireEvent.change(currentInput(), { target: { value: '1234' } });
    fireEvent.change(pinInput(), { target: { value: '5678' } });
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(currentInput().value).toBe('');
    expect(pinInput().value).toBe('');
  });
});

describe('ProfileCoachTab forgetAll: PIN заметок', () => {
  it('очищает he_coach_notes_lock вместе с заметками', async () => {
    seedCoach();
    const lockRaw = JSON.stringify({
      version: 1,
      enabled: true,
      algo: 'fnv1a',
      salt: 's',
      hash: 'h',
      updatedAt: '2026-12-20T10:00:00.000Z',
    });
    localStorage.setItem(COACH_NOTE_LOCK_KEY, lockRaw);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull(), {
      timeout: 10000,
    });
    expect(localStorage.getItem(COACH_NOTE_LOCK_KEY)).toBeNull();
  });

  it('при сбое на задачах откатывает удалённый PIN заметок', async () => {
    seedCoach();
    const lockRaw = JSON.stringify({
      version: 1,
      enabled: true,
      algo: 'fnv1a',
      salt: 's',
      hash: 'h',
      updatedAt: '2026-12-20T10:00:00.000Z',
    });
    localStorage.setItem(COACH_NOTE_LOCK_KEY, lockRaw);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);

    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_PLANNER_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
        { timeout: 10000 },
      );
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(COACH_NOTE_LOCK_KEY)).toBe(lockRaw);
  });
});
