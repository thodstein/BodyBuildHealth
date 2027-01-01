/**
 * health-documents.ts — V3 «Документы» раздела «Визит и документы» студии
 * «Здоровье» (Training Ledger v2).
 *
 * Реестр медицинских документов (анализы, заключения, визиты, снимки, прочее):
 * метаданные + статус проверки `manual → ocr_ai → confirmed` + привязка к кодам
 * анализов. Содержимое файлов в localStorage НЕ пишется (никаких base64) —
 * только имя и размер; OCR идёт по файлу, выбранному в текущей сессии, и
 * распознанные строки попадают в существующую очередь импорта
 * (`lab-import-queue.ts`) без выдуманных значений: нет распознанных строк —
 * статус не меняется, очередь не пополняется.
 *
 * Хранение: `he_health_documents_v1` (try/catch, валидация JSON, кап 200).
 * Чистый модуль без React; localStorage читается только в функциях реестра.
 */
import { isIsoDate, localIsoDate } from '../../core/local-date';
import { addLabQueueEntry } from './lab-import-queue';

export type HealthDocumentKind = 'lab' | 'conclusion' | 'visit' | 'imaging' | 'other';
export type HealthDocumentStatus = 'manual' | 'ocr_ai' | 'confirmed';

export interface HealthDocument {
  id: string;
  title: string;
  kind: HealthDocumentKind;
  /** Календарная дата документа YYYY-MM-DD. */
  date: string;
  clinic: string;
  notes: string;
  fileName: string;
  fileSize: number;
  status: HealthDocumentStatus;
  linkedLabCodes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HealthDocumentInput {
  title?: string;
  kind?: HealthDocumentKind;
  date?: string;
  clinic?: string;
  notes?: string;
  fileName?: string;
  fileSize?: number;
  linkedLabCodes?: string[];
}

export type HealthDocumentPatch = Partial<
  Pick<
    HealthDocument,
    'title' | 'kind' | 'date' | 'clinic' | 'notes' | 'fileName' | 'fileSize' | 'status' | 'linkedLabCodes'
  >
>;

export interface ParsedDocumentLab {
  code: string;
  value: number;
  unit?: string;
  name?: string;
  refLow?: number;
  refHigh?: number;
  date?: string;
}

export interface EnqueueDocumentLabsOptions {
  date?: string;
  source?: string;
  phase?: string;
}

export interface EnqueueDocumentLabsResult {
  queued: number;
  codes: string[];
  document: HealthDocument | null;
}

export interface HealthDocumentFilter {
  kind?: HealthDocumentKind | 'all';
  status?: HealthDocumentStatus | 'all';
  query?: string;
}

export const HEALTH_DOCUMENTS_KEY = 'he_health_documents_v1';
export const HEALTH_DOCUMENTS_CAP = 200;

export const HEALTH_DOCUMENT_KINDS: HealthDocumentKind[] = ['lab', 'conclusion', 'visit', 'imaging', 'other'];
export const HEALTH_DOCUMENT_STATUSES: HealthDocumentStatus[] = ['manual', 'ocr_ai', 'confirmed'];

export const HEALTH_DOCUMENT_KIND_LABELS: Record<HealthDocumentKind, string> = {
  lab: 'Анализы',
  conclusion: 'Заключение',
  visit: 'Визит',
  imaging: 'Снимки / УЗИ / МРТ',
  other: 'Прочее',
};

export const HEALTH_DOCUMENT_STATUS_LABELS: Record<HealthDocumentStatus, string> = {
  manual: 'Вручную',
  ocr_ai: 'Распознан ИИ · проверьте',
  confirmed: 'Подтверждён',
};

function clampText(raw: unknown, max: number): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeKind(raw: unknown): HealthDocumentKind {
  return typeof raw === 'string' && (HEALTH_DOCUMENT_KINDS as string[]).includes(raw)
    ? (raw as HealthDocumentKind)
    : 'other';
}

function normalizeStatus(raw: unknown): HealthDocumentStatus {
  return typeof raw === 'string' && (HEALTH_DOCUMENT_STATUSES as string[]).includes(raw)
    ? (raw as HealthDocumentStatus)
    : 'manual';
}

function normalizeSize(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Коды анализов: верхний регистр, trim, без дублей и пустых (порядок сохраняется). */
export function normalizeLabCodes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const code = item.trim().toUpperCase().slice(0, 40);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
    if (out.length >= 120) break;
  }
  return out;
}

