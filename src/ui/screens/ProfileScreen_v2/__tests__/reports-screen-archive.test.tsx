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
import * as XLSXNS from 'xlsx';
import {
  ReportsScreen,
  buildReportTSV,
  buildReportCSV,
  buildReportArchiveSnapshot,
  saveComprehensiveReportToArchive,
} from '../../ReportsScreen';
import { formatIsoDateRu } from '../report-export';
import { ProfileReportsTab } from '../ProfileReportsTab';
import { applyReportTemplate } from '../report-templates';
import { generateComprehensiveReportHTML } from '../../../../engines/comprehensive-report-html';
import { localIsoDate, localIsoDateOffset } from '../../../../core/local-date';
import { currentSpaceId } from '../../../../core/data-space';
import { _setReportPhotoWriteModeForTests, reportPhotosMemoryStore } from '../../../../engines/report-photo-store';

const savedPhotos = () => reportPhotosMemoryStore.get(currentSpaceId())?.photos ?? [];

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const { generateMock, copyMock, printMock, saveMock, saveBlobMock, compressMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  copyMock: vi.fn(),
  printMock: vi.fn(),
  saveMock: vi.fn(),
  saveBlobMock: vi.fn(),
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
  saveBlobApk: saveBlobMock,
  // Как реальный core/apk-share: RU-лейблы приходят с эмодзи-префиксами, ReportsScreen их снимает.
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

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof (blob as any).arrayBuffer === 'function') {
    return new Uint8Array(await (blob as any).arrayBuffer());
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error || new Error('blob read failed'));
    reader.readAsArrayBuffer(blob);
  });
}

beforeEach(() => {
  localStorage.clear();
  reportPhotosMemoryStore.clear();
  _setReportPhotoWriteModeForTests('ok');
  generateMock.mockReset();
  copyMock.mockReset();
  printMock.mockReset();
  saveMock.mockReset();
  saveBlobMock.mockReset();
  compressMock.mockReset();
  generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly'; dateFrom?: string; dateTo?: string }) => {
    const base = makeReport(input.type);
    if (input.dateFrom || input.dateTo) {
      return {
        ...base,
        meta: {
          ...base.meta,
          dateFrom: input.dateFrom || base.meta.dateFrom,
          dateTo: input.dateTo || base.meta.dateTo,
        },
      };
    }
    return base;
  });
  copyMock.mockResolvedValue('copied');
  printMock.mockResolvedValue('saved');
  saveMock.mockResolvedValue('saved');
  saveBlobMock.mockResolvedValue('saved');
  compressMock.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  _setReportPhotoWriteModeForTests('ok');
  reportPhotosMemoryStore.clear();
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
        periodMode: '7d',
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
      expect(savedPhotos()).toHaveLength(3);
    });
    // Фото живут в IndexedDB-хранилище, а не в localStorage.
    expect(localStorage.getItem('he_progress_photos')).toBeNull();
    const decoded = savedPhotos().map((p) => Buffer.from(p.dataUrl.split(',')[1] || '', 'base64').toString('utf8'));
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
      expect(savedPhotos()).toHaveLength(4);
    });
    const decoded = savedPhotos().map((p) => Buffer.from(p.dataUrl.split(',')[1] || '', 'base64').toString('utf8'));
    expect(decoded).toEqual(['one', 'two', 'three', 'four']);
  });

  it('загруженное фото сжимается перед сохранением в IndexedDB', async () => {
    compressMock.mockResolvedValueOnce('data:image/jpeg;base64,Y29tcHJlc3NlZA==');
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['raw-image'], '1.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    await waitFor(() => {
      expect(savedPhotos()).toHaveLength(1);
    });
    expect(savedPhotos()[0].dataUrl).toBe('data:image/jpeg;base64,Y29tcHJlc3NlZA==');
    expect(compressMock).toHaveBeenCalledTimes(1);
    expect(String(compressMock.mock.calls[0][0])).toMatch(/^data:image\/png;base64,/);
  });

  it('переполнение квоты при сохранении фото показывает честную ошибку и не меняет список', async () => {
    _setReportPhotoWriteModeForTests('throw');
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    try {
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['one'], '1.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      fireEvent.change(input);
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить фото'));
      expect(savedPhotos()).toEqual([]);
      expect(localStorage.getItem('he_progress_photos')).toBeNull();
      expect(screen.getByText(/Нет фото/)).toBeTruthy();
    } finally {
      _setReportPhotoWriteModeForTests('ok');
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
    expect(tsvBtn.textContent).toBe('Копировать TSV (Excel)');
    expect(printBtn.textContent).toBe('Печать / HTML (PDF через печать)');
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
      expect(arch[0].snapshot.text).toContain('Предупреждения по дефицитам');
      expect(arch[0].snapshot.text).toContain('Конфликты поддержки');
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
      expect(arch[0].snapshot.text).toContain('Предупреждения по дефицитам');
      expect(arch[0].snapshot.text).toContain('Конфликты поддержки');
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
    expect(snap.text).toContain('Предупреждения по дефицитам');
    expect(snap.text).toContain('Конфликты поддержки');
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
    expect(snap.text).toContain('Предупреждения по дефицитам');
    expect(snap.text).toContain('Конфликты поддержки');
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
    expect(snap.text).toContain('Предупреждения по дефицитам');
    expect(snap.text).toContain('Конфликты поддержки');
    expect(snap.text).toContain('PED риск');
  });
});

