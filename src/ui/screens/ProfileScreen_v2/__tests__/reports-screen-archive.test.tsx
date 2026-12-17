/**
 * reports-screen-archive.test.tsx — комплексный отчёт (ReportsScreen):
 *  - сохраняет сгенерированный отчёт в he_profile_reports (виден в «Архиве» профиля);
 *  - 7д/30д пишут разные записи, повторная генерация не плодит дубли;
 *  - Excel/PDF идут через core/apk-share (copyOrShareText / printHtmlApk),
 *    показывают честный статус и не используют native-hostile API.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { ReportsScreen, buildReportTSV, buildReportCSV, buildReportArchiveSnapshot } from '../../ReportsScreen';
import { ProfileReportsTab } from '../ProfileReportsTab';
import { applyReportTemplate } from '../report-templates';
import { generateComprehensiveReportHTML } from '../../../../engines/comprehensive-report-html';
import { localIsoDate } from '../../../../core/local-date';

const { generateMock, copyMock, printMock, saveMock, compressMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  copyMock: vi.fn(),
  printMock: vi.fn(),
  saveMock: vi.fn(),
  compressMock: vi.fn(),
}));

vi.mock('../../../../engines/comprehensive-report.engine', () => ({
  generateComprehensiveReport: generateMock,
}));

vi.mock('../../../../engines/note-media.engine', () => ({
  compressPhotoDataUrl: compressMock,
}));

vi.mock('../../../../core/apk-share', () => ({
  copyOrShareText: copyMock,
  printHtmlApk: printMock,
  saveTextFileApk: saveMock,
  shareOutcomeLabel: (o: string) =>
    o === 'shared'
      ? '📤 Отправлено'
      : o === 'saved'
        ? '💾 Сохранено'
        : o === 'copied'
          ? '📋 Скопировано'
          : '⚠ Не удалось',
}));

function makeReport(type: 'weekly' | 'monthly' = 'weekly') {
  return {
    meta: {
      type,
      dateFrom: type === 'weekly' ? '2026-07-31' : '2026-07-08',
      dateTo: '2026-08-07',
      generatedAt: type === 'weekly' ? '2026-08-07T08:00:00.000Z' : '2026-08-07T08:05:00.000Z',
      userName: 'Тест',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
    },
    sections: [
      {
        id: 'weight',
        title: 'Вес',
        icon: '⚖️',
        metrics: [
          {
            label: 'Вес',
            unit: 'кг',
            prev: 80,
            current: 79,
            delta: -1,
            deltaPct: -1.25,
            status: 'normal' as const,
          },
        ],
      },
    ],
    support: {
      course: { isActive: false, startDate: '', weekCurrent: 0, weekTotal: 0, phase: '', substances: [] },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [],
      medications: [],
      monitoring: [{ marker: 'ЛПНП', when: 'раз в 3 мес', targetRange: '< 3.0' }],
      pillBurden: { totalSubstances: 0, pillsPerDay: 0, morning: 0, afternoon: 0, evening: 0, feasibility: 'Низкая' },
      depletionWarnings: [],
      conflicts: [],
    },
    recommendations: [{ section: 'Вес', priority: 'info' as const, text: 'Держать курс' }],
    userNotes: '',
    photos: [],
  };
}

function readArchive(): any[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('he_profile_reports') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

beforeEach(() => {
  localStorage.clear();
  generateMock.mockReset();
  copyMock.mockReset();
  printMock.mockReset();
  saveMock.mockReset();
  compressMock.mockReset();
  generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeReport(input.type));
  copyMock.mockResolvedValue('copied');
  printMock.mockResolvedValue('saved');
  saveMock.mockResolvedValue('saved');
  compressMock.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
});

describe('ReportsScreen — архив he_profile_reports', () => {
  it('после генерации сохраняет отчёт и он виден в «Архиве» профиля', async () => {
    render(<ReportsScreen />);
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(1);
      expect(arch[0]).toMatchObject({
        id: 'comprehensive-weekly-2026-07-31-2026-08-07',
        type: 'weekly',
        date: '2026-08-07',
        dateFrom: '2026-07-31',
        dateTo: '2026-08-07',
        generatedAt: '2026-08-07T08:00:00.000Z',
      });
    });
    expect(screen.getByRole('status').textContent).toContain('сохранён в архив');
    cleanup();

    render(<ProfileReportsTab initialView="archive" />);
    expect(screen.getByRole('list')).toBeTruthy();
    const row = screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ });
    expect(row.textContent).toContain('07.08.2026');
    expect(row.closest('li')).not.toBeNull();
  });

  it('сохранённые заметки не затираются генерацией, попадают в снимок и обновляют его при правке', async () => {
    const savedNote = 'Заметка врачу: контроль ферритина через 4 недели';
    localStorage.setItem('he_comprehensive_report_notes', savedNote);
    const { container } = render(<ReportsScreen />);
    await waitFor(() => expect(readArchive()).toHaveLength(1));
    await waitFor(() => expect(container.querySelector('textarea')).not.toBeNull());
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe(savedNote);
    expect(readArchive()[0].snapshot.text).toContain(savedNote);

    // Правка после генерации перезаписывает снимок того же отчёта (debounce 500ms).
    fireEvent.change(textarea, { target: { value: 'Новая заметка после правки' } });
    await waitFor(
      () => {
        const arch = readArchive();
        expect(arch).toHaveLength(1);
        expect(arch[0].snapshot.text).toContain('Новая заметка после правки');
      },
      { timeout: 2500 },
    );
  });

  it('7д/30д сохраняют разные отчёты, повторная генерация не плодит дубли', async () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        { id: 'other', date: '2026-01-01' },
        { id: 'comprehensive-weekly-2026-07-31-2026-08-07', date: '2026-07-01' },
      ]),
    );
    render(<ReportsScreen />);
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(2);
      expect(arch[0].id).toBe('comprehensive-weekly-2026-07-31-2026-08-07');
      expect(arch[0].date).toBe('2026-08-07');
    });

    fireEvent.click(screen.getByRole('button', { name: '30д' }));
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(3);
      expect(arch[0].id).toBe('comprehensive-monthly-2026-07-08-2026-08-07');
      expect(arch[1].id).toBe('comprehensive-weekly-2026-07-31-2026-08-07');
    });

    fireEvent.click(screen.getByRole('button', { name: '7д' }));
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(3);
      expect(arch[0].id).toBe('comprehensive-weekly-2026-07-31-2026-08-07');
    });
  });
});

describe('ReportsScreen — ошибки, фото и снимок', () => {
  it('ошибка генерации останавливает загрузку, показывает ошибку и «Повторить»', async () => {
    generateMock.mockRejectedValueOnce(new Error('engine boom'));
    render(<ReportsScreen />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('engine boom');
    expect(screen.queryByText(/Формирование отчёта/)).toBeNull();
    const retry = screen.getByRole('button', { name: 'Повторить' });
    expect(retry.style.minHeight).toBe('44px');
    fireEvent.click(retry);
    await screen.findByRole('button', { name: /PDF/ });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(generateMock).toHaveBeenCalledTimes(2);
  });

  it('загрузка 3 фото сохраняет все по порядку (раньше сохранялось одно)', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const files = ['one', 'two', 'three'].map((name, i) => new File([name], `${i + 1}.png`, { type: 'image/png' }));
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    fireEvent.change(input);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_progress_photos') || '[]')).toHaveLength(3);
    });
    const saved = JSON.parse(localStorage.getItem('he_progress_photos') || '[]') as Array<{ dataUrl: string }>;
    const decoded = saved.map((p) => Buffer.from(p.dataUrl.split(',')[1] || '', 'base64').toString('utf8'));
    expect(decoded).toEqual(['one', 'two', 'three']);
  });

  it('загрузка более 4 файлов ограничивает список четырьмя', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const files = ['one', 'two', 'three', 'four', 'five'].map(
      (name, i) => new File([name], `${i + 1}.png`, { type: 'image/png' }),
    );
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    fireEvent.change(input);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_progress_photos') || '[]')).toHaveLength(4);
    });
    const saved = JSON.parse(localStorage.getItem('he_progress_photos') || '[]') as Array<{ dataUrl: string }>;
    const decoded = saved.map((p) => Buffer.from(p.dataUrl.split(',')[1] || '', 'base64').toString('utf8'));
    expect(decoded).toEqual(['one', 'two', 'three', 'four']);
  });

  it('загруженное фото сжимается перед сохранением в localStorage', async () => {
    compressMock.mockResolvedValueOnce('data:image/jpeg;base64,Y29tcHJlc3NlZA==');
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['raw-image'], '1.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_progress_photos') || '[]')).toHaveLength(1);
    });
    const saved = JSON.parse(localStorage.getItem('he_progress_photos') || '[]') as Array<{ dataUrl: string }>;
    expect(saved[0].dataUrl).toBe('data:image/jpeg;base64,Y29tcHJlc3NlZA==');
    expect(compressMock).toHaveBeenCalledTimes(1);
    expect(String(compressMock.mock.calls[0][0])).toMatch(/^data:image\/png;base64,/);
  });

  it('переполнение квоты при сохранении фото показывает честную ошибку и не меняет список', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_progress_photos') throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['one'], '1.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      fireEvent.change(input);
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить фото'));
      expect(localStorage.getItem('he_progress_photos')).toBeNull();
      expect(screen.getByText(/Нет фото/)).toBeTruthy();
    } finally {
      setSpy.mockRestore();
    }
  });

  it('кнопка загрузки фото доступна с клавиатуры и открывает скрытый file-input', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const uploadBtn = screen.getByRole('button', { name: /Загрузить фото/ });
    expect(uploadBtn.tagName).toBe('BUTTON');
    expect(uploadBtn.style.minHeight).toBe('44px');
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(uploadBtn);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('в архив пишется текстовый снимок без base64-фото и с ограничением размера', async () => {
    generateMock.mockImplementationOnce(async () => ({
      ...makeReport('weekly'),
      photos: [{ date: '2026-08-07', dataUrl: 'data:image/png;base64,AAAA', angle: 'other' as const }],
      recommendations: [{ section: 'Вес', priority: 'info' as const, text: 'Я'.repeat(70_000) }],
    }));
    render(<ReportsScreen />);
    await waitFor(() => expect(readArchive()).toHaveLength(1));
    const entry = readArchive()[0];
    expect(entry.title).toBe('Комплексный отчёт');
    expect(entry.period).toContain('Неделя 7д');
    expect(entry.snapshot).toBeTruthy();
    expect(entry.snapshot.text).toContain('Комплексный отчёт');
    expect(entry.snapshot.text).toContain('Вес');
    expect(entry.snapshot.text).not.toContain('data:image');
    expect(entry.snapshot.text.length).toBeLessThanOrEqual(60_000);
    expect(entry.snapshot.truncated).toBe(true);
  });

  it('снимок из архива открывается в предпросмотре и удаляется', async () => {
    render(<ReportsScreen />);
    await waitFor(() => expect(readArchive()).toHaveLength(1));
    cleanup();

    render(<ProfileReportsTab initialView="archive" />);
    const row = screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ });
    expect(row.textContent).toContain('снимок');
    fireEvent.click(row);
    const dialog = screen.getByRole('dialog', { name: 'Комплексный отчёт' });
    expect(dialog.textContent).toContain('Вес');
    expect(dialog.textContent).toContain('Держать курс');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить навсегда' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readArchive()).toHaveLength(0);
    expect(screen.getByText(/Архив отчётов пуст/)).toBeTruthy();
  });

  it('ошибка записи в архив показывается честно, отчёт остаётся доступен', async () => {
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_profile_reports') throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      render(<ReportsScreen />);
      await screen.findByRole('button', { name: /PDF/ });
      expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить');
      expect(readArchive()).toHaveLength(0);
    } finally {
      setSpy.mockRestore();
    }
  });
});

describe('ReportsScreen — APK-safe выдача', () => {
  it('TSV/HTML идут через apk-share, честные подписи и статусы; кнопки 44px', async () => {
    render(<ReportsScreen />);
    const tsvBtn = await screen.findByRole('button', { name: /Копировать TSV \(Excel\)/ });
    const printBtn = screen.getByRole('button', { name: /Печать \/ HTML \(PDF через печать\)/ });
    expect(tsvBtn.textContent).toBe('📋 Копировать TSV (Excel)');
    expect(printBtn.textContent).toBe('🖨 Печать / HTML (PDF через печать)');
    expect(tsvBtn.style.minHeight).toBe('44px');
    expect(printBtn.style.minHeight).toBe('44px');
    expect(screen.getByRole('button', { name: '7д' }).style.minHeight).toBe('44px');
    expect(screen.getByRole('button', { name: '30д' }).style.minHeight).toBe('44px');

    fireEvent.click(tsvBtn);
    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
    const [tsv, title] = copyMock.mock.calls[0];
    expect(tsv).toContain('Секция\tМетрика');
    expect(tsv).toContain('Вес');
    expect(title).toBe('Комплексный отчёт');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Скопировано'));
    expect(screen.getByRole('status').textContent).toContain('TSV для Excel');
    expect(screen.getByRole('status').textContent).toContain(`health-report-weekly-${localIsoDate()}.tsv`);
    expect(screen.getByRole('button', { name: /Скопировано/ })).toBeTruthy();

    fireEvent.click(printBtn);
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = printMock.mock.calls[0];
    expect(html).toContain('<!DOCTYPE html>');
    expect(filename).toBe(`health-report-weekly-${localIsoDate()}.html`);
    expect(String(fallback)).toContain('Вес');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('HTML готов к печати'));
  });

  it('ошибка печати/сохранения HTML показывается честно', async () => {
    printMock.mockResolvedValueOnce('failed');
    render(<ReportsScreen />);
    const printBtn = await screen.findByRole('button', { name: /Печать \/ HTML/ });
    fireEvent.click(printBtn);
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Не удалось открыть печать или сохранить HTML'),
    );
  });

  it('исходник не использует iframe-печать и navigator.clipboard', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/screens/ReportsScreen.tsx'), 'utf-8');
    expect(src).not.toContain('navigator.clipboard');
    expect(src).not.toContain("createElement('iframe')");
    expect(src).toContain('copyOrShareText');
    expect(src).toContain('printHtmlApk');
  });
});

describe('buildReportTSV — экранирование', () => {
  it('экранирует табы, переводы строк и кавычки в текстовых полях', () => {
    const report = makeReport();
    report.sections[0].title = 'Вес\tутро';
    report.sections[0].metrics[0].label = 'Вес\t"утро"\nвес';
    report.recommendations[0].section = 'Вес "утро"';
    report.recommendations[0].text = 'Строка "1"\tи\nстрока 2';
    const tsv = buildReportTSV(report as never);
    expect(tsv.split('\n')[0]).toBe('Секция\tМетрика\tЕд.\tНачало\tТекущее\tΔ\tΔ%\tСтатус');
    expect(tsv).toContain('"Вес\tутро"\t"Вес\t""утро""\nвес"\tкг\t80\t79');
    expect(tsv).toContain('"Строка ""1""\tи\nстрока 2"');
    // Простые значения остаются без лишних кавычек.
    expect(tsv).toContain('ЛПНП\tраз в 3 мес\t< 3.0');
  });
});

function makeRichReport(type: 'weekly' | 'monthly' = 'weekly') {
  const base = makeReport(type);
  return {
    ...base,
    sections: [
      {
        id: 'training',
        title: 'Тренировки',
        icon: '🏋️',
        metrics: [
          { label: 'Объём', unit: 'т', prev: 10, current: 12, delta: 2, deltaPct: 20, status: 'info' as const },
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
        id: 'anthropometry',
        title: 'Антропометрия',
        icon: '📐',
        metrics: [
          { label: 'Вес', unit: 'кг', prev: 80, current: 79, delta: -1, deltaPct: -1.25, status: 'normal' as const },
        ],
      },
    ],
    support: {
      ...base.support,
      depletionWarnings: [{ depleter: 'Тестостерон', depleted: 'Магний', recommendation: 'Добавить магний' }],
      conflicts: [{ a: 'Цинк', b: 'Медь', effect: 'Конкуренция', severity: 'средний', advice: 'Разнести приём' }],
    },
    recommendations: [
      { section: 'Вес', priority: 'info' as const, text: 'Инфо-совет для тренера' },
      { section: 'Печень', priority: 'warning' as const, text: 'Контроль АЛТ' },
      { section: 'PED', priority: 'critical' as const, text: 'Срочно снизить риск' },
    ],
    pedRisk: {
      riskBefore: 900,
      riskAfter: 500,
      supportScore: 50,
      systemBreakdown: {},
      mechanismDetail: [],
      subs: ['Магний'],
      timestamp: 1,
    },
    trends: {
      weightWeekly: [{ week: '2026-08-01', kg: 79.5 }],
      hrvWeekly: [{ week: '2026-08-01', avg: 60 }],
      volumeWeekly: [{ week: '2026-08-01', tonnes: 12.5 }],
      riskWeekly: [{ week: '2026-08-01', score: 500 }],
    },
    photos: [],
  };
}

describe('ReportsScreen — шаблоны full/doctor/coach', () => {
  it('переключатель шаблонов 44px, выбор обновляет тот же снимок в архиве без дублей', async () => {
    generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeRichReport(input.type));
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /Печать/ });
    await waitFor(() => expect(readArchive()).toHaveLength(1));
    const fullEntry = readArchive()[0];
    expect(fullEntry.template).toBe('full');
    expect(fullEntry.snapshot.template).toBe('full');
    expect(fullEntry.snapshot.text).toContain('Шаблон: Полный');

    const doctorBtn = screen.getByRole('button', { name: 'Для врача' });
    const coachBtn = screen.getByRole('button', { name: 'Для тренера' });
    expect(doctorBtn.style.minHeight).toBe('44px');
    expect(coachBtn.style.minHeight).toBe('44px');
    expect(screen.getByRole('group', { name: 'Шаблон отчёта' })).toBeTruthy();

    fireEvent.click(doctorBtn);
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(1);
      expect(arch[0].id).toBe(fullEntry.id);
      expect(arch[0].template).toBe('doctor');
      expect(arch[0].snapshot.template).toBe('doctor');
      expect(arch[0].snapshot.text).toContain('Шаблон: Для врача');
      expect(arch[0].snapshot.text).toContain('⚠ Предупреждения по дефицитам');
      expect(arch[0].snapshot.text).toContain('⚠ Конфликты поддержки');
      expect(arch[0].snapshot.text).toContain('PED риск');
    });
    expect(doctorBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(coachBtn);
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(1);
      expect(arch[0].id).toBe(fullEntry.id);
      expect(arch[0].template).toBe('coach');
      expect(arch[0].snapshot.template).toBe('coach');
      expect(arch[0].snapshot.text).toContain('Шаблон: Для тренера');
      expect(arch[0].snapshot.text).toContain('Рекомендации по безопасности');
      expect(arch[0].snapshot.text).toContain('Срочно снизить риск');
      expect(arch[0].snapshot.text).not.toContain('Инфо-совет для тренера');
      expect(arch[0].snapshot.text).toContain('⚠ Предупреждения по дефицитам');
      expect(arch[0].snapshot.text).toContain('⚠ Конфликты поддержки');
      expect(arch[0].snapshot.text).toContain('PED риск');
    });
  });

  it('шаблон «Для врача»: печать HTML с клиническими разделами впереди, без фото и трендов', async () => {
    generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => ({
      ...makeRichReport(input.type),
      photos: [{ date: '2026-08-01', dataUrl: 'data:image/png;base64,AAAA', angle: 'other' as const }],
    }));
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /Печать/ });
    fireEvent.click(screen.getByRole('button', { name: 'Для врача' }));
    await waitFor(() => expect(readArchive()[0]?.template).toBe('doctor'));
    expect(screen.queryByRole('button', { name: /Загрузить фото/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Печать \/ HTML/ }));
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const [html] = printMock.mock.calls[0] as [string];
    expect(html).toContain('Лаборатории');
    expect(html.indexOf('Лаборатории')).toBeLessThan(html.indexOf('Антропометрия'));
    expect(html.indexOf('Антропометрия')).toBeLessThan(html.indexOf('Тренировки'));
    expect(html).not.toContain('Фото прогресса');
    expect(html).not.toContain('Тренды по неделям');
    expect(html).toContain('Срочно снизить риск');
    expect(html).toContain('[INFO]');
    expect(html).toContain('Контроль АЛТ');
  });

  it('шаблон «Для тренера»: TSV/CSV без info-рекомендаций, с трендами и безопасностью', async () => {
    generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeRichReport(input.type));
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /Скачать CSV/ });
    fireEvent.click(screen.getByRole('button', { name: 'Для тренера' }));
    await waitFor(() => expect(readArchive()[0]?.template).toBe('coach'));

    fireEvent.click(screen.getByRole('button', { name: /Копировать TSV/ }));
    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
    const tsv = String(copyMock.mock.calls[0][0]);
    expect(tsv).toContain('Срочно снизить риск');
    expect(tsv).toContain('Контроль АЛТ');
    expect(tsv).not.toContain('Инфо-совет для тренера');

    fireEvent.click(screen.getByRole('button', { name: /Скачать CSV/ }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [filename, csv] = saveMock.mock.calls[0] as [string, string];
    expect(filename).toContain('-coach-');
    expect(csv).toContain('Срочно снизить риск');
    expect(csv).toContain('Контроль АЛТ');
    expect(csv).not.toContain('Инфо-совет для тренера');
  });
});

describe('buildReportArchiveSnapshot — снимок по шаблонам', () => {
  it('full: исходный порядок, все рекомендации, безопасность и тренды', () => {
    const snap = buildReportArchiveSnapshot(makeRichReport() as never, 'weekly', 'full');
    expect(snap.template).toBe('full');
    expect(snap.period).toContain('Неделя 7д');
    expect(snap.text).toContain('Шаблон: Полный');
    expect(snap.text.indexOf('Тренировки')).toBeLessThan(snap.text.indexOf('Лаборатории'));
    expect(snap.text.indexOf('Лаборатории')).toBeLessThan(snap.text.indexOf('Антропометрия'));
    expect(snap.text).toContain('Инфо-совет для тренера');
    expect(snap.text).toContain('Тренды по неделям');
    expect(snap.text).toContain('⚠ Предупреждения по дефицитам');
    expect(snap.text).toContain('⚠ Конфликты поддержки');
    expect(snap.text).toContain('PED риск');
  });

  it('doctor: клинические разделы впереди, рекомендации по приоритету, без трендов, безопасность на месте', () => {
    const snap = buildReportArchiveSnapshot(makeRichReport() as never, 'weekly', 'doctor');
    expect(snap.template).toBe('doctor');
    expect(snap.text).toContain('Шаблон: Для врача');
    expect(snap.text.indexOf('Лаборатории')).toBeLessThan(snap.text.indexOf('Антропометрия'));
    expect(snap.text.indexOf('Антропометрия')).toBeLessThan(snap.text.indexOf('Тренировки'));
    expect(snap.text.indexOf('Срочно снизить риск')).toBeLessThan(snap.text.indexOf('Контроль АЛТ'));
    expect(snap.text.indexOf('Контроль АЛТ')).toBeLessThan(snap.text.indexOf('Инфо-совет для тренера'));
    expect(snap.text).not.toContain('Тренды по неделям');
    expect(snap.text).toContain('⚠ Предупреждения по дефицитам');
    expect(snap.text).toContain('⚠ Конфликты поддержки');
    expect(snap.text).toContain('PED риск');
  });

  it('coach: тренировки/вес впереди, только критичные/предупреждающие рекомендации, тренды и безопасность', () => {
    const snap = buildReportArchiveSnapshot(makeRichReport() as never, 'weekly', 'coach');
    expect(snap.template).toBe('coach');
    expect(snap.text).toContain('Шаблон: Для тренера');
    expect(snap.text.indexOf('Тренировки')).toBeLessThan(snap.text.indexOf('Антропометрия'));
    expect(snap.text.indexOf('Антропометрия')).toBeLessThan(snap.text.indexOf('Лаборатории'));
    expect(snap.text).toContain('Рекомендации по безопасности');
    expect(snap.text).toContain('Срочно снизить риск');
    expect(snap.text).toContain('Контроль АЛТ');
    expect(snap.text).not.toContain('Инфо-совет для тренера');
    expect(snap.text).toContain('Тренды по неделям');
    expect(snap.text).toContain('⚠ Предупреждения по дефицитам');
    expect(snap.text).toContain('⚠ Конфликты поддержки');
    expect(snap.text).toContain('PED риск');
  });
});

describe('ReportsScreen — экспорт CSV', () => {
  it('«Скачать CSV» сохраняет файл через saveTextFileApk с BOM, CRLF и честным статусом', async () => {
    render(<ReportsScreen />);
    const csvBtn = await screen.findByRole('button', { name: /Скачать CSV/ });
    expect(csvBtn.textContent).toBe('💾 Скачать CSV (Excel)');
    expect(csvBtn.style.minHeight).toBe('44px');

    fireEvent.click(csvBtn);
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [filename, csv, mime] = saveMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe(`health-report-weekly-full-${localIsoDate()}.csv`);
    expect(mime).toBe('text/csv;charset=utf-8');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Секция,Метрика,Ед.,Начало,Текущее,Δ,Δ%,Статус');
    expect(csv).toContain('Вес,Вес,кг,80,79');
    expect(csv).toContain('Рекомендации');
    expect(csv).toContain('Держать курс');
    expect(csv).toContain('\r\n');
    await waitFor(() => {
      const status = screen.getByRole('status').textContent || '';
      expect(status).toContain('Сохранено');
      expect(status).toContain('CSV для Excel');
      expect(status).toContain(filename);
    });
    expect(screen.getByRole('button', { name: /CSV сохранён/ })).toBeTruthy();
  });

  it('ошибка сохранения CSV показывается честно', async () => {
    saveMock.mockResolvedValueOnce('failed');
    render(<ReportsScreen />);
    const csvBtn = await screen.findByRole('button', { name: /Скачать CSV/ });
    fireEvent.click(csvBtn);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить CSV'));
    expect(screen.getByRole('button', { name: /Не удалось/ })).toBeTruthy();
  });

  it('исходник использует saveTextFileApk, а не a.download/navigator', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/screens/ReportsScreen.tsx'), 'utf-8');
    expect(src).toContain('saveTextFileApk');
    expect(src).not.toContain('saveBlobApk');
  });
});

describe('buildReportCSV — экранирование RFC 4180', () => {
  it('экранирует запятые, кавычки и переводы строк, ставит BOM и CRLF', () => {
    const report = makeReport();
    report.sections[0].title = 'Вес, "утро"';
    report.sections[0].metrics[0].label = 'Вес\n"утро"';
    report.recommendations[0].section = 'Вес, "утро"';
    report.recommendations[0].text = 'Строка "1", и\nстрока 2';
    report.userNotes = 'Заметка, с "кавычками"\nи переносом';
    const csv = buildReportCSV(report as never);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const body = csv.slice(1);
    expect(body.split('\r\n')[0]).toBe('Секция,Метрика,Ед.,Начало,Текущее,Δ,Δ%,Статус');
    expect(body).toContain('"Вес, ""утро""","Вес\n""утро""",кг,80,79');
    expect(body).toContain('"Строка ""1"", и\nстрока 2"');
    expect(body).toContain('"Заметка, с ""кавычками""\nи переносом"');
    // Простые значения остаются без лишних кавычек.
    expect(body).toContain('ЛПНП,раз в 3 мес,< 3.0');
    expect(body).not.toContain('\t');
  });
});

describe('безопасность отчёта во всех шаблонах', () => {
  it('HTML/TSV/CSV/снимок содержат дефициты, конфликты и PED-риск для full/doctor/coach', () => {
    for (const template of ['full', 'doctor', 'coach'] as const) {
      const original = makeRichReport();
      const report = applyReportTemplate(original as never, template);
      const html = generateComprehensiveReportHTML(report);
      const tsv = buildReportTSV(report);
      const csv = buildReportCSV(report);
      const snapshot = buildReportArchiveSnapshot(original as never, 'weekly', template);
      for (const [label, out] of Object.entries({ html, tsv, csv, snapshot: snapshot.text })) {
        expect(out, `${template}/${label}: заголовок дефицитов`).toContain('Предупреждения по дефицитам');
        expect(out, `${template}/${label}: пара дефицита`).toContain('Тестостерон → Магний');
        expect(out, `${template}/${label}: рекомендация дефицита`).toContain('Добавить магний');
        expect(out, `${template}/${label}: заголовок конфликтов`).toContain('Конфликты поддержки');
        expect(out, `${template}/${label}: пара конфликта`).toContain('Цинк + Медь');
        expect(out, `${template}/${label}: эффект конфликта`).toContain('Конкуренция');
        expect(out, `${template}/${label}: совет конфликта`).toContain('Разнести приём');
        expect(out, `${template}/${label}: заголовок PED-риска`).toContain('PED риск');
        expect(out, `${template}/${label}: риск до поддержки`).toContain('900');
        expect(out, `${template}/${label}: риск после поддержки`).toContain('500');
      }
    }
  });
});

describe('buildReportTSV/buildReportCSV — formula injection', () => {
  it('нейтрализует ведущие =, +, -, @ в строковых полях, сохраняя числа и < 3.0', () => {
    const report = makeReport();
    report.sections[0].title = '=1+1';
    report.sections[0].metrics[0].label = '+cmd';
    report.sections[0].metrics[0].unit = '@SUM';
    report.recommendations[0].section = '-2+3';
    report.recommendations[0].text = '=HYPERLINK("http://evil.example")';
    report.userNotes = '=1+1';
    const tsv = buildReportTSV(report as never);
    const csv = buildReportCSV(report as never);
    for (const out of [tsv, csv]) {
      expect(out).toContain("'=1+1");
      expect(out).toContain("'+cmd");
      expect(out).toContain("'@SUM");
      expect(out).toContain("'-2+3");
      expect(out).toContain("'=HYPERLINK");
      // Числа, сгенерированные кодом, и сравнение «< 3.0» не ломаются.
      expect(out).toContain('< 3.0');
    }
    expect(tsv).toContain('80\t79\t-1\t-1.3%\tnormal');
    expect(csv).toContain('80,79,-1,-1.3%,normal');
  });

  it('опасные префиксы в заметках получают апостроф, кавычки остаются корректными', () => {
    for (const payload of ['=1+1', '+cmd', '@SUM', '-2+3', '-cmd']) {
      const report = makeReport();
      report.userNotes = payload;
      expect(buildReportTSV(report as never)).toContain(`'${payload}`);
      expect(buildReportCSV(report as never)).toContain(`'${payload}`);
    }
    const report = makeReport();
    report.userNotes = '=1+1, "x"\n=2+2';
    const tsv = buildReportTSV(report as never);
    const csv = buildReportCSV(report as never);
    expect(tsv).toContain(`"'=1+1, ""x""\n=2+2"`);
    expect(csv).toContain(`"'=1+1, ""x""\n=2+2"`);
  });
});