function sanitizeDocument(raw: unknown, fallbackIso: string): HealthDocument | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const fileName = clampText(r.fileName, 260);
  const title = clampText(r.title, 200) || fileName || 'Документ';
  const dateRaw = typeof r.date === 'string' ? r.date.slice(0, 10) : '';
  const date = isIsoDate(dateRaw) ? dateRaw : localIsoDate();
  const createdAt = typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : fallbackIso;
  const updatedAt = typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : createdAt;
  return {
    id,
    title,
    kind: normalizeKind(r.kind),
    date,
    clinic: clampText(r.clinic, 160),
    notes: clampText(r.notes, 1000),
    fileName,
    fileSize: normalizeSize(r.fileSize),
    status: normalizeStatus(r.status),
    linkedLabCodes: normalizeLabCodes(r.linkedLabCodes),
    createdAt,
    updatedAt,
  };
}

function readDocuments(): HealthDocument[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(HEALTH_DOCUMENTS_KEY) : null;
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const nowIso = new Date().toISOString();
    const out: HealthDocument[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const doc = sanitizeDocument(item, nowIso);
      if (!doc || seen.has(doc.id)) continue;
      seen.add(doc.id);
      out.push(doc);
    }
    return out;
  } catch {
    return [];
  }
}

function writeDocuments(list: HealthDocument[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(HEALTH_DOCUMENTS_KEY, JSON.stringify(list.slice(-HEALTH_DOCUMENTS_CAP)));
    return true;
  } catch {
    return false;
  }
}

