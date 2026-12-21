/**
 * support-diary-v2.test.tsx — UI-регрессии волны 2–4 (21.12.2026):
 * F-03 слоты доз, F-02 автосохранение/ошибка стора, F-05 импорт CSV + замена,
 * F-07 фильтр журнала, F-09/F-18/F-06 карточки статистики, F-10 баннер
 * пропущенного напоминания, F-14 EN-локаль.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { SupportDiaryView } from '../SupportDiaryView';
import { buildDiaryCsv } from '../support-diary-logic';
import { loadSupReminderState } from '../../../../core/support-reminders';
import { setLocale } from '../../../../data/interactions-labels';

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysAgoStr(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('support diary v2 UI', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
    setLocale('ru');
    localStorage.setItem('he_support_plan_result', JSON.stringify(['plan_a']));
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
    setLocale('ru');
    vi.restoreAllMocks();
  });

  it('F-03: слоты доз добавляются, переключаются, считаются 1/2 и удаляются', () => {
    const { getByText, getByLabelText, container } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('plan_a').closest('button') as HTMLButtonElement);
    fireEvent.click(getByText('＋ 🌅 Утро'));
    let stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored[0].substances.plan_a.taken).toBe(true);
    expect(stored[0].substances.plan_a.doses).toEqual([{ slot: 'morning', taken: true }]);

    fireEvent.click(getByText('＋ 🌆 Вечер'));
    stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored[0].substances.plan_a.doses).toEqual([
      { slot: 'morning', taken: true },
      { slot: 'evening', taken: false },
    ]);
    expect(getByText('1/2')).toBeTruthy();

    fireEvent.click(getByText(/○ 🌆 Вечер/));
    stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored[0].substances.plan_a.doses.every((d: { taken: boolean }) => d.taken)).toBe(true);
    expect(getByText('2/2')).toBeTruthy();

    fireEvent.click(getByLabelText('Убрать слот Вечер'));
    stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored[0].substances.plan_a.doses).toEqual([{ slot: 'morning', taken: true }]);
    expect(container.textContent).toContain('plan_a');
  });

  it('F-02: автосохранение заметок по debounce и индикатор статуса', async () => {
    const { getByPlaceholderText, getByText } = render(<SupportDiaryView s={{}} />);
    const ta = getByPlaceholderText('Самочувствие, особенности приёма, наблюдения…') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'автосейв заметки' } });
    expect(getByText(/Есть несохранённые изменения/)).toBeTruthy();
    await waitFor(
      () => {
        const stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
        const today = stored.find((e: { date: string }) => e.date === todayStr());
        expect(today?.notes).toBe('автосейв заметки');
        expect(getByText('✅ Сохранено')).toBeTruthy();
      },
      { timeout: 2500 },
    );
  });

  it('F-02: pagehide досохраняет черновик напрямую', () => {
    const { getByPlaceholderText } = render(<SupportDiaryView s={{}} />);
    const ta = getByPlaceholderText('Самочувствие, особенности приёма, наблюдения…') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'закрытие вкладки' } });
    fireEvent(window, new Event('pagehide'));
    const stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored.find((e: { date: string }) => e.date === todayStr())?.notes).toBe('закрытие вкладки');
  });

  it('F-15: ошибка записи в localStorage показывает честный баннер', async () => {
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_support_diary') throw new Error('QuotaExceededError');
      return original(key, value);
    });
    const { getByText } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('Отлично'));
    await waitFor(() => {
      expect(getByText(/Не удалось сохранить дневник: хранилище недоступно или переполнено/)).toBeTruthy();
    });
    expect(getByText('Повторить')).toBeTruthy();
  });

  it('F-05: импорт CSV (merge) и режим замены дневника', async () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: '2026-12-18', substances: { plan_a: { taken: true } } }]),
    );
    const csv = buildDiaryCsv([
      { date: '2026-12-19', substances: { plan_a: { taken: true, dose: '100 мг' } }, notes: 'из csv' },
      { date: '2026-12-20', substances: {}, notes: 'день без веществ' },
    ]);
    const { container, getByText } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('📊 История'));
    const input = container.querySelector('input[accept*=".csv"]') as HTMLInputElement;
    expect(input, 'csv file input').not.toBeNull();
    fireEvent.change(input, { target: { files: [new File(['\uFEFF' + csv], 'diary.csv', { type: 'text/csv' })] } });
    await waitFor(
      () => {
        expect(container.textContent).toContain('Импорт CSV завершён');
      },
      { timeout: 3000 },
    );
    let stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored.map((e: { date: string }) => e.date).sort()).toEqual(['2026-12-18', '2026-12-19', '2026-12-20']);
    expect(stored.find((e: { date: string }) => e.date === '2026-12-19').notes).toBe('из csv');

    // режим полной замены
    const replaceBtn = container.querySelector('[data-sup-import-replace]') as HTMLButtonElement;
    fireEvent.click(replaceBtn);
    expect(replaceBtn.getAttribute('aria-checked')).toBe('true');
    const csv2 = buildDiaryCsv([{ date: '2026-12-25', substances: { plan_a: { taken: false } } }]);
    fireEvent.change(input, { target: { files: [new File([csv2], 'replace.csv', { type: 'text/csv' })] } });
    await waitFor(
      () => {
        stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
        expect(stored.map((e: { date: string }) => e.date)).toEqual(['2026-12-25']);
      },
      { timeout: 3000 },
    );
  });

  it('F-07: фильтр журнала негативного опыта', () => {
    localStorage.setItem(
      'he_autocalc_state',
      JSON.stringify({
        journal: {
          negative: [
            { substanceId: 'custom_Магний', symptom: 'Тошнота', comment: 'утро' },
            { substanceId: 'custom_Цинк', symptom: 'Сыпь', comment: 'кожа' },
          ],
        },
      }),
    );
    const { getByPlaceholderText, queryByText, getByText } = render(<SupportDiaryView s={{}} />);
    expect(getByText(/Магний/)).toBeTruthy();
    expect(getByText(/Цинк/)).toBeTruthy();
    const search = getByPlaceholderText('🔍 Поиск по журналу…');
    fireEvent.change(search, { target: { value: 'цинк' } });
    expect(getByText(/Цинк/)).toBeTruthy();
    expect(queryByText(/Магний/)).toBeNull();
  });

  it('F-09/F-18/F-06: карточки 30-дневной динамики, недельной цели и выбора диапазона отчёта', () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        { date: daysAgoStr(1), substances: { plan_a: { taken: true } } },
        { date: todayStr(), substances: { plan_a: { taken: true } }, mood: 5 },
      ]),
    );
    const { getByText, container } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('📈 Статистика'));
    const insights = container.querySelector('[data-sup="insights-30d"]') as HTMLElement;
    expect(insights, 'insights card').not.toBeNull();
    expect(insights.textContent).toContain('Старт отслеживания');
    const goal = container.querySelector('[data-sup="weekly-goal"]') as HTMLElement;
    expect(goal.textContent).toContain('Недельная цель');
    const rangeBtn = container.querySelector('[data-sup-report-range="7"]') as HTMLButtonElement;
    expect(rangeBtn).not.toBeNull();
    fireEvent.click(rangeBtn);
    expect(rangeBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('F-10: баннер пропущенного напоминания показывается и закрывается на сегодня', () => {
    const past = new Date(Date.now() - 5 * 60000);
    const hhmm = `${String(past.getHours()).padStart(2, '0')}:${String(past.getMinutes()).padStart(2, '0')}`;
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: hhmm, smartEnabled: false, smartTime: '08:00' }),
    );
    const { container, getByText } = render(<SupportDiaryView s={{}} />);
    const banner = container.querySelector('[data-sup="missed-reminder-banner"]');
    expect(banner, 'missed reminder banner').not.toBeNull();
    fireEvent.click(getByText('Скрыть'));
    expect(container.querySelector('[data-sup="missed-reminder-banner"]')).toBeNull();
    expect(loadSupReminderState().dismissedDate).toBe(todayStr());
  });

  it('F-10: если план на сегодня уже выполнен — баннер не показывается', () => {
    const past = new Date(Date.now() - 5 * 60000);
    const hhmm = `${String(past.getHours()).padStart(2, '0')}:${String(past.getMinutes()).padStart(2, '0')}`;
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: hhmm, smartEnabled: false, smartTime: '08:00' }),
    );
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: todayStr(), substances: { plan_a: { taken: true } } }]),
    );
    const { container } = render(<SupportDiaryView s={{}} />);
    expect(container.querySelector('[data-sup="missed-reminder-banner"]')).toBeNull();
  });

  it('F-17: напоминания по слотам — время задаёт пользователь, сохраняется и очищается', () => {
    const { getByText, container } = render(<SupportDiaryView s={{}} />);
    const toggle = container.querySelector('[data-sup-slot-reminders-toggle]') as HTMLButtonElement;
    expect(toggle, 'slot reminders toggle').not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-sup-slot-time]')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const inputs = Array.from(container.querySelectorAll('[data-sup-slot-time]')) as HTMLInputElement[];
    expect(inputs.length).toBe(4);
    expect(inputs.every((i) => i.type === 'time')).toBe(true);

    const morning = container.querySelector('[data-sup-slot-time="morning"]') as HTMLInputElement;
    fireEvent.change(morning, { target: { value: '07:15' } });
    let stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.slotReminders).toEqual({ morning: '07:15' });
    expect(stored.enabled).toBe(false);
    expect(getByText('вкл: 1')).toBeTruthy();

    const evening = container.querySelector('[data-sup-slot-time="evening"]') as HTMLInputElement;
    fireEvent.change(evening, { target: { value: '21:40' } });
    stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.slotReminders).toEqual({ morning: '07:15', evening: '21:40' });

    // очистка значения выключает слот и убирает пустой объект из стора
    fireEvent.change(morning, { target: { value: '' } });
    fireEvent.change(evening, { target: { value: '' } });
    stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.slotReminders).toBeUndefined();
    expect(toggle.textContent).toContain('выкл');
  });

  it('F-14: EN-локаль переводит вкладки/заголовки/кнопки без изменения RU-данных', () => {
    setLocale('en');
    const { container, getByText } = render(<SupportDiaryView s={{}} />);
    expect(getByText('📋 Today')).toBeTruthy();
    expect(container.textContent).toContain('7-day compliance');
    expect(container.textContent).not.toContain('Комплаентность за 7 дней');
    fireEvent.click(getByText('📊 History'));
    expect(container.textContent).toContain('Import CSV');
    expect(container.textContent).toContain('Import JSON');
    // данные-ключи (план) не переводятся
    expect(localStorage.getItem('he_support_plan_result')).toBe(JSON.stringify(['plan_a']));
  });
});