describe('ReportsScreen — экспорт CSV', () => {
  it('«Скачать CSV» сохраняет файл через saveTextFileApk с BOM, CRLF и честным статусом', async () => {
    render(<ReportsScreen />);
    const csvBtn = await screen.findByRole('button', { name: /Скачать CSV/ });
    expect(csvBtn.textContent).toBe('Скачать CSV (Excel)');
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
    const failedBtn = screen.getByRole('button', { name: /Не удалось/ });
    expect(failedBtn).toBeTruthy();
    // ⚠ из общего apk-share не протекает в UI-статус (UI-W2b).
    const emojiOnly = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
    expect((failedBtn.textContent || '').match(emojiOnly) || []).toEqual([]);
    expect((screen.getByRole('status').textContent || '').match(emojiOnly) || []).toEqual([]);
  });

  it('исходник использует saveTextFileApk/saveBlobApk, а не a.download/navigator', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/screens/ReportsScreen.tsx'), 'utf-8');
    expect(src).toContain('saveTextFileApk');
    expect(src).toContain('saveBlobApk');
    expect(src).not.toContain('a.download');
    expect(src).not.toContain('navigator.clipboard');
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

describe('ReportsScreen — произвольный период (7д/30д/90д/даты)', () => {
  it('чипы периода 44px, 90д передаёт диапазон -90 дней и показывает честный период', async () => {
    render(<ReportsScreen />);
    const btn7 = await screen.findByRole('button', { name: '7д' });
    const btn30 = screen.getByRole('button', { name: '30д' });
    const btn90 = screen.getByRole('button', { name: '90д' });
    const btnCustom = screen.getByRole('button', { name: 'Произвольный' });
    for (const b of [btn7, btn30, btn90, btnCustom]) expect(b.style.minHeight).toBe('44px');
    expect(screen.getByRole('group', { name: 'Период отчёта' })).toBeTruthy();
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));

    fireEvent.click(btn90);
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(2));
    expect(generateMock.mock.calls[1][0]).toEqual({
      type: 'monthly',
      dateFrom: localIsoDateOffset(-90),
      dateTo: localIsoDate(),
    });
    await waitFor(() => expect(readArchive()).toHaveLength(2));
    expect(readArchive()[0].period).toContain('Период 90д');
    expect(readArchive()[0].periodMode).toBe('90d');
    expect(readArchive()[0].snapshot.periodMode).toBe('90d');
    expect(readArchive()[0].id).toBe(`comprehensive-monthly-${localIsoDateOffset(-90)}-${localIsoDate()}`);
  });

  it('«Произвольный»: даты 16px/44px с max=сегодня, пересчёт только по «Сформировать»', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Произвольный' });
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Произвольный' }));
    expect(generateMock).toHaveBeenCalledTimes(1);

    const from = screen.getByLabelText('Дата начала') as HTMLInputElement;
    const to = screen.getByLabelText('Дата окончания') as HTMLInputElement;
    expect(from.type).toBe('date');
    expect(to.type).toBe('date');
    expect(from.max).toBe(localIsoDate());
    expect(to.max).toBe(localIsoDate());
    expect(from.style.fontSize).toBe('16px');
    expect(from.style.minHeight).toBe('44px');
    expect(to.style.fontSize).toBe('16px');
    expect(to.style.minHeight).toBe('44px');
    const apply = screen.getByRole('button', { name: 'Сформировать' });
    expect(apply.style.minHeight).toBe('44px');

    fireEvent.change(from, { target: { value: '2026-06-01' } });
    fireEvent.change(to, { target: { value: '2026-07-15' } });
    fireEvent.click(apply);
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(2));
    expect(generateMock.mock.calls[1][0]).toEqual({
      type: 'monthly',
      dateFrom: '2026-06-01',
      dateTo: '2026-07-15',
    });
    await waitFor(() => expect(readArchive()).toHaveLength(2));
    const entry = readArchive()[0];
    expect(entry.id).toBe('comprehensive-monthly-2026-06-01-2026-07-15');
    expect(entry.dateFrom).toBe('2026-06-01');
    expect(entry.dateTo).toBe('2026-07-15');
    expect(entry.periodMode).toBe('custom');
    expect(entry.snapshot.periodMode).toBe('custom');
    expect(entry.period).toBe('Произвольный период · 01.06.2026 — 15.07.2026');
    expect(entry.snapshot.period).toBe('Произвольный период · 01.06.2026 — 15.07.2026');
    expect(entry.snapshot.text).toContain('Произвольный период · 01.06.2026 — 15.07.2026');
    expect(screen.getByText('Произвольный период · 01.06.2026 — 15.07.2026')).toBeTruthy();

    // Повторное «Сформировать» с теми же датами пересчитывает отчёт, но не плодит дубль в архиве.
    fireEvent.click(screen.getByRole('button', { name: 'Сформировать' }));
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(readArchive()).toHaveLength(2));
    expect(readArchive()[0].id).toBe('comprehensive-monthly-2026-06-01-2026-07-15');
  });

  it('валидация произвольного периода: dateFrom > dateTo — ошибка, генерация не запускается', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Произвольный' });
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Произвольный' }));
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: '2026-07-15' } });
    fireEvent.change(screen.getByLabelText('Дата окончания'), { target: { value: '2026-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сформировать' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('не позже');
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(readArchive()).toHaveLength(1);
  });
});

