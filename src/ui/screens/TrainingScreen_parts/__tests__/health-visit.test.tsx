/**
 * health-visit.test.tsx — раздел «Визит и документы» студии «Здоровье»
 * (Training Ledger v2, HS-волна 2).
 * V1: превью, печать/PDF (printHtmlApk), копирование текста (shareOrCopyText),
 *     переходы onOpenSection.
 * V2: свои вопросы, статусы «спросил/ответил», фильтр, удаление, storage-событие.
 * V3: документ из метаданных файла (без base64), сам файл — локально в IndexedDB
 *     (`health-document-files`), OCR по сохранённому файлу (в т.ч. после
 *     перезагрузки экрана) → очередь импорта → подтверждение, честный отказ при
 *     отсутствии распознанных строк, фильтры/поиск, подтверждение документа без
 *     файла на устройстве, честный статус при отказе локального сохранения.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';
import React from 'react';

const { printHtmlApkMock, processUploadedFileMock } = vi.hoisted(() => ({
  printHtmlApkMock: vi.fn(),
  processUploadedFileMock: vi.fn(),
}));

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: (...args: unknown[]) => printHtmlApkMock(...args),
}));

vi.mock('../../../../core/ocr-engine', () => ({
  processUploadedFile: (...args: unknown[]) => processUploadedFileMock(...args),
}));

import { StudioHealthVisitSection } from '../StudioHealthVisitSection';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { HEALTH_DOCUMENTS_KEY } from '../../../../engines/studios/health-documents';
import {
  _resetHealthDocumentFilesForTests,
  hasDocumentFile,
  listDocumentFileIds,
  removeDocumentFile,
  saveDocumentFile,
} from '../../../../engines/studios/health-document-files';
import { VISIT_QUESTIONS_KEY } from '../../../../engines/studios/visit-questions';

function seedProfile(settings: Record<string, unknown>) {
  localStorage.setItem('he_profile_v2', JSON.stringify({ id: 'test-user', name: 'Тест', role: 'user', settings }));
}

function seedDiary(entries: unknown[]) {
  localStorage.setItem('he_health_diary', JSON.stringify(entries));
}

function diaryEntry(date: string, zones: Record<string, number>, total: number) {
  return {
    id: `e-${date}`,
    date,
    pain: { zones, totalScore: total },
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

beforeEach(() => {
  localStorage.clear();
  _resetHealthDocumentFilesForTests();
  _resetProfileModuleStateForTests();
  printHtmlApkMock.mockReset();
  processUploadedFileMock.mockReset();
});

afterEach(() => {
  cleanup();
  _resetHealthDocumentFilesForTests();
  localStorage.clear();
  try {
    delete (navigator as unknown as { clipboard?: unknown }).clipboard;
  } catch {
    /* clipboard мог быть объявлен без configurable */
  }
});

