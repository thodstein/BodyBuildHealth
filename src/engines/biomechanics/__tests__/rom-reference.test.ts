import { describe, expect, it } from 'vitest';
import { FULL_BODY_JOINTS } from '../full-body';
import {
  DOF_ROM_REFERENCE_BY_KEY,
  DOF_ROM_REFERENCES,
  ROM_REFERENCE_COVERAGE,
  ROM_REFERENCE_DISCLAIMER_EN,
  ROM_REFERENCE_DISCLAIMER_RU,
  ROM_REFERENCE_SOURCES,
  formatDofRomReference,
  getDofRomReference,
  romReferenceSource,
  type DofRomDirection,
  type DofRomMode,
  type DofRomReference,
  type RomReferenceSource,
} from '../rom-reference';

const VALID_MODES: readonly DofRomMode[] = ['ACTIVE', 'PASSIVE', 'MIXED', 'UNSPECIFIED'];
const CYRILLIC_RE = /[\u0400-\u04FF]/;
const CATALOG_DOF_KEYS: readonly string[] = FULL_BODY_JOINTS.flatMap((joint) =>
  joint.dof.map((dof) => `${joint.id}.${dof.id}`),
);

function keyOf(reference: DofRomReference): string {
  return `${reference.jointId}.${reference.dofId}`;
}

function requireRef(jointId: string, dofId: string): DofRomReference {
  const reference = getDofRomReference(jointId, dofId);
  if (!reference) throw new Error(`missing ROM reference for ${jointId}.${dofId}`);
  return reference;
}

function requireSource(sourceId: string): RomReferenceSource {
  const source = romReferenceSource(sourceId);
  if (!source) throw new Error(`missing ROM source ${sourceId}`);
  return source;
}

function collectDirectionNumbers(direction: DofRomDirection): number[] {
  const numbers: number[] = [];
  const singles = [direction.valueDeg, direction.sdDeg, direction.activeDeg, direction.passiveDeg];
  for (const value of singles) {
    if (value !== undefined) numbers.push(value);
  }
  for (const pair of [direction.iqrDeg, direction.degRangeDeg]) {
    if (pair !== undefined) numbers.push(pair[0], pair[1]);
  }
  return numbers;
}

describe('ROM reference: каталог и покрытие', () => {
  it('44 справочника на 26 суставах; все ключи уникальны и есть в FULL_BODY_JOINTS', () => {
    expect(FULL_BODY_JOINTS).toHaveLength(35);
    expect(CATALOG_DOF_KEYS).toHaveLength(65);
    expect(DOF_ROM_REFERENCES).toHaveLength(44);
    expect(new Set(DOF_ROM_REFERENCES.map((ref) => ref.jointId)).size).toBe(26);

    const keys = DOF_ROM_REFERENCES.map(keyOf);
    expect(new Set(keys).size).toBe(44);

    for (const reference of DOF_ROM_REFERENCES) {
      const joint = FULL_BODY_JOINTS.find((entry) => entry.id === reference.jointId);
      expect(joint, `joint ${reference.jointId}`).toBeDefined();
      expect(
        joint?.dof.some((dof) => dof.id === reference.dofId),
        `${reference.jointId}.${reference.dofId}`,
      ).toBe(true);
    }
  });

  it('DOF_ROM_REFERENCE_BY_KEY содержит все 44 ключа и ссылается на те же записи', () => {
    expect(Object.keys(DOF_ROM_REFERENCE_BY_KEY)).toHaveLength(44);
    for (const reference of DOF_ROM_REFERENCES) {
      expect(DOF_ROM_REFERENCE_BY_KEY[keyOf(reference)]).toBe(reference);
    }
  });

  it('ROM_REFERENCE_COVERAGE: 65 всего, 44 покрыто, 21 без данных, 27 источников', () => {
    expect(ROM_REFERENCE_COVERAGE.totalDof).toBe(65);
    expect(ROM_REFERENCE_COVERAGE.coveredDof).toBe(44);
    expect(ROM_REFERENCE_COVERAGE.uncoveredDof).toBe(21);
    expect(ROM_REFERENCE_COVERAGE.uncoveredDofKeys).toHaveLength(21);
    expect(ROM_REFERENCE_COVERAGE.sourcesTotal).toBe(27);
    expect(ROM_REFERENCE_COVERAGE.directionsTotal).toBe(85);
    expect(ROM_REFERENCE_COVERAGE.coveredJointIds).toEqual(
      Array.from(new Set(DOF_ROM_REFERENCES.map((ref) => ref.jointId))).sort(),
    );
    expect(ROM_REFERENCE_COVERAGE.coveredJointIds).toHaveLength(26);
    expect(Object.keys(ROM_REFERENCE_SOURCES)).toHaveLength(27);
  });

  it('covered ∪ uncovered = все 65 DOF каталога, без пересечений и дублей', () => {
    const coveredKeys = DOF_ROM_REFERENCES.map(keyOf);
    const uncoveredKeys = ROM_REFERENCE_COVERAGE.uncoveredDofKeys;
    const union = [...coveredKeys, ...uncoveredKeys];
    expect(union).toHaveLength(65);
    expect(new Set(union).size).toBe(65);
    expect([...union].sort()).toEqual([...CATALOG_DOF_KEYS].sort());
    for (const key of uncoveredKeys) {
      expect(coveredKeys).not.toContain(key);
      expect(DOF_ROM_REFERENCE_BY_KEY[key]).toBeUndefined();
    }
  });
});