function makeDocumentId(): string {
  return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Реестр документов, новые сверху: дата документа ↓, затем createdAt ↓, затем id. */
export function listDocuments(): HealthDocument[] {
  return readDocuments().sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
}

/**
 * Добавить документ (только метаданные). Нужно название или имя файла.
 * Возвращает запись или null (нет названия/не удалось записать).
 */
export function addDocument(input: HealthDocumentInput): HealthDocument | null {
  const fileName = clampText(input?.fileName, 260);
  const title = clampText(input?.title, 200) || fileName;
  if (!title) return null;
  const list = readDocuments();
  let id = makeDocumentId();
  let n = 1;
  while (list.some((d) => d.id === id)) {
    id = `${makeDocumentId()}_${n}`;
    n += 1;
  }
  const dateRaw = typeof input?.date === 'string' ? input.date.slice(0, 10) : '';
  const nowIso = new Date().toISOString();
  const doc: HealthDocument = {
    id,
    title,
    kind: normalizeKind(input?.kind),
    date: isIsoDate(dateRaw) ? dateRaw : localIsoDate(),
    clinic: clampText(input?.clinic, 160),
    notes: clampText(input?.notes, 1000),
    fileName,
    fileSize: normalizeSize(input?.fileSize),
    status: 'manual',
    linkedLabCodes: normalizeLabCodes(input?.linkedLabCodes),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  list.push(doc);
  return writeDocuments(list) ? doc : null;
}

/** Обновить поля документа (валидация значений, updatedAt = сейчас). */
export function updateDocument(id: string, patch: HealthDocumentPatch): HealthDocument | null {
  const key = String(id || '').trim();
  if (!key || !patch || typeof patch !== 'object') return null;
  const list = readDocuments();
  const idx = list.findIndex((d) => d.id === key);
  if (idx < 0) return null;
  const cur = list[idx];
  const next: HealthDocument = { ...cur };
  if (patch.title !== undefined) next.title = clampText(patch.title, 200) || cur.title;
  if (patch.kind !== undefined) next.kind = normalizeKind(patch.kind);
  if (patch.date !== undefined) {
    const d = String(patch.date).slice(0, 10);
    next.date = isIsoDate(d) ? d : cur.date;
  }
  if (patch.clinic !== undefined) next.clinic = clampText(patch.clinic, 160);
  if (patch.notes !== undefined) next.notes = clampText(patch.notes, 1000);
  if (patch.fileName !== undefined) next.fileName = clampText(patch.fileName, 260);
  if (patch.fileSize !== undefined) next.fileSize = normalizeSize(patch.fileSize);
  if (patch.status !== undefined) next.status = normalizeStatus(patch.status);
  if (patch.linkedLabCodes !== undefined) next.linkedLabCodes = normalizeLabCodes(patch.linkedLabCodes);
  next.updatedAt = new Date().toISOString();
  list[idx] = next;
  return writeDocuments(list) ? next : null;
}

/** Удалить документ из реестра. */
export function removeDocument(id: string): boolean {
  const key = String(id || '').trim();
  if (!key) return false;
  const list = readDocuments();
  const next = list.filter((d) => d.id !== key);
  if (next.length === list.length) return false;
  return writeDocuments(next);
}

/** Привязать документ к кодам анализов (список заменяется нормализованным). */
export function linkDocumentToLabs(id: string, codes: string[]): HealthDocument | null {
  return updateDocument(id, { linkedLabCodes: Array.isArray(codes) ? codes : [] });
}

/** Подтвердить документ после проверки (статус `confirmed`). */
export function confirmDocument(id: string): HealthDocument | null {
  return updateDocument(id, { status: 'confirmed' });
}

/**
 * Передать распознанные OCR строки документа в очередь импорта анализов и
 * пометить документ `ocr_ai`. Никаких выдуманных значений: невалидные строки
 * отбрасываются; если не осталось ни одной — очередь и документ не меняются.
 */
export function enqueueDocumentLabs(
  docId: string,
  labs: ParsedDocumentLab[],
  opts: EnqueueDocumentLabsOptions = {},
): EnqueueDocumentLabsResult {
  const list = readDocuments();
  const doc = list.find((d) => d.id === docId);
  if (!doc) return { queued: 0, codes: [], document: null };

  const valid = (Array.isArray(labs) ? labs : []).filter(
    (l) => l && typeof l.code === 'string' && l.code.trim() !== '' && Number.isFinite(Number(l.value)),
  );
  const optDate = String(opts?.date || '').slice(0, 10);
  const fallbackDate = isIsoDate(optDate) ? optDate : doc.date;
  const source = String(
    opts?.source || `Документ: ${doc.title}${doc.fileName ? ` (${doc.fileName})` : ''} (OCR)`,
  ).slice(0, 120);

  const codes: string[] = [];
  let queued = 0;
  for (const l of valid) {
    const labDateRaw = String(l.date || '').slice(0, 10);
    const entry = addLabQueueEntry({
      code: l.code,
      name: l.name,
      value: Number(l.value),
      unit: l.unit || '',
      refLow: Number.isFinite(Number(l.refLow)) ? Number(l.refLow) : undefined,
      refHigh: Number.isFinite(Number(l.refHigh)) ? Number(l.refHigh) : undefined,
      date: isIsoDate(labDateRaw) ? labDateRaw : fallbackDate,
      phase: opts?.phase,
      source,
    });
    if (!entry) continue;
    queued += 1;
    codes.push(entry.code);
  }
  if (queued === 0) return { queued: 0, codes: [], document: doc };

  const mergedCodes = normalizeLabCodes([...doc.linkedLabCodes, ...codes]);
  const withLinks = linkDocumentToLabs(doc.id, mergedCodes);
  const marked = updateDocument(doc.id, { status: 'ocr_ai' });
  return { queued, codes: normalizeLabCodes(codes), document: marked || withLinks };
}

/**
 * Фильтр реестра: тип, статус и поиск (название, клиника, имя файла, коды).
 * 'all' / пустая строка — без ограничения.
 */
export function filterDocuments(docs: HealthDocument[], filter: HealthDocumentFilter = {}): HealthDocument[] {
  const kind = filter?.kind && filter.kind !== 'all' ? filter.kind : null;
  const status = filter?.status && filter.status !== 'all' ? filter.status : null;
  const q = String(filter?.query || '')
    .trim()
    .toLowerCase();
  return (Array.isArray(docs) ? docs : []).filter((d) => {
    if (!d) return false;
    if (kind && d.kind !== kind) return false;
    if (status && d.status !== status) return false;
    if (!q) return true;
    const hay = `${d.title} ${d.clinic} ${d.fileName} ${d.linkedLabCodes.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}
