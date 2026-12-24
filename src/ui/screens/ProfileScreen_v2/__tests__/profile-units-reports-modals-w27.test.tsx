/**
 * profile-units-reports-modals-w27.test.tsx — wave 27: единицы профиля
 * (metric/imperial) в AddWeightModal/AddBodyMeasurementsModal и экспортах
 * ReportsScreen (TSV/CSV/снимок архива/UI). Канон хранения — кг/см.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddBodyMeasurementsModal, AddWeightModal } from '../body-measurements-modal';
import { ReportsScreen, buildReportTSV, buildReportCSV, buildReportArchiveSnapshot } from '../../ReportsScreen';
import { todayIso } from '../diary-helpers';
import { updateSection, _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

const { generateMock, copyMock, printMock, saveMock, saveBlobMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  copyMock: vi.fn(),
  printMock: vi.fn(),
  saveMock: vi.fn(),
  saveBlobMock: vi.fn(),
}));

vi.mock('../../../../engines/comprehensive-report.engine', () => ({
  generateComprehensiveReport: generateMock,
}));

vi.mock('../../../../core/apk-share', () => ({
  copyOrShareText: copyMock,
  printHtmlApk: printMock,
  saveTextFileApk: saveMock,
  saveBlobApk: saveBlobMock,
  shareOutcomeLabel: (o: string) => o,
}));

const noop = () => {};

function seedProfile(preferredUnits: 'metric' | 'imperial') {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        training: {},
        pharma: {},
        health: {},
        nutrition: {},
        lifestyle: {},
        system: { preferredUnits },
        goals: {},
        labs: { summary: [] },
        symptoms: { recent: [] },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function makeReport(type: 'weekly' | 'monthly' = 'weekly') {
  return {
    meta: {
      type,
      dateFrom: '2026-07-31',
      dateTo: '2026-08-07',
      generatedAt: '2026-08-07T08:00:00.000Z',
      userName: 'Тест',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
    },
    sections: [
      {
        id: 'anthropometry',
        title: 'Антропометрия',
        icon: '📐',
        metrics: [
          {
            label: 'Вес',
            unit: 'кг',
            prev: 80,
            current: 79,
            delta: -1,
            deltaPct: -1.25,
            status: 'normal' as const,
            note: 'Δ: -1.0 кг',
          },
          { label: 'Мышечная масса (LBM)', unit: 'кг', prev: 68, current: 67 },
          { label: 'Талия', unit: 'см', prev: 82, current: 81, delta: -1, status: 'normal' as const },
        ],
      },
      {
        id: 'labs',
        title: 'Лаборатории',
        icon: '🧪',
        metrics: [
          {
            label: 'ЛПНП',
            unit: 'ммоль/л',
            prev: 3.2,
            current: 2.8,
            delta: -0.4,
            deltaPct: -12.5,
            status: 'normal' as const,
          },
        ],
      },
      {
        id: 'training',
        title: 'Тренировки',
        icon: '🏋️',
        metrics: [
          { label: 'Объём', unit: 'т', prev: 10, current: 12, delta: 2, deltaPct: 20, status: 'info' as const },
          { label: 'Топ мышцы (объём)', unit: 'кг', current: 'Грудь 12.3т' },
        ],
      },
    ],
    support: {
      course: { isActive: false, startDate: '', weekCurrent: 0, weekTotal: 0, phase: '', substances: [] },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [],
      medications: [],
      monitoring: [],
      pillBurden: {
        totalSubstances: 0,
        pillsPerDay: 0,
        morning: 0,
        afternoon: 0,
        evening: 0,
        feasibility: 'Низкая',
      },
      depletionWarnings: [],
      conflicts: [],
    },
    recommendations: [{ section: 'Вес', priority: 'info' as const, text: 'Сбросить 4.5 кг' }],
    userNotes: 'Заметка 2 кг',
    trends: {
      weightWeekly: [{ week: 'W1', kg: 79.5 }],
      hrvWeekly: [{ week: 'W1', avg: 60 }],
      volumeWeekly: [{ week: 'W1', tonnes: 12.5 }],
      riskWeekly: [{ week: 'W1', score: 500 }],
    },
    photos: [],
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
  generateMock.mockReset();
  copyMock.mockReset();
  printMock.mockReset();
  saveMock.mockReset();
  saveBlobMock.mockReset();
  generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeReport(input.type));
  copyMock.mockResolvedValue('copied');
  printMock.mockResolvedValue('saved');
  saveMock.mockResolvedValue('saved');
  saveBlobMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
  document.body.style.overflow = '';
});

describe('AddWeightModal — единицы профиля', () => {
  it('metric: ввод/подсказка/сохранение без изменений, канон кг', () => {
    seedProfile('metric');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    const saved: any[] = [];
    render(<AddWeightModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    const input = screen.getByLabelText('Вес (кг)') as HTMLInputElement;
    expect(input.value).toBe('80');
    expect(input.placeholder).toBe('80');
    fireEvent.change(input, { target: { value: '82.5' } });
    expect(screen.getByText('+2.5 кг от прошлого замера')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0].weight).toBe(82.5);
  });

  it('imperial: показывает lb, дельту в lb и сохраняет 79 кг из 174.2 lb', () => {
    seedProfile('imperial');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    const saved: any[] = [];
    render(<AddWeightModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    const input = screen.getByLabelText('Вес (lb)') as HTMLInputElement;
    expect(input.value).toBe('176.4');
    expect(input.placeholder).toBe('176.4');
    fireEvent.change(input, { target: { value: '174.2' } });
    expect(screen.getByText('-2.2 lb от прошлого замера')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0].weight).toBe(79);
  });

  it('imperial: валидация в lb блокирует пустое/нулевое значение', () => {
    seedProfile('imperial');
    const saved: any[] = [];
    render(<AddWeightModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    const input = screen.getByLabelText('Вес (lb)') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '0' } });
    expect(screen.getByRole('alert').textContent).toContain('Вес обязателен');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(0);
  });

  it('смена единиц профиля пересчитывает черновик и не двоит конверсию при сохранении', async () => {
    seedProfile('metric');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2020-01-01', weight: 80 }]));
    const saved: any[] = [];
    render(<AddWeightModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);
    expect((screen.getByLabelText('Вес (кг)') as HTMLInputElement).value).toBe('80');

    act(() => {
      updateSection('system', { preferredUnits: 'imperial' });
    });
    await waitFor(() => expect((screen.getByLabelText('Вес (lb)') as HTMLInputElement).value).toBe('176.4'));

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0].weight).toBe(80);
  });
});

describe('AddBodyMeasurementsModal — единицы профиля', () => {
  it('metric: кг/см, подсказки и «Повторить» сохраняют канон без изменений', () => {
    seedProfile('metric');
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date: '2020-01-01', weight: 82.5, waistCm: 82, muscleMass: 36.3, bodyFat: 15 }]),
    );
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    const weightInput = screen.getByLabelText('Вес, кг') as HTMLInputElement;
    expect(weightInput.value).toBe('82.5');
    const bodyText = document.body.textContent || '';
    expect(bodyText).toContain('Прошлый вес: 82.5 кг');
    expect(bodyText).toContain('было 82');
    expect(bodyText).toContain('было 36.3');

    fireEvent.click(screen.getByRole('button', { name: /Повторить прошлые замеры/ }));
    const waist = screen.getByLabelText(/Талия/) as HTMLInputElement;
    expect(waist.value).toBe('82');
    expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).value).toBe('36.3');
    expect((screen.getByLabelText(/Жир/) as HTMLInputElement).value).toBe('15');

    fireEvent.change(weightInput, { target: { value: '80.5' } });
    fireEvent.change(waist, { target: { value: '81.2' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ weight: 80.5, waistCm: 81.2, muscleMass: 36.3, bodyFat: 15 });
  });

  it('imperial: показывает lb/дюймы, «Повторить» и сохраняет канон (176.4 lb → 80 кг, 70.9 in → 180.1 см)', () => {
    seedProfile('imperial');
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date: '2020-01-01', weight: 80, waistCm: 82, muscleMass: 36.3, bodyFat: 15 }]),
    );
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    const weightInput = screen.getByLabelText('Вес, lb') as HTMLInputElement;
    expect(weightInput.value).toBe('176.4');
    const bodyText = document.body.textContent || '';
    expect(bodyText).toContain('Прошлый вес: 176.4 lb');
    expect(bodyText).toContain('дюйм');
    expect(bodyText).toContain('было 32.3');
    expect(bodyText).toContain('было 80');

    fireEvent.click(screen.getByRole('button', { name: /Повторить прошлые замеры/ }));
    const waist = screen.getByLabelText(/Талия/) as HTMLInputElement;
    expect(waist.value).toBe('32.3');
    expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).value).toBe('80');
    expect((screen.getByLabelText(/Жир/) as HTMLInputElement).value).toBe('15');

    fireEvent.change(weightInput, { target: { value: '176.4' } });
    fireEvent.change(waist, { target: { value: '70.9' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ weight: 80, waistCm: 180.1, muscleMass: 36.3, bodyFat: 15 });
  });

  it('imperial: ошибка валидации в lb блокирует сохранение', () => {
    seedProfile('imperial');
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    const weightInput = screen.getByLabelText('Вес, lb') as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '0' } });
    expect(screen.getByRole('alert').textContent).toContain('Вес обязателен');
    expect(weightInput.getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(0);
  });

  it('imperial: баннер существующей записи показывает вес в lb', () => {
    seedProfile('imperial');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: todayIso(), weight: 82.5 }]));
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={noop} />);
    const banner = screen.getByRole('status');
    expect(banner.textContent).toContain('181.9 lb');
  });

  it('imperial: талия 31.5 in → 80 см, мышцы 176.4 lb → 80 кг, % жира не конвертируется', () => {
    seedProfile('imperial');
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    fireEvent.change(screen.getByLabelText(/Талия/) as HTMLInputElement, { target: { value: '31.5' } });
    fireEvent.change(screen.getByLabelText(/Мышцы/) as HTMLInputElement, { target: { value: '176.4' } });
    fireEvent.change(screen.getByLabelText(/Жир/) as HTMLInputElement, { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ weight: 80, waistCm: 80, muscleMass: 80, bodyFat: 15 });
  });

  it('смена единиц metric→imperial→metric пересчитывает черновик один раз, % жира не меняет', async () => {
    seedProfile('metric');
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    fireEvent.change(screen.getByLabelText('Вес, кг') as HTMLInputElement, { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText(/Талия/) as HTMLInputElement, { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText(/Мышцы/) as HTMLInputElement, { target: { value: '36.3' } });
    fireEvent.change(screen.getByLabelText(/Жир/) as HTMLInputElement, { target: { value: '15' } });

    act(() => {
      updateSection('system', { preferredUnits: 'imperial' });
    });
    await waitFor(() => {
      expect((screen.getByLabelText('Вес, lb') as HTMLInputElement).value).toBe('176.4');
      expect((screen.getByLabelText(/Талия/) as HTMLInputElement).value).toBe('31.5');
      expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).value).toBe('80');
      expect((screen.getByLabelText(/Жир/) as HTMLInputElement).value).toBe('15');
    });

    act(() => {
      updateSection('system', { preferredUnits: 'metric' });
    });
    await waitFor(() => {
      expect((screen.getByLabelText('Вес, кг') as HTMLInputElement).value).toBe('80');
      expect((screen.getByLabelText(/Талия/) as HTMLInputElement).value).toBe('80');
      expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).value).toBe('36.3');
      expect((screen.getByLabelText(/Жир/) as HTMLInputElement).value).toBe('15');
    });

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ weight: 80, waistCm: 80, muscleMass: 36.3, bodyFat: 15 });
  });

  it('черновик из sessionStorage в метрике при империале показывается в lb/дюймах и сохраняется в канон', () => {
    seedProfile('imperial');
    sessionStorage.setItem(
      'he_draft_weight',
      JSON.stringify({
        date: todayIso(),
        values: { weight: '80', waistCm: '80', muscleMass: '36.3', bodyFat: '15' },
        notes: '',
        photos: [],
        timeOfDay: 'morning',
        units: 'metric',
      }),
    );
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    expect((screen.getByLabelText('Вес, lb') as HTMLInputElement).value).toBe('176.4');
    expect((screen.getByLabelText(/Талия/) as HTMLInputElement).value).toBe('31.5');
    expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).value).toBe('80');
    expect((screen.getByLabelText(/Жир/) as HTMLInputElement).value).toBe('15');

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ weight: 80, waistCm: 80, muscleMass: 36.3, bodyFat: 15 });
  });

  it('империальный черновик из sessionStorage не конвертируется повторно', () => {
    seedProfile('imperial');
    sessionStorage.setItem(
      'he_draft_weight',
      JSON.stringify({
        date: todayIso(),
        values: { weight: '176.4', waistCm: '31.5', muscleMass: '80', bodyFat: '15' },
        notes: '',
        photos: [],
        timeOfDay: 'morning',
        units: 'imperial',
      }),
    );
    const saved: any[] = [];
    render(<AddBodyMeasurementsModal open onClose={noop} onSave={(e) => { saved.push(e); }} />);

    expect((screen.getByLabelText('Вес, lb') as HTMLInputElement).value).toBe('176.4');
    expect((screen.getByLabelText(/Талия/) as HTMLInputElement).value).toBe('31.5');
    expect((screen.getByLabelText(/Мышцы/) as HTMLInputElement).value).toBe('80');
    expect((screen.getByLabelText(/Жир/) as HTMLInputElement).value).toBe('15');

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ weight: 80, waistCm: 80, muscleMass: 36.3, bodyFat: 15 });
  });
});

describe('ReportsScreen — экспорт и снимок в единицах профиля', () => {
  it('metric: TSV/CSV/снимок байт-в-байт прежние (кг/см/т)', () => {
    seedProfile('metric');
    const report = makeReport();
    const tsv = buildReportTSV(report as never);
    const csv = buildReportCSV(report as never);
    const snap = buildReportArchiveSnapshot(report as never, 'weekly', 'full');

    expect(tsv.split('\n')[0]).toBe('Секция\tМетрика\tЕд.\tНачало\tТекущее\tΔ\tΔ%\tСтатус');
    expect(tsv).toContain('Антропометрия\tВес\tкг\t80\t79\t-1\t-1.3%\tnormal');
    expect(tsv).toContain('Антропометрия\tТалия\tсм\t82\t81\t-1\t\tnormal');
    expect(tsv).toContain('Тренировки\tОбъём\tт\t10\t12\t+2\t+20.0%\tinfo');
    expect(tsv).toContain('Лаборатории\tЛПНП\tммоль/л\t3.2\t2.8\t-0.4\t-12.5%\tnormal');

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1).split('\r\n')[0]).toBe('Секция,Метрика,Ед.,Начало,Текущее,Δ,Δ%,Статус');
    expect(csv).toContain('Антропометрия,Вес,кг,80,79,-1,-1.3%,normal');

    expect(snap.text).toContain('• Вес: 80 → 79 кг | Δ -1 кг (-1.3%) | НОРМА | примечание: Δ: -1.0 кг');
    expect(snap.text).toContain('W1: вес 79.5 кг');
    expect(snap.text).toContain('объём 12.5 т');
    expect(snap.text).toContain('Сбросить 4.5 кг');
    expect(snap.text).toContain('Заметка 2 кг');
  });

  it('imperial: значения и единицы в lb/дюйм, канонический отчёт не мутируется', () => {
    seedProfile('imperial');
    const report = makeReport();
    const before = JSON.stringify(report);
    const tsv = buildReportTSV(report as never);
    const csv = buildReportCSV(report as never);
    const snap = buildReportArchiveSnapshot(report as never, 'weekly', 'full');

    // Заголовки колонок честные и не зависят от единиц; единицы — в строках.
    expect(tsv.split('\n')[0]).toBe('Секция\tМетрика\tЕд.\tНачало\tТекущее\tΔ\tΔ%\tСтатус');
    expect(csv.slice(1).split('\r\n')[0]).toBe('Секция,Метрика,Ед.,Начало,Текущее,Δ,Δ%,Статус');

    expect(tsv).toContain('Антропометрия\tВес\tlb\t176.4\t174.2\t-2.2\t-1.3%\tnormal');
    expect(tsv).toContain('Антропометрия\tМышечная масса (LBM)\tlb\t149.9\t147.7');
    expect(tsv).toContain('Антропометрия\tТалия\tдюйм\t32.3\t31.9\t-0.4\t\tnormal');
    expect(tsv).toContain('Тренировки\tОбъём\tlb\t22046.2\t26455.5\t+4409.2\t+20.0%\tinfo');
    expect(tsv).toContain('Лаборатории\tЛПНП\tммоль/л\t3.2\t2.8\t-0.4\t-12.5%\tnormal');
    expect(tsv).toContain('Сбросить 9.9 lb');
    expect(tsv).toContain('Заметка 4.4 lb');

    expect(csv).toContain('Антропометрия,Вес,lb,176.4,174.2,-2.2,-1.3%,normal');
    expect(csv).toContain('Антропометрия,Талия,дюйм,32.3,31.9,-0.4,,normal');

    expect(snap.text).toContain('• Вес: 176.4 → 174.2 lb | Δ -2.2 lb (-1.3%) | НОРМА | примечание: Δ: -2.2 lb');
    expect(snap.text).toContain('• Талия: 32.3 → 31.9 дюйм');
    expect(snap.text).toContain('W1: вес 175.3 lb');
    expect(snap.text).toContain('объём 27557.8 lb');
    expect(snap.text).not.toContain('вес 79.5 кг');
    expect(snap.text).not.toContain('12.5 т');
    expect(snap.text).toContain('Сбросить 9.9 lb');
    expect(snap.text).toContain('Заметка 4.4 lb');

    // Канон хранения отчёта не изменён.
    expect(JSON.stringify(report)).toBe(before);
    expect(report.sections[0].metrics[0]).toMatchObject({ unit: 'кг', prev: 80, current: 79 });
    expect(report.trends.volumeWeekly[0].tonnes).toBe(12.5);
    expect(report.userNotes).toBe('Заметка 2 кг');
  });

  it('UI ReportsScreen в imperial показывает метрики и рекомендации в lb/дюймах', async () => {
    seedProfile('imperial');
    const { container } = render(<ReportsScreen />);
    await waitFor(() => expect(container.textContent || '').toContain('176.4'));
    const text = container.textContent || '';
    expect(text).toContain('174.2');
    expect(text).toContain('lb');
    expect(text).toContain('дюйм');
    expect(text).toContain('Сбросить 9.9 lb');
    expect(text).not.toContain('Сбросить 4.5 кг');
  });
});
