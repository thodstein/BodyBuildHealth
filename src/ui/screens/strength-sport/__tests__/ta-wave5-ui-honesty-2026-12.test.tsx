/**
 * ta-wave5-ui-honesty-2026-12.test.tsx — Волна 5 после повторного аудита:
 * честное сохранение/копирование (clipboard helper, дневник попыток, экран «Старт»,
 * библиотека планов, напоминания), тач-зоны ≥44px, inert у свёрнутых секций и live-region.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { copyText } from '../clipboard';
import { SectionCard } from '../StrengthUI';
import { TaAuditCards } from '../TaAuditCards';
import { StrengthMeetDay } from '../StrengthMeetDay';
import { StrengthPlansLibraryCard } from '../StrengthPlansLibraryCard';
import { StrengthRemindersCard } from '../StrengthRemindersCard';
import { StrengthTechniqueCard } from '../StrengthTechniqueCard';
import { StrengthCueLibraryCard } from '../StrengthCueLibraryCard';
import { StrengthTrendsCard } from '../StrengthTrendsCard';
import { StrengthPelvicFloorCard } from '../StrengthPelvicFloorCard';
import { saveStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { MEET_SESSION_KEY } from '../../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const ATTEMPT_LOG_KEY = 'he_ss_attempt_log_v1';

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

function restoreClipboard(orig: PropertyDescriptor | undefined) {
  if (orig) Object.defineProperty(navigator, 'clipboard', orig);
  else {
    try {
      delete (navigator as any).clipboard;
    } catch {
      /* noop */
    }
  }
}

function openSectionByTitle(container: HTMLElement, title: string): HTMLButtonElement {
  const head = Array.from(container.querySelectorAll<HTMLButtonElement>('button.ss-sec-head')).find((h) =>
    (h.textContent || '').includes(title),
  );
  if (!head) throw new Error(`Секция не найдена: ${title}`);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
  return head;
}

function sectionByTitle(container: HTMLElement, title: string): HTMLElement {
  const found = Array.from(container.querySelectorAll<HTMLElement>('section')).find((s) =>
    (s.textContent || '').includes(title),
  );
  if (!found) throw new Error(`Секция не найдена: ${title}`);
  return found;
}

function minimalAuditPlan(): any {
  return {
    inputSnapshot: { sex: 'male', bodyweight: 85 },
    workMax: {},
    weeksData: [],
    ratioWarnings: [],
    validation: { ok: true, warnings: [], errors: [] },
  };
}

/** Кнопка счёта дня в дневнике попыток (aria-label «Рывок YYYY-MM-DD», не путать с чипами «Рывок 1-я»). */
function attemptDayBtn(container: HTMLElement, kind: 'Рывок' | 'Толчок'): HTMLButtonElement | null {
  const re = new RegExp(`^${kind} \\d{4}-\\d{2}-\\d{2}$`);
  return (
    Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      re.test(b.getAttribute('aria-label') || ''),
    ) || null
  );
}

function meetPlan(): StrengthSportPlan {
  return {
    id: 'plan-wave5-meet',
    mode: 'weightlifting',
    goal: 'peaking',
    wlMeetPlan: {
      strategy: 'balanced',
      snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
      cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
      total: 200,
    },
  } as unknown as StrengthSportPlan;
}

