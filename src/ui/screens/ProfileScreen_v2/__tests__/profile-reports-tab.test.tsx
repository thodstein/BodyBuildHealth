/**
 * profile-reports-tab.test.tsx — «📊 Отчёты» Профиля (hero-вкладка):
 * подвкладки «Комплексный отчёт» / «Отчёты по блокам» / «Архив отчётов»;
 * переходы ведут на страницы отчётов модулей (onNavigate), архив читается из localStorage.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import {
  ProfileReportsTab,
  REPORT_SOURCES,
  readReportEntries,
  readReportSnapshot,
  reportDateIso,
} from '../ProfileReportsTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { localIsoDate } from '../../../../core/local-date';

vi.mock('../../../../engines/comprehensive-report.engine', () => ({
  generateComprehensiveReport: vi.fn(async () => ({
    meta: { userName: 'Тест', age: 30, sex: 'male', dateFrom: '2026-08-01', dateTo: '2026-08-07' },
    sections: [],
    support: {
      course: { isActive: false, startDate: '', weekCurrent: 0, weekTotal: 0, phase: '', substances: [] },
      supplements: [],
      monitoring: [],
      pillBurden: { totalSubstances: 0, pillsPerDay: 0, feasibility: 'Низкая' },
    },
    recommendations: [],
    userNotes: '',
    photos: [],
  })),
}));

beforeEach(() => {
  localStorage.clear();
});

describe('ProfileReportsTab — структура вкладки', () => {
  it('по умолчанию — комплексный отчёт', async () => {
    const { container } = render(<ProfileReportsTab />);
    expect(container.textContent).toContain('Комплексный отчёт');
  });

  it('вкладка «Отчёты по блокам» показывает список источников', () => {
    render(<ProfileReportsTab initialView="blocks" />);
    expect(screen.getAllByText(/Отчёты по блокам/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Тренер-отчёт/)).toBeTruthy();
    expect(screen.getByText(/Фарма-отчёт/)).toBeTruthy();
    expect(screen.getByText(/Отчёт по рискам/)).toBeTruthy();
    expect(screen.getByText(/Отчёт по питанию/)).toBeTruthy();
    expect(screen.getByText(/Врач-отчёт/)).toBeTruthy();
    expect(screen.getByText(/Отчёт поддержки/)).toBeTruthy();
  });

  it('клик по отчёту блока вызывает onNavigate с целевым экраном', () => {
    const spy = vi.fn();
    render(<ProfileReportsTab initialView="blocks" onNavigate={spy} />);
    fireEvent.click(screen.getByRole('button', { name: /Открыть .*Фарма-отчёт/ }));
    expect(spy).toHaveBeenCalledWith('pharma-reports');
    fireEvent.click(screen.getByRole('button', { name: /Открыть .*Отчёт по рискам/ }));
    expect(spy).toHaveBeenCalledWith('risk-reports');
  });

  it('архив пуст — сообщение', () => {
    render(<ProfileReportsTab initialView="archive" />);
    expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
  });

  it('архив показывает сохранённые отчёты из localStorage', () => {
    localStorage.setItem('he_training_report_current', JSON.stringify({ date: '2026-08-17', overallNet: 12 }));
    localStorage.setItem('he_risk_reports', JSON.stringify([{ date: '2026-08-16', overallNet: 45 }]));
    render(<ProfileReportsTab initialView="archive" />);
    expect(screen.getByRole('button', { name: /Открыть архив: Тренер-отчёт/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Открыть архив: Отчёт по рискам/ })).toBeTruthy();
    expect(screen.getByText(/17\.08\.2026/)).toBeTruthy();
  });

  it('переключение подвкладок переключает контент', () => {
    render(<ProfileReportsTab />);
    fireEvent.click(screen.getByRole('tab', { name: /Отчёты по блокам/ }));
    expect(screen.getByText(/Тренер-отчёт/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Архив отчётов/ }));
    expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
  });
});

describe('readReportEntries', () => {
  it('читает текущий отчёт и архивные ключи', () => {
    localStorage.setItem('he_risk_report_current', JSON.stringify({ date: '2026-08-17' }));
    localStorage.setItem('he_risk_reports', JSON.stringify([{ date: '2026-08-10' }, { date: '2026-08-01' }]));
    const src = REPORT_SOURCES.find((s) => s.target === 'risk-reports')!;
    expect(readReportEntries(src)).toHaveLength(3);
    expect(readReportEntries(src)[0].date).toBe('2026-08-17');
  });

  it('битые данные не роняют чтение', () => {
    localStorage.setItem('he_training_report_current', '{bad json');
    const src = REPORT_SOURCES.find((s) => s.target === 'training-analytics')!;
    expect(readReportEntries(src)).toEqual([]);
  });

  it('SecurityError из localStorage.getItem возвращает пустой список и не роняет рендер', () => {
    localStorage.setItem('he_risk_reports', JSON.stringify([{ date: '2026-08-17' }]));
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    try {
      const src = REPORT_SOURCES.find((s) => s.target === 'risk-reports')!;
      expect(() => readReportEntries(src)).not.toThrow();
      expect(readReportEntries(src)).toEqual([]);
      expect(() => render(<ProfileReportsTab initialView="archive" />)).not.toThrow();
      expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('дедуплицирует дублирующиеся ключи current/archive (support, comprehensive)', () => {
    const support = REPORT_SOURCES.find((s) => s.target === 'support-reports')!;
    localStorage.setItem('he_support_reports', JSON.stringify({ id: 's1', timestamp: 1000 }));
    expect(readReportEntries(support)).toHaveLength(1);
    localStorage.clear();

    localStorage.setItem('he_support_reports_archive', JSON.stringify([{ id: 's1', timestamp: 1000 }]));
    localStorage.setItem('he_support_reports', JSON.stringify({ id: 's1', timestamp: 1000 }));
    expect(readReportEntries(support)).toHaveLength(1);
    localStorage.clear();

    const comp = REPORT_SOURCES.find((s) => s.target === 'custom-report')!;
    localStorage.setItem('he_profile_reports', JSON.stringify([{ id: 'c1', date: '2026-08-02' }]));
    expect(readReportEntries(comp)).toHaveLength(1);
  });

  it('дедуплицирует одинаковые записи по id/timestamp/generatedAt внутри массива', () => {
    const comp = REPORT_SOURCES.find((s) => s.target === 'custom-report')!;
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        { id: 'c1', date: '2026-08-02' },
        { id: 'c1', date: '2026-08-02' },
        { timestamp: 2000, date: '2026-08-03' },
        { timestamp: 2000, date: '2026-08-03' },
        { generatedAt: '2026-08-04T10:00:00.000Z' },
        { generatedAt: '2026-08-04T10:00:00.000Z' },
      ]),
    );
    const entries = readReportEntries(comp);
    expect(entries).toHaveLength(3);
    expect(entries.map((e) => e.date || e.generatedAt)).toEqual([
      '2026-08-04T10:00:00.000Z',
      '2026-08-03',
      '2026-08-02',
    ]);
  });

  it('читает реальный текущий отчёт питания he_nutrition_report_current_ui без двойного счёта', () => {
    const nutrition = REPORT_SOURCES.find((s) => s.target === 'nutrition-reports')!;
    localStorage.setItem(
      'he_nutrition_report_current_ui',
      JSON.stringify({ generatedAt: '2026-08-20T10:00:00.000Z', overallGrade: 'A' }),
    );
    expect(readReportEntries(nutrition)).toHaveLength(1);
    localStorage.clear();

    const rep = { generatedAt: '2026-08-20T10:00:00.000Z', overallGrade: 'A' };
    localStorage.setItem('he_nutrition_report_current_ui', JSON.stringify(rep));
    localStorage.setItem('he_nutrition_report_current', JSON.stringify(rep));
    localStorage.setItem('he_nutrition_report_archive', JSON.stringify([rep]));
    expect(readReportEntries(nutrition)).toHaveLength(1);
  });
});

describe('ProfileReportsTab — архив: даты и глобальная сортировка', () => {
  it('берёт дату из generatedAt/timestamp, если date отсутствует', () => {
    localStorage.setItem('he_pharma_reports', JSON.stringify([{ id: 'p1', generatedAt: '2026-08-18T00:00:00' }]));
    localStorage.setItem(
      'he_risk_reports',
      JSON.stringify([{ id: 'r1', timestamp: new Date(2026, 7, 19, 12).getTime() }]),
    );
    render(<ProfileReportsTab initialView="archive" />);
    expect(screen.getByText(/18\.08\.2026/)).toBeTruthy();
    expect(screen.getByText(/19\.08\.2026/)).toBeTruthy();
    expect(screen.queryByText('Архивный отчёт')).toBeNull();
  });

  it('сортирует архив по дате по убыванию и сохраняет переход к модулю', () => {
    localStorage.setItem('he_training_report_current', JSON.stringify({ id: 't', date: '2026-08-10' }));
    localStorage.setItem(
      'he_risk_reports',
      JSON.stringify([
        { id: 'r1', date: '2026-08-20' },
        { id: 'r2', date: '2026-08-05' },
      ]),
    );
    localStorage.setItem('he_pharma_reports', JSON.stringify([{ id: 'p', date: '2026-08-15' }]));
    const spy = vi.fn();
    const { container } = render(<ProfileReportsTab initialView="archive" onNavigate={spy} />);
    const rows = Array.from(container.querySelectorAll('.profile-reports-item')) as HTMLElement[];
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('Отчёт по рискам');
    expect(rows[0].textContent).toContain('20.08.2026');
    expect(rows[1].textContent).toContain('Фарма-отчёт');
    expect(rows[1].textContent).toContain('15.08.2026');
    expect(rows[2].textContent).toContain('Тренер-отчёт');
    expect(rows[2].textContent).toContain('10.08.2026');
    expect(rows[3].textContent).toContain('Отчёт по рискам');
    expect(rows[3].textContent).toContain('05.08.2026');
    fireEvent.click(rows[0]);
    expect(spy).toHaveBeenCalledWith('risk-reports');
  });

  it('в «Отчётах по блокам» дата последнего отчёта тоже с fallback', () => {
    localStorage.setItem('he_pharma_reports', JSON.stringify([{ generatedAt: '2026-08-15T00:00:00' }]));
    render(<ProfileReportsTab initialView="blocks" />);
    expect(screen.getByText(/последний 15\.08\.2026/)).toBeTruthy();
  });

  it('initialView="archive" открывает архив, пользователь может переключить вкладку', () => {
    render(<ProfileReportsTab initialView="archive" />);
    expect(screen.getByRole('tab', { name: /Архив отчётов/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /Отчёты по блокам/ }));
    expect(screen.getByRole('tab', { name: /Отчёты по блокам/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('timestamp fallback считает локальную календарную дату, а не UTC', () => {
    const local = new Date(2026, 7, 19, 0, 30);
    expect(reportDateIso({ timestamp: local.getTime() })).toBe(localIsoDate(local));
    expect(reportDateIso({ date: '2026-08-18T00:00:00' })).toBe('2026-08-18');
  });

  it('ISO datetime около полуночи UTC парсится в локальный день, а чистая дата берётся как есть', () => {
    const nearMidnightUtc = '2026-08-18T23:30:00Z';
    const expected = localIsoDate(new Date(nearMidnightUtc));
    expect(reportDateIso({ date: nearMidnightUtc })).toBe(expected);
    expect(reportDateIso({ generatedAt: nearMidnightUtc })).toBe(expected);
    expect(reportDateIso({ date: '2026-08-18' })).toBe('2026-08-18');
  });
});

describe('ProfileReportsTab — архив: снимок, предпросмотр, удаление, очистка', () => {
  const snapshotEntry = {
    id: 'comprehensive-weekly-2026-07-31-2026-08-07',
    date: '2026-08-07',
    generatedAt: '2026-08-07T08:00:00.000Z',
    type: 'weekly',
    title: 'Комплексный отчёт',
    period: 'Неделя 7д · 2026-07-31 — 2026-08-07',
    snapshot: {
      title: 'Комплексный отчёт',
      period: 'Неделя 7д · 2026-07-31 — 2026-08-07',
      text: 'Комплексный отчёт\nВес: 80 → 79 кг\nРекомендация: Держать курс',
    },
  };

  it('запись со снимком открывает предпросмотр, а не навигацию; кнопка «Закрыть» 44px', () => {
    localStorage.setItem('he_profile_reports', JSON.stringify([snapshotEntry]));
    const spy = vi.fn();
    render(<ProfileReportsTab initialView="archive" onNavigate={spy} />);
    const row = screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ });
    expect(row.textContent).toContain('снимок');
    fireEvent.click(row);
    const dialog = screen.getByRole('dialog', { name: 'Комплексный отчёт' });
    expect(dialog.textContent).toContain('Вес: 80 → 79 кг');
    expect(dialog.textContent).toContain('Рекомендация: Держать курс');
    expect(dialog.textContent).toContain('07.08.2026');
    expect(spy).not.toHaveBeenCalled();
    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    expect(closeBtn.style.minHeight).toBe('44px');
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape и системная «назад» закрывают предпросмотр', () => {
    localStorage.setItem('he_profile_reports', JSON.stringify([snapshotEntry]));
    render(<ProfileReportsTab initialView="archive" />);
    const row = screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ });
    fireEvent.click(row);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');

    fireEvent.click(row);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('предпросмотр: scroll-lock, focus trap, возврат фокуса на строку архива', () => {
    localStorage.setItem('he_profile_reports', JSON.stringify([snapshotEntry]));
    render(<ProfileReportsTab initialView="archive" />);
    const row = screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ });
    fireEvent.click(row);
    const dialog = screen.getByRole('dialog', { name: 'Комплексный отчёт' });
    expect(document.body.style.overflow).toBe('hidden');

    const closeBtn = within(dialog).getByRole('button', { name: 'Закрыть' });
    const deleteBtn = within(dialog).getByRole('button', { name: 'Удалить' });
    // Начальный фокус — на кнопке закрытия, а не остаётся на фоне.
    expect(document.activeElement).toBe(closeBtn);

    // Tab с последней кнопки → первая, Shift+Tab с первой → последняя.
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(deleteBtn);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(closeBtn);

    // Фокус вне диалога (body) тоже затягивается внутрь.
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(deleteBtn);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(row);
  });

  it('удаление из предпросмотра требует подтверждения и убирает только выбранную запись', () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        snapshotEntry,
        {
          ...snapshotEntry,
          id: 'other',
          date: '2026-08-01',
          snapshot: { ...snapshotEntry.snapshot, text: 'Другой отчёт' },
        },
      ]),
    );
    render(<ProfileReportsTab initialView="archive" />);
    fireEvent.click(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт — 07\.08\.2026/ }));
    const deleteBtn = screen.getByRole('button', { name: 'Удалить' });
    expect(deleteBtn.style.minHeight).toBe('44px');
    fireEvent.click(deleteBtn);
    // Первый клик — только подтверждение, запись ещё на месте.
    expect(screen.getByText(/Удалить отчёт из архива\?/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('he_profile_reports') || '[]')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const left = JSON.parse(localStorage.getItem('he_profile_reports') || '[]');
    expect(left).toHaveLength(1);
    expect(left[0].id).toBe('other');
    expect(screen.queryByText(/07\.08\.2026/)).toBeNull();
    expect(screen.getByText(/01\.08\.2026/)).toBeTruthy();
  });

  it('удаление последней записи показывает пустой архив', () => {
    localStorage.setItem('he_profile_reports', JSON.stringify([snapshotEntry]));
    render(<ProfileReportsTab initialView="archive" />);
    fireEvent.click(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
    expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
    expect(localStorage.getItem('he_profile_reports')).toBeNull();
  });

  it('«Очистить архив» спрашивает подтверждение, отмена сохраняет, подтверждение чистит все источники', () => {
    localStorage.setItem('he_profile_reports', JSON.stringify([snapshotEntry]));
    localStorage.setItem('he_risk_report_current', JSON.stringify({ id: 'r', date: '2026-08-16' }));
    localStorage.setItem('he_pharma_reports', JSON.stringify([{ id: 'p', date: '2026-08-15' }]));
    render(<ProfileReportsTab initialView="archive" />);

    fireEvent.click(screen.getByRole('button', { name: 'Очистить архив' }));
    expect(screen.getByRole('group', { name: 'Подтверждение очистки архива' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(localStorage.getItem('he_profile_reports')).not.toBeNull();
    expect(localStorage.getItem('he_risk_report_current')).not.toBeNull();
    expect(localStorage.getItem('he_pharma_reports')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Очистить архив' }));
    const clearBtn = screen.getByRole('button', { name: 'Очистить' });
    expect(clearBtn.style.minHeight).toBe('44px');
    fireEvent.click(clearBtn);
    expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
    expect(localStorage.getItem('he_profile_reports')).toBeNull();
    expect(localStorage.getItem('he_risk_report_current')).toBeNull();
    expect(localStorage.getItem('he_pharma_reports')).toBeNull();
  });

  it('записи без снимка по-прежнему ведут на страницу отчёта модуля', () => {
    localStorage.setItem('he_risk_reports', JSON.stringify([{ id: 'r1', date: '2026-08-20' }]));
    const spy = vi.fn();
    render(<ProfileReportsTab initialView="archive" onNavigate={spy} />);
    fireEvent.click(screen.getByRole('button', { name: /Открыть архив: Отчёт по рискам/ }));
    expect(spy).toHaveBeenCalledWith('risk-reports');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ProfileReportsTab — семантика списков, поиск/фильтр, удаление и обновление архива', () => {
  it('список блока — настоящий ul/li, кнопка без подмены role="listitem"', () => {
    const { container } = render(<ProfileReportsTab initialView="blocks" />);
    expect(container.querySelectorAll('button[role="listitem"]').length).toBe(0);
    expect(screen.getByRole('list').tagName).toBe('UL');
    const btn = screen.getByRole('button', { name: 'Открыть Фарма-отчёт' });
    expect(btn.closest('li')).not.toBeNull();
  });

  it('архив — настоящий список, поиск по типу/названию/дате и фильтр по типу', () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        {
          id: 'c1',
          date: '2026-08-18',
          type: 'weekly',
          title: 'Комплексный отчёт',
          snapshot: { title: 'Комплексный отчёт', text: 'Вес 80' },
        },
      ]),
    );
    localStorage.setItem('he_risk_reports', JSON.stringify([{ id: 'r1', date: '2026-08-20' }]));
    localStorage.setItem('he_pharma_reports', JSON.stringify([{ id: 'p1', date: '2026-08-15' }]));
    localStorage.setItem('he_training_report_current', JSON.stringify({ id: 't1', date: '2026-08-10' }));
    const { container } = render(<ProfileReportsTab initialView="archive" />);
    expect(container.querySelectorAll('button[role="listitem"]').length).toBe(0);
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('UL');
    expect(
      within(list)
        .getByRole('button', { name: /Открыть архив: Фарма-отчёт/ })
        .closest('li'),
    ).not.toBeNull();

    const search = screen.getByLabelText('Поиск по архиву отчётов') as HTMLInputElement;
    expect(search.style.minHeight).toBe('48px');
    fireEvent.change(search, { target: { value: 'риск' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Отчёт по рискам/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Открыть архив: Фарма-отчёт/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Открыть архив: Тренер-отчёт/ })).toBeNull();

    fireEvent.change(search, { target: { value: '15.08.2026' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Фарма-отчёт/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Открыть архив: Отчёт по рискам/ })).toBeNull();

    fireEvent.change(search, { target: { value: '2026-08-10' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Тренер-отчёт/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: 'неделя' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Открыть архив: Тренер-отчёт/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Очистить поиск по архиву' }));
    expect(search.value).toBe('');
    expect(screen.getAllByRole('button', { name: /Открыть архив:/ })).toHaveLength(4);

    const filter = screen.getByRole('group', { name: 'Фильтр по типу отчёта' });
    const pharmaChip = within(filter).getByRole('button', { name: 'Фарма-отчёт' });
    expect(pharmaChip.style.minHeight).toBe('44px');
    fireEvent.click(pharmaChip);
    expect(pharmaChip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Открыть архив: Фарма-отчёт/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Открыть архив: Отчёт по рискам/ })).toBeNull();
    fireEvent.click(within(filter).getByRole('button', { name: 'Все' }));
    expect(screen.getByRole('button', { name: /Открыть архив: Отчёт по рискам/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: 'несуществующий отчёт' } });
    expect(screen.getByText(/Ничего не найдено по фильтру/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтр' }));
    expect(search.value).toBe('');
    expect(screen.getAllByRole('button', { name: /Открыть архив:/ })).toHaveLength(4);
  });

  it('запись без снимка можно удалить с подтверждением, не уходя к модулю', () => {
    localStorage.setItem(
      'he_risk_reports',
      JSON.stringify([
        { id: 'r1', date: '2026-08-20' },
        { id: 'r2', date: '2026-08-05' },
      ]),
    );
    const spy = vi.fn();
    render(<ProfileReportsTab initialView="archive" onNavigate={spy} />);
    const deleteBtn = screen.getByRole('button', { name: 'Удалить архив: Отчёт по рискам — 20.08.2026' });
    expect(deleteBtn.style.minHeight).toBe('44px');
    fireEvent.click(deleteBtn);
    const group = screen.getByRole('group', { name: 'Подтверждение удаления отчёта' });
    expect(group.textContent).toContain('20.08.2026');
    expect(JSON.parse(localStorage.getItem('he_risk_reports') || '[]')).toHaveLength(2);
    fireEvent.click(within(group).getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByRole('group', { name: 'Подтверждение удаления отчёта' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('he_risk_reports') || '[]')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Удалить архив: Отчёт по рискам — 20.08.2026' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Подтверждение удаления отчёта' })).getByRole('button', {
        name: 'Удалить',
      }),
    );
    expect(spy).not.toHaveBeenCalled();
    const left = JSON.parse(localStorage.getItem('he_risk_reports') || '[]');
    expect(left).toHaveLength(1);
    expect(left[0].id).toBe('r2');
    expect(screen.queryByRole('button', { name: /Открыть архив: Отчёт по рискам — 20\.08\.2026/ })).toBeNull();
    expect(screen.getByText('Отчёт удалён из архива')).toBeTruthy();
  });

  it('обновляет архив при возврате фокуса и событии storage', () => {
    render(<ProfileReportsTab initialView="archive" />);
    expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
    localStorage.setItem('he_pharma_reports', JSON.stringify([{ id: 'p1', date: '2026-08-15' }]));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(screen.getByRole('button', { name: /Открыть архив: Фарма-отчёт/ })).toBeTruthy();
    localStorage.setItem('he_risk_reports', JSON.stringify([{ id: 'r1', date: '2026-08-20' }]));
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });
    expect(screen.getByRole('button', { name: /Открыть архив: Отчёт по рискам/ })).toBeTruthy();
  });
});

describe('readReportSnapshot', () => {
  it('читает объектный снимок и строковый legacy-снимок, игнорирует пустые/битые', () => {
    expect(readReportSnapshot({ snapshot: { title: 'Т', period: 'П', text: 'текст' } })).toEqual({
      title: 'Т',
      period: 'П',
      text: 'текст',
      truncated: false,
    });
    expect(readReportSnapshot({ snapshot: 'строка' })).toEqual({ text: 'строка' });
    expect(readReportSnapshot({ snapshot: { text: '   ' } })).toBeNull();
    expect(readReportSnapshot({ snapshot: 42 })).toBeNull();
    expect(readReportSnapshot({})).toBeNull();
  });

  it('читает шаблон снимка, игнорирует неизвестный шаблон', () => {
    expect(readReportSnapshot({ snapshot: { title: 'Т', period: 'П', template: 'doctor', text: 'текст' } })).toEqual({
      title: 'Т',
      period: 'П',
      template: 'doctor',
      text: 'текст',
      truncated: false,
    });
    expect(readReportSnapshot({ snapshot: { template: 'unknown', text: 'текст' } })).toEqual({
      text: 'текст',
      truncated: false,
    });
  });

  it('читает periodMode снимка, игнорирует неизвестный режим', () => {
    expect(
      readReportSnapshot({
        snapshot: {
          title: 'Т',
          period: 'Произвольный период · 01.08.2026 — 31.08.2026',
          periodMode: 'custom',
          text: 'т',
        },
      }),
    ).toEqual({
      title: 'Т',
      period: 'Произвольный период · 01.08.2026 — 31.08.2026',
      periodMode: 'custom',
      text: 'т',
      truncated: false,
    });
    expect(readReportSnapshot({ snapshot: { periodMode: 'weird', text: 'т' } })).toEqual({
      text: 'т',
      truncated: false,
    });
  });
});

describe('ProfileReportsTab — шаблон в архиве', () => {
  it('бейдж шаблона в списке, поиск по шаблону и шаблон/период в предпросмотре', () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        {
          id: 'comprehensive-weekly-2026-07-31-2026-08-07',
          date: '2026-08-07',
          type: 'weekly',
          template: 'doctor',
          title: 'Комплексный отчёт',
          period: 'Неделя 7д · 2026-07-31 — 2026-08-07',
          snapshot: {
            title: 'Комплексный отчёт',
            period: 'Неделя 7д · 2026-07-31 — 2026-08-07',
            template: 'doctor',
            text: 'Комплексный отчёт\nШаблон: Для врача\nЛаборатории',
          },
        },
        {
          id: 'legacy-full',
          date: '2026-08-01',
          type: 'weekly',
          title: 'Комплексный отчёт',
          snapshot: { title: 'Комплексный отчёт', period: 'Неделя 7д', text: 'Комплексный отчёт\nВес' },
        },
      ]),
    );
    const { container } = render(<ProfileReportsTab initialView="archive" />);
    const badges = Array.from(container.querySelectorAll('.profile-report-template-badge')) as HTMLElement[];
    expect(badges.map((b) => b.textContent)).toEqual(['Для врача', 'Полный']);
    const doctorRow = screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт — 07\.08\.2026/ });
    expect(doctorRow.textContent).toContain('Для врача');

    const search = screen.getByLabelText('Поиск по архиву отчётов') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'тренер' } });
    expect(screen.getByText(/Ничего не найдено по фильтру/)).toBeTruthy();
    fireEvent.change(search, { target: { value: 'врач' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт — 07\.08\.2026/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Открыть архив: Комплексный отчёт — 01\.08\.2026/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт — 07\.08\.2026/ }));
    const dialog = screen.getByRole('dialog', { name: 'Комплексный отчёт' });
    expect(dialog.textContent).toContain('Для врача');
    expect(dialog.textContent).toContain('Неделя 7д');
    expect(dialog.textContent).toContain('07.08.2026');
  });
});

describe('ProfileReportsTab — произвольный период в архиве', () => {
  it('ищет по «произвольный»/датам (без ложного «30д») и показывает период в предпросмотре', () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        {
          id: 'comprehensive-monthly-2026-06-01-2026-07-15',
          date: '2026-07-15',
          type: 'monthly',
          template: 'full',
          title: 'Комплексный отчёт',
          period: 'Период: 01.06.2026 — 15.07.2026',
          snapshot: {
            title: 'Комплексный отчёт',
            period: 'Период: 01.06.2026 — 15.07.2026',
            template: 'full',
            text: 'Комплексный отчёт\nПериод: 01.06.2026 — 15.07.2026',
          },
        },
      ]),
    );
    render(<ProfileReportsTab initialView="archive" />);
    const search = screen.getByLabelText('Поиск по архиву отчётов') as HTMLInputElement;

    fireEvent.change(search, { target: { value: 'произвольный' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт — 15\.07\.2026/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: '01.06.2026' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт — 15\.07\.2026/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: '30д' } });
    expect(screen.queryByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeNull();

    fireEvent.change(search, { target: { value: 'произвольный' } });
    fireEvent.click(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ }));
    const dialog = screen.getByRole('dialog', { name: 'Комплексный отчёт' });
    expect(dialog.textContent).toContain('Период: 01.06.2026 — 15.07.2026');
    expect(dialog.textContent).toContain('15.07.2026');
  });

  it('произвольные 30 дней ищутся по «произвольный»/датам, но не по «30д»/«месяц»', () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        {
          id: 'comprehensive-monthly-2026-08-01-2026-08-31',
          date: '2026-08-31',
          type: 'monthly',
          template: 'full',
          periodMode: 'custom',
          title: 'Комплексный отчёт',
          period: 'Произвольный период · 01.08.2026 — 31.08.2026',
          snapshot: {
            title: 'Комплексный отчёт',
            period: 'Произвольный период · 01.08.2026 — 31.08.2026',
            periodMode: 'custom',
            template: 'full',
            text: 'Комплексный отчёт\nПроизвольный период · 01.08.2026 — 31.08.2026',
          },
        },
      ]),
    );
    render(<ProfileReportsTab initialView="archive" />);
    const search = screen.getByLabelText('Поиск по архиву отчётов') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'произвольный' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: '01.08.2026' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: '30д' } });
    expect(screen.queryByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeNull();
    fireEvent.change(search, { target: { value: 'месяц' } });
    expect(screen.queryByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeNull();
  });

  it('пресет 30д ищется по «30д»/«месяц», но не по «произвольный»', () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        {
          id: 'comprehensive-monthly-2026-08-01-2026-08-31',
          date: '2026-08-31',
          type: 'monthly',
          template: 'full',
          periodMode: '30d',
          title: 'Комплексный отчёт',
          period: 'Месяц 30д · 2026-08-01 — 2026-08-31',
          snapshot: {
            title: 'Комплексный отчёт',
            period: 'Месяц 30д · 2026-08-01 — 2026-08-31',
            periodMode: '30d',
            template: 'full',
            text: 'Комплексный отчёт\nМесяц 30д · 2026-08-01 — 2026-08-31',
          },
        },
      ]),
    );
    render(<ProfileReportsTab initialView="archive" />);
    const search = screen.getByLabelText('Поиск по архиву отчётов') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '30д' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: 'месяц' } });
    expect(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: 'произвольный' } });
    expect(screen.queryByRole('button', { name: /Открыть архив: Комплексный отчёт/ })).toBeNull();
  });
});
