/**
 * profile-notes-a11y.test.tsx — клавиатура и закрытие кастомных контролов
 * заметок: listbox фильтра/атлета (стрелки, Home/End, Enter/Space, Escape,
 * возврат фокуса, клик снаружи) и меню быстрого срока (Escape, клик снаружи).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, render, fireEvent, cleanup } from '@testing-library/react';
import { ProfileNotesTab } from '../ProfileNotesTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../../../engines/coach/coach-notes.engine';

const seedAthletes = () => {
  let coach = setCoachEnabled(emptyCoachState(), true);
  coach = addCoachAthlete(coach, { name: 'Иван' }, { id: 'a1' }).state;
  coach = addCoachAthlete(coach, { name: 'Пётр' }, { id: 'a2' }).state;
  writeCoachState(localStorage, coach);
};

const seedNotes = () => {
  let notes = emptyCoachNotes();
  notes = addCoachNote(notes, { title: 'Про Ивана', athleteId: 'a1' }, { id: 'n1' }).store;
  notes = addCoachNote(notes, { title: 'Общая' }, { id: 'n2' }).store;
  writeCoachNotes(localStorage, notes);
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

describe('listbox фильтра по атлету', () => {
  it('стрелки двигают активный пункт, Enter выбирает и возвращает фокус на триггер', () => {
    seedAthletes();
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    const trigger = container.querySelector('[data-notes="filter"]') as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const active = container.querySelector('[data-notes="filter-option"][data-value="none"]') as HTMLElement;
    expect(active.getAttribute('data-active')).toBe('true');
    expect(document.activeElement).toBe(active);

    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(container.querySelector('[data-notes="filter-wrap"] [role="listbox"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.value).toBe('none');
    expect(document.activeElement).toBe(trigger);
    // Осталась только общая заметка без атлета.
    const items = container.querySelectorAll('[data-notes="item"]');
    expect(items).toHaveLength(1);
    expect(items[0].getAttribute('data-note-id')).toBe('n2');
  });

  it('End/Home и Escape работают, Escape возвращает фокус на триггер', () => {
    seedAthletes();
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    const trigger = container.querySelector('[data-notes="filter"]') as HTMLButtonElement;
    fireEvent.click(trigger);

    fireEvent.keyDown(trigger, { key: 'End' });
    expect(container.querySelector('[data-notes="filter-option"][data-value="a2"]')?.getAttribute('data-active')).toBe(
      'true',
    );
    fireEvent.keyDown(trigger, { key: 'Home' });
    expect(container.querySelector('[data-notes="filter-option"][data-value="all"]')?.getAttribute('data-active')).toBe(
      'true',
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.value).toBe('all');
    expect(document.activeElement).toBe(trigger);
  });

  it('клик/тап снаружи закрывает список', () => {
    seedAthletes();
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    const trigger = container.querySelector('[data-notes="filter"]') as HTMLButtonElement;

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.pointerDown(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('системная «назад» закрывает открытый список фильтра и возвращает фокус на триггер', () => {
    seedAthletes();
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    const trigger = container.querySelector('[data-notes="filter"]') as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="filter-wrap"] [role="listbox"]')).not.toBeNull();

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-notes="filter-wrap"] [role="listbox"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });
});

describe('listbox атлета в редакторе', () => {
  it('стрелка + Enter выбирают атлета, Escape и клик снаружи закрывают', () => {
    seedAthletes();
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    const trigger = container.querySelector('[data-notes="athlete"]') as HTMLButtonElement;
    trigger.focus();

    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(container.querySelector('[data-notes="athlete-option"][data-value="a2"]')?.getAttribute('data-active')).toBe(
      'true',
    );
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(container.querySelector('#note-athlete-list')).toBeNull();
    expect(trigger.value).toBe('a2');
    expect(trigger.textContent).toContain('Пётр');
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(trigger.value).toBe('a2');

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('системная «назад» закрывает только список атлета, редактор остаётся; следующая — закрывает редактор', () => {
    seedAthletes();
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="editor"]')).not.toBeNull();
    const trigger = container.querySelector('[data-notes="athlete"]') as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('#note-athlete-list')).not.toBeNull();

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('#note-athlete-list')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-notes="editor"]')).not.toBeNull();
    expect(document.activeElement).toBe(trigger);

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
  });
});

describe('меню быстрого срока', () => {
  it('Escape закрывает меню и возвращает фокус, клик снаружи тоже закрывает', () => {
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    const trigger = container.querySelector('[data-note-id="n1"] [data-notes="due-quick"]') as HTMLButtonElement;
    trigger.focus();

    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="due-menu"]')).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-notes="due-menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="due-menu"]')).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(container.querySelector('[data-notes="due-menu"]')).toBeNull();

    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="due-menu"]')).not.toBeNull();
    fireEvent.click(document.body);
    expect(container.querySelector('[data-notes="due-menu"]')).toBeNull();
  });

  it('системная «назад» закрывает меню срока (не экран) и возвращает фокус на триггер', () => {
    seedNotes();
    const { container } = render(<ProfileNotesTab />);
    const trigger = container.querySelector('[data-note-id="n1"] [data-notes="due-quick"]') as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);
    expect(container.querySelector('[data-notes="due-menu"]')).not.toBeNull();

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelector('[data-notes="due-menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    // Список заметок на месте — «назад» не ушёл на уровень экрана.
    expect(container.querySelectorAll('[data-notes="item"]')).toHaveLength(2);
  });
});
