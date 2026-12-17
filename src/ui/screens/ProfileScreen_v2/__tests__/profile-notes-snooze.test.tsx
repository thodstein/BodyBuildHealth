/**
 * profile-notes-snooze.test.tsx — «Отложить напоминание» (snooze) в списке заметок.
 *
 * Обещания:
 *  • кнопка `data-notes="snooze"` (44px, aria-label «Отложить напоминание») только
 *    у активных заметок со сроком — не у заметок без срока, в редакторе и в корзине;
 *  • меню `data-notes="snooze-menu"` (role=menu): «+1 час», «+3 часа», «До утра (09:00)»
 *    и «Сбросить отложенное» только при активной записи snooze;
 *  • выбор пишет карту `he_notify_snooze_v1` через core-хелперы, НЕ меняет dueAt заметки,
 *    зовёт queueDueNotificationSync и показывает время в notice;
 *  • «Сбросить отложенное» убирает запись и сообщает об этом;
 *  • отказ записи (квота) — честная ошибка QUOTA_FAIL, без синка;
 *  • Escape/клик снаружи закрывают меню с возвратом фокуса, стрелки/Enter выбирают пункт;
 *  • «До утра» — ближайшее локальное 09:00; в меню нет нативных контролов.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

const notify = vi.hoisted(() => ({
  queue: vi.fn(),
  sync: vi.fn(async () => ({ scheduled: 0, platform: 'web' as const, permission: 'unsupported' as const })),
}));
vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    queueDueNotificationSync: notify.queue,
    syncDueNotifications: notify.sync,
  };
});

import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  addCoachNote,
  emptyCoachNotes,
  readCoachNotesResult,
  trashCoachNote,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { NOTIFY_SNOOZE_KEY, noteSnoozeKey, readNotifySnooze, setNotifySnooze } from '../../../../core/notifications';
import { localIsoDate } from '../../../../core/local-date';

/** Срок «сегодня»: snooze предлагается только для сегодняшних/просроченных заметок. */
let seededDue = '';
const seed = (): void => {
  const today = localIsoDate();
  seededDue = today;
  let s = emptyCoachNotes();
  s = addCoachNote(s, { title: 'Со сроком', dueAt: today }, { id: 'n1', now: '2026-12-01T10:00:00.000Z' }).store;
  s = addCoachNote(s, { title: 'Без срока' }, { id: 'n2', now: '2026-12-02T10:00:00.000Z' }).store;
  s = addCoachNote(s, { title: 'В корзине', dueAt: today }, { id: 'n3', now: '2026-12-03T10:00:00.000Z' }).store;
  s = trashCoachNote(s, 'n3', { now: '2026-12-04T10:00:00.000Z' });
  writeCoachNotes(localStorage, s);
};

const dueOf = (id: string): string | null | undefined =>
  readCoachNotesResult(localStorage).store.items.find((n) => n.id === id)?.dueAt;

const openSnooze = (container: HTMLElement, id = 'n1'): HTMLButtonElement => {
  const trigger = container.querySelector(`[data-note-id="${id}"] [data-notes="snooze"]`) as HTMLButtonElement;
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
};

