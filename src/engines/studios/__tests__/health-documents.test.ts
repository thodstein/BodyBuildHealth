/**
 * health-documents.test.ts — V3 «Документы» (HS-волна 2): реестр метаданных
 * `he_health_documents_v1`, CRUD, привязка к анализам, подтверждение, передача
 * распознанных строк в очередь импорта (`lab-import-queue`) без выдуманных
 * значений, фильтр/поиск, устойчивость к битому JSON.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HEALTH_DOCUMENTS_CAP,
  HEALTH_DOCUMENTS_KEY,
  HEALTH_DOCUMENT_KINDS,
  HEALTH_DOCUMENT_KIND_LABELS,
  HEALTH_DOCUMENT_STATUSES,
  HEALTH_DOCUMENT_STATUS_LABELS,
  addDocument,
  confirmDocument,
  enqueueDocumentLabs,
  filterDocuments,
  linkDocumentToLabs,
  listDocuments,
  normalizeLabCodes,
  removeDocument,
  updateDocument,
} from '../health-documents';
import { LAB_IMPORT_QUEUE_KEY, getLabImportQueue, getPendingLabQueue } from '../lab-import-queue';
import { localIsoDate } from '../../../core/local-date';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('health-documents — реестр метаданных', () => {
  it('добавляет документ: дефолты, нормализация, только метаданные (без base64/содержимого)', () => {
    expect(HEALTH_DOCUMENT_KINDS).toEqual(['lab', 'conclusion', 'visit', 'imaging', 'other']);
    expect(HEALTH_DOCUMENT_STATUSES).toEqual(['manual', 'ocr_ai', 'confirmed']);
    expect(HEALTH_DOCUMENT_KIND_LABELS.lab).toBe('Анализы');
    expect(HEALTH_DOCUMENT_STATUS_LABELS.confirmed).toBe('Подтверждён');

    const doc = addDocument({
      title: '  Биохимия, январь  ',
      kind: 'lab',
      date: '2026-01-10',
      clinic: '  Инвитро  ',
      notes: '  утренний бланк  ',
      fileName: ' bio.pdf ',
      fileSize: 123456.4,
      linkedLabCodes: [' alt ', 'AST', 'ALT', ''],
    });
    expect(doc).toBeTruthy();
    expect(doc!.id).toMatch(/^doc_/);
    expect(doc).toMatchObject({
      title: 'Биохимия, январь',
      kind: 'lab',
      date: '2026-01-10',
      clinic: 'Инвитро',
      notes: 'утренний бланк',
      fileName: 'bio.pdf',
      fileSize: 123456,
      status: 'manual',
      linkedLabCodes: ['ALT', 'AST'],
    });
    expect(doc!.createdAt).toBeTruthy();
    expect(doc!.updatedAt).toBe(doc!.createdAt);

    const raw = localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '';
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe(doc!.id);
    // В localStorage — только метаданные, без base64/содержимого файла.
    expect(raw).not.toContain('data:');
    expect(raw).not.toContain('base64');
    expect(Object.keys(parsed[0]).sort()).toEqual(
      [
        'clinic',
        'createdAt',
        'date',
        'fileName',
        'fileSize',
        'id',
        'kind',
        'linkedLabCodes',
        'notes',
        'status',
        'title',
        'updatedAt',
      ].sort(),
    );
  });

  it('название может падать на имя файла; без названия и файла → null; невалидные поля нормализуются', () => {
    expect(addDocument({})).toBeNull();
    expect(addDocument({ title: '   ' })).toBeNull();
    expect(addDocument({ title: '  ', fileName: '  ' })).toBeNull();

    const byFile = addDocument({ fileName: 'photo.png', kind: 'bad' as never, date: '2026-13-99' });
    expect(byFile).toBeTruthy();
    expect(byFile!.title).toBe('photo.png');
    expect(byFile!.kind).toBe('other');
    expect(byFile!.date).toBe(localIsoDate());
    expect(byFile!.fileSize).toBe(0);
    expect(byFile!.linkedLabCodes).toEqual([]);

    const noDate = addDocument({ title: 'Заключение' });
    expect(noDate!.date).toBe(localIsoDate());
    expect(noDate!.kind).toBe('other');
  });

  it('listDocuments сортирует по дате документа ↓ (новые сверху)', () => {
    const a = addDocument({ title: 'A', date: '2026-01-10' })!;
    const b = addDocument({ title: 'B', date: '2026-03-01' })!;
    const c = addDocument({ title: 'C', date: '2026-02-01' })!;
    expect(listDocuments().map((d) => d.id)).toEqual([b.id, c.id, a.id]);
  });

  it('updateDocument обновляет поля и updatedAt, несуществующий id → null', () => {
    const doc = addDocument({ title: 'Старое', kind: 'lab', date: '2026-01-10' })!;
    const updated = updateDocument(doc.id, {
      title: '  Новое  ',
      kind: 'visit',
      date: '2026-05-05',
      clinic: 'Клиника',
      notes: 'заметка',
      status: 'ocr_ai',
    });
    expect(updated).toBeTruthy();
    expect(updated!.title).toBe('Новое');
    expect(updated!.kind).toBe('visit');
    expect(updated!.date).toBe('2026-05-05');
    expect(updated!.clinic).toBe('Клиника');
    expect(updated!.notes).toBe('заметка');
    expect(updated!.status).toBe('ocr_ai');
    // Пустое название не затирает существующее.
    expect(updateDocument(doc.id, { title: '   ' })!.title).toBe('Новое');
    // Невалидная дата не затирает существующую.
    expect(updateDocument(doc.id, { date: 'not-a-date' })!.date).toBe('2026-05-05');
    expect(updateDocument('doc_missing', { title: 'X' })).toBeNull();
    expect(updateDocument('', { title: 'X' })).toBeNull();
  });

  it('linkDocumentToLabs заменяет коды нормализованным списком; confirmDocument → confirmed', () => {
    const doc = addDocument({ title: 'Биохимия', kind: 'lab' })!;
    expect(normalizeLabCodes([' alt ', 'ast', 'ALT', '', 5])).toEqual(['ALT', 'AST']);

    const linked = linkDocumentToLabs(doc.id, [' alt ', 'ast', 'ALT']);
    expect(linked).toBeTruthy();
    expect(linked!.linkedLabCodes).toEqual(['ALT', 'AST']);
    expect(linkDocumentToLabs(doc.id, [])!.linkedLabCodes).toEqual([]);
    expect(linkDocumentToLabs('doc_missing', ['ALT'])).toBeNull();

    const confirmed = confirmDocument(doc.id);
    expect(confirmed!.status).toBe('confirmed');
    expect(listDocuments()[0].status).toBe('confirmed');
    expect(confirmDocument('doc_missing')).toBeNull();
  });

  it('removeDocument удаляет запись; отсутствующий id → false', () => {
    const doc = addDocument({ title: 'Удалить', kind: 'other' })!;
    expect(removeDocument(doc.id)).toBe(true);
    expect(listDocuments()).toEqual([]);
    expect(removeDocument(doc.id)).toBe(false);
    expect(removeDocument('')).toBe(false);
  });

  it('битый JSON и мусор в хранилище → пустой/валидный список без падений', () => {
    localStorage.setItem(HEALTH_DOCUMENTS_KEY, '{битый json');
    expect(listDocuments()).toEqual([]);

    localStorage.setItem(HEALTH_DOCUMENTS_KEY, JSON.stringify({ not: 'array' }));
    expect(listDocuments()).toEqual([]);

    localStorage.setItem(
      HEALTH_DOCUMENTS_KEY,
      JSON.stringify([
        null,
        { id: '' },
        { id: 'doc_ok', title: '  Биохимия  ', kind: 'lab', status: 'нет', linkedLabCodes: ['alt', 'ALT', 7] },
        { id: 'doc_ok', title: 'Дубликат id' },
        { id: 'doc_bad_date', title: 'Без даты', date: '2026-02-31' },
      ]),
    );
    const docs = listDocuments();
    expect(docs).toHaveLength(2);
    expect(docs.find((d) => d.id === 'doc_ok')).toMatchObject({
      title: 'Биохимия',
      kind: 'lab',
      status: 'manual',
      linkedLabCodes: ['ALT'],
      fileSize: 0,
      date: localIsoDate(),
    });
    expect(docs.find((d) => d.id === 'doc_bad_date')!.date).toBe(localIsoDate());
  });

  it('кап реестра: в хранилище остаются последние HEALTH_DOCUMENTS_CAP записей', () => {
    expect(HEALTH_DOCUMENTS_CAP).toBe(200);
    // Наполняем хранилище напрямую, чтобы не тратить время на 200 addDocument.
    const seeded = Array.from({ length: HEALTH_DOCUMENTS_CAP }, (_, i) => ({
      id: `doc_seed_${i}`,
      title: `Документ ${i}`,
      kind: 'other',
      date: '2026-01-01',
      clinic: '',
      notes: '',
      fileName: '',
      fileSize: 0,
      status: 'manual',
      linkedLabCodes: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));
    localStorage.setItem(HEALTH_DOCUMENTS_KEY, JSON.stringify(seeded));
    const added = addDocument({ title: 'Новый сверху', date: '2026-01-02' });
    expect(added).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem(HEALTH_DOCUMENTS_KEY) || '[]') as Array<{ id: string }>;
    expect(stored).toHaveLength(HEALTH_DOCUMENTS_CAP);
    expect(stored[stored.length - 1].id).toBe(added!.id);
    expect(stored.some((d) => d.id === 'doc_seed_0')).toBe(false);
  });
});

describe('health-documents — OCR → очередь импорта → подтверждение', () => {
  it('enqueueDocumentLabs передаёт валидные строки в lab-import-queue, привязывает коды и ставит ocr_ai', () => {
    const doc = addDocument({
      title: 'Биохимия',
      kind: 'lab',
      date: '2026-01-10',
      fileName: 'bio.pdf',
      fileSize: 1000,
    })!;

    const res = enqueueDocumentLabs(
      doc.id,
      [
        { code: 'alt', value: 55, unit: 'Ед/л', name: 'АЛТ', refLow: 5, refHigh: 40 },
        { code: 'HGB', value: 140, unit: 'г/л' },
        { code: 'BAD', value: Number.NaN },
        { code: '', value: 10 },
      ],
      { date: '2026-01-12', source: 'Документ: Биохимия (OCR)', phase: 'baseline' },
    );
    expect(res.queued).toBe(2);
    expect(res.codes).toEqual(['ALT', 'HGB']);
    expect(res.document).toMatchObject({ status: 'ocr_ai', linkedLabCodes: ['ALT', 'HGB'] });

    const queue = getLabImportQueue();
    expect(queue).toHaveLength(2);
    expect(getPendingLabQueue()).toHaveLength(2);
    expect(queue[0]).toMatchObject({
      code: 'ALT',
      name: 'АЛТ',
      value: 55,
      unit: 'Ед/л',
      refLow: 5,
      refHigh: 40,
      date: '2026-01-12',
      phase: 'baseline',
      source: 'Документ: Биохимия (OCR)',
      status: 'pending',
    });
    expect(queue[1]).toMatchObject({ code: 'HGB', value: 140, unit: 'г/л', date: '2026-01-12', status: 'pending' });

    // Реестр обновлён: статус и коды сохранились.
    const stored = listDocuments().find((d) => d.id === doc.id)!;
    expect(stored.status).toBe('ocr_ai');
    expect(stored.linkedLabCodes).toEqual(['ALT', 'HGB']);

    // Подтверждение после проверки → confirmed.
    expect(confirmDocument(doc.id)!.status).toBe('confirmed');
  });

  it('нет валидных строк → очередь не пополняется, документ остаётся manual (никаких выдуманных значений)', () => {
    const doc = addDocument({ title: 'Фото', kind: 'imaging', date: '2026-02-02' })!;
    const res = enqueueDocumentLabs(doc.id, [
      { code: 'ALT', value: Number.NaN },
      { code: '   ', value: 10 },
    ]);
    expect(res.queued).toBe(0);
    expect(res.codes).toEqual([]);
    expect(res.document!.status).toBe('manual');
    expect(res.document!.linkedLabCodes).toEqual([]);
    expect(getLabImportQueue()).toEqual([]);
    expect(localStorage.getItem(LAB_IMPORT_QUEUE_KEY)).toBeNull();
  });

  it('неизвестный документ → queued 0; дата берётся из документа, source по умолчанию содержит имя файла', () => {
    expect(enqueueDocumentLabs('doc_missing', [{ code: 'ALT', value: 10 }])).toEqual({
      queued: 0,
      codes: [],
      document: null,
    });

    const doc = addDocument({ title: 'Гормоны', kind: 'lab', date: '2026-03-03', fileName: 'horm.png' })!;
    const res = enqueueDocumentLabs(doc.id, [{ code: 'GLU', value: 5.1, unit: 'ммоль/л' }]);
    expect(res.queued).toBe(1);
    expect(res.codes).toEqual(['GLU']);
    expect(res.document!.status).toBe('ocr_ai');
    const queue = getLabImportQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      code: 'GLU',
      value: 5.1,
      unit: 'ммоль/л',
      date: '2026-03-03',
      source: 'Документ: Гормоны (horm.png) (OCR)',
    });

    // Повторная передача не теряет ранее привязанные коды (объединение).
    const doc2 = addDocument({ title: 'Повтор', kind: 'lab', date: '2026-03-04', linkedLabCodes: ['ALT'] })!;
    const res2 = enqueueDocumentLabs(doc2.id, [{ code: 'AST', value: 30 }]);
    expect(res2.document!.linkedLabCodes).toEqual(['ALT', 'AST']);
  });
});

describe('filterDocuments — фильтр по типу/статусу и поиск', () => {
  it('фильтрует по kind, status и строке (название, клиника, файл, коды)', () => {
    const d1 = addDocument({
      title: 'Биохимия',
      kind: 'lab',
      date: '2026-01-10',
      clinic: 'Инвитро',
      fileName: 'bio.pdf',
      linkedLabCodes: ['ALT'],
    })!;
    const d2 = addDocument({
      title: 'Заключение эндокринолога',
      kind: 'conclusion',
      date: '2026-01-11',
      clinic: 'Клиника 1',
    })!;
    const d3 = addDocument({ title: 'МРТ колена', kind: 'imaging', date: '2026-01-12' })!;
    confirmDocument(d2.id);
    updateDocument(d3.id, { status: 'ocr_ai' });

    const docs = listDocuments();
    expect(docs).toHaveLength(3);

    expect(filterDocuments(docs, { kind: 'lab' }).map((d) => d.id)).toEqual([d1.id]);
    expect(filterDocuments(docs, { kind: 'all' }).length).toBe(3);
    expect(filterDocuments(docs, { status: 'confirmed' }).map((d) => d.id)).toEqual([d2.id]);
    expect(filterDocuments(docs, { status: 'ocr_ai' }).map((d) => d.id)).toEqual([d3.id]);
    expect(filterDocuments(docs, { status: 'manual' }).map((d) => d.id)).toEqual([d1.id]);

    expect(filterDocuments(docs, { query: 'биохим' }).map((d) => d.id)).toEqual([d1.id]);
    expect(filterDocuments(docs, { query: 'ИНВИТРО' }).map((d) => d.id)).toEqual([d1.id]);
    expect(filterDocuments(docs, { query: 'bio.pdf' }).map((d) => d.id)).toEqual([d1.id]);
    expect(filterDocuments(docs, { query: 'alt' }).map((d) => d.id)).toEqual([d1.id]);
    expect(filterDocuments(docs, { query: '  ' }).length).toBe(3);
    expect(filterDocuments(docs, { query: 'нет такого' })).toEqual([]);
    expect(filterDocuments(docs, { kind: 'lab', status: 'confirmed', query: 'биохим' })).toEqual([]);
    expect(
      filterDocuments(docs, { kind: 'conclusion', status: 'confirmed', query: 'эндокрин' }).map((d) => d.id),
    ).toEqual([d2.id]);
  });
});
