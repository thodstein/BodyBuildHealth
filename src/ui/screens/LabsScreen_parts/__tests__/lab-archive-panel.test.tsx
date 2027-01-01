/**
 * lab-archive-panel.test.tsx — UI локального архива бланков анализов (OCR).
 *
 * Покрывает: пустое состояние, добавление (поля + файл .txt), валидацию,
 * поиск/фильтры (лаборатория, даты), раскрытие текста, удаление в 2 шага,
 * экспорт/импорт JSON (мок core/apk-share), монтаж в LabDiaryTab.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const share = vi.hoisted(() => ({
  outcome: 'saved' as 'saved' | 'shared' | 'copied' | 'failed',
  copyOutcome: 'copied' as 'saved' | 'shared' | 'copied' | 'failed',
  saved: [] as Array<{ filename: string; text: string; mime?: string }>,
  copyCalls: [] as Array<{ text: string; title?: string }>,
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (filename: string, text: string, mime?: string) => {
    share.saved.push({ filename, text, mime });
    return share.outcome;
  }),
  copyOrShareText: vi.fn(async (text: string, title?: string) => {
    share.copyCalls.push({ text, title });
    return share.copyOutcome;
  }),
}));

import { LabArchivePanel } from '../LabArchivePanel';
import { LabDiaryTab } from '../LabDiaryTab';
import {
  LAB_ARCHIVE_KEY,
  addLabArchiveEntry,
  getLabArchiveEntry,
  listLabArchive,
  type LabArchiveEntry,
} from '../../../../engines/lab-archive.engine';
import { localIsoDate } from '../../../../core/local-date';

function openPanel() {
  const view = render(<LabArchivePanel />);
  fireEvent.click(screen.getByRole('button', { name: /Архив бланков \(OCR\)/ }));
  return view;
}

function storedEntries(): LabArchiveEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LAB_ARCHIVE_KEY) || '[]') as unknown;
    return Array.isArray(raw) ? (raw as LabArchiveEntry[]) : [];
  } catch {
    return [];
  }
}

function makeFile(content: string, name: string, type: string): File {
  const file = new File([content], name, { type });
  Object.defineProperty(file, 'text', { value: async () => content, configurable: true });
  return file;
}

function chooseFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

beforeEach(() => {
  localStorage.clear();
  share.outcome = 'saved';
  share.copyOutcome = 'copied';
  share.saved.length = 0;
  share.copyCalls.length = 0;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LabArchivePanel: пустое состояние и форма', () => {
  it('свернут по умолчанию; после раскрытия — пустое состояние и дата localIsoDate()', () => {
    render(<LabArchivePanel />);
    expect(screen.queryByText('Архив бланков пуст')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Архив бланков \(OCR\)/ }));
    expect(screen.getByText('Архив бланков пуст')).toBeTruthy();
    expect(screen.getByText(/0 записей/)).toBeTruthy();
    const dateInput = screen.getByLabelText(/Дата бланка/) as HTMLInputElement;
    expect(dateInput.value).toBe(localIsoDate());
  });

  it('добавляет бланк: дата, лаборатория, название, текст, метки и число маркеров', () => {
    openPanel();
    fireEvent.change(screen.getByLabelText(/Дата бланка/), { target: { value: '2026-03-15' } });
    fireEvent.change(screen.getByLabelText(/^Лаборатория$/), { target: { value: 'Инвитро' } });
    fireEvent.change(screen.getByLabelText(/Название бланка/), { target: { value: 'Общий анализ крови' } });
    fireEvent.change(screen.getByLabelText(/Текст бланка \(OCR\)/), {
      target: { value: 'Гемоглобин 150 г/л\nЛейкоциты 6.2' },
    });
    fireEvent.change(screen.getByLabelText(/Метки/), { target: { value: 'ОАК, железо' } });
    fireEvent.change(screen.getByLabelText(/Маркеров в бланке/), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'В архив' }));

    expect(screen.getByText('Общий анализ крови')).toBeTruthy();
    expect(screen.getByText('2026-03-15')).toBeTruthy();
    expect(screen.getByText('Инвитро')).toBeTruthy();
    expect(screen.getByText('12 маркеров')).toBeTruthy();
    expect(screen.getByText('ОАК')).toBeTruthy();
    expect(screen.queryByText('Архив бланков пуст')).toBeNull();

    const stored = storedEntries();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      date: '2026-03-15',
      lab: 'Инвитро',
      title: 'Общий анализ крови',
      ocrText: 'Гемоглобин 150 г/л\nЛейкоциты 6.2',
      tags: ['ОАК', 'железо'],
      markersCount: 12,
    });
    expect((screen.getByLabelText(/Текст бланка \(OCR\)/) as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByRole('status').textContent).toContain('добавлен в архив');
    expect(screen.getByRole('status').textContent).toContain('символов');
  });

  it('валидация: пустое название и пустой текст — честные ошибки, в хранилище ничего нет', () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'В архив' }));
    expect(screen.getByRole('alert').textContent).toContain('Укажите название бланка');
    expect(localStorage.getItem(LAB_ARCHIVE_KEY)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Название бланка/), { target: { value: 'Бланк' } });
    fireEvent.click(screen.getByRole('button', { name: 'В архив' }));
    expect(screen.getByRole('alert').textContent).toContain('Вставьте текст бланка');
    expect(localStorage.getItem(LAB_ARCHIVE_KEY)).toBeNull();
  });

  it('загружает текст из файла .txt через file.text(), подставляет название и сохраняет', async () => {
    openPanel();
    const text = 'Ферритин 120 нг/мл\nГемоглобин 150 г/л';
    const input = document.querySelector('input[type="file"][accept*=".txt"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    chooseFile(input!, makeFile(text, 'analiz_blood.txt', 'text/plain'));

    await waitFor(() => {
      expect((screen.getByLabelText(/Текст бланка \(OCR\)/) as HTMLTextAreaElement).value).toBe(text);
    });
    expect((screen.getByLabelText(/Название бланка/) as HTMLInputElement).value).toBe('analiz_blood');

    fireEvent.click(screen.getByRole('button', { name: 'В архив' }));
    expect(screen.getByText('analiz_blood')).toBeTruthy();
    const stored = storedEntries();
    expect(stored).toHaveLength(1);
    expect(stored[0].ocrText).toBe(text);
    expect(stored[0].title).toBe('analiz_blood');
  });

  it('неподдерживаемый файл бланка отклоняется с понятной ошибкой', async () => {
    openPanel();
    const input = document.querySelector('input[type="file"][accept*=".txt"]') as HTMLInputElement | null;
    chooseFile(input!, makeFile('pdf', 'report.pdf', 'application/pdf'));
    expect((await screen.findByRole('alert')).textContent).toContain('Поддерживаются файлы .txt, .md и .csv');
    expect(storedEntries()).toEqual([]);
  });
});

describe('LabArchivePanel: поиск, фильтры и список', () => {
  const seed = (): LabArchiveEntry[] => [
    addLabArchiveEntry({
      date: '2026-01-10',
      lab: 'Инвитро',
      title: 'Липидный профиль',
      ocrText: 'Холестерин 5.2 ммоль/л',
      tags: ['сердце'],
      markersCount: 4,
    }),
    addLabArchiveEntry({
      date: '2026-02-20',
      lab: 'Хеликс',
      title: 'Ферритин',
      ocrText: 'Ферритин 120 нг/мл',
      tags: ['железо'],
      markersCount: 1,
    }),
    addLabArchiveEntry({
      date: '2026-03-05',
      lab: 'Инвитро',
      title: 'Гормоны',
      ocrText: 'ТТГ 2.1 мМЕ/л',
    }),
  ];

  it('ищет по названию и тексту, показывает пустой результат и сбрасывает фильтры', () => {
    seed();
    openPanel();
    expect(screen.getByText('Липидный профиль')).toBeTruthy();
    expect(screen.getByText('Ферритин')).toBeTruthy();
    expect(screen.getByText('Гормоны')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Поиск по архиву/), { target: { value: 'ферритин' } });
    expect(screen.getByText('Ферритин')).toBeTruthy();
    expect(screen.queryByText('Липидный профиль')).toBeNull();
    expect(screen.queryByText('Гормоны')).toBeNull();
    expect(screen.getByText(/Найдено: 1 из 3/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Поиск по архиву/), { target: { value: 'нет такого' } });
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(screen.getByText('Липидный профиль')).toBeTruthy();
    expect(screen.getByText('Ферритин')).toBeTruthy();
    expect(screen.getByText('Гормоны')).toBeTruthy();
    expect((screen.getByLabelText(/Поиск по архиву/) as HTMLInputElement).value).toBe('');
  });

  it('фильтрует по чипам лабораторий из labArchiveStats и по диапазону дат', () => {
    seed();
    openPanel();
    const invitroChip = screen.getByRole('button', { name: 'Инвитро · 2' });
    expect(invitroChip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(invitroChip);
    expect(invitroChip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Липидный профиль')).toBeTruthy();
    expect(screen.getByText('Гормоны')).toBeTruthy();
    expect(screen.queryByText('Ферритин')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Все лаборатории' }));
    expect(screen.getByText('Ферритин')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^Дата с$/), { target: { value: '2026-02-01' } });
    fireEvent.change(screen.getByLabelText(/^Дата по$/), { target: { value: '2026-02-28' } });
    expect(screen.getByText('Ферритин')).toBeTruthy();
    expect(screen.queryByText('Липидный профиль')).toBeNull();
    expect(screen.queryByText('Гормоны')).toBeNull();
    expect(screen.getByText(/Найдено: 1 из 3/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(screen.getByText('Липидный профиль')).toBeTruthy();
    expect(screen.getByText('Гормоны')).toBeTruthy();
  });

  it('раскрывает и сворачивает полный текст бланка', () => {
    addLabArchiveEntry({
      date: '2026-03-15',
      lab: 'Хеликс',
      title: 'Бланк с текстом',
      ocrText: 'Полный текст анализа\nвторая строка результата',
    });
    openPanel();
    expect(screen.queryByText(/Полный текст анализа/)).toBeNull();
    const show = screen.getByRole('button', { name: 'Показать текст' });
    expect(show.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(show);
    expect(screen.getByText(/Полный текст анализа/)).toBeTruthy();
    expect(screen.getByText(/вторая строка результата/)).toBeTruthy();
    const hide = screen.getByRole('button', { name: 'Скрыть текст' });
    expect(hide.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(hide);
    expect(screen.queryByText(/Полный текст анализа/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Показать текст' })).toBeTruthy();
  });

  it('удаляет в 2 шага: «Удалить» → «Точно?»; после первого клика запись остаётся', () => {
    const entry = addLabArchiveEntry({
      date: '2026-03-15',
      lab: 'Инвитро',
      title: 'Старый бланк',
      ocrText: 'Текст для удаления',
    });
    openPanel();

    const first = screen.getByRole('button', { name: 'Удалить «Старый бланк»' });
    expect(first.textContent).toBe('Удалить');
    fireEvent.click(first);
    expect(getLabArchiveEntry(entry.id)).not.toBeNull();
    expect(listLabArchive()).toHaveLength(1);

    const confirm = screen.getByRole('button', { name: 'Подтвердить удаление «Старый бланк»' });
    expect(confirm.textContent).toBe('Точно?');
    expect(confirm.getAttribute('data-confirm')).toBe('yes');
    fireEvent.click(confirm);

    expect(getLabArchiveEntry(entry.id)).toBeNull();
    expect(listLabArchive()).toEqual([]);
    expect(localStorage.getItem(LAB_ARCHIVE_KEY)).toBe('[]');
    expect(screen.getByText('Архив бланков пуст')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('удалена');
  });
});

describe('LabArchivePanel: экспорт и импорт JSON', () => {
  it('экспорт: saveTextFileApk получает lab-archive-<дата>.json с конвертом v1', async () => {
    addLabArchiveEntry({
      date: '2026-03-15',
      lab: 'Инвитро',
      title: 'Экспортный бланк',
      ocrText: 'Текст для экспорта',
    });
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт JSON' }));
    await waitFor(() => expect(share.saved).toHaveLength(1));
    expect(share.saved[0].filename).toBe(`lab-archive-${localIsoDate()}.json`);
    expect(share.saved[0].mime).toBe('application/json;charset=utf-8');
    const parsed = JSON.parse(share.saved[0].text) as {
      format: string;
      version: number;
      entries: LabArchiveEntry[];
    };
    expect(parsed.format).toBe('lab-archive');
    expect(parsed.version).toBe(1);
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0].title).toBe('Экспортный бланк');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Файл сохранён'));
    expect(share.copyCalls).toHaveLength(0);
  });

  it('экспорт пустого архива — ошибка без вызова saveTextFileApk', async () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт JSON' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Архив пуст');
    expect(share.saved).toHaveLength(0);
  });

  it('если saveTextFileApk вернул failed — JSON уходит в copyOrShareText', async () => {
    share.outcome = 'failed';
    addLabArchiveEntry({ date: '2026-03-15', title: 'Фолбэк', ocrText: 'Текст' });
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт JSON' }));
    await waitFor(() => expect(share.copyCalls).toHaveLength(1));
    expect(share.copyCalls[0].text).toContain('"format": "lab-archive"');
    expect(screen.getByRole('status').textContent).toContain('JSON скопирован в буфер');
  });

  it('импорт JSON из textarea: добавляет записи, дубли пропускает, импорт закрывается', async () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Импорт JSON' }));
    const envelope = {
      format: 'lab-archive',
      version: 1,
      exportedAt: '2026-03-20T10:00:00.000Z',
      entries: [
        {
          id: 'imp_1',
          date: '2026-03-18',
          lab: 'Хеликс',
          title: 'Импортированный бланк',
          ocrText: 'ТТГ 2.1 мМЕ/л',
          tags: ['щитовидка'],
          markersCount: 1,
          createdAt: '2026-03-18T09:00:00.000Z',
          updatedAt: '2026-03-18T09:00:00.000Z',
        },
      ],
    };
    const textarea = screen.getByLabelText(/^JSON архива$/) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: JSON.stringify(envelope) } });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));

    expect(screen.getByText('Импортированный бланк')).toBeTruthy();
    expect(screen.getByText('Хеликс')).toBeTruthy();
    expect(screen.getByText('1 маркер')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Импортировано: 1');
    expect(screen.queryByLabelText(/^JSON архива$/)).toBeNull();
    expect(listLabArchive()).toHaveLength(1);
    expect(getLabArchiveEntry('imp_1')!.title).toBe('Импортированный бланк');

    fireEvent.click(screen.getByRole('button', { name: 'Импорт JSON' }));
    fireEvent.change(screen.getByLabelText(/^JSON архива$/), { target: { value: JSON.stringify(envelope) } });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));
    expect(screen.getByRole('status').textContent).toContain('Новых записей нет');
    expect(listLabArchive()).toHaveLength(1);
  });

  it('импорт JSON из файла: читает file.text() и загружает запись', async () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Импорт JSON' }));
    const payload = JSON.stringify({
      format: 'lab-archive',
      version: 1,
      exportedAt: '2026-03-20T10:00:00.000Z',
      entries: [
        {
          id: 'file_imp_1',
          date: '2026-03-19',
          title: 'Бланк из файла',
          ocrText: 'Глюкоза 5.1 ммоль/л',
          createdAt: '2026-03-19T09:00:00.000Z',
          updatedAt: '2026-03-19T09:00:00.000Z',
        },
      ],
    });
    const input = document.querySelector('input[type="file"][accept*=".json"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    chooseFile(input!, makeFile(payload, 'lab-archive.json', 'application/json'));
    await waitFor(() => expect(screen.getByText('Бланк из файла')).toBeTruthy());
    expect(getLabArchiveEntry('file_imp_1')).not.toBeNull();
    expect(listLabArchive()).toHaveLength(1);
  });

  it('честные ошибки импорта: пусто, битый JSON, чужой формат, битая запись', async () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Импорт JSON' }));
    const importBtn = () => screen.getByRole('button', { name: 'Импортировать' });

    fireEvent.click(importBtn());
    expect(screen.getByRole('alert').textContent).toContain('Файл пуст');

    fireEvent.change(screen.getByLabelText(/^JSON архива$/), { target: { value: '{bad json' } });
    fireEvent.click(importBtn());
    expect(screen.getByRole('alert').textContent).toContain('не является корректным JSON');

    fireEvent.change(screen.getByLabelText(/^JSON архива$/), { target: { value: '{"foo":1}' } });
    fireEvent.click(importBtn());
    expect(screen.getByRole('alert').textContent).toContain('Неизвестный формат архива');

    fireEvent.change(screen.getByLabelText(/^JSON архива$/), {
      target: {
        value: JSON.stringify([
          {
            id: 'bad_1',
            date: '2026-02-31',
            title: 'Битая дата',
            ocrText: 'Текст',
            createdAt: '2026-03-19T09:00:00.000Z',
            updatedAt: '2026-03-19T09:00:00.000Z',
          },
        ]),
      },
    });
    fireEvent.click(importBtn());
    expect(screen.getByRole('alert').textContent).toContain('некорректная дата');
    expect(listLabArchive()).toEqual([]);
    // Блок импорта остаётся открытым, чтобы можно было исправить JSON.
    expect(screen.getByLabelText(/^JSON архива$/)).toBeTruthy();
  });
});

describe('LabDiaryTab: монтаж архива бланков', () => {
  it('аккордеон «Архив бланков (OCR)» есть в дневнике и раскрывает форму', () => {
    render(<LabDiaryTab labs={[]} />);
    expect(screen.getByText(/Дневник анализов/)).toBeTruthy();
    const toggle = screen.getByRole('button', { name: /Архив бланков \(OCR\)/ });
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'В архив' })).toBeTruthy();
    expect(screen.getByLabelText(/Текст бланка \(OCR\)/)).toBeTruthy();
  });
});
