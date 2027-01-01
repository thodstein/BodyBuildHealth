import { describe, expect, it } from 'vitest';
import {
  candidateMusclesForAreas,
  filterTriggerMuscles,
  frequentTriggerMuscles,
  indexMusclesById,
  locatorAreaById,
  locatorAreas,
  muscleSearchBlob,
  musclesForArea,
  normalizeLocatorText,
  searchLocator,
  tokenizeLocatorQuery,
} from '../trigger-point-locator.engine';
import type { LocatorData, TriggerMuscleDef } from '../../../data/myofascial/types';

function muscle(id: string, name: string, extra: Partial<TriggerMuscleDef> = {}): TriggerMuscleDef {
  return {
    id,
    slug: id,
    name,
    nameRu: extra.nameRu || name,
    regionIds: extra.regionIds || ['neck'],
    referralRegionIds: extra.referralRegionIds || ['neck'],
    bundleIds: [],
    hmrGroupIds: [],
    triggerPoints: extra.triggerPoints || [
      {
        id: `${id}_trp1`,
        muscleId: id,
        label: 'TrP1',
        shortLabel: 'TrP1',
        location: 'loc',
        referralText: 'ref',
        patternRegionIds: ['neck'],
        pattern: [],
        feelsLike: '',
        patientsReport: [],
        worse: [],
      },
    ],
    trpCount: extra.trpCount ?? 1,
    sections: [],
    complaints: [],
    aggravators: [],
    selfCare: [],
    cautions: [],
    redFlags: [],
    relatedMuscleIds: [],
    partnerMuscleIds: [],
    studyIds: [],
    exerciseRefs: [],
    searchTerms: extra.searchTerms || [],
    sourceUrl: 'https://example.test',
  };
}

const LOCATOR: LocatorData = {
  areas: [
    {
      id: 'neck',
      label: 'Neck',
      muscles: [{ muscleId: 'trapezius', pattern: 'Side of neck' }, { muscleId: 'scalenes' }],
    },
    { id: 'upper_back', label: 'Upper Back', muscles: [{ muscleId: 'rhomboids' }, { muscleId: 'trapezius' }] },
    { id: 'head', label: 'Head', muscles: [{ muscleId: 'temporalis' }] },
    { id: 'empty', label: 'Empty', muscles: [] } as never,
  ],
};

const MUSCLES: TriggerMuscleDef[] = [
  muscle('trapezius', 'Trapezius', {
    nameRu: 'Трапециевидная мышца',
    regionIds: ['neck', 'shoulder', 'upper_back'],
    referralRegionIds: ['head', 'neck', 'shoulder', 'upper_back'],
    trpCount: 6,
    searchTerms: ['trapezius', 'трапеция'],
  }),
  muscle('scalenes', 'Scalenes', { nameRu: 'Лестничные мышцы', referralRegionIds: ['neck', 'shoulder', 'chest'] }),
  muscle('rhomboids', 'Rhomboids', { nameRu: 'Ромбовидные мышцы', referralRegionIds: ['upper_back', 'shoulder'] }),
  muscle('temporalis', 'Temporalis', {
    nameRu: 'Височная мышца',
    regionIds: ['head'],
    referralRegionIds: ['head'],
    searchTerms: ['temple', 'висок'],
  }),
];
const BY_ID = indexMusclesById(MUSCLES);

describe('trigger-point-locator — нормализация и токены', () => {
  it('normalizeLocatorText: нижний регистр, ё→е, пунктуация → пробел', () => {
    expect(normalizeLocatorText('  Жёсткая ШЕЯ, «висок»! ')).toBe('жесткая шея висок');
    expect(normalizeLocatorText('')).toBe('');
  });

  it('tokenizeLocatorQuery отбрасывает односимвольные токены', () => {
    expect(tokenizeLocatorQuery('я и шея')).toEqual(['шея']);
    expect(tokenizeLocatorQuery('   ')).toEqual([]);
    expect(tokenizeLocatorQuery('между лопатками')).toEqual(['между', 'лопатками']);
  });
});

