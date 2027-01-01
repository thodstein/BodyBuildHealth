import { describe, expect, it } from 'vitest';
import {
  EMPTY_SCREENING_ANSWERS,
  TP_AGGRAVATOR_OPTIONS,
  TP_DURATION_OPTIONS,
  TP_FEELING_OPTIONS,
  TP_RED_FLAGS,
  TP_SCREENING_DISCLAIMER_RU,
  evaluateTriggerScreening,
  isStep1Valid,
  redFlagById,
  redFlagsByLevel,
  screeningOutcomeNote,
} from '../trigger-point-screening.engine';
import type { LocatorData, TriggerMuscleDef } from '../../../data/myofascial/types';

function muscle(id: string, name: string, referral: TriggerMuscleDef['referralRegionIds']): TriggerMuscleDef {
  return {
    id,
    slug: id,
    name,
    nameRu: name,
    regionIds: referral,
    referralRegionIds: referral,
    bundleIds: [],
    hmrGroupIds: [],
    triggerPoints: [],
    trpCount: 1,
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
    searchTerms: [],
    sourceUrl: 'https://example.test',
  };
}

const LOCATOR: LocatorData = {
  areas: [
    { id: 'neck', label: 'Neck', muscles: [{ muscleId: 'trapezius' }, { muscleId: 'scalenes' }] },
    { id: 'shoulder', label: 'Shoulder', muscles: [{ muscleId: 'supraspinatus' }] },
  ],
};

const BY_ID = new Map<string, TriggerMuscleDef>([
  ['trapezius', muscle('trapezius', 'Trapezius', ['neck'])],
  ['scalenes', muscle('scalenes', 'Scalenes', ['neck'])],
  ['supraspinatus', muscle('supraspinatus', 'Supraspinatus', ['shoulder'])],
]);

describe('trigger-point-screening — шаги и опции', () => {
  it('шаг 1 валиден при 1–3 областях', () => {
    expect(isStep1Valid({ areas: [] })).toBe(false);
    expect(isStep1Valid({ areas: ['neck'] })).toBe(true);
    expect(isStep1Valid({ areas: ['neck', 'shoulder', 'head'] })).toBe(true);
    expect(isStep1Valid({ areas: ['neck', 'shoulder', 'head', 'hip'] })).toBe(false);
  });

  it('чипы шагов 2 и длительности не пустые и с уникальными id', () => {
    for (const list of [TP_FEELING_OPTIONS, TP_AGGRAVATOR_OPTIONS, TP_DURATION_OPTIONS]) {
      expect(list.length).toBeGreaterThanOrEqual(4);
      expect(new Set(list.map((o) => o.id)).size).toBe(list.length);
      for (const o of list) {
        expect(o.ru.length).toBeGreaterThan(2);
        expect(o.en.length).toBeGreaterThan(2);
      }
    }
  });

  it('red flags: два уровня, уникальные id, непустые тексты', () => {
    const urgent = redFlagsByLevel('urgent');
    const clinician = redFlagsByLevel('clinician');
    expect(urgent.length).toBeGreaterThanOrEqual(4);
    expect(clinician.length).toBeGreaterThanOrEqual(2);
    expect(urgent.length + clinician.length).toBe(TP_RED_FLAGS.length);
    expect(new Set(TP_RED_FLAGS.map((f) => f.id)).size).toBe(TP_RED_FLAGS.length);
    for (const f of TP_RED_FLAGS) {
      expect(f.level === 'urgent' || f.level === 'clinician').toBe(true);
      expect(f.textRu.length).toBeGreaterThan(5);
      expect(f.textEn.length).toBeGreaterThan(5);
      expect(redFlagById(f.id)?.id).toBe(f.id);
    }
    expect(redFlagById('nope')).toBeUndefined();
  });
});

describe('trigger-point-screening — оценка', () => {
  it('без red flags возвращает мышцы-кандидаты по областям', () => {
    const res = evaluateTriggerScreening({ ...EMPTY_SCREENING_ANSWERS, areas: ['neck'] }, LOCATOR, BY_ID);
    expect(res.stop).toBe(false);
    expect(res.level).toBeNull();
    expect(res.urgent).toEqual([]);
    expect(res.clinician).toEqual([]);
    expect(res.candidates.map((c) => c.muscle.id)).toEqual(['trapezius', 'scalenes']);
  });

  it('объединяет области и ограничивает выдачу', () => {
    const res = evaluateTriggerScreening({ ...EMPTY_SCREENING_ANSWERS, areas: ['neck', 'shoulder'] }, LOCATOR, BY_ID);
    expect(res.candidates.map((c) => c.muscle.id)).toEqual(['trapezius', 'scalenes', 'supraspinatus']);
    const limited = evaluateTriggerScreening(
      { ...EMPTY_SCREENING_ANSWERS, areas: ['neck', 'shoulder'] },
      LOCATOR,
      BY_ID,
      1,
    );
    expect(limited.candidates).toHaveLength(1);
  });

  it('urgent red flag → стоп-экран, мышцы НЕ показываются', () => {
    const res = evaluateTriggerScreening(
      { ...EMPTY_SCREENING_ANSWERS, areas: ['neck'], redFlags: ['progressive_weakness'] },
      LOCATOR,
      BY_ID,
    );
    expect(res.stop).toBe(true);
    expect(res.level).toBe('urgent');
    expect(res.candidates).toEqual([]);
    expect(res.urgent.map((f) => f.id)).toEqual(['progressive_weakness']);
    expect(res.clinician).toEqual([]);
  });

  it('clinician red flag → стоп-экран уровня «к врачу в течение дней»', () => {
    const res = evaluateTriggerScreening(
      { ...EMPTY_SCREENING_ANSWERS, areas: ['neck'], redFlags: ['fever_weight_loss'] },
      LOCATOR,
      BY_ID,
    );
    expect(res.stop).toBe(true);
    expect(res.level).toBe('clinician');
    expect(res.candidates).toEqual([]);
    expect(res.clinician.map((f) => f.id)).toEqual(['fever_weight_loss']);
  });

  it('urgent + clinician → уровень urgent, оба списка заполнены', () => {
    const res = evaluateTriggerScreening(
      { areas: ['neck'], redFlags: ['fever_weight_loss', 'major_trauma', 'unknown_flag'] },
      LOCATOR,
      BY_ID,
    );
    expect(res.level).toBe('urgent');
    expect(res.urgent.map((f) => f.id)).toEqual(['major_trauma']);
    expect(res.clinician.map((f) => f.id)).toEqual(['fever_weight_loss']);
    expect(res.candidates).toEqual([]);
  });

  it('неизвестный флаг игнорируется, пустые области → пустые кандидаты', () => {
    const res = evaluateTriggerScreening({ redFlags: ['nope'] }, LOCATOR, BY_ID);
    expect(res.stop).toBe(false);
    expect(res.candidates).toEqual([]);
  });

  it('более 3 областей обрезаются до первых трёх', () => {
    const res = evaluateTriggerScreening({ areas: ['neck', 'shoulder', 'head', 'hip'] }, LOCATOR, BY_ID);
    expect(res.stop).toBe(false);
    expect(res.candidates.map((c) => c.muscle.id)).toContain('supraspinatus');
  });

  it('тексты дисклеймера и итога', () => {
    expect(TP_SCREENING_DISCLAIMER_RU).toContain('не является диагнозом');
    expect(screeningOutcomeNote(true)).toContain('не показываются');
    expect(screeningOutcomeNote(false)).toContain('не диагноз');
  });
});
