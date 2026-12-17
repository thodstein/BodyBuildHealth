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
import { ReportsScreen, buildReportTSV } from '../../ReportsScreen';
import { ProfileReportsTab } from '../ProfileReportsTab';
import { localIsoDate } from '../../../../core/local-date';

const { generateMock, copyMock, printMock, compressMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  copyMock: vi.fn(),
  printMock: vi.fn(),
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
  compressMock.mockReset();
  generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeReport(input.type));
  copyMock.mockResolvedValue('copied');
  printMock.mockResolvedValue('saved');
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