describe('ReportsScreen — экспорт XLSX', () => {
  it('«Скачать XLSX» строит настоящий workbook и сохраняет через saveBlobApk', async () => {
    generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeRichReport(input.type));
    render(<ReportsScreen />);
    const btn = await screen.findByRole('button', { name: 'Скачать XLSX' });
    expect(btn.style.minHeight).toBe('44px');
    fireEvent.click(btn);
    await waitFor(() => expect(saveBlobMock).toHaveBeenCalledTimes(1));
    const [filename, blob] = saveBlobMock.mock.calls[0] as [string, Blob];
    expect(filename).toBe(`health-report-weekly-full-${localIsoDate()}.xlsx`);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    const wb = XLSX.read(await blobBytes(blob), { type: 'array' });
    expect(wb.SheetNames).toEqual(['Сводка', 'Метрики', 'Рекомендации', 'Безопасность']);
    const rows = (name: string) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }) as unknown[][];
    const summaryText = JSON.stringify(rows('Сводка'));
    expect(summaryText).toContain('Комплексный отчёт');
    expect(summaryText).toContain('Неделя 7д');
    expect(summaryText).toContain('Полный');
    const metricsText = JSON.stringify(rows('Метрики'));
    expect(metricsText).toContain('Тренировки');
    expect(metricsText).toContain('Объём');
    expect(metricsText).toContain('НОРМА');
    const recsText = JSON.stringify(rows('Рекомендации'));
    expect(recsText).toContain('Срочно снизить риск');
    expect(recsText).toContain('Контроль АЛТ');
    const safetyText = JSON.stringify(rows('Безопасность'));
    expect(safetyText).toContain('Тестостерон → Магний');
    expect(safetyText).toContain('Добавить магний');
    expect(safetyText).toContain('Цинк + Медь');
    expect(safetyText).toContain('Конкуренция');
    expect(safetyText).toContain('Разнести приём');
    expect(safetyText).toContain('PED риск');
    expect(safetyText).toContain('900');
    expect(safetyText).toContain('500');

    await waitFor(() => {
      const status = screen.getByRole('status').textContent || '';
      expect(status).toContain('Сохранено');
      expect(status).toContain('XLSX для Excel');
      expect(status).toContain(filename);
    });
    expect(screen.getByRole('button', { name: /XLSX сохранён/ })).toBeTruthy();
  });

  it('XLSX использует выбранный шаблон (coach): файл с -coach- и без info-рекомендаций', async () => {
    generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeRichReport(input.type));
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Для тренера' });
    fireEvent.click(screen.getByRole('button', { name: 'Для тренера' }));
    await waitFor(() => expect(readArchive()[0]?.template).toBe('coach'));
    fireEvent.click(screen.getByRole('button', { name: /Скачать XLSX/ }));
    await waitFor(() => expect(saveBlobMock).toHaveBeenCalledTimes(1));
    const [filename, blob] = saveBlobMock.mock.calls[0] as [string, Blob];
    expect(filename).toContain('-coach-');
    const wb = XLSX.read(await blobBytes(blob), { type: 'array' });
    const recsText = JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets['Рекомендации'], { header: 1, defval: '' }));
    expect(recsText).toContain('Срочно снизить риск');
    expect(recsText).toContain('Контроль АЛТ');
    expect(recsText).not.toContain('Инфо-совет для тренера');
    const safetyText = JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets['Безопасность'], { header: 1, defval: '' }));
    expect(safetyText).toContain('Тестостерон → Магний');
    expect(safetyText).toContain('PED риск');
  });

  it('при сбое saveBlobApk сохраняет резервный HTML-XLS через saveTextFileApk', async () => {
    saveBlobMock.mockResolvedValueOnce('failed');
    render(<ReportsScreen />);
    const btn = await screen.findByRole('button', { name: /Скачать XLSX/ });
    fireEvent.click(btn);
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [filename, html, mime] = saveMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe(`health-report-weekly-full-${localIsoDate()}.xls`);
    expect(mime).toContain('ms-excel');
    expect(html).toContain('<html');
    expect(html).toContain('<meta charset="UTF-8"');
    expect(html).toContain('<table');
    expect(html).toContain('Комплексный отчёт');
    expect(html).toContain('Сводка');
    expect(html).toContain('Безопасность');
    await waitFor(() => {
      const status = screen.getByRole('status').textContent || '';
      expect(status).toContain('XLS для Excel');
      expect(status).toContain(filename);
      expect(status).toContain('резервная HTML-таблица');
    });
    expect(screen.getByRole('button', { name: /XLS сохранён \(резерв\)/ })).toBeTruthy();
  });

  it('исключение saveBlobApk тоже уходит в резервный XLS, экран не падает', async () => {
    saveBlobMock.mockRejectedValueOnce(new Error('boom'));
    render(<ReportsScreen />);
    const btn = await screen.findByRole('button', { name: /Скачать XLSX/ });
    fireEvent.click(btn);
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    expect(String(saveMock.mock.calls[0][0])).toMatch(/\.xls$/);
    await waitFor(() => expect(screen.getByRole('button', { name: /XLS сохранён \(резерв\)/ })).toBeTruthy());
  });

  it('если не удался и резервный XLS, показывается честная ошибка', async () => {
    saveBlobMock.mockResolvedValueOnce('failed');
    saveMock.mockResolvedValueOnce('failed');
    render(<ReportsScreen />);
    const btn = await screen.findByRole('button', { name: /Скачать XLSX/ });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить XLSX'));
    expect(screen.getByRole('status').textContent).toContain('резервный XLS');
    expect(screen.getByRole('button', { name: /Не удалось/ })).toBeTruthy();
  });

  it('во время сохранения кнопка XLSX disabled и показывает загрузку', async () => {
    let resolveSave!: (v: string) => void;
    saveBlobMock.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveSave = resolve;
        }),
    );
    render(<ReportsScreen />);
    const btn = (await screen.findByRole('button', { name: /Скачать XLSX/ })) as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(btn.disabled).toBe(true));
    expect(btn.textContent).toContain('Формирование XLSX');
    resolveSave('saved');
    await waitFor(() => expect(btn.disabled).toBe(false));
    await waitFor(() => expect(screen.getByRole('button', { name: /XLSX сохранён/ })).toBeTruthy());
  });
});

