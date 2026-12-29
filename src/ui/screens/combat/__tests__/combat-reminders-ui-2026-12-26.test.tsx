/**
 * combat-reminders-ui-2026-12-26.test.tsx — P1-2: настройки окон напоминаний в
 * карточке журнала боёв, честный статус планирования (web preview), выгрузка
 * .ics через apk-share и 44px тапы.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { CbFightJournalCard } from '../cb-fight-journal-card';
import {
  COMBAT_REMINDER_SCHEDULE_KEY,
  COMBAT_REMINDER_SETTINGS_KEY,
} from '../../../../engines/combat/combat-reminders';
import { COMBAT_FIGHTS_KEY } from '../../../../engines/combat/combat-fight-journal';
import { localIsoDate, localIsoDateOffset } from '../../../../core/local-date';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { setLocale } from '../combat-i18n';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const share = vi.hoisted(() => ({ saveTextFileApk: vi.fn() }));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, saveTextFileApk: share.saveTextFileApk };
});

const ROOT = resolve(__dirname, '../../../../..');
const CARD = readFileSync(resolve(ROOT, 'src/ui/screens/combat/cb-fight-journal-card.tsx'), 'utf8');

const PLAN = {
  id: 'cb_ui_rem',
  discipline: 'mma',
  goal: 'camp',
  level: 'intermediate',
  weeks: 6,
  patternId: 'combat_3',
  rationale: [],
  weeksData: [],
  inputSnapshot: {
    discipline: 'mma',
    goal: 'camp',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    fightDate: localIsoDateOffset(10),
    taperWeeks: 1,
    weightCutProtocol: { weighInType: 'day_before_24h' },
  },
} as unknown as CombatPlan;

const noFightPlan = () =>
  ({
    ...PLAN,
    inputSnapshot: { ...(PLAN.inputSnapshot as any), fightDate: undefined },
  }) as CombatPlan;

const renderCard = () => render(<CbFightJournalCard plan={PLAN} />);

const resetDesktopPlatform = () => {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  resetAppPlatformCache();
};

beforeEach(() => {
  cleanup();
  resetDesktopPlatform();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  share.saveTextFileApk.mockReset();
  share.saveTextFileApk.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  resetDesktopPlatform();
  setLocale('ru');
});

describe('P1-2: настройки окон напоминаний', () => {
  it('окна 7/3/1/день/выкл, aria-pressed, 44px и сохранение настроек', () => {
    const { container } = renderCard();
    const block = container.querySelector('[data-cb="fight-reminder-settings"]') as HTMLElement;
    expect(block).toBeTruthy();
    const group = within(block).getByRole('group', { name: 'Окно напоминаний' });
    const buttons = Array.from(group.querySelectorAll('button'));
    expect(buttons).toHaveLength(5);
    for (const b of buttons) {
      expect((b as HTMLElement).style.minHeight).toBe('44px');
    }
    for (const days of ['7', '3', '1', '0']) {
      expect(
        group.querySelector(`[data-cb="fight-reminder-window"][data-window="${days}"]`)?.getAttribute('aria-pressed'),
      ).toBe('true');
    }
    const off = group.querySelector('[data-cb="fight-reminder-off"]') as HTMLButtonElement;
    expect(off.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(off);
    expect(off.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem(COMBAT_REMINDER_SETTINGS_KEY) || 'null')).toEqual({
      enabled: false,
      leadDays: [],
      hour: 9,
    });
    for (const days of ['7', '3', '1', '0']) {
      expect(
        group.querySelector(`[data-cb="fight-reminder-window"][data-window="${days}"]`)?.getAttribute('aria-pressed'),
      ).toBe('false');
    }
    expect(container.querySelector('[data-cb="fight-reminder-hint"]')!.textContent).toContain('Напоминания выключены');

    const btn3 = group.querySelector('[data-cb="fight-reminder-window"][data-window="3"]') as HTMLButtonElement;
    fireEvent.click(btn3);
    expect(btn3.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem(COMBAT_REMINDER_SETTINGS_KEY) || 'null')).toEqual({
      enabled: true,
      leadDays: [3],
      hour: 9,
    });

    fireEvent.click(group.querySelector('[data-cb="fight-reminder-window"][data-window="0"]')!);
    expect(JSON.parse(localStorage.getItem(COMBAT_REMINDER_SETTINGS_KEY) || 'null')).toEqual({
      enabled: true,
      leadDays: [3, 0],
      hour: 9,
    });
  });

  it('«Запланировать напоминания» в вебе: честный статус, расписание в localStorage, кнопка становится «Обновить»', async () => {
    const { container } = renderCard();
    const scheduleBtn = container.querySelector('[data-cb="fight-reminder-schedule"]') as HTMLButtonElement;
    expect(scheduleBtn.textContent).toBe('Запланировать напоминания');
    expect(scheduleBtn.style.minHeight).toBe('44px');

    fireEvent.click(scheduleBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-cb="fight-reminder-status"]')).toBeTruthy();
    });
    const status = container.querySelector('[data-cb="fight-reminder-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('В вебе системные уведомления не отправляются');
    expect(status.textContent).toContain('.ics');

    const saved = JSON.parse(localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY) || 'null');
    expect(saved).toBeTruthy();
    expect(saved.version).toBe(1);
    expect(saved.todayIso).toBe(localIsoDate());
    expect(saved.reminders.length).toBeGreaterThan(0);
    expect(saved.settings).toEqual({ enabled: true, leadDays: [7, 3, 1, 0], hour: 9 });

    await waitFor(() => {
      expect((container.querySelector('[data-cb="fight-reminder-schedule"]') as HTMLButtonElement).textContent).toBe(
        'Обновить',
      );
    });
    expect(container.querySelector('[data-cb="fight-reminder-saved"]')?.textContent).toContain(
      'Сохранённое расписание',
    );
    expect(container.querySelector('[data-cb="fight-reminder-next"]')?.textContent).toContain('Ближайшее:');
  }, 15000);

  it('«Скачать напоминания .ics»: saveTextFileApk с text/calendar и честный статус', async () => {
    const { container } = renderCard();
    const icsBtn = container.querySelector('[data-cb="fight-reminder-ics"]') as HTMLButtonElement;
    expect(icsBtn.style.minHeight).toBe('44px');
    expect(icsBtn.disabled).toBe(false);

    fireEvent.click(icsBtn);
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const [filename, text, mime] = share.saveTextFileApk.mock.calls[0] as unknown as [string, string, string];
    expect(filename).toMatch(/^combat-reminders-\d{4}-\d{2}-\d{2}\.ics$/);
    expect(mime).toBe('text/calendar');
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain('BEGIN:VEVENT');
    expect(text).toContain('BEGIN:VALARM');
    expect(text).not.toContain('undefined');

    await waitFor(() => {
      expect(container.querySelector('[data-cb="fight-reminder-status"]')?.textContent).toContain('.ics сохранён');
    });
    expect(container.querySelector('[data-cb="fight-reminder-status"]')?.textContent).toContain(filename);
  }, 15000);

  it('выкл + планирование: расписание пустое, статус честный, .ics недоступен', async () => {
    const { container } = renderCard();
    fireEvent.click(container.querySelector('[data-cb="fight-reminder-off"]')!);
    const icsBtn = container.querySelector('[data-cb="fight-reminder-ics"]') as HTMLButtonElement;
    expect(icsBtn.disabled).toBe(true);

    fireEvent.click(container.querySelector('[data-cb="fight-reminder-schedule"]')!);
    await waitFor(() => {
      expect(container.querySelector('[data-cb="fight-reminder-status"]')?.textContent).toContain('выключены');
    });
    const saved = JSON.parse(localStorage.getItem(COMBAT_REMINDER_SCHEDULE_KEY) || 'null');
    expect(saved.reminders).toEqual([]);
    expect(saved.settings).toEqual({ enabled: false, leadDays: [], hour: 9 });
    expect(container.querySelector('[data-cb="fight-reminder-hint"]')!.textContent).toContain('Напоминания выключены');
  }, 15000);

  it('на Windows desktop подсказка про планировщик Windows вместо APK/веба (RU и EN)', () => {
    (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
    resetAppPlatformCache();
    const { container } = renderCard();
    const hint = container.querySelector('[data-cb="fight-reminder-hint"]') as HTMLElement;
    expect(hint.textContent).toContain('Будущих напоминаний:');
    expect(hint.textContent).toContain('планировщик Windows');
    expect(hint.textContent).not.toContain('В APK');
    expect(hint.textContent).not.toContain('в вебе');
    cleanup();

    setLocale('en');
    const en = renderCard();
    const enHint = en.container.querySelector('[data-cb="fight-reminder-hint"]') as HTMLElement;
    expect(enHint.textContent).toContain('Upcoming reminders:');
    expect(enHint.textContent).toContain('Windows Task Scheduler');
    expect(enHint.textContent).not.toContain('In APK');
    expect(enHint.textContent).not.toContain('on the web');
  });

  it('без событий: .ics disabled и 0 напоминаний; после добавления боя окна появляются', () => {
    const { container } = render(<CbFightJournalCard plan={noFightPlan()} />);
    expect((container.querySelector('[data-cb="fight-reminder-ics"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-cb="fight-reminder-hint"]')!.textContent).toContain('Будущих напоминаний: 0');

    fireEvent.change(screen.getByLabelText('Дата боя'), { target: { value: localIsoDateOffset(12) } });
    fireEvent.change(screen.getByLabelText('Название боя'), { target: { value: 'Кубок UI' } });
    fireEvent.click(container.querySelector('[data-cb="fight-journal-add"]')!);

    expect((container.querySelector('[data-cb="fight-reminder-ics"]') as HTMLButtonElement).disabled).toBe(false);
    expect(container.querySelector('[data-cb="fight-reminder-next"]')?.textContent).toContain('Бой');
    expect(localStorage.getItem(COMBAT_FIGHTS_KEY)).toBeTruthy();
  });

  it('регрессия карточки: добавление боя → напоминание → синхронизация с годом → удаление', () => {
    const { container } = render(<CbFightJournalCard plan={noFightPlan()} />);
    const future = localIsoDateOffset(10);
    fireEvent.change(screen.getByLabelText('Дата боя'), { target: { value: future } });
    fireEvent.change(screen.getByLabelText('Название боя'), { target: { value: 'Кубок регресс' } });
    fireEvent.click(container.querySelector('[data-cb="fight-journal-add"]')!);

    const reminders = container.querySelector('[data-cb="fight-journal-reminders"]')!;
    expect(reminders.textContent).toContain('Бой: Кубок регресс');
    expect(reminders.textContent).toMatch(/через \d+ дн\./);

    fireEvent.click(container.querySelector('[data-cb="fight-journal-sync"]')!);
    const journal = container.querySelector('[data-cb="fight-journal"]')!;
    expect(journal.textContent).toContain('Бои добавлены в годовой план (ручные соревнования сохранены)');
    const annual = JSON.parse(localStorage.getItem('he_combat_annual_v1') || 'null');
    expect(
      Array.isArray(annual?.competitions) &&
        annual.competitions.some((c: any) => c.name === 'Кубок регресс' && c.date === future),
    ).toBe(true);

    fireEvent.click(container.querySelector('[data-cb="fight-journal-remove"]')!);
    expect(container.querySelector('[data-cb="fight-journal-list"]')!.textContent).not.toContain('Кубок регресс');
    expect(container.querySelector('[data-cb="fight-journal-reminders"]')!.textContent).not.toContain('Кубок регресс');
  });
});

describe('P1-2 source-guard', () => {
  it('карточка без нативных контролов/браузерных API, с data-cb хуками и saveTextFileApk', () => {
    for (const banned of [
      '<select',
      'type="checkbox"',
      "type='checkbox'",
      'window.confirm',
      'a.download',
      'window.open',
      'navigator.clipboard.writeText',
      'window.print',
    ]) {
      expect(CARD).not.toContain(banned);
    }
    for (const hook of [
      'data-cb="fight-reminder-settings"',
      'data-cb="fight-reminder-window"',
      'data-cb="fight-reminder-off"',
      'data-cb="fight-reminder-schedule"',
      'data-cb="fight-reminder-ics"',
      'data-cb="fight-reminder-status"',
    ]) {
      expect(CARD).toContain(hook);
    }
    expect(CARD).toContain('saveTextFileApk(');
    expect(CARD).toContain('buildCombatRemindersIcs(');
  });
});
