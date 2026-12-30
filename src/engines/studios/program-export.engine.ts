/**
 * program-export.engine.ts — L-Q4 / L-Pd5: офлайн-экспорт/импорт программы и аудита.
 *
 * ЧИСТЫЙ слой: никакого DOM и никаких записей в localStorage.
 *  - serializeProgramExport — версионированный JSON (format training-studios.program.v1)
 *    с глубокой копией UserProgram (ничего не выбрасываем молча);
 *  - parseProgramExport — строгий разбор чужого JSON: формат, лимит размера (512 КБ),
 *    обязательные поля meta и форма тела через тот же guard `normalizeUserProgram`,
 *    что читает `he_user_programs` в program-store (legacy-дефолты дозаполняются);
 *  - buildProgramImport — копия с новым `meta.id` (`newId('imp')`) и суффиксом
 *    « (импорт)», чтобы импорт никогда не перезаписывал существующую программу;
 *  - serializeQualityAuditExport — JSON аудита качества (training-studios.quality-audit.v1);
 *  - programExportSlug / programExportFilename / qualityAuditExportFilename — имена файлов.
 *
 * Ошибки — честные русские строки, без исключений наружу.
 */
import { normalizeUserProgram } from '../user-program/program-store';
import { newId, type UserProgram } from '../user-program/user-program.types';

export const PROGRAM_EXPORT_FORMAT = 'training-studios.program.v1' as const;
export const QUALITY_AUDIT_EXPORT_FORMAT = 'training-studios.quality-audit.v1' as const;

/** Версии формата программы, которые умеет читать импорт (сейчас только v1). */
export const KNOWN_PROGRAM_EXPORT_FORMATS: readonly string[] = [PROGRAM_EXPORT_FORMAT];

/** Лимит размера текста экспорта: 512 КБ (UTF-8). Больше — честный отказ. */
export const PROGRAM_EXPORT_MAX_BYTES = 512 * 1024;

const FORMAT_ERROR = 'Файл не является экспортом программы (нет формата training-studios.program.v1)';
const REQUIRED_ERROR = 'В программе нет обязательных полей';

const DIRECTIONS = ['bb', 'pl', 'hybrid', 'arm', 'combat'] as const;

export interface ProgramExportEnvelope {
  format: typeof PROGRAM_EXPORT_FORMAT;
  exportedAt: string;
  program: UserProgram;
}

export interface QualityAuditIssueLike {
  id?: string;
  severity?: string;
  message: string;
  muscle?: string;
  category?: string;
  fix?: string;
}

export interface QualityAuditSummary {
  score: number | null;
  grade: string;
  issues: QualityAuditIssueLike[];
  division?: 'bb' | 'pl';
}

export interface QualityAuditExportEnvelope {
  format: typeof QUALITY_AUDIT_EXPORT_FORMAT;
  exportedAt: string;
  programId: string;
  summary: QualityAuditSummary;
}

function resolveDate(now?: Date | string): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === 'string') {
    const parsed = new Date(now);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Глубокая копия ровно тех полей, что попадают в JSON-файл (без общих ссылок с входом). */
function cloneProgram(program: UserProgram): UserProgram {
  return JSON.parse(JSON.stringify(program)) as UserProgram;
}

function utf8ByteLength(text: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  } catch {
    /* fallback ниже */
  }
  return text.length;
}

/** Размер JSON экспорта в UTF-8 байтах (та же метрика, что у лимита импорта). */
export function programExportBytes(json: string): number {
  return utf8ByteLength(String(json ?? ''));
}

/** Уложится ли готовый JSON экспорта в лимит импорта (512 КБ). */
export function isProgramExportWithinLimit(json: string): boolean {
  return programExportBytes(json) <= PROGRAM_EXPORT_MAX_BYTES;
}