describe('buildReportArchiveSnapshot — произвольный период', () => {
  it('нестандартный диапазон показывает честные даты, стандартные сохраняют 7д/30д', () => {
    const report = makeRichReport('monthly');
    report.meta.dateFrom = '2026-06-01';
    report.meta.dateTo = '2026-07-15';
    const snap = buildReportArchiveSnapshot(report as never, 'monthly', 'full');
    expect(snap.periodMode).toBe('custom');
    expect(snap.period).toBe('Произвольный период · 01.06.2026 — 15.07.2026');
    expect(snap.text).toContain('Произвольный период · 01.06.2026 — 15.07.2026');

    const weekly = makeRichReport('weekly');
    expect(buildReportArchiveSnapshot(weekly as never, 'weekly', 'full').period).toContain('Неделя 7д');
    const monthly = makeRichReport('monthly');
    expect(buildReportArchiveSnapshot(monthly as never, 'monthly', 'full').period).toContain('Месяц 30д');
  });

  it('произвольные 7/14/30/90 дней не путаются с пресетами в снимке', () => {
    const ranges: Array<[string, string, string]> = [
      ['2026-08-01', '2026-08-08', '01.08.2026 — 08.08.2026'],
      ['2026-08-01', '2026-08-15', '01.08.2026 — 15.08.2026'],
      ['2026-08-01', '2026-08-31', '01.08.2026 — 31.08.2026'],
      ['2026-05-01', '2026-07-30', '01.05.2026 — 30.07.2026'],
    ];
    for (const [dateFrom, dateTo, range] of ranges) {
      const report = makeRichReport('monthly');
      report.meta.dateFrom = dateFrom;
      report.meta.dateTo = dateTo;
      (report.meta as { periodMode?: string }).periodMode = 'custom';
      const snap = buildReportArchiveSnapshot(report as never, 'monthly', 'full');
      expect(snap.periodMode).toBe('custom');
      expect(snap.period).toBe(`Произвольный период · ${range}`);
      expect(snap.period).not.toContain('Месяц');
      expect(snap.text).toContain(`Произвольный период · ${range}`);
    }
    const presetReport = makeRichReport('monthly');
    presetReport.meta.dateFrom = '2026-08-01';
    presetReport.meta.dateTo = '2026-08-31';
    const preset = buildReportArchiveSnapshot(presetReport as never, 'monthly', 'full', '30d');
    expect(preset.periodMode).toBe('30d');
    expect(preset.period).toBe('Месяц 30д · 2026-08-01 — 2026-08-31');
  });
});