describe('ROM reference: целостность направлений и источников', () => {
  it('каждое направление: id уникален, подписи непустые, mode валиден, sourceId существует', () => {
    for (const reference of DOF_ROM_REFERENCES) {
      const ids = reference.directions.map((direction) => direction.id);
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);

      for (const direction of reference.directions) {
        expect(direction.id.trim().length).toBeGreaterThan(0);
        expect(direction.labelRu.trim().length).toBeGreaterThan(0);
        expect(direction.labelEn.trim().length).toBeGreaterThan(0);
        expect(VALID_MODES).toContain(direction.mode);
        expect(Object.prototype.hasOwnProperty.call(ROM_REFERENCE_SOURCES, direction.sourceId)).toBe(true);
        expect(romReferenceSource(direction.sourceId)).not.toBeNull();
      }
    }
  });

  it('английские labelEn/noteEn без кириллицы; RU/EN заметки справочника непустые', () => {
    for (const reference of DOF_ROM_REFERENCES) {
      expect(reference.noteRu.trim().length).toBeGreaterThan(0);
      expect(reference.noteEn.trim().length).toBeGreaterThan(0);
      expect(CYRILLIC_RE.test(reference.noteEn), `${keyOf(reference)} noteEn`).toBe(false);
      for (const direction of reference.directions) {
        expect(CYRILLIC_RE.test(direction.labelEn), `${keyOf(reference)}.${direction.id} labelEn`).toBe(false);
        if (direction.noteEn !== undefined) {
          expect(CYRILLIC_RE.test(direction.noteEn), `${keyOf(reference)}.${direction.id} noteEn`).toBe(false);
        }
      }
    }
  });

  it('у каждого направления минимум одно конечное положительное число; SD/IQR/range/active/passive валидны', () => {
    for (const reference of DOF_ROM_REFERENCES) {
      for (const direction of reference.directions) {
        const label = `${keyOf(reference)}.${direction.id}`;
        const numbers = collectDirectionNumbers(direction);
        expect(numbers.length, label).toBeGreaterThan(0);
        for (const value of numbers) {
          expect(Number.isFinite(value), `${label} finite`).toBe(true);
          expect(value, `${label} > 0`).toBeGreaterThan(0);
        }
        if (direction.sdDeg !== undefined) {
          expect(direction.sdDeg, `${label} sdDeg`).toBeGreaterThan(0);
        }
        if (direction.activeDeg !== undefined) {
          expect(direction.activeDeg, `${label} activeDeg`).toBeGreaterThan(0);
        }
        if (direction.passiveDeg !== undefined) {
          expect(direction.passiveDeg, `${label} passiveDeg`).toBeGreaterThan(0);
        }
        if (direction.iqrDeg !== undefined) {
          expect(direction.iqrDeg, `${label} iqrDeg`).toHaveLength(2);
          expect(direction.iqrDeg[0], `${label} iqr lo`).toBeLessThanOrEqual(direction.iqrDeg[1]);
        }
        if (direction.degRangeDeg !== undefined) {
          expect(direction.degRangeDeg, `${label} degRangeDeg`).toHaveLength(2);
          expect(direction.degRangeDeg[0], `${label} range lo`).toBeLessThanOrEqual(direction.degRangeDeg[1]);
        }
      }
    }
  });

  it('reference.sourceIds = уникальные sourceId направлений (отсортировано)', () => {
    for (const reference of DOF_ROM_REFERENCES) {
      const expected = Array.from(new Set(reference.directions.map((direction) => direction.sourceId))).sort();
      expect(reference.sourceIds, keyOf(reference)).toEqual(expected);
      expect(reference.sourceIds, `${keyOf(reference)} sorted`).toEqual([...reference.sourceIds].sort());
      expect(new Set(reference.sourceIds).size).toBe(reference.sourceIds.length);
    }
  });

  it('27 источников: запись читается, есть год/название/DOI, mode валиден, английские поля без кириллицы', () => {
    expect(Object.keys(ROM_REFERENCE_SOURCES)).toHaveLength(27);
    for (const sourceId of Object.keys(ROM_REFERENCE_SOURCES)) {
      const source = requireSource(sourceId);
      expect(source.title?.trim().length, `${sourceId} title`).toBeGreaterThan(0);
      expect(Number.isFinite(source.year), `${sourceId} year`).toBe(true);
      expect(source.doi?.trim().length, `${sourceId} doi`).toBeGreaterThan(0);
      if (source.mode !== undefined) expect(VALID_MODES).toContain(source.mode);
      for (const field of [source.authors, source.title, source.journal, source.sample, source.note]) {
        if (field !== undefined) expect(CYRILLIC_RE.test(field), `${sourceId} cyrillic`).toBe(false);
      }
    }
    expect(romReferenceSource('moromizato2016')?.doi).toBe('10.1186/s40101-016-0112-8');
    expect(romReferenceSource('matsuki2010')?.doi).toBe('10.1016/j.clinbiomech.2010.07.006');
    expect(romReferenceSource('missing-source')).toBeNull();
    expect(romReferenceSource('')).toBeNull();
  });
});