function mkStoredPlan(id: string, name?: string): any {
  return {
    id,
    ...(name ? { name } : {}),
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: '',
    weeksData: [],
    workMax: { snatch: 80, cleanJerk: 100 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: 80, cleanJerk: 100 },
      idForHash: id,
    },
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('clipboard.ts: copyText — честный результат', () => {
  it('writeText resolve → true, текст передан', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(copyText('привет', { clipboard: { writeText } })).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('привет');
  });

  it('writeText reject → false и не бросает', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    await expect(copyText('x', { clipboard: { writeText } })).resolves.toBe(false);
  });

  it('writeText синхронно бросает → false', async () => {
    const writeText = () => {
      throw new Error('sync');
    };
    await expect(copyText('x', { clipboard: { writeText } })).resolves.toBe(false);
  });

  it('writeText отсутствует и execCommand undefined → false', async () => {
    const origExec = (document as any).execCommand;
    (document as any).execCommand = undefined;
    try {
      await expect(copyText('x', { clipboard: {} })).resolves.toBe(false);
      await expect(copyText('x', null)).resolves.toBe(false);
    } finally {
      (document as any).execCommand = origExec;
    }
  });

  it('fallback execCommand: true только если вернул true; textarea не остаётся в DOM', async () => {
    const origExec = (document as any).execCommand;
    try {
      (document as any).execCommand = vi.fn(() => true);
      await expect(copyText('текст', { clipboard: {} })).resolves.toBe(true);
      expect(document.querySelectorAll('textarea').length).toBe(0);
      (document as any).execCommand = vi.fn(() => false);
      await expect(copyText('текст', { clipboard: {} })).resolves.toBe(false);
    } finally {
      (document as any).execCommand = origExec;
    }
  });

  it('nav override важнее navigator.clipboard; без nav используется navigator.clipboard', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const navWrite = vi.fn().mockRejectedValue(new Error('nav'));
    const globalWrite = vi.fn().mockResolvedValue(undefined);
    try {
      setClipboard({ writeText: globalWrite });
      await expect(copyText('x', { clipboard: { writeText: navWrite } })).resolves.toBe(false);
      expect(navWrite).toHaveBeenCalledTimes(1);
      expect(globalWrite).not.toHaveBeenCalled();
      await expect(copyText('y')).resolves.toBe(true);
      expect(globalWrite).toHaveBeenCalledWith('y');
    } finally {
      restoreClipboard(orig);
    }
  });
});