describe('ReportsScreen — произвольный период 30 дней не «Месяц»', () => {
  it('UI-диапазон 30 дней получает periodMode custom и честную подпись в шапке/архиве', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Произвольный' });
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Произвольный' }));
    const from = localIsoDateOffset(-30);
    const to = localIsoDate();
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: from } });
    fireEvent.change(screen.getByLabelText('Дата окончания'), { target: { value: to } });
    fireEvent.click(screen.getByRole('button', { name: 'Сформировать' }));
    await waitFor(() => expect(readArchive()).toHaveLength(2));
    const expected = `Произвольный период · ${formatIsoDateRu(from)} — ${formatIsoDateRu(to)}`;
    const entry = readArchive()[0];
    expect(entry.periodMode).toBe('custom');
    expect(entry.period).toBe(expected);
    expect(entry.period).not.toContain('Месяц');
    expect(entry.snapshot.periodMode).toBe('custom');
    expect(entry.snapshot.period).toBe(expected);
    expect(screen.getByText(expected)).toBeTruthy();
  });
});

describe('ReportsScreen — валидация произвольного периода', () => {
  it('отклоняет будущие даты с inline role=alert, генерация не запускается', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Произвольный' });
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Произвольный' }));
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: localIsoDate() } });
    fireEvent.change(screen.getByLabelText('Дата окончания'), { target: { value: localIsoDateOffset(1) } });
    fireEvent.click(screen.getByRole('button', { name: 'Сформировать' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('позже');
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(readArchive()).toHaveLength(1);
  });

  it('отклоняет диапазон длиннее 366 дней', async () => {
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Произвольный' });
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Произвольный' }));
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: localIsoDateOffset(-367) } });
    fireEvent.change(screen.getByLabelText('Дата окончания'), { target: { value: localIsoDate() } });
    fireEvent.click(screen.getByRole('button', { name: 'Сформировать' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('366');
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(readArchive()).toHaveLength(1);
  });

  it('saveComprehensiveReportToArchive не пишет запись с будущей датой', () => {
    const report = makeReport('weekly');
    report.meta.dateTo = localIsoDateOffset(1);
    expect(saveComprehensiveReportToArchive(report as never, 'weekly', 'full')).toBe('failed');
    expect(readArchive()).toHaveLength(0);
  });
});