describe('ROM reference: доступ и копирование', () => {
  it('getDofRomReference возвращает глубокую копию: мутация не меняет реестр', () => {
    const copy = requireRef('THUMB_CMC', 'flexion_extension');
    const originalValue = copy.directions[0].valueDeg;
    const originalIqr0 = copy.directions[0].iqrDeg?.[0];
    const originalSourceId = copy.sourceIds[0];

    copy.directions[0].valueDeg = 999;
    if (copy.directions[0].iqrDeg) copy.directions[0].iqrDeg[0] = 999;
    copy.directions[0].sourceId = 'mutated';
    copy.sourceIds[0] = 'mutated';
    copy.sourceIds.push('extra');
    copy.directions.push({ ...copy.directions[0], id: 'extra' });

    const fresh = requireRef('THUMB_CMC', 'flexion_extension');
    expect(fresh.directions[0].valueDeg).toBe(originalValue);
    expect(fresh.directions[0].iqrDeg?.[0]).toBe(originalIqr0);
    expect(fresh.directions[0].sourceId).toBe('cureus2022');
    expect(fresh.sourceIds[0]).toBe(originalSourceId);
    expect(fresh.sourceIds).toHaveLength(1);
    expect(fresh.directions).toHaveLength(2);
  });

  it('romReferenceSource возвращает копию: мутация не меняет реестр', () => {
    const copy = requireSource('moromizato2016');
    const originalTitle = copy.title;
    copy.title = 'mutated';
    expect(requireSource('moromizato2016').title).toBe(originalTitle);
  });

  it('неизвестный или невалидный ключ → null', () => {
    expect(getDofRomReference('NOPE', 'flexion_extension')).toBeNull();
    expect(getDofRomReference('SHOULDER', 'nope')).toBeNull();
    expect(getDofRomReference('shoulder', 'flexion_extension')).toBeNull();
    expect(getDofRomReference('', 'flexion_extension')).toBeNull();
    expect(getDofRomReference('SHOULDER', '')).toBeNull();
    expect(getDofRomReference('SHOULDER', 'flexion_extension ')).toBeNull();
  });

  it('честные пропуски: ВНЧС, приведение MTP, ретракция лопатки, поперечно-предплюсневый → null', () => {
    expect(getDofRomReference('MTP', 'abduction_adduction')).toBeNull();
    expect(getDofRomReference('TEMPOROMANDIBULAR', 'elevation_depression')).toBeNull();
    expect(getDofRomReference('SCAPULOTHORACIC', 'protraction_retraction')).toBeNull();
    expect(getDofRomReference('MIDTARSAL', 'pronation_supination')).toBeNull();
    for (const key of [
      'MTP.abduction_adduction',
      'TEMPOROMANDIBULAR.elevation_depression',
      'SCAPULOTHORACIC.protraction_retraction',
      'MIDTARSAL.pronation_supination',
    ]) {
      expect(ROM_REFERENCE_COVERAGE.uncoveredDofKeys).toContain(key);
    }
  });

  it('итерация 17: новые OA-записи THORACIC_SPINE / SCAPULOTHORACIC / ACROMIOCLAVICULAR / MTP / TOE_IP — формат и источники', () => {
    const thoracic = requireRef('THORACIC_SPINE', 'flexion_extension');
    expect(thoracic.sourceIds).toEqual(['jiang2026', 'theisen2010']);
    expect(formatDofRomReference(thoracic, 'ru')).toBe(
      'Сгибание (сидя, Zebris) 19.8±9.5°; Разгибание (сидя, Zebris) 14.9±7.6°; Сгибание (стоя, инклинометр) 14.5±10.5°; Разгибание (стоя, инклинометр) 19±9.2°',
    );
    expect(formatDofRomReference(thoracic, 'en')).toBe(
      'Flexion (sitting, Zebris) 19.8±9.5°; Extension (sitting, Zebris) 14.9±7.6°; Flexion (standing, inclinometer) 14.5±10.5°; Extension (standing, inclinometer) 19±9.2°',
    );
    expect(requireSource('theisen2010').pmcid).toBe('PMC2903509');
    expect(requireSource('jiang2026').doi).toBe('10.1177/10538127251357101');

    const lateral = requireRef('THORACIC_SPINE', 'lateral_flexion');
    expect(lateral.sourceIds).toEqual(['bloemhof2025']);
    expect(lateral.noteRu).toContain('гольфист');
    expect(formatDofRomReference(lateral, 'en')).toBe(
      'Lateral flexion left (golfers) 16.9±6.9°; Lateral flexion right (golfers) 18.2±7.7°',
    );

    const scapUp = requireRef('SCAPULOTHORACIC', 'upward_downward_rotation');
    expect(scapUp.sourceIds).toEqual(['ruiziban2020']);
    expect(formatDofRomReference(scapUp, 'ru')).toBe(
      'Вращение вверх при 120° сгибания плеча 25.2±5.44°; Вращение вверх при 120° отведения 24±5.29°',
    );
    expect(formatDofRomReference(requireRef('SCAPULOTHORACIC', 'tilt'), 'en')).toBe(
      'Tilt at 120° shoulder flexion 12.9±6.65°; Tilt at 120° abduction 10.3±6.01°',
    );
    expect(requireRef('SCAPULOTHORACIC', 'elevation_depression').noteRu).toContain('не изолированный');
    expect(requireSource('eldridge2024').pmcid).toBe('PMC10953777');

    const acUp = requireRef('ACROMIOCLAVICULAR', 'upward_downward_rotation');
    expect(acUp.noteRu).toContain('Не норма здоровой популяции');
    expect(formatDofRomReference(acUp, 'en')).toBe('Upward rotation (abduction) 23.1±10.4°');
    expect(formatDofRomReference(requireRef('ACROMIOCLAVICULAR', 'tilt'), 'ru')).toBe(
      'Задний наклон (отведение) 23.9±9.5°',
    );
    expect(requireSource('zandiyeh2024').pmcid).toBe('PMC11514120');

    const mtp = requireRef('MTP', 'flexion_extension');
    expect(mtp.sourceIds).toEqual(['jankowicz2022']);
    expect(formatDofRomReference(mtp, 'ru')).toBe(
      'Сгибание (подошвенное), левая 43.23±8.71°; Сгибание (подошвенное), правая 44.1±7.95°; Разгибание (тыльное), левая 50.04±8.29°; Разгибание (тыльное), правая 50.38±8.86°',
    );
    expect(formatDofRomReference(requireRef('TOE_IP', 'flexion_extension'), 'en')).toBe(
      'Plantar flexion (left) 43.61±13.31°; Plantar flexion (right) 44.52±13.87°',
    );
    expect(requireRef('TOE_IP', 'flexion_extension').noteRu).toContain('нет данных');
    expect(requireSource('jankowicz2022').doi).toBe('10.1038/s41598-022-23113-z');
    expect(ROM_REFERENCE_COVERAGE.coveredJointIds).toEqual(
      expect.arrayContaining(['SCAPULOTHORACIC', 'ACROMIOCLAVICULAR', 'MTP', 'TOE_IP']),
    );
  });
});

