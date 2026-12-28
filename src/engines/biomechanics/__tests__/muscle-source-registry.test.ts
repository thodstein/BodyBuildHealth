import { describe, expect, it } from 'vitest';
import musclesRaw from '../../../data/biomechanics/full-body-muscles.json';
import registryRaw from '../../../data/biomechanics/full-body-muscle-sources.json';
import {
  MUSCLE_SOURCE_BUNDLES,
  MUSCLE_SOURCE_BY_BUNDLE,
  MUSCLE_SOURCE_COVERAGE,
  MUSCLE_SOURCE_METRICS,
  MUSCLE_SOURCE_METRIC_UNIT,
  MUSCLE_SOURCE_SOURCES,
  muscleSourceCitation,
  muscleSourceForBundle,
  muscleSourceValues,
} from '../muscle-source-registry';
import type { MuscleSourceEntry, MuscleSourceValue } from '../muscle-source-registry';

const PROPOSED_IDS: string[] = musclesRaw.muscles.filter((m) => m.engine === 'proposed').map((m) => m.bundleId);
const CYRILLIC = /[А-Яа-яЁё]/;

function entryOrThrow(bundleId: string): MuscleSourceEntry {
  const entry = muscleSourceForBundle(bundleId);
  if (!entry) throw new Error(`bundle not found in registry: ${bundleId}`);
  return entry;
}

function allValues(): Array<{ bundleId: string; value: MuscleSourceValue }> {
  return MUSCLE_SOURCE_BUNDLES.flatMap((entry) => entry.values.map((value) => ({ bundleId: entry.bundleId, value })));
}

const HONEST_GAPS = [
  'masseter',
  'temporalis',
  'rectus_abdominis',
  'transversus_abdominis',
  'quadratus_lumborum',
  'multifidus',
  'rotatores',
  'intercostales',
  'diaphragm',
  'iliocostalis_lumborum',
  'longissimus_thoracis',
  'thenar_intrinsic',
  'hypothenar_intrinsic',
  'pelvic_floor',
  'intrinsic_foot',
];

