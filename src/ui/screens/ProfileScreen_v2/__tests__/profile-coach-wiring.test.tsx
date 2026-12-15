/**
 * profile-coach-wiring.test.tsx — связка «профиль → самостоятельные экраны».
 *
 * Режим тренера, Календарь (планер), Заметки и Журнал вынесены из профиля
 * в собственные экраны (App: CoachScreen / CalendarScreen / NotesScreen /
 * JournalScreen). Профиль остаётся из 4 вкладок, а из hero ведут быстрые
 * переходы; диплинк с фильтром по атлету передаётся через `athlete:<id>`.
 *
 * Вкладки грузятся через React.lazy, поэтому после клика ждём узел, а не
 * читаем DOM сразу.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ProfileScreen_v2 } from '../ProfileScreen_v2';
import { CoachScreen } from '../../CoachScreen';
import { CalendarScreen } from '../../CalendarScreen';
import { NotesScreen } from '../../NotesScreen';
import { JournalScreen } from '../../JournalScreen';
import { NAV_TARGETS } from '../../../../App';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import { readCoachPlanner } from '../../../../engines/coach/coach-planner.engine';
import { readCoachLog } from '../../../../engines/coach/coach-athlete-log.engine';

const LAZY_MS = 20000;

/** Ждём узел вкладки: чанк в jsdom грузится 2–3 с. */
const waitForSel = async (container: HTMLElement, sel: string) => {
  let el: Element | null = null;
  await waitFor(
    () => {
      el = container.querySelector(sel);
      expect(el).not.toBeNull();
    },
    { timeout: LAZY_MS },
  );
  return el as unknown as HTMLElement;
};

const seedCoach = () => {
  let state = setCoachEnabled(emptyCoachState(), true);
  state = addCoachAthlete(state, { name: 'Иван' }, { id: 'a1' }).state;
  state = addCoachAthlete(state, { name: 'Пётр' }, { id: 'a2' }).state;
  writeCoachState(localStorage, state);
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('NAV_TARGETS ведут в самостоятельные экраны', () => {
  it('коуч, заметки, календарь/планер и журнал — отдельные вкладки App', () => {
    expect(NAV_TARGETS['coach']).toMatchObject({ tab: 'coach' });
    expect(NAV_TARGETS['coach-mode']).toMatchObject({ tab: 'coach' });
    expect(NAV_TARGETS['notes']).toMatchObject({ tab: 'notes' });
    expect(NAV_TARGETS['planner']).toMatchObject({ tab: 'calendar' });
    expect(NAV_TARGETS['calendar']).toMatchObject({ tab: 'calendar' });
    expect(NAV_TARGETS['athlete-log']).toMatchObject({ tab: 'journal' });
    expect(NAV_TARGETS['coach-log']).toMatchObject({ tab: 'journal' });
  });

  it('быстрые переходы: приём пищи и уведомления — в конкретные разделы', () => {
    expect(NAV_TARGETS['add-meal']).toMatchObject({ tab: 'nutrition', subTab: 'diary' });
    expect(NAV_TARGETS['notifications']).toMatchObject({ tab: 'profile', subTab: 'notifications' });
  });
});

describe('профиль без тренерских вкладок', () => {
  it('hero: клик по быстрому переходу «Режим тренера» уводит на отдельный экран', () => {
    const onNavigate = vi.fn();
    const { container } = render(<ProfileScreen_v2 onNavigate={onNavigate} />);
    const quick = container.querySelector('.pf-quick-link[data-quick="coach"]') as HTMLElement;
    expect(quick).not.toBeNull();
    fireEvent.click(quick);
    expect(onNavigate).toHaveBeenCalledWith('coach');
  });

  it('hero: Календарь, Заметки и Журнал ведут на их собственные экраны', () => {
    const onNavigate = vi.fn();
    const { container } = render(<ProfileScreen_v2 onNavigate={onNavigate} />);
    fireEvent.click(container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement);
    fireEvent.click(container.querySelector('.pf-quick-link[data-quick="notes"]') as HTMLElement);
    fireEvent.click(container.querySelector('.pf-quick-link[data-quick="journal"]') as HTMLElement);
    expect(onNavigate.mock.calls.map(([s]) => s)).toEqual(['planner', 'notes', 'athlete-log']);
  });

  it('вкладки профиля — только Пользователь / Дневники / Отчёты / Настройки', async () => {
    const { container } = render(<ProfileScreen_v2 />);
    // Открываем «Настройки» из hero-карточки: появляется поднавигация профиля.
    fireEvent.click(container.querySelector('.profile-hero-card[data-id="settings"]') as HTMLElement);
    for (const label of ['Пользователь', 'Дневники', 'Отчёты', 'Настройки']) {
      expect(container.querySelector(`[aria-label="Раздел ${label}"]`), label).not.toBeNull();
    }
    expect(container.querySelector('[aria-label="Раздел Режим тренера"]')).toBeNull();
    expect(container.querySelector('[aria-label="Раздел Заметки"]')).toBeNull();
    expect(container.querySelector('[aria-label="Раздел Планер"]')).toBeNull();
    expect(container.querySelector('[aria-label="Раздел Журнал"]')).toBeNull();
  });

  it('старый диплинк profile/coach перенаправляет на отдельный экран', async () => {
    const onNavigate = vi.fn();
    render(<ProfileScreen_v2 onNavigate={onNavigate} initialSubTab="coach" />);
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('coach'));
  });

  it('диплинк notifications открывает вкладку «Настройки»', async () => {
    const { container } = render(<ProfileScreen_v2 initialSubTab="notifications" />);
    await waitFor(
      () => {
        expect(container.querySelector('[aria-label="Раздел Настройки"]')?.getAttribute('aria-current')).toBe('page');
      },
      { timeout: LAZY_MS },
    );
  });
});