describe('ROM reference: форматирование', () => {
  it('SHOULDER.flexion_extension RU/EN', () => {
    const reference = requireRef('SHOULDER', 'flexion_extension');
    expect(formatDofRomReference(reference, 'ru')).toBe('Сгибание 176.4±5.6°; Разгибание 66.5±6.2°');
    expect(formatDofRomReference(reference, 'en')).toBe('Flexion 176.4±5.6°; Extension 66.5±6.2°');
  });

  it('THUMB_CMC.flexion_extension RU/EN (медиана и IQR)', () => {
    const reference = requireRef('THUMB_CMC', 'flexion_extension');
    expect(formatDofRomReference(reference, 'ru')).toBe('Сгибание 17° (IQR 14–20); Разгибание 45° (IQR 35–50)');
    expect(formatDofRomReference(reference, 'en')).toBe('Flexion 17° (IQR 14–20); Extension 45° (IQR 35–50)');
  });

  it('LUMBAR_L4_L5.flexion_extension RU/EN (Yamada 2025, male/female mean±SD)', () => {
    const reference = requireRef('LUMBAR_L4_L5', 'flexion_extension');
    expect(reference.sourceIds).toEqual(['yamada2025']);
    expect(formatDofRomReference(reference, 'ru')).toBe(
      'Сгибание-разгибание (муж., Pfirrmann 1) 12.9±4.1°; Сгибание-разгибание (жен., Pfirrmann 1) 14.7±5.1°',
    );
    expect(formatDofRomReference(reference, 'en')).toBe(
      'Flexion-extension (male, Pfirrmann 1) 12.9±4.1°; Flexion-extension (female, Pfirrmann 1) 14.7±5.1°',
    );
    expect(requireSource('yamada2025').doi).toBe('10.22603/ssrr.2024-0087');
    expect(requireSource('yamada2025').pmid).toBe('39935984');
  });

  it('SACROILIAC.nutation_counternutation RU/EN (Tani 2023, magnitudes + note about sign)', () => {
    const reference = requireRef('SACROILIAC', 'nutation_counternutation');
    expect(reference.sourceIds).toEqual(['tani2023']);
    expect(formatDofRomReference(reference, 'ru')).toBe(
      'Задняя ротация при нагрузке стоя (муж., по модулю) 0.9±0.7°; Задняя ротация при нагрузке стоя (жен., по модулю) 1.7±0.8°',
    );
    expect(formatDofRomReference(reference, 'en')).toBe(
      'Posterior rotation under standing load (male, magnitude) 0.9±0.7°; Posterior rotation under standing load (female, magnitude) 1.7±0.8°',
    );
    expect(reference.noteRu).toContain('суррогат');
    expect(reference.noteRu).toContain('−0.9±0.7°');
    expect(reference.noteEn).toContain('−1.7±0.8°');
    expect(requireSource('tani2023').doi).toBe('10.1007/s11548-022-02806-w');
    expect(requireSource('tani2023').pmcid).toBe('PMC9883344');
    expect(ROM_REFERENCE_COVERAGE.coveredJointIds).toContain('SACROILIAC');
    expect(ROM_REFERENCE_COVERAGE.uncoveredDofKeys).not.toContain('SACROILIAC.nutation_counternutation');
    expect(ROM_REFERENCE_COVERAGE.uncoveredDofKeys).not.toContain('LUMBAR_L4_L5.flexion_extension');
  });

  it('LUMBAR_SPINE.flexion_extension RU/EN (mean±SD и диапазоны)', () => {
    const reference = requireRef('LUMBAR_SPINE', 'flexion_extension');
    expect(formatDofRomReference(reference, 'ru')).toBe(
      'Сгибание 35.3±9.5°; Сгибание 40–72°; Разгибание 28.2±8.7°; Разгибание 6–29°',
    );
    expect(formatDofRomReference(reference, 'en')).toBe(
      'Flexion 35.3±9.5°; Flexion 40–72°; Extension 28.2±8.7°; Extension 6–29°',
    );
  });

  it('ATLANTO_AXIAL.axial_rotation RU/EN (среднее + min–max)', () => {
    const reference = requireRef('ATLANTO_AXIAL', 'axial_rotation');
    expect(formatDofRomReference(reference, 'ru')).toBe(
      'Ротация вправо 32.4° (20–48.5°); Ротация влево 34.2° (13–52.75°)',
    );
    expect(formatDofRomReference(reference, 'en')).toBe(
      'Right rotation 32.4° (20–48.5°); Left rotation 34.2° (13–52.75°)',
    );
  });

  it('равный диапазон форматируется как ~N°, null → «—», вход не мутируется', () => {
    const equalRange: DofRomReference = {
      jointId: 'LUMBAR_SPINE',
      dofId: 'axial_rotation',
      sourceIds: ['troke2001'],
      noteRu: 'тест',
      noteEn: 'test',
      directions: [
        {
          id: 'synthetic',
          labelRu: 'Осевая ротация',
          labelEn: 'Axial rotation',
          degRangeDeg: [7, 7],
          mode: 'UNSPECIFIED',
          sourceId: 'troke2001',
        },
      ],
    };
    expect(formatDofRomReference(equalRange, 'ru')).toBe('Осевая ротация ~7°');
    expect(formatDofRomReference(equalRange, 'en')).toBe('Axial rotation ~7°');
    expect(formatDofRomReference(null, 'ru')).toBe('—');
    expect(formatDofRomReference(undefined, 'en')).toBe('—');

    const reference = requireRef('LUMBAR_SPINE', 'flexion_extension');
    const snapshot = JSON.stringify(reference);
    formatDofRomReference(reference, 'ru');
    formatDofRomReference(reference, 'en');
    expect(JSON.stringify(reference)).toBe(snapshot);
  });
});