describe('StudioHealthVisitSection — V1 подготовка к визиту', () => {
  it('показывает превью из реальных данных, печатает автономный HTML и копирует текст', async () => {
    const yesterday = shiftIsoDate(localIsoDate(), -1);
    seedProfile({
      personal: { age: 34, sex: 'male', height: 180, weight: 82 },
      pharma: { phase: 'pct' },
      nutrition: {
        currentSupplements: [{ id: 'vitd', name: 'Витамин D3', doseMg: 2000, doseUnit: 'IU' }],
        currentMedications: [{ id: 'asp', name: 'Аспирин', doseMg: 100, doseUnit: 'mg', frequency: 'daily' }],
      },
    });
    seedDiary([diaryEntry(yesterday, { knee_l: 6, lower_back: 4 }, 10)]);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
      writable: true,
    });
    printHtmlApkMock.mockResolvedValue('saved');
    const onOpenSection = vi.fn();

    const { container } = render(<StudioHealthVisitSection onOpenSection={onOpenSection} />);
    expect(container.querySelector('.health-visit')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Визит и документы' })).toBeTruthy();
    const text = container.textContent || '';
    expect(text).toContain('Подготовка к визиту');
    expect(text).toContain('Вопросы и «открытое»');
    expect(text).toContain('Документы');

    await waitFor(() => {
      const preview = container.querySelector('.hv-preview')?.textContent || '';
      expect(preview).toContain('34 года');
      expect(preview).toContain('пол мужской');
      expect(preview).toContain('линза ААС «ПКТ»');
      expect(preview).toContain('Колено слева — средняя 6/10, пик 6/10, 1 дн.');
      expect(preview).toContain('Аспирин');
      expect(preview).toContain('Витамин D3');
    });

    // «Скопировать текст» — shareOrCopyText → clipboard.writeText.
    fireEvent.click(screen.getByRole('button', { name: 'Скопировать текст' }));
    await waitFor(() =>
      expect(container.querySelector('.hv-report-status')?.textContent || '').toContain('скопирован'),
    );
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = String(writeText.mock.calls[0][0]);
    expect(copied).toContain('ПОДГОТОВКА К ВИЗИТУ');
    expect(copied).toContain('линза ААС: ПКТ');
    expect(copied).toContain('Колено слева');
    expect(copied).toContain('Витамин D3');

    // «Печать / PDF» — printHtmlApk(html, 'health-visit.html', text).
    fireEvent.click(screen.getByRole('button', { name: 'Печать / PDF' }));
    await waitFor(() => expect(printHtmlApkMock).toHaveBeenCalledTimes(1));
    const [htmlArg, fileNameArg, fallbackArg] = printHtmlApkMock.mock.calls[0] as [string, string, string];
    expect(fileNameArg).toBe('health-visit.html');
    expect(htmlArg).toContain('<!DOCTYPE html>');
    expect(htmlArg).toContain('@media print');
    expect(htmlArg).toContain('Колено слева');
    expect(fallbackArg).toContain('ПОДГОТОВКА К ВИЗИТУ');
    await waitFor(() => expect(container.querySelector('.hv-report-status')?.textContent || '').toContain('печати'));

    // Переходы в разделы студии из отчёта.
    fireEvent.click(screen.getByRole('button', { name: 'Открыть анализы' }));
    expect(onOpenSection).toHaveBeenCalledWith('labs');
    fireEvent.click(screen.getByRole('button', { name: 'Профилактика' }));
    expect(onOpenSection).toHaveBeenCalledWith('prevention');
    fireEvent.click(screen.getByRole('button', { name: 'Тело и боль' }));
    expect(onOpenSection).toHaveBeenCalledWith('body');
  });

  it('провал печати показывает честный статус, а не «готово»', async () => {
    printHtmlApkMock.mockResolvedValue('failed');
    const { container } = render(<StudioHealthVisitSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Печать / PDF' }));
    await waitFor(() => {
      const status = container.querySelector('.hv-report-status');
      expect(status?.getAttribute('data-ok')).toBe('0');
      expect(status?.textContent || '').toContain('Не удалось напечатать');
    });
  });
});