describe('muscle-source-registry (honest-справочник 73 proposed-пучков)', () => {
  it('содержит ровно 73 записи = proposed-списку full-body-muscles.json, в том же порядке', () => {
    expect(PROPOSED_IDS).toHaveLength(73);
    expect(MUSCLE_SOURCE_BUNDLES).toHaveLength(73);
    expect(MUSCLE_SOURCE_BUNDLES.map((entry) => entry.bundleId)).toEqual(PROPOSED_IDS);
    expect(new Set(MUSCLE_SOURCE_BUNDLES.map((entry) => entry.bundleId)).size).toBe(73);
    expect(Object.keys(MUSCLE_SOURCE_BY_BUNDLE)).toHaveLength(73);
    for (const entry of MUSCLE_SOURCE_BUNDLES) {
      expect(MUSCLE_SOURCE_BY_BUNDLE[entry.bundleId]).toBe(entry);
      expect(entry.notes.trim().length).toBeGreaterThan(0);
    }
  });

  it('status согласован со значениями: SOURCED ⇔ values.length > 0, NOT_FOUND ⇔ values.length === 0', () => {
    for (const entry of MUSCLE_SOURCE_BUNDLES) {
      if (entry.status === 'SOURCED') {
        expect(entry.values.length, entry.bundleId).toBeGreaterThan(0);
      } else {
        expect(entry.status, entry.bundleId).toBe('NOT_FOUND');
        expect(entry.values, entry.bundleId).toHaveLength(0);
      }
    }
  });

  it('каждое значение: известный sourceId, корректные metric/unit, конечное положительное value/sd', () => {
    for (const { bundleId, value } of allValues()) {
      expect(MUSCLE_SOURCE_METRICS, `${bundleId}:${value.metric}`).toContain(value.metric);
      expect(value.unit, `${bundleId}:${value.metric}`).toBe(MUSCLE_SOURCE_METRIC_UNIT[value.metric]);
      expect(Number.isFinite(value.value), `${bundleId}:${value.metric}`).toBe(true);
      expect(value.value, `${bundleId}:${value.metric}`).toBeGreaterThan(0);
      if (value.sd !== undefined) {
        expect(Number.isFinite(value.sd), `${bundleId}:${value.metric}:sd`).toBe(true);
        expect(value.sd, `${bundleId}:${value.metric}:sd`).toBeGreaterThan(0);
      }
      expect(
        Object.prototype.hasOwnProperty.call(MUSCLE_SOURCE_SOURCES, value.sourceId),
        `${bundleId}:${value.sourceId}`,
      ).toBe(true);
      if (value.sourceId.startsWith('opensim_')) {
        expect(value.muscleName, `${bundleId}:${value.sourceId}`).toBeTruthy();
      }
      if (value.joint !== undefined) {
        expect(value.metric).toBe('MOMENT_ARM_MM');
        expect(value.joint.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('FMAX_N одного пучка не смешивает модели/источники (ровно один sourceId на пучок)', () => {
    for (const entry of MUSCLE_SOURCE_BUNDLES) {
      const fmaxSources = new Set(entry.values.filter((v) => v.metric === 'FMAX_N').map((v) => v.sourceId));
      expect(fmaxSources.size, entry.bundleId).toBeLessThanOrEqual(1);
    }
  });

  it('источники: DOI/PMID/PMCID/URL без кириллицы и корректного формата', () => {
    const entries = Object.entries(MUSCLE_SOURCE_SOURCES);
    expect(entries).toHaveLength(14);
    for (const [sourceId, source] of entries) {
      expect(sourceId).toMatch(/^[a-z0-9_]+$/);
      expect(source.label.length).toBeGreaterThan(0);
      expect(Boolean(source.doi || source.url || source.model)).toBe(true);
      if (source.doi !== undefined) {
        expect(source.doi, sourceId).toMatch(/^10\.\d{4,9}\/\S+$/);
        expect(source.doi, sourceId).not.toMatch(CYRILLIC);
        expect(source.pmid, sourceId).toMatch(/^\d+$/);
        expect(source.pmcid, sourceId).toMatch(/^PMC\d+$/);
      }
      if (source.url !== undefined) {
        expect(source.url, sourceId).toMatch(/^https:\/\//);
        expect(source.url, sourceId).not.toMatch(CYRILLIC);
      }
      if (source.pmid !== undefined) expect(source.pmid, sourceId).toMatch(/^\d+$/);
      if (source.pmcid !== undefined) expect(source.pmcid, sourceId).toMatch(/^PMC\d+$/);
    }
  });

  it('coverage сходится арифметически и совпадает с пересчётом по bundles', () => {
    const cov = MUSCLE_SOURCE_COVERAGE;
    expect(cov.proposedTotal).toBe(73);
    expect(cov.sourcedBundles + cov.notFoundBundles).toBe(73);
    expect(cov.sourcedBundles).toBe(MUSCLE_SOURCE_BUNDLES.filter((e) => e.status === 'SOURCED').length);
    expect(cov.notFoundBundles).toBe(MUSCLE_SOURCE_BUNDLES.filter((e) => e.status === 'NOT_FOUND').length);
    expect(cov.valuesTotal).toBe(MUSCLE_SOURCE_BUNDLES.reduce((sum, e) => sum + e.values.length, 0));

    const recomputed: Record<string, number> = Object.fromEntries(MUSCLE_SOURCE_METRICS.map((m) => [m, 0]));
    for (const { value } of allValues()) recomputed[value.metric] += 1;
    expect(cov.byMetric).toEqual(recomputed);
    expect(Object.keys(cov.byMetric)).toEqual([...MUSCLE_SOURCE_METRICS]);
    expect(Object.values(cov.byMetric).reduce((a, b) => a + b, 0)).toBe(cov.valuesTotal);

    const actualNotFound = MUSCLE_SOURCE_BUNDLES.filter((e) => e.status === 'NOT_FOUND')
      .map((e) => e.bundleId)
      .sort();
    expect(cov.notFoundBundleIds).toEqual(actualNotFound);
  });

  it('снапшот покрытия и явные honest-пробелы зафиксированы', () => {
    expect(MUSCLE_SOURCE_COVERAGE.sourcedBundles).toBe(58);
    expect(MUSCLE_SOURCE_COVERAGE.notFoundBundles).toBe(15);
    expect(MUSCLE_SOURCE_COVERAGE.valuesTotal).toBe(289);
    expect(MUSCLE_SOURCE_COVERAGE.byMetric).toEqual({
      PCSA_CM2: 63,
      FMAX_N: 70,
      OPTIMAL_FIBER_LENGTH_M: 77,
      PENNATION_RAD: 51,
      MOMENT_ARM_MM: 20,
      VOLUME_CM3: 4,
      FASCICLE_LENGTH_M: 4,
    });
    expect(MUSCLE_SOURCE_COVERAGE.notFoundBundleIds).toEqual([...HONEST_GAPS].sort());
    for (const bundleId of HONEST_GAPS) {
      const entry = entryOrThrow(bundleId);
      expect(entry.status, bundleId).toBe('NOT_FOUND');
      expect(entry.values, bundleId).toHaveLength(0);
    }
    // Способности / глубокие стабилизаторы / стопа/кисть без проверяемых данных — именно NOT_FOUND, без выдуманных чисел.
    expect(MUSCLE_SOURCE_COVERAGE.notFoundBundleIds).toEqual(
      expect.arrayContaining([
        'pelvic_floor',
        'diaphragm',
        'intercostales',
        'rotatores',
        'intrinsic_foot',
        'thenar_intrinsic',
        'hypothenar_intrinsic',
      ]),
    );
  });

  it('muscleSourceForBundle возвращает копию, null для неизвестного; мутация копии не меняет реестр', () => {
    const before = entryOrThrow('piriformis');
    const copy = muscleSourceForBundle('piriformis');
    expect(copy).not.toBeNull();
    if (!copy) return;
    expect(copy).not.toBe(before);
    expect(copy).toEqual(before);
    copy.notes = 'mutated';
    copy.values.push({ metric: 'FMAX_N', value: 1, unit: 'N', sourceId: 'dsem' });
    if (copy.values[0]) copy.values[0].value = -999;
    const after = entryOrThrow('piriformis');
    expect(after.notes).toBe(before.notes);
    expect(after.values.length).toBe(before.values.length);
    expect(after.values[0]?.value).toBeGreaterThan(0);
    expect(after).toEqual(JSON.parse(JSON.stringify(before)));

    expect(muscleSourceForBundle('not_a_real_bundle')).toBeNull();
    expect(muscleSourceForBundle('toString')).toBeNull();
    expect(muscleSourceForBundle('')).toBeNull();
  });

  it('muscleSourceValues фильтрует по метрике, возвращает копии; пустые/неизвестные — []', () => {
    const fmax = muscleSourceValues('piriformis', 'FMAX_N');
    expect(fmax).toHaveLength(1);
    expect(fmax[0]).toMatchObject({
      metric: 'FMAX_N',
      value: 1029.786885,
      unit: 'N',
      sourceId: 'opensim_rajagopal2023',
      muscleName: 'piri_r',
    });
    fmax[0]!.value = 1;
    fmax.push({ metric: 'FMAX_N', value: 2, unit: 'N', sourceId: 'dsem' });
    const again = muscleSourceValues('piriformis', 'FMAX_N');
    expect(again).toHaveLength(1);
    expect(again[0]?.value).toBe(1029.786885);

    expect(muscleSourceValues('masseter', 'PCSA_CM2')).toEqual([]);
    expect(muscleSourceValues('not_a_real_bundle', 'FMAX_N')).toEqual([]);
    expect(muscleSourceValues('piriformis', 'VOLUME_CM3')).toEqual([]);
  });

  it('muscleSourceCitation возвращает копию источника и null для неизвестного', () => {
    const citation = muscleSourceCitation('charles2019');
    expect(citation).not.toBeNull();
    if (!citation) return;
    expect(citation.doi).toBe('10.1371/journal.pone.0223531');
    expect(citation.pmid).toBe('31613899');
    expect(citation.pmcid).toBe('PMC6793854');
    citation.doi = 'mutated';
    citation.label = 'mutated';
    expect(muscleSourceCitation('charles2019')?.doi).toBe('10.1371/journal.pone.0223531');
    expect(muscleSourceCitation('charles2019')?.label).not.toBe('mutated');
    expect(muscleSourceCitation('not_a_source')).toBeNull();
    expect(muscleSourceCitation('toString')).toBeNull();
  });

  it('JSON schemaVersion=1 и note честно фиксирует границы (справочник, не движок; .osim без runtime)', () => {
    expect(registryRaw.schemaVersion).toBe(1);
    expect(registryRaw.note).toMatch(/НЕ использует/);
    expect(registryRaw.note).toMatch(/OpenSim runtime/);
    expect(registryRaw.note).toMatch(/NOT_FOUND/);
    expect(registryRaw.bundles).toHaveLength(73);
  });

  it('модели .osim: значения распарсены, а wrist.osim/gait2392 не подмешаны в values', () => {
    const valueSourceIds = new Set(allValues().map(({ value }) => value.sourceId));
    expect(valueSourceIds.has('opensim_wrist')).toBe(false);
    expect(valueSourceIds.has('opensim_gait2392')).toBe(false);
    expect(valueSourceIds.has('opensim_rajagopal2023')).toBe(true);
    expect(valueSourceIds.has('opensim_hamner2010')).toBe(true);
    expect(valueSourceIds.has('opensim_mobl_arms')).toBe(true);

    // Hamner2010 — только для мышц, отсутствующих в Rajagopal2023.
    expect(muscleSourceValues('pectineus', 'FMAX_N')).toEqual([
      expect.objectContaining({ value: 266, sourceId: 'opensim_hamner2010', muscleName: 'pect_r' }),
    ]);
    expect(muscleSourceValues('quadratus_femoris', 'FMAX_N')).toEqual([
      expect.objectContaining({ value: 381, sourceId: 'opensim_hamner2010', muscleName: 'quad_fem_r' }),
    ]);
    expect(muscleSourceValues('fibularis_tertius', 'FMAX_N')).toEqual([
      expect.objectContaining({ value: 180, sourceId: 'opensim_hamner2010', muscleName: 'per_tert_r' }),
    ]);
    expect(muscleSourceValues('external_oblique', 'FMAX_N')).toEqual([
      expect.objectContaining({ value: 900, sourceId: 'opensim_hamner2010', muscleName: 'extobl_r' }),
    ]);
    // Rajagopal2023 — основной для бедра/голени.
    expect(muscleSourceValues('tibialis_posterior', 'FMAX_N')[0]).toMatchObject({
      value: 1730.154098,
      sourceId: 'opensim_rajagopal2023',
      muscleName: 'tibpost_r',
    });
    // MoBL-ARMS — основной для предплечья/кисти; конфликт с wrist.osim отмечен в notes, не смешан.
    const fcr = entryOrThrow('flexor_carpi_radialis');
    expect(fcr.values.filter((v) => v.metric === 'FMAX_N').map((v) => v.sourceId)).toEqual(['opensim_mobl_arms']);
    expect(fcr.notes).toMatch(/wrist\.osim/);
    expect(fcr.notes).toMatch(/MoBL-ARMS/);
  });

  it('конфликты/компартменты зафиксированы честно: ротаторная манжета, gluteus_minimus, iliopsoas, ercspn, rhomboid, Synek/Lee/Ruggiero', () => {
    // Ротаторная манжета: PCSA из двух источников (Zhang 2024 и DSEM) + moment arm Zhang.
    const supraPcsa = muscleSourceValues('supraspinatus', 'PCSA_CM2');
    expect(supraPcsa.map((v) => v.sourceId).sort()).toEqual(['dsem', 'zhang2024']);
    expect(supraPcsa.find((v) => v.sourceId === 'zhang2024')).toMatchObject({ value: 8, sd: 2 });
    expect(supraPcsa.find((v) => v.sourceId === 'dsem')).toMatchObject({ value: 6.21 });
    expect(muscleSourceValues('supraspinatus', 'MOMENT_ARM_MM')[0]).toMatchObject({
      value: 24.2,
      sd: 1.6,
      sourceId: 'zhang2024',
      joint: 'SHOULDER',
    });
    for (const id of ['infraspinatus', 'teres_minor', 'subscapularis']) {
      expect(
        muscleSourceValues(id, 'PCSA_CM2')
          .map((v) => v.sourceId)
          .sort(),
      ).toEqual(['dsem', 'zhang2024']);
      expect(muscleSourceValues(id, 'MOMENT_ARM_MM')).toHaveLength(1);
    }

    // gluteus_minimus: 3 компартмента Rajagopal2023 раздельно, без суммы; конфликт с Hamner отмечен.
    const gmin = entryOrThrow('gluteus_minimus');
    const gminFmax = gmin.values.filter((v) => v.metric === 'FMAX_N');
    expect(gminFmax.map((v) => v.muscleName)).toEqual(['glmin1_r', 'glmin2_r', 'glmin3_r']);
    expect(gminFmax.map((v) => v.value)).toEqual([374.045902, 394.819672, 446.77377]);
    expect(gmin.notes).toMatch(/НЕ суммированы/);
    expect(gmin.notes).toMatch(/Hamner/);

    // iliopsoas: iliacus + psoas раздельно, без суммы.
    const iliopsoasFmax = muscleSourceValues('iliopsoas', 'FMAX_N');
    expect(iliopsoasFmax.map((v) => v.muscleName)).toEqual(['iliacus_r', 'psoas_r']);
    expect(iliopsoasFmax.map((v) => v.value)).toEqual([1021.140984, 1426.790164]);

    // ercspn lumped не разложен на iliocostalis_lumborum / longissimus_thoracis.
    for (const id of ['iliocostalis_lumborum', 'longissimus_thoracis']) {
      const entry = entryOrThrow(id);
      expect(entry.status).toBe('NOT_FOUND');
      expect(entry.values).toEqual([]);
      expect(entry.notes).toMatch(/ercspn/);
      expect(entry.notes).toMatch(/lumped/);
    }

    // DSEM lumped rhomboid (4.34) не присвоен rhomboid_major/minor.
    for (const id of ['rhomboid_major', 'rhomboid_minor']) {
      const entry = entryOrThrow(id);
      expect(entry.status).toBe('SOURCED');
      expect(entry.values.some((v) => v.sourceId === 'dsem')).toBe(false);
      expect(entry.notes).toMatch(/4\.34/);
      expect(entry.notes).toMatch(/НЕ присвоено/);
    }

    // Ruggiero 2016 — n=1 (кадавр 104 лет), отмечено в каждом значении.
    const ruggieroValues = allValues().filter(({ value }) => value.sourceId === 'ruggiero2016');
    expect(ruggieroValues.length).toBeGreaterThan(0);
    for (const { bundleId, value } of ruggieroValues) {
      expect(value.note, bundleId).toMatch(/n=1/);
    }

    // Synek 2019 PCSA — per finger; Lee 2015 — index finger only.
    const synekPcsa = allValues().filter(({ value }) => value.sourceId === 'synek2019' && value.metric === 'PCSA_CM2');
    expect(synekPcsa).toHaveLength(6);
    for (const { bundleId, value } of synekPcsa) {
      expect(value.note, bundleId).toMatch(/per finger|per-finger/);
    }
    const leeValues = allValues().filter(({ value }) => value.sourceId === 'lee2015');
    expect(leeValues.length).toBeGreaterThan(0);
    for (const { bundleId, value } of leeValues) {
      expect(value.note, bundleId).toMatch(/index finger|index-finger/);
      expect(value.value, bundleId).toBeGreaterThan(0);
    }

    // De La Paz 2023 — только SCM / splenius capitis / subclavius (остальные не proposed).
    const delapazBundles = new Set(
      allValues()
        .filter(({ value }) => value.sourceId === 'delapaz2023')
        .map(({ bundleId }) => bundleId),
    );
    expect([...delapazBundles].sort()).toEqual(['splenius_capitis_cervicis', 'sternocleidomastoid', 'subclavius']);
  });
});
