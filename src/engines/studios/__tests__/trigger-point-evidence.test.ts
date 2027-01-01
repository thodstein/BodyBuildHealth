import { describe, expect, it } from 'vitest';
import {
  filterStudies,
  normalizeStudyText,
  sortStudies,
  studyCitationLine,
  studyDoiUrl,
  studyMuscleFacets,
  studySearchBlob,
  studyTopicFacets,
  studyTypeFacets,
  studyTypeLabel,
  studyYearRange,
  studiesByIds,
  studiesForMuscle,
  tokenizeStudyQuery,
  type StudyFilter,
} from '../trigger-point-evidence.engine';
import type { StudyDef } from '../../../data/myofascial/types';

function study(slug: string, extra: Partial<StudyDef> = {}): StudyDef {
  return {
    id: slug,
    slug,
    title: extra.title || `Study ${slug}`,
    authors: extra.authors ?? ['Author One'],
    year: extra.year,
    journal: extra.journal,
    doi: extra.doi,
    studyType: extra.studyType,
    category: extra.category,
    topics: extra.topics || [],
    muscleIds: extra.muscleIds || [],
    summary: extra.summary,
    sourceUrl: `https://example.test/${slug}`,
  };
}

const STUDIES: StudyDef[] = [
  study('a', {
    title: 'Dry needling for trapezius trigger points: a randomized controlled trial',
    authors: ['Smith J', 'Lee K'],
    year: 2024,
    journal: 'Pain Journal',
    doi: '10.1000/a',
    studyType: 'RCT',
    topics: ['Treatment: Dry Needling'],
    muscleIds: ['trapezius'],
    summary: 'Needling reduced pain.',
  }),
  study('b', {
    title: 'Manual therapy and exercise for neck pain: systematic review',
    authors: ['Brown A'],
    year: 2021,
    journal: 'Physio Reviews',
    studyType: 'Systematic Review',
    topics: ['Manual Therapy', 'Health'],
    muscleIds: ['sternocleidomastoid', 'trapezius'],
    summary: 'Manual therapy helps.',
  }),
  study('c', {
    title: 'Dry needling versus manual pressure: a randomized trial',
    authors: ['Garcia M', 'Silva P', 'Costa R'],
    year: 2017,
    journal: 'J Bodywork',
    doi: 'https://doi.org/10.1000/c',
    studyType: 'RCT',
    topics: ['Treatment: Dry Needling'],
    muscleIds: ['trapezius'],
  }),
  study('d', {
    title: 'Platelet-rich plasma for myofascial pain: narrative review',
    authors: [],
    year: 2026,
    studyType: 'Narrative Review',
    topics: ['Medication'],
    muscleIds: [],
  }),
  study('e', { title: 'No year, no type study', topics: [], muscleIds: [] }),
];