describe('SectionCard: 44px-шапка и inert у свёрнутого тела', () => {
  it('шапка type=button и minHeight≥44, тело свёрнутой секции inert, при открытии inert снимается', () => {
    const { container } = render(
      <SectionCard title="Секция" collapsible defaultOpen={false}>
        <button type="button">Внутри</button>
      </SectionCard>,
    );
    const head = container.querySelector('button.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('type')).toBe('button');
    expect(parseFloat(head.style.minHeight)).toBeGreaterThanOrEqual(44);
    const body = container.querySelector('.ss-sec-body') as HTMLElement;
    expect(body.hasAttribute('inert')).toBe(true);
    expect(body.getAttribute('aria-hidden')).toBeNull();
    fireEvent.click(head);
    expect(body.hasAttribute('inert')).toBe(false);
  });
});

describe('TaAuditCards: дневник попыток сохраняется и честно сообщает об ошибке', () => {
  it('успех: + старт пишется в localStorage, unmount+render читает записи (loadAttemptLog)', () => {
    const first = render(<TaAuditCards plan={minimalAuditPlan()} />);
    openSectionByTitle(first.container, 'Дневник попыток');
    fireEvent.click(screen.getByRole('button', { name: '+ старт' }));
    expect(first.container.querySelector('[data-attempts-save-error]')).toBeNull();
    const saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].snatchMade).toBe(3);
    first.unmount();

    const second = render(<TaAuditCards plan={minimalAuditPlan()} />);
    openSectionByTitle(second.container, 'Дневник попыток');
    expect(attemptDayBtn(second.container, 'Рывок')).toBeTruthy();
    expect(attemptDayBtn(second.container, 'Толчок')).toBeTruthy();
  });

  it('cycle/delete сохраняются в localStorage, а не только в state', () => {
    localStorage.setItem(ATTEMPT_LOG_KEY, JSON.stringify([{ date: '2026-12-01', snatchMade: 1, cleanJerkMade: 1 }]));
    const { container } = render(<TaAuditCards plan={minimalAuditPlan()} />);
    openSectionByTitle(container, 'Дневник попыток');
    fireEvent.click(container.querySelector('button[aria-label="Рывок 2026-12-01"]') as HTMLButtonElement);
    let saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved[0].snatchMade).toBe(2);
    fireEvent.click(container.querySelector('button[aria-label="Удалить старт 2026-12-01"]') as HTMLButtonElement);
    saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
    expect(saved).toHaveLength(0);
  });

  it('отказ localStorage.setItem → [data-attempts-save-error] role=status, запись видна в UI', () => {
    const { container } = render(<TaAuditCards plan={minimalAuditPlan()} />);
    openSectionByTitle(container, 'Дневник попыток');
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: '+ старт' }));
      const err = container.querySelector('[data-attempts-save-error]');
      expect(err).toBeTruthy();
      expect(err!.getAttribute('role')).toBe('status');
      expect(err!.textContent || '').toContain('Дневник попыток не сохранён');
      expect(attemptDayBtn(container, 'Рывок')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
    fireEvent.click(screen.getByRole('button', { name: '+ старт' }));
    expect(container.querySelector('[data-attempts-save-error]')).toBeNull();
  });

  it('кнопки действий и кнопки дня ≥44px (inline minHeight/minWidth)', () => {
    const { container } = render(<TaAuditCards plan={minimalAuditPlan()} />);
    openSectionByTitle(container, 'Дневник попыток');
    const addBtn = screen.getByRole('button', { name: '+ старт' }) as HTMLButtonElement;
    expect(parseFloat(addBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(addBtn.style.minWidth)).toBeGreaterThanOrEqual(44);
    fireEvent.click(addBtn);
    const dayBtn = attemptDayBtn(container, 'Рывок');
    expect(dayBtn).toBeTruthy();
    expect(parseFloat(dayBtn!.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(dayBtn!.style.minWidth)).toBeGreaterThanOrEqual(44);
  });

  it('импорт JSON через textarea (без navigator.clipboard.readText): валидный импортирует, мусор → role=status', () => {
    const readText = vi.fn();
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ readText });
      const { container } = render(<TaAuditCards plan={minimalAuditPlan()} />);
      openSectionByTitle(container, 'Дневник попыток');
      fireEvent.click(screen.getByRole('button', { name: 'импорт' }));
      const ta = screen.getByLabelText('JSON дневника попыток') as HTMLTextAreaElement;
      expect(parseFloat(ta.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(ta.style.fontFamily).toContain('monospace');

      fireEvent.change(ta, { target: { value: 'не json' } });
      fireEvent.click(screen.getByRole('button', { name: 'Импортировать JSON' }));
      const err = container.querySelector('[data-attempts-import-error]') as HTMLElement | null;
      expect(err).toBeTruthy();
      expect(err!.getAttribute('role')).toBe('status');
      expect(err!.getAttribute('aria-live')).toBe('polite');
      expect(err!.textContent || '').toContain('не удалось импортировать');
      expect(readText).not.toHaveBeenCalled();

      const valid = JSON.stringify({
        version: 1,
        entries: [{ date: '2026-12-05', snatchMade: 2, cleanJerkMade: 1 }],
      });
      fireEvent.change(screen.getByLabelText('JSON дневника попыток'), { target: { value: valid } });
      fireEvent.click(screen.getByRole('button', { name: 'Импортировать JSON' }));
      expect(container.querySelector('[data-attempts-import-error]')).toBeNull();
      const saved = JSON.parse(localStorage.getItem(ATTEMPT_LOG_KEY) || '[]');
      expect(saved).toHaveLength(1);
      expect(saved[0].date).toBe('2026-12-05');
      expect(saved[0].snatchMade).toBe(2);
      expect(saved[0].cleanJerkMade).toBe(1);
      expect(attemptDayBtn(container, 'Рывок')).toBeTruthy();
      expect(readText).not.toHaveBeenCalled();
    } finally {
      restoreClipboard(orig);
    }
  });
});