describe('StudioHealthVisitSection — V2 вопросы и «открытое»', () => {
  it('добавляет свой вопрос, меняет статус, фильтрует, удаляет и реагирует на storage', async () => {
    seedProfile({ personal: { age: 30, sex: 'male' }, pharma: { phase: 'baseline' } });
    const { container } = render(<StudioHealthVisitSection />);

    // Сгенерированные вопросы по просроченной профилактике (анализов нет).
    await waitFor(() => {
      const generated = container.querySelectorAll('.hv-q-item[data-source="prevention"]');
      expect(generated.length).toBeGreaterThan(0);
    });

    // Пустая отправка — честная подсказка, запись не создаётся.
    fireEvent.click(screen.getByRole('button', { name: 'Добавить вопрос' }));
    await waitFor(() =>
      expect(container.querySelector('.hv-q-status')?.textContent || '').toContain('Введите текст вопроса'),
    );
    expect(localStorage.getItem(VISIT_QUESTIONS_KEY)).toBeNull();

    // Добавление своего вопроса.
    const input = screen.getByLabelText('Новый вопрос врачу') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Нужно ли пересдать ферритин?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить вопрос' }));
    await waitFor(() => expect(container.textContent).toContain('Нужно ли пересдать ферритин?'));
    expect(input.value).toBe('');
    const raw1 = JSON.parse(localStorage.getItem(VISIT_QUESTIONS_KEY) || '{}') as {
      userQuestions?: Array<{ id: string; text: string; status: string }>;
    };
    expect(raw1.userQuestions).toHaveLength(1);
    const userQ = raw1.userQuestions![0];
    expect(userQ.id.startsWith('user:')).toBe(true);

    const itemEl = () => container.querySelector(`[data-question-id="${userQ.id}"]`) as HTMLElement | null;
    expect(itemEl()!.getAttribute('data-status')).toBe('open');
    expect(itemEl()!.getAttribute('data-source')).toBe('user');

    // Отметить «Спросил».
    fireEvent.click(within(itemEl()!).getByRole('button', { name: 'Спросил' }));
    await waitFor(() => expect(itemEl()!.getAttribute('data-status')).toBe('asked'));
    const raw2 = JSON.parse(localStorage.getItem(VISIT_QUESTIONS_KEY) || '{}') as {
      userQuestions?: Array<{ id: string; status: string }>;
    };
    expect(raw2.userQuestions![0].status).toBe('asked');

    // Фильтр по статусу: в «Спросил» свой вопрос есть, в «Открыт» — нет.
    fireEvent.click(container.querySelector('#hv-q-filter-tab-asked') as HTMLElement);
    expect(itemEl()).toBeTruthy();
    expect(container.querySelectorAll('.hv-q-item[data-status="asked"]').length).toBe(1);
    fireEvent.click(container.querySelector('#hv-q-filter-tab-open') as HTMLElement);
    expect(itemEl()).toBeNull();
    expect(container.querySelectorAll('.hv-q-item[data-status="open"]').length).toBeGreaterThan(0);
    fireEvent.click(container.querySelector('#hv-q-filter-tab-all') as HTMLElement);
    expect(itemEl()).toBeTruthy();

    // «Ответил» → answered.
    fireEvent.click(within(itemEl()!).getByRole('button', { name: 'Ответил' }));
    await waitFor(() => expect(itemEl()!.getAttribute('data-status')).toBe('answered'));

    // Удалить свой вопрос.
    fireEvent.click(within(itemEl()!).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(itemEl()).toBeNull());
    const raw3 = JSON.parse(localStorage.getItem(VISIT_QUESTIONS_KEY) || '{}') as { userQuestions?: unknown[] };
    expect(raw3.userQuestions).toEqual([]);
    expect(container.querySelector('.hv-q-status')?.textContent || '').toContain('удалён');

    // Внешнее изменение localStorage → storage-событие обновляет список.
    localStorage.setItem(
      VISIT_QUESTIONS_KEY,
      JSON.stringify({
        userQuestions: [
          {
            id: 'user:ext',
            text: 'Вопрос из другого таба',
            reason: 'Добавлен пользователем',
            source: 'user',
            priority: 2,
            status: 'open',
          },
        ],
        statuses: {},
      }),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: VISIT_QUESTIONS_KEY }));
    });
    await waitFor(() => expect(container.textContent).toContain('Вопрос из другого таба'));
  });
});