describe('самостоятельный экран «Режим тренера»', () => {
  it('рендерит ядро тренера и передаёт переходы к инструментам/атлетам', async () => {
    seedCoach();
    const onOpenTool = vi.fn();
    const onOpenAthleteSection = vi.fn();
    const { container } = render(<CoachScreen onOpenTool={onOpenTool} onOpenAthleteSection={onOpenAthleteSection} />);
    await waitForSel(container, '[data-coach="root"]');
    fireEvent.click(container.querySelector('[data-coach="open-tool"][data-tool="notes"]') as HTMLElement);
    expect(onOpenTool).toHaveBeenCalledWith('notes');

    const card = await waitForSel(container, '[data-coach="athlete"][data-athlete-id="a1"]');
    fireEvent.click(card.querySelector('[data-coach="open-notes"]') as HTMLElement);
    fireEvent.click(card.querySelector('[data-coach="open-planner"]') as HTMLElement);
    fireEvent.click(card.querySelector('[data-coach="open-log"]') as HTMLElement);
    expect(onOpenAthleteSection.mock.calls).toEqual([
      ['a1', 'notes'],
      ['a1', 'planner'],
      ['a1', 'log'],
    ]);
  });

  it('экран имеет свою шапку с кнопкой «Назад» и data-screen="coach"', async () => {
    const onBack = vi.fn();
    const { container } = render(<CoachScreen onBack={onBack} />);
    expect(container.querySelector('[data-screen="coach"]')).not.toBeNull();
    await waitForSel(container, '[data-coach="root"]');
    const back = container.querySelector('[data-screen="coach"] button[aria-label="Назад"]') as HTMLElement;
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('самостоятельные экраны Календарь / Заметки / Журнал', () => {
  it('CalendarScreen открывает планер и фильтр атлета из initialSubTab="athlete:a2"', async () => {
    seedCoach();
    const { container } = render(<CalendarScreen initialSubTab="athlete:a2" />);
    await waitForSel(container, '[data-planner="root"]');
    const select = (await waitForSel(container, '[data-planner="athlete"]')) as unknown as HTMLSelectElement;
    expect(select.value).toBe('a2');
    // новая задача сразу пишется на выбранного атлета
    fireEvent.change(container.querySelector('[data-planner="title"]') as HTMLInputElement, {
      target: { value: 'Созвон' },
    });
    fireEvent.click(container.querySelector('[data-planner="add"]') as HTMLElement);
    expect(readCoachPlanner(localStorage).items[0].athleteId).toBe('a2');
  });

  it('NotesScreen открывает заметки с фильтром по атлету', async () => {
    seedCoach();
    let notes = addCoachNote(emptyCoachNotes(), { title: 'Заметка Ивана', athleteId: 'a1' }, { id: 'n1' }).store;
    notes = addCoachNote(notes, { title: 'Заметка Петра', athleteId: 'a2' }, { id: 'n2' }).store;
    writeCoachNotes(localStorage, notes);
    const { container } = render(<NotesScreen initialSubTab="athlete:a1" />);
    await waitForSel(container, '[data-notes="root"]');
    const filter = (await waitForSel(container, '[data-notes="filter"]')) as unknown as HTMLSelectElement;
    expect(filter.value).toBe('a1');
    const shown = container.querySelectorAll('[data-notes="item"]');
    expect(shown).toHaveLength(1);
    expect(shown[0].getAttribute('data-note-id')).toBe('n1');
  });

  it('JournalScreen открывает журнал с выбранным атлетом и пишет запись на него', async () => {
    seedCoach();
    const { container } = render(<JournalScreen initialSubTab="athlete:a1" />);
    await waitForSel(container, '[data-log="root"]');
    const athleteSel = (await waitForSel(container, '[data-log="athlete"]')) as unknown as HTMLSelectElement;
    expect(athleteSel.value).toBe('a1');

    fireEvent.change(container.querySelector('[data-log="exercise"]') as HTMLInputElement, {
      target: { value: 'Присед' },
    });
    fireEvent.change(container.querySelector('[data-log="sets"]') as HTMLInputElement, { target: { value: '3' } });
    fireEvent.change(container.querySelector('[data-log="reps"]') as HTMLInputElement, { target: { value: '5' } });
    fireEvent.change(container.querySelector('[data-log="weight"]') as HTMLInputElement, {
      target: { value: '100' },
    });
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);

    expect(readCoachLog(localStorage).items[0]).toMatchObject({ athleteId: 'a1', exercise: 'Присед', weightKg: 100 });
  });
});