describe('StrengthMeetDay: персист вне updater, ошибка на тиках и честное копирование', () => {
  it('первичный рендер не пишет в localStorage; тик при отказе setItem → data-meet-save-error, восстановление снимает', () => {
    vi.useFakeTimers();
    try {
      const { container, unmount } = render(<StrengthMeetDay plan={meetPlan()} />);
      expect(localStorage.getItem(MEET_SESSION_KEY)).toBeNull();
      const section = sectionByTitle(container, 'Таймер попытки');
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      const err = container.querySelector('[data-meet-save-error]');
      expect(err).toBeTruthy();
      expect(err!.textContent || '').toContain('Не сохранено локально');

      spy.mockRestore();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(container.querySelector('[data-meet-save-error]')).toBeNull();
      const saved = JSON.parse(localStorage.getItem(MEET_SESSION_KEY) || 'null');
      expect(saved.timerElapsedSec).toBeGreaterThanOrEqual(2);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('копирование протокола: reject → «Не удалось скопировать…», resolve → «Протокол скопирован»', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const first = render(<StrengthMeetDay plan={meetPlan()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Копировать протокол старта' }));
      await waitFor(() => {
        const st = first.container.querySelector('[data-meet-copy-status]');
        expect(st?.textContent || '').toContain('Не удалось скопировать — текст протокола ниже');
      });
      expect(first.container.querySelector('[data-meet-copy-status]')?.getAttribute('role')).toBe('status');
      first.unmount();

      setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
      const second = render(<StrengthMeetDay plan={meetPlan()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Копировать протокол старта' }));
      await waitFor(() => {
        const st = second.container.querySelector('[data-meet-copy-status]');
        expect(st?.textContent || '').toBe('Протокол скопирован');
      });
    } finally {
      restoreClipboard(orig);
    }
  });
});

describe('StrengthPlansLibraryCard: честный onLoad и длинные имена', () => {
  it('onLoad вернул false → «План загружен, но не сохранён (квота)»; true → «План загружен»', () => {
    expect(saveStrengthSportPlan(mkStoredPlan('p-false'))).toBe(true);
    const onLoad = vi.fn(() => false);
    const first = render(<StrengthPlansLibraryCard onLoad={onLoad} />);
    openSectionByTitle(first.container, 'Сохранённые планы');
    const item = first.container.querySelector('[data-ss="library-item"]') as HTMLElement;
    fireEvent.click(within(item).getByRole('button', { name: 'Загрузить' }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(first.container.querySelector('[data-ss="library-status"]')?.textContent).toContain(
      'План загружен, но не сохранён (квота)',
    );
    first.unmount();

    localStorage.clear();
    expect(saveStrengthSportPlan(mkStoredPlan('p-true'))).toBe(true);
    const okLoad = vi.fn(() => true);
    const second = render(<StrengthPlansLibraryCard onLoad={okLoad} />);
    openSectionByTitle(second.container, 'Сохранённые планы');
    const item2 = second.container.querySelector('[data-ss="library-item"]') as HTMLElement;
    fireEvent.click(within(item2).getByRole('button', { name: 'Загрузить' }));
    expect(second.container.querySelector('[data-ss="library-status"]')?.textContent).toContain('План загружен');
  });

  it('план исчез из хранилища → «План не найден в хранилище», onLoad не вызван', () => {
    expect(saveStrengthSportPlan(mkStoredPlan('p-missing'))).toBe(true);
    const onLoad = vi.fn();
    const { container } = render(<StrengthPlansLibraryCard onLoad={onLoad} />);
    openSectionByTitle(container, 'Сохранённые планы');
    localStorage.removeItem('he_strength_sport_plans_v1');
    const item = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    fireEvent.click(within(item).getByRole('button', { name: 'Загрузить' }));
    expect(onLoad).not.toHaveBeenCalled();
    expect(container.querySelector('[data-ss="library-status"]')?.textContent).toContain('План не найден в хранилище');
  });

  it('длинное имя переносится (overflowWrap/maxWidth/wordBreak), кнопки и инпут ≥44px', () => {
    const longName = 'О'.repeat(80);
    expect(saveStrengthSportPlan(mkStoredPlan('p-long', longName))).toBe(true);
    const { container } = render(<StrengthPlansLibraryCard />);
    openSectionByTitle(container, 'Сохранённые планы');
    const badge = Array.from(container.querySelectorAll('span')).find((s) => s.textContent === longName) as
      HTMLElement | undefined;
    expect(badge).toBeTruthy();
    expect(badge!.style.maxWidth).toBe('100%');
    expect(badge!.style.wordBreak).toBe('break-word');
    expect(badge!.style.overflowWrap || badge!.getAttribute('style') || '').toContain('anywhere');
    const item = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    const loadBtn = within(item).getByRole('button', { name: 'Загрузить' }) as HTMLButtonElement;
    expect(parseFloat(loadBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(within(item).getByRole('button', { name: 'Переименовать' }));
    const input = screen.getByLabelText('Название плана') as HTMLInputElement;
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
});

function remindersPlan(): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    startDate: '2027-01-04',
    competitionDate: '2027-01-20',
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
  } as any);
}

describe('StrengthRemindersCard: ошибка syncImpl видима и не unhandled', () => {
  it('syncImpl бросает → статус error с role=status и текстом ошибки', async () => {
    const plan = remindersPlan();
    const syncImpl = vi.fn(async () => {
      throw new Error('boom');
    });
    const { container } = render(<StrengthRemindersCard plan={plan} syncImpl={syncImpl as any} />);
    openSectionByTitle(container, 'Напоминания');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Включить напоминания' }));
    });
    const status = container.querySelector('[data-reminders-status="error"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.textContent || '').toContain('Не удалось включить напоминания (ошибка)');
    expect(status!.getAttribute('role')).toBe('status');
    expect(status!.getAttribute('aria-live')).toBe('polite');
  });
});

describe('StrengthTechniqueCard / StrengthCueLibraryCard / StrengthTrendsCard: честное копирование', () => {
  it('TechniqueCard: reject → «Не удалось скопировать», кнопка не зависает в «Скопировано»', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const { container } = render(<StrengthTechniqueCard exerciseId="back_squat" />);
      fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Копировать технику' }));
      await waitFor(() => {
        const st = container.querySelector('[data-copy-status]');
        expect(st?.textContent).toBe('Не удалось скопировать');
      });
      expect(container.querySelector('[data-copy-status]')?.getAttribute('role')).toBe('status');
      expect(screen.getByRole('button', { name: 'Копировать технику' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Скопировано' })).toBeNull();
    } finally {
      restoreClipboard(orig);
    }
  });

  it('CueLibraryCard: reject → «Не удалось скопировать», resolve → «Скопировано»', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const { container } = render(<StrengthCueLibraryCard />);
      fireEvent.click(screen.getByRole('button', { name: /ошибка → причина → cue → дрилл/i }));
      const first = container.querySelector('[data-cue-id]') as HTMLElement;
      const failBtn = within(first).getByRole('button', { name: 'Копировать cue' });
      fireEvent.click(failBtn);
      await waitFor(() => {
        expect(first.querySelector('[data-copy-status]')?.textContent).toBe('Не удалось скопировать');
      });
      expect(within(first).getByRole('button', { name: 'Копировать cue' })).toBeTruthy();
      expect(within(first).queryByRole('button', { name: 'Скопировано' })).toBeNull();

      setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
      fireEvent.click(within(first).getByRole('button', { name: 'Копировать cue' }));
      await waitFor(() => {
        expect(first.querySelector('[data-copy-status]')?.textContent).toBe('Скопировано');
      });
      expect(within(first).getByRole('button', { name: 'Скопировано' })).toBeTruthy();
    } finally {
      restoreClipboard(orig);
    }
  });

  it('TrendsCard: статус data-trends-copy-status по факту (reject → ошибка, resolve → «Скопировано»)', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const { container } = render(<StrengthTrendsCard plan={null} />);
      openSectionByTitle(container, 'Тренды восстановления');
      fireEvent.click(screen.getByRole('button', { name: 'Копировать тренды' }));
      await waitFor(() => {
        const st = container.querySelector('[data-trends-copy-status]');
        expect(st?.textContent).toBe('Не удалось скопировать');
      });
      expect(container.querySelector('[data-trends-copy-status]')?.getAttribute('role')).toBe('status');

      setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
      fireEvent.click(screen.getByRole('button', { name: 'Копировать тренды' }));
      await waitFor(() => {
        expect(container.querySelector('[data-trends-copy-status]')?.textContent).toBe('Скопировано');
      });
    } finally {
      restoreClipboard(orig);
    }
  });
});

describe('StrengthPelvicFloorCard: role=status и взаимоисключающие сообщения', () => {
  it('ошибка и успех сохранения — role=status/aria-live, не показываются одновременно', () => {
    const { container } = render(<StrengthPelvicFloorCard />);
    fireEvent.click(screen.getByRole('button', { name: /Тазовое дно/ }));
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    fireEvent.click(container.querySelector('[data-pelvic-level="2"]') as HTMLElement);
    const err = container.querySelector('[data-pelvic-save-error]');
    expect(err).toBeTruthy();
    expect(err!.getAttribute('role')).toBe('status');
    expect(err!.getAttribute('aria-live')).toBe('polite');
    expect(container.querySelector('[data-pelvic-saved]')).toBeNull();
    spy.mockRestore();

    fireEvent.click(container.querySelector('[data-pelvic-level="1"]') as HTMLElement);
    const saved = container.querySelector('[data-pelvic-saved]');
    expect(saved).toBeTruthy();
    expect(saved!.getAttribute('role')).toBe('status');
    expect(container.querySelector('[data-pelvic-save-error]')).toBeNull();
  });
});