describe('trigger-point-locator — области и кандидаты', () => {
  it('locatorAreas/areaById работают с null и пустыми данными', () => {
    expect(locatorAreas(null)).toEqual([]);
    expect(locatorAreaById(LOCATOR, 'neck')?.label).toBe('Neck');
    expect(locatorAreaById(LOCATOR, 'nope')).toBeUndefined();
  });

  it('musclesForArea сохраняет порядок референса и отбрасывает неизвестные id', () => {
    expect(musclesForArea(LOCATOR, 'neck', BY_ID).map((m) => m.id)).toEqual(['trapezius', 'scalenes']);
    expect(musclesForArea(LOCATOR, 'upper_back', BY_ID).map((m) => m.id)).toEqual(['rhomboids', 'trapezius']);
    expect(musclesForArea(LOCATOR, 'missing', BY_ID)).toEqual([]);
  });

  it('candidateMusclesForAreas объединяет области без дублей и копит области мышцы', () => {
    const res = candidateMusclesForAreas(LOCATOR, ['neck', 'upper_back'], BY_ID);
    expect(res.map((c) => c.muscle.id)).toEqual(['trapezius', 'scalenes', 'rhomboids']);
    expect(res[0].areas).toEqual(['neck', 'upper_back']);
    expect(res[2].areas).toEqual(['upper_back']);
    expect(candidateMusclesForAreas(LOCATOR, ['neck'], BY_ID, 1)).toHaveLength(1);
    expect(candidateMusclesForAreas(null, ['neck'], BY_ID)).toEqual([]);
  });
});

describe('trigger-point-locator — поиск по фразе', () => {
  it('находит область по ключевой фразе (верх спины / между лопатками)', () => {
    const res = searchLocator('между лопатками', LOCATOR, MUSCLES);
    expect(res.areas.map((a) => a.id)).toContain('upper_back');
  });

  it('находит мышцу по названию и RU-переводу', () => {
    expect(searchLocator('trapezius', LOCATOR, MUSCLES).muscles.map((m) => m.id)).toContain('trapezius');
    expect(searchLocator('трапециевидная', LOCATOR, MUSCLES).muscles.map((m) => m.id)).toContain('trapezius');
    expect(searchLocator('висок', LOCATOR, MUSCLES).areas.map((a) => a.id)).toContain('head');
  });

  it('пустой запрос и стоп-слова возвращают пусто', () => {
    expect(searchLocator('', LOCATOR, MUSCLES)).toEqual({ areas: [], muscles: [] });
    expect(searchLocator('   ', LOCATOR, MUSCLES)).toEqual({ areas: [], muscles: [] });
    expect(searchLocator('нет-такого-слова', LOCATOR, MUSCLES)).toEqual({ areas: [], muscles: [] });
  });

  it('требует совпадения ВСЕХ токенов и ограничивает выдачу', () => {
    const res = searchLocator('trapezius neck', LOCATOR, MUSCLES, { limit: 1 });
    expect(res.muscles).toHaveLength(1);
    expect(res.muscles[0].id).toBe('trapezius');
    expect(searchLocator('trapezius rhomboids', LOCATOR, MUSCLES).muscles).toEqual([]);
  });

  it('muscleSearchBlob кэшируется и включает имена/паттерны', () => {
    const blob = muscleSearchBlob(MUSCLES[0]);
    expect(blob).toContain('trapezius');
    expect(blob).toContain('трапециевидная');
    expect(muscleSearchBlob(MUSCLES[0])).toBe(blob);
  });
});

describe('trigger-point-locator — фильтр и «12 самых частых»', () => {
  it('filterTriggerMuscles фильтрует по области (основной и отражённой) и строке', () => {
    expect(filterTriggerMuscles(MUSCLES, { regionId: 'head' }).map((m) => m.id)).toEqual(['trapezius', 'temporalis']);
    expect(filterTriggerMuscles(MUSCLES, { regionId: 'upper_back' }).map((m) => m.id)).toEqual([
      'trapezius',
      'rhomboids',
    ]);
    expect(filterTriggerMuscles(MUSCLES, { query: 'ромбовидные' }).map((m) => m.id)).toEqual(['rhomboids']);
    expect(filterTriggerMuscles(MUSCLES)).toHaveLength(4);
  });

  it('frequentTriggerMuscles сортирует по числу областей отражённой боли, затем по числу ТТ', () => {
    const top = frequentTriggerMuscles(MUSCLES, 3);
    expect(top.map((m) => m.id)).toEqual(['trapezius', 'scalenes', 'rhomboids']);
  });
});
