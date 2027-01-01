/**
 * trigger-point-evidence.engine.ts — JT W2/W6: поиск и фильтры по 547 исследованиям.
 *
 * Чистый детерминированный движок (без React/сети):
 *  - поиск по названию/авторам/журналу/DOI/темам/мышцам/резюме (все токены);
 *  - фильтры: тип дизайна, тема/категория, мышца, год (от/до);
 *  - сортировка: год (новые сверху), название, тип дизайна;
 *  - числовой «evidence score» референса НЕ используется — только тип дизайна и год.
 */
import type { StudyDef } from '../../data/myofascial/types';

export interface StudyFilter {
  query?: string;
  /** Канонический тип дизайна (`studyType`). */
  studyType?: string | null;
  /** Тема/категория (`topics`). */
  topic?: string | null;
  muscleId?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  sort?: StudySort;
}

export type StudySort = 'year_desc' | 'year_asc' | 'title' | 'type';

/** RU-подписи канонических типов дизайна (ключ — `studyType`). */
export const STUDY_TYPE_LABELS_RU: Record<string, string> = {
  'Systematic Review': 'Систематический обзор',
  'Scoping Review': 'Скоупинг-обзор',
  'Meta-analysis': 'Мета-анализ',
  RCT: 'РКИ',
  'Non-Randomized Study': 'Нера́ндомизированное исследование',
  'Cohort Study': 'Когортное исследование',
  'Cross-Sectional Study': 'Поперечное исследование',
  'Case Series': 'Серия случаев',
  'Narrative Review': 'Нарративный обзор',
  'Pilot Study': 'Пилотное исследование',
  'Expert Consensus': 'Консенсус экспертов',
  'Laboratory Study': 'Лабораторное исследование',
};

export function studyTypeLabel(type: string | undefined | null, locale = 'ru'): string {
  if (!type) return locale === 'en' ? 'Other' : 'Другое';
  if (locale === 'en') return type;
  return STUDY_TYPE_LABELS_RU[type] || type;
}

export function normalizeStudyText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function tokenizeStudyQuery(query: string): string[] {
  const norm = normalizeStudyText(query);
  if (!norm) return [];
  return norm.split(/\s+/).filter((t) => t.length >= 2);
}

/** Текстовый «стог» исследования для токен-матча (кэш по объекту). */
const blobCache = new WeakMap<StudyDef, string>();
export function studySearchBlob(s: StudyDef): string {
  const cached = blobCache.get(s);
  if (cached) return cached;
  const blob = normalizeStudyText(
    [
      s.title,
      ...(s.authors || []),
      s.journal || '',
      s.doi || '',
      s.studyType || '',
      ...(s.topics || []),
      ...(s.muscleIds || []),
      s.summary || '',
      s.year ? String(s.year) : '',
    ].join(' '),
  );
  blobCache.set(s, blob);
  return blob;
}

export function matchesStudyQuery(s: StudyDef, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const blob = studySearchBlob(s);
  return tokens.every((t) => blob.includes(t));
}

export function sortStudies(studies: StudyDef[], sort: StudySort = 'year_desc'): StudyDef[] {
  const list = Array.isArray(studies) ? [...studies] : [];
  const byTitle = (a: StudyDef, b: StudyDef) => a.title.localeCompare(b.title);
  switch (sort) {
    case 'year_asc':
      return list.sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || byTitle(a, b));
    case 'title':
      return list.sort(byTitle);
    case 'type':
      return list.sort((a, b) => (a.studyType || '').localeCompare(b.studyType || '') || byTitle(a, b));
    case 'year_desc':
    default:
      return list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || byTitle(a, b));
  }
}

export function filterStudies(studies: StudyDef[], filter: StudyFilter = {}): StudyDef[] {
  const tokens = filter.query ? tokenizeStudyQuery(filter.query) : [];
  const out = (Array.isArray(studies) ? studies : []).filter((s) => {
    if (filter.studyType && s.studyType !== filter.studyType) return false;
    if (filter.topic && !(s.topics || []).includes(filter.topic)) return false;
    if (filter.muscleId && !(s.muscleIds || []).includes(filter.muscleId)) return false;
    if (filter.yearFrom != null && (s.year ?? 0) < filter.yearFrom) return false;
    if (filter.yearTo != null && (s.year ?? 0) > filter.yearTo) return false;
    if (tokens.length > 0 && !matchesStudyQuery(s, tokens)) return false;
    return true;
  });
  return sortStudies(out, filter.sort || 'year_desc');
}

export interface StudyFacet {
  value: string;
  count: number;
}

/** Типы дизайна с количеством (по убыванию количества, затем по алфавиту). */
export function studyTypeFacets(studies: StudyDef[]): StudyFacet[] {
  const counts = new Map<string, number>();
  for (const s of studies) {
    const t = s.studyType || '';
    if (!t) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Темы (topics) с количеством. */
export function studyTopicFacets(studies: StudyDef[]): StudyFacet[] {
  const counts = new Map<string, number>();
  for (const s of studies) {
    for (const t of s.topics || []) {
      if (!t) continue;
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Мышцы-теги с количеством. */
export function studyMuscleFacets(studies: StudyDef[]): StudyFacet[] {
  const counts = new Map<string, number>();
  for (const s of studies) {
    for (const m of s.muscleIds || []) {
      if (!m) continue;
      counts.set(m, (counts.get(m) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function studyYearRange(studies: StudyDef[]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const s of studies) {
    if (typeof s.year === 'number' && Number.isFinite(s.year)) {
      if (s.year < min) min = s.year;
      if (s.year > max) max = s.year;
    }
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null;
}

/** Исследования по мышце (для досье), новые сверху. */
export function studiesForMuscle(studies: StudyDef[], muscleId: string): StudyDef[] {
  if (!muscleId) return [];
  return sortStudies(
    (Array.isArray(studies) ? studies : []).filter((s) => (s.muscleIds || []).includes(muscleId)),
    'year_desc',
  );
}

/** Поиск исследований по id/slug (для ссылок из досье мышцы). */
export function studiesByIds(studies: StudyDef[], ids: string[]): StudyDef[] {
  const order = new Map(ids.map((id, i) => [id, i]));
  return (Array.isArray(studies) ? studies : [])
    .filter((s) => order.has(s.slug) || order.has(s.id))
    .sort((a, b) => (order.get(a.slug) ?? order.get(a.id) ?? 0) - (order.get(b.slug) ?? order.get(b.id) ?? 0));
}

/** DOI-ссылка (или null). */
export function studyDoiUrl(s: Pick<StudyDef, 'doi'>): string | null {
  const doi = (s.doi || '').trim();
  if (!doi) return null;
  return /^https?:\/\//.test(doi) ? doi : `https://doi.org/${doi}`;
}

/** Строка «Авторы · Журнал, год» для карточки. */
export function studyCitationLine(s: StudyDef): string {
  const authors =
    s.authors && s.authors.length > 0 ? (s.authors.length <= 2 ? s.authors.join(', ') : `${s.authors[0]} и др.`) : '';
  const journal = s.journal || '';
  const year = s.year ? String(s.year) : '';
  const jy = [journal, year].filter(Boolean).join(', ');
  return [authors, jy].filter(Boolean).join(' · ');
}
