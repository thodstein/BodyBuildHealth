/**
 * biomechanics-muscle-source.test.ts — чистый UI-хелпер справочного блока реестра
 * `muscle-source-registry.ts` (Motion Studio, карточка выбранного пучка).
 *
 * Проверяем: SOURCED (PCSA/Fmax/Lopt + sd + DOI/PMID), NOT_FOUND (честный текст),
 * NOT_IN_REGISTRY (existing-пучки вне 73 proposed, без «нет данных»), покрытие/дисклеймер,
 * EN без кириллицы, детерминизм и отсутствие мутаций реестра.
 */
import { describe, expect, it } from 'vitest';
import {
  MUSCLE_SOURCE_BUNDLES,
  MUSCLE_SOURCE_COVERAGE,
  MUSCLE_SOURCE_SOURCES,
} from '../../../../engines/biomechanics/muscle-source-registry';
import { formatMuscleSourceBlock } from '../biomechanics-muscle-source';

describe('formatMuscleSourceBlock — справочный блок реестра для карточки пучка', () => {
  it('SOURCED piriformis: PCSA/Fmax/Lopt с точными значениями, sd и DOI/PMID в sourceText', () => {
    const ru = formatMuscleSourceBlock('piriformis', 'ru');
    expect(ru.kind).toBe('SOURCED');
    expect(ru.title).toBe('Источник: PCSA / Fmax / Lopt (справочно)');
    expect(ru.notFoundText).toBeUndefined();
    expect(ru.rows.map((r) => r.metric)).toEqual([
      'PCSA_CM2',
      'FMAX_N',
      'OPTIMAL_FIBER_LENGTH_M',
      'OPTIMAL_FIBER_LENGTH_M',
      'PENNATION_RAD',
    ]);

    const pcsa = ru.rows[0];
    expect(pcsa.metricLabel).toBe('PCSA');
    expect(pcsa.valueText).toBe('2.5 cm²');
    expect(pcsa.sourceText).toBe(
      'Ruggiero, Cless & Infantolino (2016) PLoS ONE · DOI 10.1371/journal.pone.0162963 · PMID 28033339 · n=1 (single 104-year-old cadaver) · Piriformis',
    );
    // Оговорка выборки n=1/кадавер не теряется после « — » в label (иначе значение выглядело бы как норма).
    expect(pcsa.sourceText).toContain('n=1 (single 104-year-old cadaver)');
    expect(ru.rows[3].sourceText).toContain('n=1 (single 104-year-old cadaver)');

    const fmax = ru.rows[1];
    expect(fmax.metricLabel).toBe('Fmax');
    expect(fmax.valueText).toBe('1029.786885 N');
    expect(fmax.sourceText).toContain('OpenSim RajagopalLaiUhlrich2023');

    // Lopt: модель Rajagopal2023 (0.026 м) и кадавр Ruggiero 2016 (0.063 ± 0.007 м) — оба сохранены.
    expect(ru.rows[2].metricLabel).toBe('Lopt');
    expect(ru.rows[2].valueText).toBe('0.026 m');
    expect(ru.rows[2].valueText).not.toContain('±');
    expect(ru.rows[3].valueText).toBe('0.063 ± 0.007 m');
    expect(ru.rows[3].sourceText).toContain('DOI 10.1371/journal.pone.0162963');

    expect(ru.rows[4].metricLabel).toBe('Угол перистости');
    expect(ru.rows[4].valueText).toBe('0.174533 rad');
  });

  it('SOURCED supraspinatus: моментное плечо с joint, объём cm³, длина фасцикулы, ± sd', () => {
    const ru = formatMuscleSourceBlock('supraspinatus', 'ru');
    expect(ru.kind).toBe('SOURCED');
    expect(ru.rows.length).toBe(9);
    expect(ru.rows.map((r) => r.metric)).toEqual([
      'PCSA_CM2',
      'PCSA_CM2',
      'FMAX_N',
      'OPTIMAL_FIBER_LENGTH_M',
      'MOMENT_ARM_MM',
      'VOLUME_CM3',
      'FASCICLE_LENGTH_M',
      'PENNATION_RAD',
      'PENNATION_RAD',
    ]);
    const pcsa = ru.rows.filter((r) => r.metric === 'PCSA_CM2');
    expect(pcsa.map((r) => r.valueText)).toEqual(['8 ± 2 cm²', '6.21 cm²']);
    expect(pcsa[0].sourceText).toContain('DOI 10.1111/joa.14050');
    expect(pcsa[0].sourceText).toContain('PMID 38690607');
    expect(pcsa[1].sourceText).toContain('DSEM');

    const momentArm = ru.rows.find((r) => r.metric === 'MOMENT_ARM_MM');
    expect(momentArm?.metricLabel).toBe('Моментное плечо · SHOULDER');
    expect(momentArm?.valueText).toBe('24.2 ± 1.6 mm');

    const volume = ru.rows.find((r) => r.metric === 'VOLUME_CM3');
    expect(volume?.valueText).toBe('47 ± 12 cm³');

    const fascicle = ru.rows.find((r) => r.metric === 'FASCICLE_LENGTH_M');
    expect(fascicle?.metricLabel).toBe('Длина фасцикулы');
    expect(fascicle?.valueText).toBe('0.0598 ± 0.0072 m');

    const en = formatMuscleSourceBlock('supraspinatus', 'en');
    const enMomentArm = en.rows.find((r) => r.metric === 'MOMENT_ARM_MM');
    expect(enMomentArm?.metricLabel).toBe('Moment arm · SHOULDER');
    expect(en.rows.find((r) => r.metric === 'VOLUME_CM3')?.metricLabel).toBe('Volume');
    expect(en.rows.find((r) => r.metric === 'FASCICLE_LENGTH_M')?.metricLabel).toBe('Fascicle length');
    expect(en.rows.find((r) => r.metric === 'PENNATION_RAD')?.metricLabel).toBe('Pennation');
  });

  it('SOURCED sartorius: PCSA 3.49 ± 0.85 cm² и Lopt Charles 2019 с DOI/PMID', () => {
    const en = formatMuscleSourceBlock('sartorius', 'en');
    expect(en.kind).toBe('SOURCED');
    expect(en.title).toBe('Source: PCSA / Fmax / Lopt (reference only)');
    const rows = en.rows;
    expect(rows.map((r) => r.metric)).toEqual([
      'PCSA_CM2',
      'FMAX_N',
      'OPTIMAL_FIBER_LENGTH_M',
      'OPTIMAL_FIBER_LENGTH_M',
      'PENNATION_RAD',
    ]);
    expect(rows[0].valueText).toBe('3.49 ± 0.85 cm²');
    expect(rows[0].sourceText).toContain('DOI 10.1371/journal.pone.0223531');
    expect(rows[0].sourceText).toContain('PMID 31613899');
    expect(rows[3].valueText).toBe('0.408 ± 0.03 m');
    expect(rows[1].valueText).toBe('249.413115 N');
    expect(JSON.stringify(en)).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('NOT_FOUND masseter: честный текст без строк значений, RU и EN', () => {
    const ru = formatMuscleSourceBlock('masseter', 'ru');
    expect(ru.kind).toBe('NOT_FOUND');
    expect(ru.rows).toEqual([]);
    expect(ru.notFoundText).toBe('Нет данных: пучок не найден в проверенных источниках реестра (OpenSim/DSEM/статьи)');

    const en = formatMuscleSourceBlock('masseter', 'en');
    expect(en.kind).toBe('NOT_FOUND');
    expect(en.rows).toEqual([]);
    expect(en.notFoundText).toBe('No data: bundle not found in the reviewed registry sources (OpenSim/DSEM/articles)');
    expect(JSON.stringify(en)).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('NOT_IN_REGISTRY: existing-пучки и неизвестные ID вне 73 proposed — без «нет данных»', () => {
    for (const bundleId of ['gluteus_maximus_superior', 'rectus_femoris', 'quadriceps', 'unknown_bundle', '']) {
      const ru = formatMuscleSourceBlock(bundleId, 'ru');
      expect(ru.kind, bundleId).toBe('NOT_IN_REGISTRY');
      expect(ru.rows).toEqual([]);
      expect(ru.notFoundText).toContain('proposed-пучки (73)');
      expect(ru.notFoundText).toContain('existing-пучков');
      expect(ru.notFoundText).not.toContain('Нет данных');

      const en = formatMuscleSourceBlock(bundleId, 'en');
      expect(en.kind, bundleId).toBe('NOT_IN_REGISTRY');
      expect(en.notFoundText).toContain('proposed bundles only (73)');
      expect(en.notFoundText).toContain('existing bundles');
      expect(en.notFoundText).not.toContain('No data');
      expect(JSON.stringify(en)).not.toMatch(/[А-Яа-яЁё]/);
    }
  });

  it('покрытие и дисклеймер: 58/73, 289 значений, 14 источников; справочно, не диагноз', () => {
    const ru = formatMuscleSourceBlock('piriformis', 'ru');
    const sources = Object.keys(MUSCLE_SOURCE_SOURCES).length;
    expect(MUSCLE_SOURCE_COVERAGE.proposedTotal).toBe(73);
    expect(MUSCLE_SOURCE_COVERAGE.sourcedBundles).toBe(58);
    expect(MUSCLE_SOURCE_COVERAGE.valuesTotal).toBe(289);
    expect(sources).toBe(14);
    expect(ru.coverageLine).toBe(
      `Реестр: ${MUSCLE_SOURCE_COVERAGE.sourcedBundles} из ${MUSCLE_SOURCE_COVERAGE.proposedTotal} proposed-пучков, ${MUSCLE_SOURCE_COVERAGE.valuesTotal} значений, ${sources} источников; справочно — не используется в активации и скоринге`,
    );
    expect(ru.disclaimer).toContain('не диагноз');

    const en = formatMuscleSourceBlock('masseter', 'en');
    expect(en.coverageLine).toBe(
      `Registry: ${MUSCLE_SOURCE_COVERAGE.sourcedBundles} of ${MUSCLE_SOURCE_COVERAGE.proposedTotal} proposed bundles, ${MUSCLE_SOURCE_COVERAGE.valuesTotal} values, ${sources} sources; reference only — not used in activation or scoring`,
    );
    expect(en.disclaimer).toContain('not a diagnosis');
    expect(JSON.stringify(en)).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN без кириллицы и без URL для всех 73 записей реестра; RU-заголовок/дисклеймер на месте', () => {
    for (const entry of MUSCLE_SOURCE_BUNDLES) {
      const en = formatMuscleSourceBlock(entry.bundleId, 'en');
      const text = JSON.stringify(en);
      expect(text, entry.bundleId).not.toMatch(/[А-Яа-яЁё]/);
      expect(text, entry.bundleId).not.toMatch(/https?:\/\//i);
      expect(en.coverageLine).toContain('not used in activation or scoring');
      if (entry.status === 'SOURCED') {
        expect(en.kind, entry.bundleId).toBe('SOURCED');
        expect(en.rows.length, entry.bundleId).toBeGreaterThan(0);
      } else {
        expect(en.kind, entry.bundleId).toBe('NOT_FOUND');
        expect(en.rows, entry.bundleId).toEqual([]);
      }
    }
    const ru = formatMuscleSourceBlock('sartorius', 'ru');
    expect(ru.title).toMatch(/^Источник:/);
    expect(ru.disclaimer).toMatch(/не диагноз/);
    expect(ru.coverageLine).toMatch(/не используется в активации и скоринге/);
  });

  it('детерминизм и отсутствие мутаций реестра: повторный вызов deep-equal, копии независимы', () => {
    const bundlesBefore = JSON.stringify(MUSCLE_SOURCE_BUNDLES);
    const coverageBefore = JSON.stringify(MUSCLE_SOURCE_COVERAGE);
    const sourcesBefore = JSON.stringify(MUSCLE_SOURCE_SOURCES);

    const first = formatMuscleSourceBlock('supraspinatus', 'ru');
    const second = formatMuscleSourceBlock('supraspinatus', 'ru');
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second.rows).not.toBe(first.rows);
    expect(second.rows[0]).not.toBe(first.rows[0]);

    // Мутация возвращённой структуры не меняет ни реестр, ни следующий вызов.
    first.rows[0].valueText = 'mutated';
    first.rows.push({
      metric: 'PCSA_CM2',
      metricLabel: 'x',
      valueText: 'x',
      sourceText: 'x',
    });
    const third = formatMuscleSourceBlock('supraspinatus', 'ru');
    expect(third.rows[0].valueText).toBe('8 ± 2 cm²');
    expect(third.rows.length).toBe(9);

    expect(JSON.stringify(MUSCLE_SOURCE_BUNDLES)).toBe(bundlesBefore);
    expect(JSON.stringify(MUSCLE_SOURCE_COVERAGE)).toBe(coverageBefore);
    expect(JSON.stringify(MUSCLE_SOURCE_SOURCES)).toBe(sourcesBefore);

    // Стабильность при разных локалях на одном ID.
    expect(formatMuscleSourceBlock('masseter', 'en')).toEqual(formatMuscleSourceBlock('masseter', 'en'));
    expect(formatMuscleSourceBlock('gluteus_maximus_superior', 'ru')).toEqual(
      formatMuscleSourceBlock('gluteus_maximus_superior', 'ru'),
    );
  });
});
