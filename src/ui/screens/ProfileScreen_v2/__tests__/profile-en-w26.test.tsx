/**
 * profile-en-w26.test.tsx — EN-локализация профиля и дневников (п.9, волна 26):
 * (a) store уже проверен в profile-en-w25 (persist/event/dom-lang) — здесь
 *     проверяем реактивность компонентов и словарь;
 * (b) живые EN-подписи ToolScreenShell / DiaryHeader / ProfileHabitsCard
 *     после setLocale('en') и возврат RU;
 * (c) дата в en-US под en (formatProfileDate) и ru-RU под ru.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import { ToolScreenShell } from '../ToolScreenShell';
import { DiaryHeader } from '../diaries/DiaryHeader';
import { ProfileHabitsCard } from '../ProfileHabitsCard';
import { formatProfileDate, tr, PROFILE_EN_DICT } from '../profile-i18n';
import { getLocale, setLocale, subscribeLocale } from '../../../../data/interactions-labels';

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  try {
    setLocale('ru');
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('profile-i18n helpers', () => {
  it('formatProfileDate: ru-RU по умолчанию, en-US под en', () => {
    expect(formatProfileDate('2026-11-05', 'ru')).toBe('05.11.2026');
    expect(formatProfileDate('2026-11-05', 'en')).toBe('11/05/2026');
    expect(formatProfileDate('not-a-date', 'en')).toBe('');
  });

  it('tr: RU-ключ возвращается как есть под ru, переводится под en; неизвестное — fallback RU', () => {
    expect(tr('ru', 'Отмена')).toBe('Отмена');
    expect(tr('en', 'Отмена')).toBe('Cancel');
    expect(tr('en', 'Совсем неизвестная строка')).toBe('Совсем неизвестная строка');
    expect(PROFILE_EN_DICT['CSV-файл']).toBe('CSV file');
  });

  it('tr: находит EN-перевод по нормализованному ключу, если входная строка ещё с эмодзи-префиксом', () => {
    expect(tr('en', '⚡ Сегодня')).toBe('Today');
    expect(tr('en', '🔥 Привычки дня')).toBe('Daily habits');
    expect(tr('en', '📐 Антропометрия для техники')).toBe('Anthropometry for technique');
    // RU-путь не меняет исходную строку (совместимость с нерасчищенными вкладками).
    expect(tr('ru', '⚡ Сегодня')).toBe('⚡ Сегодня');
  });

  it('PROFILE_EN_DICT: ключи и значения без эмодзи (UI-W2b)', () => {
    const allowed = new Set([...'↔↕↗↘→←↑↓↩↪⬆⬇♂♀✓★✗•·']);
    const emoji = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
    const bad = Object.entries(PROFILE_EN_DICT).filter(([k, v]) =>
      [...(k + v).matchAll(emoji)].some((m) => !allowed.has(m[0])),
    );
    expect(bad).toEqual([]);
  });

  it('setLocale(en) уведомляет подписчиков и персистит (как в w25, проверяем ключ)', () => {
    const seen: string[] = [];
    const unsub = subscribeLocale((loc) => seen.push(loc));
    try {
      setLocale('en');
      expect(getLocale()).toBe('en');
      expect(localStorage.getItem('he_locale_v1')).toBe('en');
      expect(seen).toContain('en');
    } finally {
      unsub();
      setLocale('ru');
    }
  });
});

describe('ToolScreenShell — живой EN/RU', () => {
  it('кнопка «Назад» переводится без перезагрузки', () => {
    render(
      <ToolScreenShell title="Календарь" icon="clock" color="#3b82f6" onBack={() => {}}>
        <div>body</div>
      </ToolScreenShell>,
    );
    expect(screen.getByRole('button', { name: 'Назад' })).not.toBeNull();
    act(() => {
      setLocale('en');
    });
    expect(screen.getByRole('button', { name: 'Back' })).not.toBeNull();
    act(() => {
      setLocale('ru');
    });
    expect(screen.getByRole('button', { name: 'Назад' })).not.toBeNull();
  });
});

describe('DiaryHeader — дефолтные подписи и меню экспорта', () => {
  it('переключает RU→EN→RU для countLabel, addLabel/сегодня/меню и экшенов', () => {
    const { container } = render(
      <DiaryHeader
        accent="#a78bfa"
        title="Сон"
        count={3}
        onClose={() => {}}
        onAdd={() => {}}
        addLabel="+ Добавить"
        onToday={() => {}}
        exportActions={[{ label: 'CSV-файл', onClick: () => {} }]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Назад к дневникам' })).not.toBeNull();
    expect(container.textContent).toContain('3 записей');
    expect(container.textContent).toContain('+ Добавить');

    act(() => {
      setLocale('en');
    });
    expect(screen.getByRole('button', { name: 'Back to diaries' })).not.toBeNull();
    expect(container.textContent).toContain('3 entries');
    expect(container.textContent).toContain('+ Add');
    expect(container.textContent).toContain('Today');
    expect(screen.getByRole('button', { name: '••• More' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '••• More' }));
    expect(screen.getByRole('menuitem', { name: 'CSV file' })).not.toBeNull();

    act(() => {
      setLocale('ru');
    });
    expect(container.textContent).toContain('3 записей');
    expect(container.textContent).toContain('+ Добавить');
    expect(screen.getByRole('button', { name: 'Назад к дневникам' })).not.toBeNull();
  });
});

describe('ProfileHabitsCard — живой EN/RU', () => {
  it('заголовок, сводка, кнопки и пустое состояние/форма переводятся и возвращаются', () => {
    localStorage.removeItem('he_habits_v1');
    const { container } = render(<ProfileHabitsCard />);
    expect(container.textContent).toContain('Привычки дня');
    expect(container.querySelector('[data-habits="add-toggle"]')?.textContent).toContain('+ Привычка');

    act(() => {
      setLocale('en');
    });
    expect(container.textContent).toContain('Daily habits');
    expect(container.querySelector('[data-habits="summary"]')?.textContent).toContain('Today 0 of');
    expect(container.querySelector('[data-habits="add-toggle"]')?.textContent).toContain('+ Habit');
    expect(screen.getByRole('button', { name: 'Add custom habit' })).not.toBeNull();

    fireEvent.click(container.querySelector('[data-habits="add-toggle"]') as HTMLElement);
    expect((container.querySelector('[data-habits="new-name"]') as HTMLInputElement).getAttribute('placeholder')).toBe(
      'e.g. Stretching 10 minutes',
    );
    expect(container.querySelector('[data-habits="add-save"]')?.textContent).toContain('Add habit');
    expect(within(container).getByRole('button', { name: 'Nutrition' })).not.toBeNull();

    act(() => {
      setLocale('ru');
    });
    expect(container.textContent).toContain('Привычки дня');
    expect(container.querySelector('[data-habits="add-toggle"]')?.textContent).toContain('Скрыть');
    expect(container.querySelector('[data-habits="add-save"]')?.textContent).toContain('Добавить привычку');
  });
});