describe('trigger-point-evidence — нормализация и поиск', () => {
  it('normalizeStudyText/токены', () => {
    expect(normalizeStudyText('  Dry-Needling: Трапеция, 2024! ')).toBe('dry needling трапеция 2024');
    expect(tokenizeStudyQuery('а и dry')).toEqual(['dry']);
    expect(tokenizeStudyQuery('  ')).toEqual([]);
  });

  it('studySearchBlob включает название, авторов, журнал, DOI, темы, мышцы, резюме', () => {
    const blob = studySearchBlob(STUDIES[0]);
    expect(blob).toContain('dry needling');
    expect(blob).toContain('smith j');
    expect(blob).toContain('pain journal');
    expect(blob).toContain('10 1000 a');
    expect(blob).toContain('trapezius');
    expect(studySearchBlob(STUDIES[0])).toBe(blob);
  });

  it('filterStudies по запросу требует все токены', () => {
    expect(filterStudies(STUDIES, { query: 'dry needling' }).map((s) => s.slug)).toEqual(['a', 'c']);
    expect(filterStudies(STUDIES, { query: 'dry trapezius' }).map((s) => s.slug)).toEqual(['a', 'c']);
    expect(filterStudies(STUDIES, { query: 'dry needling manual' }).map((s) => s.slug)).toEqual(['c']);
    expect(filterStudies(STUDIES, { query: 'nope-xyz' })).toEqual([]);
  });

  it('фильтры: тип, тема, мышца, годы', () => {
    const f = (x: StudyFilter) => filterStudies(STUDIES, x).map((s) => s.slug);
    expect(f({ studyType: 'RCT' })).toEqual(['a', 'c']);
    expect(f({ topic: 'Treatment: Dry Needling' })).toEqual(['a', 'c']);
    expect(f({ muscleId: 'trapezius' })).toEqual(['a', 'b', 'c']);
    expect(f({ muscleId: 'sternocleidomastoid' })).toEqual(['b']);
    expect(f({ yearFrom: 2020 })).toEqual(['d', 'a', 'b']);
    expect(f({ yearTo: 2020 })).toEqual(['c', 'e']);
    expect(f({ yearFrom: 2020, yearTo: 2024 })).toEqual(['a', 'b']);
    expect(f({ studyType: 'RCT', query: 'manual' })).toEqual(['c']);
  });

  it('сортировки: год (по умолчанию новые), старые, название, тип', () => {
    expect(sortStudies(STUDIES).map((s) => s.slug)).toEqual(['d', 'a', 'b', 'c', 'e']);
    expect(sortStudies(STUDIES, 'year_asc').map((s) => s.slug)).toEqual(['e', 'c', 'b', 'a', 'd']);
    expect(sortStudies(STUDIES, 'title').map((s) => s.slug)[0]).toBe('a');
    const byType = sortStudies(STUDIES, 'type').map((s) => s.studyType || '');
    expect(byType[0]).toBe('');
    expect(filterStudies(STUDIES, { sort: 'year_asc' }).map((s) => s.slug)).toEqual(['e', 'c', 'b', 'a', 'd']);
  });

  it('пустой/невалидный вход не падает', () => {
    expect(filterStudies(null as unknown as StudyDef[])).toEqual([]);
    expect(sortStudies(undefined as unknown as StudyDef[])).toEqual([]);
  });
});

describe('trigger-point-evidence — фасеты и подписи', () => {
  it('фасеты типов/тем/мышц с количеством и сортировкой', () => {
    expect(studyTypeFacets(STUDIES)).toEqual([
      { value: 'RCT', count: 2 },
      { value: 'Narrative Review', count: 1 },
      { value: 'Systematic Review', count: 1 },
    ]);
    expect(studyTopicFacets(STUDIES)[0]).toEqual({ value: 'Treatment: Dry Needling', count: 2 });
    expect(studyMuscleFacets(STUDIES)[0]).toEqual({ value: 'trapezius', count: 3 });
  });

  it('studyYearRange: диапазон и null без годов', () => {
    expect(studyYearRange(STUDIES)).toEqual({ min: 2017, max: 2026 });
    expect(studyYearRange([study('x')])).toBeNull();
  });

  it('studyTypeLabel: RU-словарь и EN-оригинал', () => {
    expect(studyTypeLabel('RCT', 'ru')).toBe('РКИ');
    expect(studyTypeLabel('Systematic Review', 'en')).toBe('Systematic Review');
    expect(studyTypeLabel('Unknown Type', 'ru')).toBe('Unknown Type');
    expect(studyTypeLabel(undefined, 'ru')).toBe('Другое');
    expect(studyTypeLabel(undefined, 'en')).toBe('Other');
  });

  it('studyDoiUrl и studyCitationLine', () => {
    expect(studyDoiUrl({ doi: '10.1000/a' })).toBe('https://doi.org/10.1000/a');
    expect(studyDoiUrl({ doi: 'https://doi.org/10.1000/c' })).toBe('https://doi.org/10.1000/c');
    expect(studyDoiUrl({})).toBeNull();
    expect(studyCitationLine(STUDIES[0])).toBe('Smith J, Lee K · Pain Journal, 2024');
    expect(studyCitationLine(STUDIES[2])).toBe('Garcia M и др. · J Bodywork, 2017');
    expect(studyCitationLine(STUDIES[3])).toBe('2026');
  });

  it('studiesForMuscle и studiesByIds сохраняют порядок', () => {
    expect(studiesForMuscle(STUDIES, 'trapezius').map((s) => s.slug)).toEqual(['a', 'b', 'c']);
    expect(studiesForMuscle(STUDIES, '')).toEqual([]);
    expect(studiesByIds(STUDIES, ['c', 'a', 'nope']).map((s) => s.slug)).toEqual(['c', 'a']);
  });
});