describe('ROM reference: дисклеймеры', () => {
  it('RU/EN дисклеймеры присутствуют и отрицают норматив', () => {
    expect(ROM_REFERENCE_DISCLAIMER_RU.trim().length).toBeGreaterThan(0);
    expect(ROM_REFERENCE_DISCLAIMER_EN.trim().length).toBeGreaterThan(0);
    expect(ROM_REFERENCE_DISCLAIMER_RU).toContain('не норматив');
    expect(ROM_REFERENCE_DISCLAIMER_EN).toContain('not a norm');
    expect(CYRILLIC_RE.test(ROM_REFERENCE_DISCLAIMER_EN)).toBe(false);
  });
});

describe('ROM reference: реестр заморожен (мутации невозможны)', () => {
  it('directions/sourceIds/массивы/coverage заморожены — прямая мутация бросает и не меняет getDofRomReference', () => {
    const first = DOF_ROM_REFERENCES[0];
    const dirCount = first.directions.length;
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.directions)).toBe(true);
    expect(Object.isFrozen(first.sourceIds)).toBe(true);
    expect(() => {
      (first.directions as DofRomDirection[]).push(first.directions[0]);
    }).toThrow(TypeError);
    expect(first.directions.length).toBe(dirCount);
    expect(() => {
      (first.sourceIds as string[]).push('fake');
    }).toThrow(TypeError);

    expect(Object.isFrozen(DOF_ROM_REFERENCES)).toBe(true);
    expect(Object.isFrozen(ROM_REFERENCE_COVERAGE)).toBe(true);
    expect(Object.isFrozen(ROM_REFERENCE_COVERAGE.coveredJointIds)).toBe(true);
    expect(Object.isFrozen(ROM_REFERENCE_COVERAGE.uncoveredDofKeys)).toBe(true);
    expect(() => {
      (ROM_REFERENCE_COVERAGE.uncoveredDofKeys as string[]).push('FAKE.DOF');
    }).toThrow(TypeError);
    expect(() => {
      (ROM_REFERENCE_COVERAGE.coveredJointIds as string[]).push('FAKE');
    }).toThrow(TypeError);
    expect(() => {
      (ROM_REFERENCE_COVERAGE as { coveredDof: number }).coveredDof = 65;
    }).toThrow(TypeError);

    const snapshot = JSON.stringify(DOF_ROM_REFERENCES);
    const copy = getDofRomReference(first.jointId, first.dofId);
    expect(copy).not.toBeNull();
    copy!.directions[0].labelEn = 'MUTATED';
    expect(JSON.stringify(DOF_ROM_REFERENCES)).toBe(snapshot);
    expect(getDofRomReference(first.jointId, first.dofId)!.directions[0].labelEn).not.toBe('MUTATED');
  });
});