describe('ReportsScreen — квота архива, фото и снимок', () => {
  it('при переполнении квоты обновление существующей записи сохраняет старый снимок', async () => {
    const existing = {
      id: 'comprehensive-weekly-2026-07-31-2026-08-07',
      date: '2026-08-07',
      generatedAt: '2026-08-07T08:00:00.000Z',
      type: 'weekly',
      periodMode: '7d',
      title: 'Комплексный отчёт',
      period: 'Неделя 7д · 2026-07-31 — 2026-08-07',
      snapshot: {
        title: 'Комплексный отчёт',
        period: 'Неделя 7д · 2026-07-31 — 2026-08-07',
        text: 'СТАРЫЙ СНИМОК',
      },
    };
    localStorage.setItem('he_profile_reports', JSON.stringify([existing]));
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_profile_reports' && value.includes('"snapshot"')) throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });
    try {
      render(<ReportsScreen />);
      await screen.findByRole('button', { name: /PDF/ });
      expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить отчёт в архив');
      const arch = readArchive();
      expect(arch).toHaveLength(1);
      expect(arch[0].snapshot.text).toBe('СТАРЫЙ СНИМОК');
    } finally {
      setSpy.mockRestore();
    }
  });

  it('молчаливая потеря записи архива (setItem без исключения) определяется чтением', async () => {
    const originalSetItem = localStorage.setItem.bind(localStorage);
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_profile_reports') return;
      originalSetItem(key, value);
    });
    try {
      render(<ReportsScreen />);
      await screen.findByRole('button', { name: /PDF/ });
      expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить отчёт в архив');
      expect(readArchive()).toHaveLength(0);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('молчаливая потеря фото (read-back не совпал) не показывает «Фото сохранены»', async () => {
    _setReportPhotoWriteModeForTests('silent');
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    try {
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['one'], '1.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      fireEvent.change(input);
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить фото'));
      expect(savedPhotos()).toEqual([]);
      expect(screen.getByText(/Нет фото/)).toBeTruthy();
    } finally {
      _setReportPhotoWriteModeForTests('ok');
    }
  });

  it('суммарный бюджет фото ограничен: два фото по 1,3 млн символов отклоняются', async () => {
    compressMock.mockResolvedValue('data:image/png;base64,' + 'A'.repeat(1_300_000));
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const files = [1, 2].map((i) => new File(['x'], `${i}.png`, { type: 'image/png' }));
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('превышен суммарный лимит'));
    expect(savedPhotos()).toEqual([]);
    expect(screen.getByText(/Нет фото/)).toBeTruthy();
  });

  it('неподдерживаемый mime (svg) отклоняется, фото не сохраняются', async () => {
    compressMock.mockResolvedValueOnce('data:image/svg+xml;base64,PHN2Zz4=');
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['one'], '1.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('неподдерживаемый формат'));
    expect(savedPhotos()).toEqual([]);
    expect(screen.getByText(/Нет фото/)).toBeTruthy();
  });
});

describe('ReportsScreen — без эмодзи (UI-W2b)', () => {
  it('снимок без эмодзи-иконок секций, UI рисует NativeIcon вместо section.icon', async () => {
    const allowed = new Set([...'↔↕↗↘→←↑↓↩↪⬆⬇♂♀✓★✗•·']);
    const emoji = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
    const badEmoji = (s: string) => [...s.matchAll(emoji)].map((m) => m[0]).filter((ch) => !allowed.has(ch));
    const snap = buildReportArchiveSnapshot(makeRichReport() as never, 'weekly', 'full');
    expect(snap.text).toContain('Антропометрия');
    expect(badEmoji(snap.text)).toEqual([]);

    render(<ReportsScreen />);
    await screen.findByRole('button', { name: /PDF/ });
    expect(badEmoji(document.body.textContent || '')).toEqual([]);
    // Вместо section.icon отрисована SVG-иконка kit v2.
    expect(document.querySelectorAll('svg').length).toBeGreaterThan(0);
  });
});
