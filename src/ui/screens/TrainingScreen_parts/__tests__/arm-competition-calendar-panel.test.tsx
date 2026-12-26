import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { saveTextFileApk } from '../../../../core/apk-share';
import { setLocale } from '../../../../data/interactions-labels';
import { ArmCompetitionCalendarPanel, ARM_COMPETITION_EVENTS_KEY } from '../arm-competition-calendar-panel';

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async () => 'saved'),
  saveCsvApk: vi.fn(async () => 'saved'),
  shareOutcomeLabel: vi.fn(() => 'сохранено'),
}));

const CUSTOM_EVENTS_KEY = ARM_COMPETITION_EVENTS_KEY;

describe('ArmCompetitionCalendarPanel — календарь стартов, ICS и weight-cut guard', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    vi.mocked(saveTextFileApk).mockClear();
    act(() => setLocale('ru'));
  });

  it('показывает справочный ЧМ WAF 2026 с отсчётом, окном взвешивания 24–30 ч и +1 категорией', () => {
    const { container } = render(<ArmCompetitionCalendarPanel initialFromIso="2026-10-01" />);
    expect(container.querySelector('[data-arm="competition-calendar"]')).toBeTruthy();
    const text = container.textContent || '';
    expect(text).toContain('WAF World Armwrestling Championships 2026');
    expect(text).toContain('Нью-Дели');
    expect(text).toContain('24–30');
    expect(text).toContain('+1');
    const weigh = container.querySelector('[data-arm="calendar-weighin"]')?.textContent || '';
    expect(weigh).toMatch(/Взвешивание/);
    const countdown = container.querySelector('[data-arm="calendar-countdown"]')?.textContent || '';
    expect(countdown).toMatch(/До старта \d+ дн\./);
    // Официальный старт не редактируется пользователем (нет кнопки удаления).
    expect(container.querySelector('[data-event-id="waf-worlds-2026"] button')).toBeNull();
  });

  it('добавляет локальный старт 2027, переносит дату и удаляет с сохранением в Storage', () => {
    const { container } = render(<ArmCompetitionCalendarPanel initialFromIso="2026-12-26" />);
    fireEvent.change(screen.getByLabelText('Название старта'), { target: { value: 'Кубок города' } });
    fireEvent.change(screen.getByLabelText('Дата старта нового события') as HTMLElement, {
      target: { value: '2027-03-15' },
    });
    fireEvent.change(screen.getByLabelText('Город или место старта'), { target: { value: 'Владивосток' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить старт' }));
    expect(container.textContent).toContain('Кубок города');
    const stored = JSON.parse(localStorage.getItem(CUSTOM_EVENTS_KEY) || '[]');
    expect(Array.isArray(stored)).toBe(true);
    expect(stored[0].name).toBe('Кубок города');
    expect(stored[0].startIso).toBe('2027-03-15');

    const dateInput = screen.getByLabelText('Дата старта: Кубок города') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2027-04-01' } });
    expect(container.textContent).toContain('фазы пересчитаны');
    const updated = JSON.parse(localStorage.getItem(CUSTOM_EVENTS_KEY) || '[]');
    expect(updated[0].startIso).toBe('2027-04-01');

    fireEvent.click(screen.getByRole('button', { name: 'Удалить старт: Кубок города' }));
    expect(container.querySelector('[data-event-id^="custom-"]')).toBeNull();
    expect(container.querySelectorAll('[data-arm="calendar-event"]').length).toBe(1);
    expect(JSON.parse(localStorage.getItem(CUSTOM_EVENTS_KEY) || '[]')).toEqual([]);
  });

  it('отклоняет пустое название и некорректную дату', () => {
    const { container } = render(<ArmCompetitionCalendarPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Добавить старт' }));
    expect(container.textContent).toContain('Укажите название старта');
    fireEvent.change(screen.getByLabelText('Название старта'), { target: { value: 'Тест' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить старт' }));
    expect(container.textContent).toContain('Укажите дату старта');
    expect(localStorage.getItem(CUSTOM_EVENTS_KEY)).toBeNull();
  });

  it('гейт весогонки: <18 без наблюдения заблокирован, запрещённый метод блокирует, красный флаг → к врачу', () => {
    const { container } = render(<ArmCompetitionCalendarPanel initialFromIso="2026-10-01" />);
    const root = container.querySelector('[data-arm="weight-cut-guard"]')!;
    expect(root).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Возраст для гейта весогонки'), { target: { value: '16' } });
    fireEvent.change(screen.getByLabelText('Текущий вес для расчёта сгонки'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Целевой вес для расчёта сгонки'), { target: { value: '59.2' } });
    let result = container.querySelector('[data-arm="weight-cut-result"]');
    expect(result?.getAttribute('data-status')).toBe('blocked_minor');
    expect(result?.textContent || '').toMatch(/заблок/i);

    fireEvent.click(screen.getByRole('button', { name: 'Наблюдение врача/тренера' }));
    fireEvent.click(screen.getByRole('button', { name: 'Согласие родителей (для <18)' }));
    result = container.querySelector('[data-arm="weight-cut-result"]');
    expect(result?.getAttribute('data-status')).not.toBe('blocked_minor');

    fireEvent.click(screen.getByRole('button', { name: 'Сауна / парная' }));
    result = container.querySelector('[data-arm="weight-cut-result"]');
    expect(result?.getAttribute('data-status')).toBe('blocked_unsafe');

    fireEvent.click(screen.getByRole('button', { name: /Головокружение/ }));
    expect(root.textContent || '').toMatch(/к врачу/i);
  });

  it('экспортирует ICS и импортирует ICS с событиями и напоминанием о взвешивании', async () => {
    const { container } = render(<ArmCompetitionCalendarPanel initialFromIso="2026-12-26" />);
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт ICS (TZID/VTODO)' }));
    await waitFor(() => expect(screen.getByText(/ICS стартов: сохранено/)).toBeTruthy());
    expect(vi.mocked(saveTextFileApk)).toHaveBeenCalled();
    const icsText = String(vi.mocked(saveTextFileApk).mock.calls[0][1]);
    expect(icsText).toContain('TZID=Asia/Kolkata');
    expect(icsText).toContain('BEGIN:VTODO');

    const icsFile = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:ics-spring-cup@example',
      'DTSTART;VALUE=DATE:20270410',
      'SUMMARY:Spring Cup',
      'LOCATION:Tokyo',
      'END:VEVENT',
      'BEGIN:VTODO',
      'SUMMARY:Weigh-in',
      'END:VTODO',
      'END:VCALENDAR',
    ].join('\r\n');
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const file = new File([icsFile], 'events.ics', { type: 'text/calendar' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(container.textContent).toContain('Импортировано стартов из ICS: 1'));
    expect(container.textContent).toContain('Spring Cup');
    expect(container.textContent).toContain('напоминаний о взвешивании: 1');
    expect(JSON.parse(localStorage.getItem(CUSTOM_EVENTS_KEY) || '[]').length).toBe(1);
  });

  it('без будущего старта недели до взвешивания вводятся вручную', () => {
    const { container } = render(<ArmCompetitionCalendarPanel />);
    fireEvent.change(screen.getByLabelText('Возраст для гейта весогонки'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Текущий вес для расчёта сгонки'), { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('Целевой вес для расчёта сгонки'), { target: { value: '85' } });
    fireEvent.change(screen.getByLabelText('Недель до взвешивания'), { target: { value: '10' } });
    const result = container.querySelector('[data-arm="weight-cut-result"]');
    expect(result?.getAttribute('data-status')).toBe('caution');
    expect(result?.textContent || '').toContain('0.56');
  });

  it('EN-локаль переводит календарь и блок весогонки', () => {
    act(() => setLocale('en'));
    try {
      render(<ArmCompetitionCalendarPanel initialFromIso="2026-10-01" />);
      expect(screen.getByText('Competition calendar')).toBeTruthy();
      expect(screen.getByText('Add your own meet')).toBeTruthy();
      expect(screen.getByText('Weight cut and safety (WAF 2026)')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Add event' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Export ICS (TZID/VTODO)' })).toBeTruthy();
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('EN-локаль: guard-результат, дисклеймер, источники и красные флаги блока весогонки на EN без RU-утечек', () => {
    act(() => setLocale('en'));
    try {
      const { container } = render(<ArmCompetitionCalendarPanel initialFromIso="2026-10-01" />);
      const root = container.querySelector('[data-arm="weight-cut-guard"]') as HTMLElement;
      expect(root).toBeTruthy();
      expect(root.textContent).toContain('Weight cut and safety (WAF 2026)');
      expect(root.textContent).toContain('Safety gate: under 18');
      expect(root.textContent).toContain('Prohibited methods');
      expect(root.textContent).toContain('Sauna / steam room');
      expect(root.textContent).toContain('For athletes under 18 (juniors/adolescents)');
      expect(root.textContent).toContain('This is not medical advice and not an armwrestling standard');
      expect(root.textContent).toContain('WAF 2026 Rules PDF (§1.4, verified 26.12.2026)');
      expect(root.textContent).toContain('Observational anchors, NOT a target and NOT a safe threshold');
      expect(root.textContent).toContain('Calendar sources and disclaimer');
      expect(root.textContent).toContain('The calendar is for reference: confirm dates, venue, times and rules');
      // календарные EN-обёртки движка (WAF §1.4.7 warning, окно взвешивания, локация)
      expect(container.textContent).toContain(
        'WAF §1.4.7 (multiple classifications, Masters/Senior): interpretation is disputed',
      );
      expect(container.textContent).toContain(
        '24–30 h before start; weigh-in to zero (no clothing allowance); +1 weight class up',
      );
      expect(container.textContent).toContain('New Delhi');

      fireEvent.change(screen.getByLabelText('Age for the weight-cut gate'), { target: { value: '16' } });
      fireEvent.change(screen.getByLabelText('Current weight for the cut calculation'), { target: { value: '60' } });
      fireEvent.change(screen.getByLabelText('Target weight for the cut calculation'), { target: { value: '59.2' } });

      let result = container.querySelector('[data-arm="weight-cut-result"]') as HTMLElement;
      expect(result.getAttribute('data-status')).toBe('blocked_minor');
      expect(result.textContent).toContain('Weight cut for under 18 blocked');
      expect(result.textContent).toContain('doctor supervision is not confirmed');
      expect(result.textContent).toContain('parent/guardian consent is not confirmed');
      expect(result.textContent).not.toMatch(/заблок/i);
      expect(result.textContent).not.toMatch(/Темп/i);
      expect(result.textContent).not.toMatch(/обсудите с врачом/i);
      expect(result.textContent).not.toMatch(/[а-яё]/i);
      const note = container.querySelector('[data-arm="weight-cut-note"]')?.textContent || '';
      expect(note).toContain('Weight cut for under 18 blocked');
      expect(note).toMatch(/threshold 0\.5%\/wk \(practical app gate\)/);
      expect(note).toMatch(/no cut|rate \d/);
      expect(note).not.toMatch(/[а-яё]/i);

      fireEvent.click(screen.getByRole('button', { name: 'Doctor/coach supervision' }));
      fireEvent.click(screen.getByRole('button', { name: 'Parental consent (under 18)' }));
      result = container.querySelector('[data-arm="weight-cut-result"]') as HTMLElement;
      expect(result.getAttribute('data-status')).toBe('caution');
      expect(result.textContent).toContain('Weight cut for under 18 with care');
      expect(result.textContent).toContain('stop and see a doctor');
      expect(result.textContent).toMatch(/Rate 0\.33%\/wk is within the practical gate of 0\.5%\/wk for under 18/);
      expect(result.textContent).not.toMatch(/осторожн/i);
      expect(result.textContent).not.toMatch(/[а-яё]/i);

      fireEvent.click(screen.getByRole('button', { name: 'Sauna / steam room' }));
      result = container.querySelector('[data-arm="weight-cut-result"]') as HTMLElement;
      expect(result.getAttribute('data-status')).toBe('blocked_unsafe');
      expect(result.textContent).toContain('Weight cut for under 18 blocked: prohibited methods');
      expect(result.textContent).toContain('prohibited for under 18');
      expect(result.textContent).toContain('Sauna / steam room');
      expect(result.textContent).not.toMatch(/[а-яё]/i);

      fireEvent.click(screen.getByRole('button', { name: 'Dizziness or fainting' }));
      expect(root.textContent).toContain('stop cutting/training and see a doctor; this is not a diagnosis.');
      expect(root.textContent).not.toMatch(/обратиться к врачу/i);
      expect(root.textContent).not.toMatch(/не диагноз/i);
      expect(root.textContent || '').not.toMatch(/[а-яё]/i);
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('RU-дефолт: блок весогонки и guard-результат по-прежнему на RU; переключение локали реактивно', () => {
    const { container } = render(<ArmCompetitionCalendarPanel initialFromIso="2026-10-01" />);
    fireEvent.change(screen.getByLabelText('Возраст для гейта весогонки'), { target: { value: '16' } });
    fireEvent.change(screen.getByLabelText('Текущий вес для расчёта сгонки'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Целевой вес для расчёта сгонки'), { target: { value: '59.2' } });

    let root = container.querySelector('[data-arm="weight-cut-guard"]') as HTMLElement;
    let result = container.querySelector('[data-arm="weight-cut-result"]') as HTMLElement;
    expect(result.getAttribute('data-status')).toBe('blocked_minor');
    expect(result.textContent).toContain('Сгонка для <18 заблокирована');
    expect(result.textContent).toContain('не подтверждено наблюдение врача');
    expect(result.textContent).toContain('не подтверждено согласие родителей/опекуна');
    const ruNote = container.querySelector('[data-arm="weight-cut-note"]')?.textContent || '';
    expect(ruNote).toContain('Сгонка для <18 заблокирована');
    expect(ruNote).toMatch(/порог 0\.5%\/нед \(практический гейт\)/);
    expect(root.textContent).toContain('Весогонка и безопасность (WAF 2026)');
    expect(root.textContent).toContain('Это не медицинская рекомендация и не норматив по армрестлингу');
    expect(root.textContent).toContain('WAF Rules & Regulations 2026, §1.4 (взвешивание)');
    expect(root.textContent).toContain('Организационные правила WAF 2026');
    expect(root.textContent).toContain('PDF (проверено 26.12.2026)');
    expect(container.textContent).toContain('WAF §1.4.7 (мульти-зачёт, Masters/Senior)');
    expect(container.textContent).toContain('24–30 ч до старта; взвешивание в ноль');
    expect(container.textContent).toContain('Нью-Дели');

    // реактивно: ru → en → ru через useLocale()
    act(() => setLocale('en'));
    result = container.querySelector('[data-arm="weight-cut-result"]') as HTMLElement;
    expect(result.textContent).toContain('Weight cut for under 18 blocked');
    expect(result.textContent).not.toMatch(/[а-яё]/i);
    expect(container.querySelector('[data-arm="weight-cut-guard"]')?.textContent).toContain(
      'Weight cut and safety (WAF 2026)',
    );
    expect(container.textContent).toContain('New Delhi');
    expect(container.textContent).toContain('24–30 h before start');

    act(() => setLocale('ru'));
    result = container.querySelector('[data-arm="weight-cut-result"]') as HTMLElement;
    expect(result.textContent).toContain('Сгонка для <18 заблокирована');
    root = container.querySelector('[data-arm="weight-cut-guard"]') as HTMLElement;
    expect(root.textContent).toContain('Весогонка и безопасность (WAF 2026)');
  });
});