describe('StudioHealthVisitSection — V3 документы', () => {
  it('добавляет документ из метаданных файла (без base64), ищет, фильтрует и удаляет', async () => {
    const { container } = render(<StudioHealthVisitSection />);
    expect(container.textContent).toContain('Документов нет');
    expect(container.textContent || '').toContain('до 25 МБ');
    expect(container.textContent || '').toContain('на сервер ничего не уходит');
    expect(container.textContent || '').toContain('работает по сохранённому файлу и после перезагрузки');

    fireEvent.change(screen.getByLabelText('Название документа'), {
      target: { value: 'Биохимия январь' },
    });
    fireEvent.change(screen.getByLabelText('Клиника'), { target: { value: 'Инвитро' } });
    fireEvent.change(screen.getByLabelText('Заметка к документу'), { target: { value: 'утренний бланк' } });

    const file = new File(['test-content'], 'bio.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Файл документа'), { target: { files: [file] } });
    expect(container.textContent).toContain('Выбран файл: bio.pdf');

    fireEvent.click(screen.getByRole('button', { name: 'Добавить документ' }));
    await waitFor(() => expect(container.querySelectorAll('.hv-doc').length).toBe(1));
    // Файл сохраняется локально в IndexedDB-хранилище (в тестах — memory-режим) и
    // статус честно сообщает, что OCR доступен и после перезагрузки.
    await waitFor(() => {
      expect(container.querySelector('.hv-doc-status')?.textContent || '').toContain(
        'Файл сохранён локально на этом устройстве — OCR доступен и после перезагрузки',
      );
    });

    const raw = localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '';
    expect(raw).toContain('bio.pdf');
    expect(raw).toContain('Биохимия январь');
    // Только метаданные: содержимое файла/base64 в localStorage не пишутся.
    expect(raw).not.toContain('test-content');
    expect(raw).not.toContain('data:');
    const stored = JSON.parse(raw) as Array<{
      id: string;
      kind: string;
      status: string;
      fileName: string;
      fileSize: number;
      clinic: string;
      notes: string;
    }>;
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      kind: 'lab',
      status: 'manual',
      fileName: 'bio.pdf',
      fileSize: file.size,
      clinic: 'Инвитро',
      notes: 'утренний бланк',
    });
    expect(await hasDocumentFile(stored[0].id)).toBe(true);
    expect(await listDocumentFileIds()).toEqual([stored[0].id]);

    const docText = container.querySelector('.hv-doc')!.textContent || '';
    expect(docText).toContain('Биохимия январь');
    expect(docText).toContain('Вручную');
    expect(docText).toContain('Анализы');
    expect(docText).toContain('bio.pdf');
    expect(docText).toContain('Инвитро');
    expect(docText).toContain('утренний бланк');
    expect(docText).toContain('Файл сохранён локально на этом устройстве');
    expect(container.querySelector('.hv-doc')!.getAttribute('data-stored-file')).toBe('1');
    expect(container.querySelector('.hv-doc [data-stored-file="1"]')).toBeTruthy();
    // Файл выбран в сессии и сохранён локально — кнопка OCR доступна.
    expect(
      (
        within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', {
          name: 'Разобрать (OCR)',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);

    // Поиск.
    const search = screen.getByLabelText('Поиск документов');
    fireEvent.change(search, { target: { value: 'нет такого' } });
    expect(container.querySelectorAll('.hv-doc').length).toBe(0);
    expect(container.textContent).toContain('Ничего не найдено');
    fireEvent.change(search, { target: { value: 'биохим' } });
    expect(container.querySelectorAll('.hv-doc').length).toBe(1);
    fireEvent.change(search, { target: { value: '' } });

    // Фильтр по типу и статусу.
    const kindFilter = screen.getByRole('group', { name: 'Фильтр по типу документа' });
    fireEvent.click(within(kindFilter).getByRole('button', { name: 'Заключение' }));
    expect(container.querySelectorAll('.hv-doc').length).toBe(0);
    fireEvent.click(within(kindFilter).getByRole('button', { name: 'Все типы' }));
    expect(container.querySelectorAll('.hv-doc').length).toBe(1);
    fireEvent.click(container.querySelector('#hv-doc-status-tab-confirmed') as HTMLElement);
    expect(container.querySelectorAll('.hv-doc').length).toBe(0);
    fireEvent.click(container.querySelector('#hv-doc-status-tab-all') as HTMLElement);
    expect(container.querySelectorAll('.hv-doc').length).toBe(1);

    // Удаление: документ и локально сохранённый файл удаляются.
    fireEvent.click(within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(container.querySelectorAll('.hv-doc').length).toBe(0));
    expect(container.textContent).toContain('Документов нет');
    expect(JSON.parse(localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '[]')).toEqual([]);
    await waitFor(async () => expect(await hasDocumentFile(stored[0].id)).toBe(false));
    expect(await listDocumentFileIds()).toEqual([]);
  });

  it('«Разобрать (OCR)» → строки в очереди импорта, статус ocr_ai, привязка кодов, затем «Подтвердить» → confirmed', async () => {
    processUploadedFileMock.mockResolvedValue({
      text: 'АЛТ 55',
      labs: [{ code: 'ALT', name: 'АЛТ', value: 55, unit: 'Ед/л', refLow: 0, refHigh: 40 }],
      meals: [],
      source: 'text',
      confidence: 0.8,
      warnings: [],
      date: '2026-01-10',
    });
    const onOpenSection = vi.fn();
    const { container } = render(<StudioHealthVisitSection onOpenSection={onOpenSection} />);

    fireEvent.change(screen.getByLabelText('Название документа'), { target: { value: 'Биохимия' } });
    const file = new File(['alt 55'], 'bio.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Файл документа'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить документ' }));
    await waitFor(() => expect(container.querySelectorAll('.hv-doc').length).toBe(1));

    fireEvent.click(
      within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', { name: 'Разобрать (OCR)' }),
    );
    await waitFor(() => expect(processUploadedFileMock).toHaveBeenCalledTimes(1));
    expect(processUploadedFileMock.mock.calls[0][0]).toBe(file);
    expect(processUploadedFileMock.mock.calls[0][1]).toMatchObject({ purpose: 'labs' });

    await waitFor(() => expect(container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('ocr_ai'));
    const queue = JSON.parse(localStorage.getItem('he_lab_import_queue_v1') || '[]') as Array<{
      code: string;
      value: number;
      unit: string;
      date: string;
      source: string;
      status: string;
    }>;
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ code: 'ALT', value: 55, unit: 'Ед/л', date: '2026-01-10', status: 'pending' });
    expect(queue[0].source).toContain('bio.pdf');
    const storedDoc = (
      JSON.parse(localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '[]') as Array<{
        status: string;
        linkedLabCodes: string[];
      }>
    )[0];
    expect(storedDoc.status).toBe('ocr_ai');
    expect(storedDoc.linkedLabCodes).toEqual(['ALT']);
    expect(container.querySelector('.hv-doc')!.textContent || '').toContain('ALT');
    expect(container.querySelector('.hv-doc-status')?.textContent || '').toContain('Распознано строк: 1');

    // Переход к очереди импорта доступен, пока документ не подтверждён.
    fireEvent.click(screen.getByRole('button', { name: 'Открыть очередь импорта' }));
    expect(onOpenSection).toHaveBeenCalledWith('labs');

    // Подтвердить → confirmed.
    fireEvent.click(
      within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', { name: 'Подтвердить' }),
    );
    await waitFor(() => expect(container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('confirmed'));
    expect(container.querySelector('.hv-doc')!.textContent || '').toContain('Подтверждён');
    expect(
      (JSON.parse(localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '[]') as Array<{ status: string }>)[0].status,
    ).toBe('confirmed');
  });

  it('OCR без распознанных строк честно не меняет статус и не пополняет очередь', async () => {
    processUploadedFileMock.mockResolvedValue({
      text: '',
      labs: [],
      meals: [],
      source: 'text',
      confidence: 0,
      warnings: ['Маркеры не найдены'],
      date: undefined,
    });
    const { container } = render(<StudioHealthVisitSection />);
    fireEvent.change(screen.getByLabelText('Название документа'), { target: { value: 'Нечёткое фото' } });
    const file = new File(['blur'], 'blur.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Файл документа'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить документ' }));
    await waitFor(() => expect(container.querySelectorAll('.hv-doc').length).toBe(1));

    fireEvent.click(
      within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', { name: 'Разобрать (OCR)' }),
    );
    await waitFor(() => {
      const status = container.querySelector('.hv-doc-status');
      expect(status?.getAttribute('data-ok')).toBe('0');
      expect(status?.textContent || '').toContain('Распознать значения не удалось');
      expect(status?.textContent || '').toContain('Маркеры не найдены');
    });
    expect(container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('manual');
    expect(localStorage.getItem('he_lab_import_queue_v1')).toBeNull();
    expect(
      (JSON.parse(localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '[]') as Array<{ linkedLabCodes: string[] }>)[0]
        .linkedLabCodes,
    ).toEqual([]);
  });

  it('документ из хранилища без файла на устройстве: OCR недоступен, подтвердить можно вручную', async () => {
    localStorage.setItem(
      HEALTH_DOCUMENTS_KEY,
      JSON.stringify([
        {
          id: 'doc_seed',
          title: 'Старый бланк',
          kind: 'lab',
          date: '2026-01-05',
          clinic: 'Инвитро',
          notes: '',
          fileName: 'old.pdf',
          fileSize: 5120,
          status: 'manual',
          linkedLabCodes: [],
          createdAt: '2026-01-05T00:00:00.000Z',
          updatedAt: '2026-01-05T00:00:00.000Z',
        },
      ]),
    );
    const { container } = render(<StudioHealthVisitSection />);
    await waitFor(() => expect(container.querySelector('.hv-doc')).toBeTruthy());
    const docEl = container.querySelector('.hv-doc') as HTMLElement;
    expect(docEl.textContent || '').toContain('old.pdf');
    expect(docEl.textContent || '').toContain('5 КБ');
    expect(docEl.textContent || '').toContain('Файл не найден на этом устройстве');
    expect(docEl.textContent || '').toContain('добавьте файл заново');
    expect(docEl.textContent || '').not.toContain('Файл сохранён локально');
    expect(docEl.getAttribute('data-stored-file')).toBe('0');
    const parseBtn = within(docEl).getByRole('button', { name: 'Разобрать (OCR)' }) as HTMLButtonElement;
    expect(parseBtn.disabled).toBe(true);

    fireEvent.click(within(docEl).getByRole('button', { name: 'Подтвердить' }));
    await waitFor(() => expect(container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('confirmed'));
    expect(container.querySelector('.hv-doc')!.textContent || '').not.toContain('Файл не найден на этом устройстве');
  });

  it('файл сохранён локально: после перезагрузки экрана OCR работает по сохранённому файлу', async () => {
    processUploadedFileMock.mockResolvedValue({
      text: 'АЛТ 55',
      labs: [{ code: 'ALT', name: 'АЛТ', value: 55, unit: 'Ед/л', refLow: 0, refHigh: 40 }],
      meals: [],
      source: 'text',
      confidence: 0.8,
      warnings: [],
      date: '2026-01-11',
    });
    const first = render(<StudioHealthVisitSection />);
    fireEvent.change(screen.getByLabelText('Название документа'), { target: { value: 'После перезагрузки' } });
    const file = new File(['alt 55'], 'reload.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Файл документа'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить документ' }));
    await waitFor(() =>
      expect(first.container.querySelector('.hv-doc-status')?.textContent || '').toContain('Файл сохранён локально'),
    );
    const docId = (JSON.parse(localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '[]') as Array<{ id: string }>)[0].id;
    expect(await hasDocumentFile(docId)).toBe(true);

    // «Перезагрузка»: экран размонтирован, ссылки на File в памяти компонента больше нет —
    // файл должен подняться из локального хранилища.
    first.unmount();
    const second = render(<StudioHealthVisitSection />);
    await waitFor(() => expect(second.container.querySelector('.hv-doc')).toBeTruthy());
    await waitFor(() => {
      const btn = within(second.container.querySelector('.hv-doc') as HTMLElement).getByRole('button', {
        name: 'Разобрать (OCR)',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });
    const docEl = second.container.querySelector('.hv-doc') as HTMLElement;
    expect(docEl.getAttribute('data-stored-file')).toBe('1');
    expect(docEl.textContent || '').toContain('Файл сохранён локально на этом устройстве');

    fireEvent.click(within(docEl).getByRole('button', { name: 'Разобрать (OCR)' }));
    await waitFor(() => expect(processUploadedFileMock).toHaveBeenCalledTimes(1));
    const loadedArg = processUploadedFileMock.mock.calls[0][0] as File;
    expect(loadedArg).not.toBe(file);
    expect(loadedArg.name).toBe('reload.pdf');
    expect(loadedArg.type).toBe('application/pdf');
    expect(loadedArg.size).toBe(file.size);
    expect(processUploadedFileMock.mock.calls[0][1]).toMatchObject({ purpose: 'labs' });
    await waitFor(() => expect(second.container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('ocr_ai'));
    const queue = JSON.parse(localStorage.getItem('he_lab_import_queue_v1') || '[]') as Array<{
      code: string;
      value: number;
    }>;
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ code: 'ALT', value: 55 });
  });

  it('файл удалён с устройства после монтирования: OCR честно сообщает «Файл не найден…» и не меняет статус', async () => {
    await saveDocumentFile('doc_vanished', new File(['vanished'], 'vanished.pdf', { type: 'application/pdf' }));
    localStorage.setItem(
      HEALTH_DOCUMENTS_KEY,
      JSON.stringify([
        {
          id: 'doc_vanished',
          title: 'Пропавший файл',
          kind: 'lab',
          date: '2026-01-06',
          clinic: '',
          notes: '',
          fileName: 'vanished.pdf',
          fileSize: 8,
          status: 'manual',
          linkedLabCodes: [],
          createdAt: '2026-01-06T00:00:00.000Z',
          updatedAt: '2026-01-06T00:00:00.000Z',
        },
      ]),
    );
    const { container } = render(<StudioHealthVisitSection />);
    await waitFor(() => expect(container.querySelector('.hv-doc')).toBeTruthy());
    await waitFor(() => {
      const btn = within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', {
        name: 'Разобрать (OCR)',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    expect(await removeDocumentFile('doc_vanished')).toBe(true);
    fireEvent.click(
      within(container.querySelector('.hv-doc') as HTMLElement).getByRole('button', { name: 'Разобрать (OCR)' }),
    );
    await waitFor(() => {
      const status = container.querySelector('.hv-doc-status');
      expect(status?.getAttribute('data-ok')).toBe('0');
      expect(status?.textContent || '').toContain('Файл не найден на этом устройстве');
      expect(status?.textContent || '').toContain('Статус не изменён');
    });
    expect(processUploadedFileMock).not.toHaveBeenCalled();
    expect(container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('manual');
    expect(await hasDocumentFile('doc_vanished')).toBe(false);
  });

  it('отказ локального сохранения: документ не теряется, OCR в сессии работает, статус честный', async () => {
    processUploadedFileMock.mockResolvedValue({
      text: 'АЛТ 42',
      labs: [{ code: 'ALT', name: 'АЛТ', value: 42, unit: 'Ед/л' }],
      meals: [],
      source: 'text',
      confidence: 0.7,
      warnings: [],
      date: '2026-01-12',
    });
    const { container } = render(<StudioHealthVisitSection />);
    fireEvent.change(screen.getByLabelText('Название документа'), { target: { value: 'Без сохранения' } });
    const file = new File(['alt 42'], 'nosave.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Файл документа'), { target: { files: [file] } });

    const prevVitest = process.env.VITEST;
    process.env.VITEST = 'false';
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('IndexedDB недоступен');
      },
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Добавить документ' }));
      await waitFor(() => {
        const status = container.querySelector('.hv-doc-status');
        expect(status?.getAttribute('data-ok')).toBe('0');
        expect(status?.textContent || '').toContain('Файл сохранить не удалось');
        expect(status?.textContent || '').toContain('в этой сессии OCR доступен, после перезагрузки — нет');
      });
    } finally {
      vi.unstubAllGlobals();
      if (prevVitest === undefined) delete process.env.VITEST;
      else process.env.VITEST = prevVitest;
    }

    // Документ остался в реестре; файл есть только в памяти сессии — OCR работает.
    expect(container.querySelectorAll('.hv-doc').length).toBe(1);
    const docEl = container.querySelector('.hv-doc') as HTMLElement;
    expect(docEl.getAttribute('data-stored-file')).toBe('0');
    expect(docEl.textContent || '').not.toContain('Файл сохранён локально');
    const parseBtn = within(docEl).getByRole('button', { name: 'Разобрать (OCR)' }) as HTMLButtonElement;
    expect(parseBtn.disabled).toBe(false);

    fireEvent.click(parseBtn);
    await waitFor(() => expect(processUploadedFileMock).toHaveBeenCalledTimes(1));
    expect(processUploadedFileMock.mock.calls[0][0]).toBe(file);
    await waitFor(() => expect(container.querySelector('.hv-doc')!.getAttribute('data-status')).toBe('ocr_ai'));
  });
});