const menuItems = (container: HTMLElement): HTMLButtonElement[] =>
  Array.from(container.querySelectorAll('[data-notes="snooze-menu"] [role="menuitem"]')) as HTMLButtonElement[];

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  notify.queue.mockClear();
  notify.sync.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('кнопка и меню snooze', () => {
  it('кнопка только у активной заметки со сроком: 44px, aria-label; нет в редакторе и корзине', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    const btn = container.querySelector('[data-note-id="n1"] [data-notes="snooze"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe('Отложить напоминание');
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(btn.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    expect(container.querySelector('[data-note-id="n2"] [data-notes="snooze"]')).toBeNull();

    // В редакторе этой заметки snooze не предлагается (как и быстрый срок).
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-note-id="n1"] [data-notes="snooze"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-notes="cancel"]') as HTMLElement);

    // В корзине — тоже нет.
    fireEvent.click(container.querySelector('[data-notes="view"][data-view="trash"]') as HTMLElement);
    expect(container.querySelector('[data-notes="item"]')).not.toBeNull();
    expect(container.querySelector('[data-notes="snooze"]')).toBeNull();
  });

  it('меню: role=menu, три опции 44px, без нативных контролов; сброс только при активном snooze', () => {
    seed();
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    const menu = container.querySelector('[data-notes="snooze-menu"]') as HTMLElement;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.querySelector('select, input[type="checkbox"], input[type="radio"]')).toBeNull();
    const items = menuItems(container);
    expect(items.map((el) => el.textContent)).toEqual(['+1 час', '+3 часа', 'До утра (09:00)']);
    for (const el of items) {
      expect(el.getAttribute('role')).toBe('menuitem');
      expect(parseInt(el.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(el.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    }
    expect(menu.querySelector('[data-notes="snooze-clear"]')).toBeNull();
  });

  it('с активной записью snooze в меню появляется «Сбросить отложенное»', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    setNotifySnooze(noteSnoozeKey('n1', seededDue), new Date(2026, 11, 15, 11, 0, 0, 0).getTime(), localStorage);
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    expect(menuItems(container).map((el) => el.textContent)).toContain('Сбросить отложенное');
  });
});

describe('выбор snooze', () => {
  it('«+1 час» пишет карту, не меняет dueAt, зовёт синк и сообщает время', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfileNotesTab />);
    const trigger = openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

    const expectedUntil = new Date(2026, 11, 15, 11, 0, 0, 0).getTime();
    const key = noteSnoozeKey('n1', localIsoDate());
    expect(readNotifySnooze(localStorage)).toEqual({ [key]: expectedUntil });
    expect(JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}')).toEqual({
      [key]: expectedUntil,
    });
    expect(notify.queue).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Напоминание отложено до 11:00');
    expect(container.querySelector('[data-notes="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    // Срок заметки не сдвинут — откладывается только напоминание.
    expect(dueOf('n1')).toBe(localIsoDate());
  });

  it('заметка со сроком в будущем не предлагает snooze (иначе отложка была бы раньше срока)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    let s = emptyCoachNotes();
    s = addCoachNote(s, { title: 'Будущая', dueAt: '2026-12-20' }, { id: 'nf', now: '2026-12-01T10:00:00.000Z' }).store;
    writeCoachNotes(localStorage, s);
    const { container } = render(<ProfileNotesTab />);
    expect(container.querySelector('[data-note-id="nf"] [data-notes="snooze"]')).toBeNull();
  });

  it('срок сегодня, а напоминание ещё впереди (08:00, noteTime 09:00): «+1 час» считается от 09:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 8, 0, 0));
    seed();
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', localIsoDate())]: new Date(2026, 11, 15, 10, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 10:00');
  });

  it('«Сбросить отложенное» убирает запись, сообщает и зовёт синк', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    setNotifySnooze(noteSnoozeKey('n1', seededDue), new Date(2026, 11, 15, 11, 0, 0, 0).getTime(), localStorage);
    const { container } = render(<ProfileNotesTab />);
    const trigger = openSnooze(container);
    const reset = container.querySelector('[data-notes="snooze-clear"]') as HTMLElement;
    expect(reset).not.toBeNull();
    fireEvent.click(reset);

    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(notify.queue).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Отложенное напоминание снято');
    expect(container.querySelector('[data-notes="snooze-menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(dueOf('n1')).toBe(seededDue);
  });

  it('«До утра (09:00)» — ближайшее локальное 09:00 (утром сегодня, позже — завтра)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-morning"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', seededDue)]: new Date(2026, 11, 16, 9, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 09:00');

    // Ранним утром ближайшие 09:00 — сегодня.
    vi.setSystemTime(new Date(2026, 11, 16, 8, 0, 0));
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-morning"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', seededDue)]: new Date(2026, 11, 16, 9, 0, 0, 0).getTime(),
    });
  });

  it('квота: честная ошибка в notice, без синка и без изменения карты', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === NOTIFY_SNOOZE_KEY) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      const { container } = render(<ProfileNotesTab />);
      const trigger = openSnooze(container);
      fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

      expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Не хватило места');
      expect(readNotifySnooze(localStorage)).toEqual({});
      expect(notify.queue).not.toHaveBeenCalled();
      expect(container.querySelector('[data-notes="snooze-menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('клавиатура и закрытие меню snooze', () => {
  it('стрелки/Home/End двигают фокус, Enter выбирает; Escape и клик снаружи закрывают', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    seed();
    const { container } = render(<ProfileNotesTab />);
    const trigger = openSnooze(container);
    const items = () => menuItems(container);

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items()[1]);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(window, { key: 'End' });
    expect(document.activeElement).toBe(items()[2]);
    fireEvent.keyDown(window, { key: 'Home' });
    expect(document.activeElement).toBe(items()[0]);

    // Enter на втором пункте («+3 часа») выбирает его.
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(container.querySelector('[data-notes="snooze-menu"]')).toBeNull();
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', seededDue)]: new Date(2026, 11, 15, 13, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('13:00');
    expect(document.activeElement).toBe(trigger);

    // Escape закрывает и возвращает фокус на триггер.
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="snooze-menu"]')).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-notes="snooze-menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    // Клик снаружи закрывает меню.
    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="snooze-menu"]')).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(container.querySelector('[data-notes="snooze-menu"]')).toBeNull();
  });
});
