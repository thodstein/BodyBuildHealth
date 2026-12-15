/**
 * profile-reports-tab.test.tsx — «📊 Отчёты» Профиля (hero-вкладка):
 * подвкладки «Комплексный отчёт» / «Отчёты по блокам» / «Архив отчётов»;
 * переходы ведут на страницы отчётов модулей (onNavigate), архив читается из localStorage.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProfileReportsTab, REPORT_SOURCES, readReportEntries } from '../ProfileReportsTab';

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
    fireEvent.click(screen.getByRole('listitem', { name: /Открыть .*Фарма-отчёт/ }));
    expect(spy).toHaveBeenCalledWith('pharma-reports');
    fireEvent.click(screen.getByRole('listitem', { name: /Открыть .*Отчёт по рискам/ }));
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
    expect(screen.getByText(/Тренер-отчёт/)).toBeTruthy();
    expect(screen.getByText(/Отчёт по рискам/)).toBeTruthy();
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
});