/** Сериализовать программу в pretty-JSON конверта v1. Для валидной UserProgram не бросает. */
export function serializeProgramExport(program: UserProgram, now?: Date | string): string {
  const envelope: ProgramExportEnvelope = {
    format: PROGRAM_EXPORT_FORMAT,
    exportedAt: resolveDate(now).toISOString(),
    program: cloneProgram(program),
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Разобрать и строго проверить JSON экспорта программы.
 * Порядок: размер → JSON → format → exportedAt → обязательные поля meta →
 * форма тела через `normalizeUserProgram` (тот же guard, что у program-store).
 */
export function parseProgramExport(text: string): { ok: true; program: UserProgram } | { ok: false; error: string } {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { ok: false, error: 'Файл повреждён: текст пуст' };
  }
  const bytes = programExportBytes(text);
  if (bytes > PROGRAM_EXPORT_MAX_BYTES) {
    const kb = Math.ceil(bytes / 1024);
    return {
      ok: false,
      error: `Файл слишком большой (${kb} КБ): экспорт программы не должен превышать 512 КБ`,
    };
  }
  const raw = text.replace(/^\uFEFF/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    return { ok: false, error: `Файл повреждён: не удалось разобрать JSON${detail}` };
  }
  if (!isRecord(parsed)) return { ok: false, error: FORMAT_ERROR };
  const format = parsed.format;
  if (typeof format !== 'string' || !KNOWN_PROGRAM_EXPORT_FORMATS.includes(format)) {
    return { ok: false, error: FORMAT_ERROR };
  }
  if (parsed.exportedAt !== undefined && typeof parsed.exportedAt !== 'string') {
    return { ok: false, error: 'Файл повреждён: поле exportedAt должно быть строкой даты' };
  }
  const candidate = parsed.program;
  if (!isRecord(candidate)) {
    return { ok: false, error: `${REQUIRED_ERROR}: отсутствует объект program` };
  }
  const meta = candidate.meta;
  if (!isRecord(meta)) {
    return { ok: false, error: `${REQUIRED_ERROR}: meta` };
  }
  if (typeof meta.id !== 'string' || meta.id.trim().length === 0) {
    return { ok: false, error: `${REQUIRED_ERROR}: meta.id` };
  }
  if (typeof meta.title !== 'string' || meta.title.trim().length === 0) {
    return { ok: false, error: `${REQUIRED_ERROR}: название программы (meta.title)` };
  }
  if (typeof meta.direction !== 'string' || !(DIRECTIONS as readonly string[]).includes(meta.direction)) {
    return { ok: false, error: `${REQUIRED_ERROR}: направление (meta.direction)` };
  }
  if (
    typeof meta.daysPerWeek !== 'number' ||
    !Number.isInteger(meta.daysPerWeek) ||
    meta.daysPerWeek < 1 ||
    meta.daysPerWeek > 7
  ) {
    return { ok: false, error: `${REQUIRED_ERROR}: meta.daysPerWeek (целое 1–7)` };
  }
  if (typeof meta.weeks !== 'number' || !Number.isInteger(meta.weeks) || meta.weeks < 1 || meta.weeks > 52) {
    return { ok: false, error: `${REQUIRED_ERROR}: meta.weeks (целое 1–52)` };
  }
  const normalized = normalizeUserProgram(candidate);
  if (!normalized) {
    return {
      ok: false,
      error: `${REQUIRED_ERROR}: структура недель/сессий/блоков не соответствует формату программы`,
    };
  }
  return { ok: true, program: normalized };
}

/**
 * Собрать импортируемую копию: новый `meta.id` (конвенция `newId('imp')`),
 * суффикс « (импорт)» в названии (не дублируется при повторном импорте),
 * свежие createdAt/updatedAt; чужой журнал правок (`meta.revisions`) и ссылка
 * на исходный дизайн периодизации (`meta.designRef`) не переносятся.
 * Вход не мутируется (глубокая копия).
 */
export function buildProgramImport(program: UserProgram, now?: Date | string): UserProgram {
  const iso = resolveDate(now).toISOString();
  const clone = cloneProgram(program);
  const baseTitle = String(clone.meta?.title ?? '').trim() || 'Программа';
  const title = baseTitle.replace(/\s*\(импорт\)\s*$/u, '').trim() + ' (импорт)';
  const meta = {
    ...clone.meta,
    id: newId('imp'),
    title,
    createdAt: iso,
    updatedAt: iso,
  };
  delete meta.revisions;
  delete meta.designRef;
  return { ...clone, meta };
}

/** Сериализовать аудит качества программы в JSON (format training-studios.quality-audit.v1). */
export function serializeQualityAuditExport(
  programId: string,
  summary: QualityAuditSummary,
  now?: Date | string,
): string {
  const envelope: QualityAuditExportEnvelope = {
    format: QUALITY_AUDIT_EXPORT_FORMAT,
    exportedAt: resolveDate(now).toISOString(),
    programId: String(programId ?? ''),
    summary: JSON.parse(JSON.stringify(summary)) as QualityAuditSummary,
  };
  return JSON.stringify(envelope, null, 2);
}

/** Безопасный slug из названия программы для имени файла (кириллица сохраняется). */
export function programExportSlug(title?: string): string {
  const cleaned = String(title ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return cleaned || 'program';
}

export function programExportFilename(program: Pick<UserProgram, 'meta'>): string {
  return `program-${programExportSlug(program?.meta?.title)}.json`;
}

export function qualityAuditExportFilename(program: Pick<UserProgram, 'meta'>): string {
  return `quality-audit-${programExportSlug(program?.meta?.title)}.json`;
}
