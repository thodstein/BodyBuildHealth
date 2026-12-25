/**
 * arm-ped-context.test.ts — ARM-R06: безопасный ПЭД/фарма-контекст.
 * Проверяет read-only мост к PHARMA_DB/поддержке, сборку ArmPedContext,
 * возрастной гейт <18, женскую безопасность через существующий модуль,
 * фазы/источники (WAF/WADA + PMID 42881983/42823728), детерминизм и отказ
 * от угадывания класса для неизвестного вещества.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PHARMA_DB } from '../../../core/pharma-database';
import {
  ARM_PED_CHECKED_AT,
  ARM_PED_SOURCES,
  armPedHonestyLine,
  armPedSafetyFlags,
  armPedSummaryRu,
  buildArmPedContext,
  type ArmPharmaPhase,
  type ArmPedContext,
} from '../arm-ped-context.engine';
import { linkPharmaCourseSnapshot, matchPharmaSubstance, normalizePedSubstanceName } from '../arm-pharma-bridge';

const FIXED = '2026-12-20T12:00:00Z';

describe('arm-pharma-bridge: PHARMA_DB/поддержка (read-only)', () => {
  it('normalizePedSubstanceName: регистр, пробелы, дефисы, ё→е', () => {
    expect(normalizePedSubstanceName('  Testosterone-Enanthate  ')).toBe('testosterone_enanthate');
    expect(normalizePedSubstanceName('Тренболон   ацетат')).toBe('тренболон_ацетат');
    expect(normalizePedSubstanceName('')).toBe('');
  });

  it('matchPharmaSubstance: реальные записи PHARMA_DB/поддержки и алиасы', () => {
    const test = matchPharmaSubstance('testosterone');
    expect(test.matched).toBe(true);
    expect(test.class).toBe('AAS');
    expect(test.id).toBeTruthy();

    const testEnan = matchPharmaSubstance('Testosterone Enanthate');
    expect(testEnan).toMatchObject({ id: 'test_enan', class: 'AAS', matched: true });

    const testE = matchPharmaSubstance('test_e');
    expect(testE).toMatchObject({ id: 'test_enan', class: 'AAS', matched: true });

    const tren = matchPharmaSubstance('trenbolone');
    expect(tren).toMatchObject({ id: 'tren_enan', class: 'AAS', matched: true });

    const trenA = matchPharmaSubstance('tren_a');
    expect(trenA).toMatchObject({ id: 'tren_acet', class: 'AAS', matched: true });

    const bold = matchPharmaSubstance('boldenone');
    expect(bold).toMatchObject({ id: 'bold_undec', class: 'AAS', matched: true });

    const boldU = matchPharmaSubstance('bold_u');
    expect(boldU).toMatchObject({ id: 'bold_undec', class: 'AAS', matched: true });

    const winstrol = matchPharmaSubstance('winstrol');
    expect(winstrol).toMatchObject({ id: 'stan', class: 'AAS', matched: true });

    const gh = matchPharmaSubstance('hgh');
    expect(gh).toMatchObject({ id: 'hgh', class: 'GH', matched: true });

    const igf = matchPharmaSubstance('igf1_lr3');
    expect(igf).toMatchObject({ id: 'igf1_lr3', class: 'IGF1', matched: true });

    const insulin = matchPharmaSubstance('insulin');
    expect(insulin).toMatchObject({ id: 'ins_short', class: 'insulin', matched: true });
  });

  it('matchPharmaSubstance: ПКТ/поддержка из базы поддержки', () => {
    const tam = matchPharmaSubstance('tamoxifen');
    expect(tam.matched).toBe(true);
    expect(tam.class).toBe('PCT');
    expect(tam.id).toBe('tamoxifen');

    const clomid = matchPharmaSubstance('clomid');
    expect(clomid).toMatchObject({ id: 'clomiphene', class: 'PCT', matched: true });

    const mag = matchPharmaSubstance('magnesium');
    expect(mag.matched).toBe(true);
    expect(mag.class).toBe('support');
  });

  it('matchPharmaSubstance: неизвестное → matched:false, class:unknown, без угадывания класса', () => {
    for (const name of ['совершенно неизвестное вещество xyz', 'mystery_compound_123', '']) {
      const m = matchPharmaSubstance(name);
      expect(m.matched).toBe(false);
      expect(m.class).toBe('unknown');
      expect(m.id).toBeUndefined();
    }
  });

  it('linkPharmaCourseSnapshot: гибкие поля, read-only, реальные PHARMA_DB имена', () => {
    const before = JSON.stringify(PHARMA_DB.test_enan);
    const linked = linkPharmaCourseSnapshot({
      phase: 'course',
      substances: [
        { substance: 'test_e', dose: 500, unit: 'мг/нед' },
        { name: 'trenbolone acetate', dose: 200, unit: 'mg', frequency: '2x/wk' },
        { rawName: 'something_unknown_xyz', dose: 10 } as unknown,
      ],
    });
    expect(linked.phase).toBe('on_course');
    expect(linked.phaseSource).toBe('course_sync');
    expect(linked.substances).toHaveLength(3);
    expect(linked.substances[0]).toMatchObject({
      id: 'test_enan',
      class: 'AAS',
      matched: true,
      source: 'course_sync',
      dose: 500,
      unit: 'мг/нед',
    });
    expect(linked.substances[1]).toMatchObject({
      id: 'tren_acet',
      class: 'AAS',
      matched: true,
      frequency: '2x/wk',
    });
    expect(linked.substances[2].matched).toBe(false);
    expect(linked.substances[2].class).toBe('unknown');
    expect(JSON.stringify(PHARMA_DB.test_enan)).toBe(before);

    expect(() => linkPharmaCourseSnapshot(null)).not.toThrow();
    expect(linkPharmaCourseSnapshot(undefined).substances).toEqual([]);
    expect(linkPharmaCourseSnapshot('oops').substances).toEqual([]);
  });

  it('read-only: мост не пишет в storage/файлы и не меняет PHARMA_DB', () => {
    const bridgeSrc = fs.readFileSync(path.resolve(__dirname, '..', 'arm-pharma-bridge.ts'), 'utf8');
    const engineSrc = fs.readFileSync(path.resolve(__dirname, '..', 'arm-ped-context.engine.ts'), 'utf8');
    for (const src of [bridgeSrc, engineSrc]) {
      expect(src).not.toMatch(/localStorage|sessionStorage|writeFile|appendFile/);
      expect(src).not.toMatch(/\bDate\.now\b|Math\.random/);
    }
    const snapshotBefore = JSON.stringify(PHARMA_DB.tren_acet);
    buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'tren_a', dose: 200 }],
      updatedAt: FIXED,
    });
    expect(JSON.stringify(PHARMA_DB.tren_acet)).toBe(snapshotBefore);
  });
});

describe('buildArmPedContext: возрастной гейт, фазы, женская безопасность', () => {
  it('возраст <18: гейт, вещества пусты, медицинский флаг age_gate, без исключений', () => {
    for (const ageYears of [17, 16.5, '16']) {
      const ctx = buildArmPedContext({
        status: 'declared',
        phase: 'on_course',
        ageYears,
        female: true,
        substances: [{ name: 'test_enan', dose: 500 }],
        updatedAt: FIXED,
      });
      expect(ctx.ageGatePassed).toBe(false);
      expect(ctx.status === 'none' || ctx.status === 'declined').toBe(true);
      expect(ctx.phase).toBe('off');
      expect(ctx.substances).toEqual([]);
      expect(ctx.medicalFlags).toEqual(['age_gate']);
      expect(ctx.femaleSafety).toBeUndefined();
      expect(ctx.updatedAt).toBe(FIXED);
    }
    expect(buildArmPedContext({ status: 'declined', ageYears: 16, updatedAt: FIXED }).status).toBe('declined');
  });

  it('возраст 18+ (и отсутствие возраста) проходит гейт', () => {
    const adult = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      ageYears: 18,
      substances: [{ name: 'test_enan', dose: 500 }],
      updatedAt: FIXED,
    });
    expect(adult.ageGatePassed).toBe(true);
    expect(adult.medicalFlags).not.toContain('age_gate');

    const noAge = buildArmPedContext({ status: 'declared', phase: 'on_course', updatedAt: FIXED });
    expect(noAge.ageGatePassed).toBe(true);
  });

  it('фазы нормализуются, phaseSource user/course_sync/default корректен', () => {
    const map: Array<[string, ArmPharmaPhase]> = [
      ['off', 'off'],
      ['natural', 'off'],
      ['on_course', 'on_course'],
      ['course', 'on_course'],
      ['blast', 'on_course'],
      ['cruise', 'cruise'],
      ['bridge', 'cruise'],
      ['trt', 'trt'],
      ['pct', 'pct'],
      ['пкт', 'pct'],
      ['что-то-непонятное', 'unknown'],
    ];
    for (const [rawPhase, expected] of map) {
      const ctx = buildArmPedContext({
        status: 'declared',
        phase: rawPhase,
        substances: [{ name: 'test_enan', dose: 500 }],
        updatedAt: FIXED,
      });
      expect(ctx.phase).toBe(expected);
      expect(ctx.phaseSource).toBe('user');
    }

    const defaultNone = buildArmPedContext({ updatedAt: FIXED });
    expect(defaultNone.status).toBe('none');
    expect(defaultNone.phase).toBe('off');
    expect(defaultNone.phaseSource).toBe('default');

    const declaredNoPhase = buildArmPedContext({
      status: 'declared',
      substances: [{ name: 'test_enan', dose: 500 }],
      updatedAt: FIXED,
    });
    expect(declaredNoPhase.phase).toBe('unknown');
    expect(declaredNoPhase.phaseSource).toBe('default');

    const declined = buildArmPedContext({ status: 'declined', updatedAt: FIXED });
    expect(declined.status).toBe('declined');
    expect(declined.substances).toEqual([]);
    expect(declined.medicalFlags).toEqual([]);
  });

  it('женская безопасность: sex female + ААС → существующий assessFemalePedSafety, флаг female_risk, без исключений', () => {
    const ctx = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      ageYears: 26,
      female: true,
      substances: [{ name: 'test_enan', dose: 250, unit: 'мг/нед' }],
      updatedAt: FIXED,
    });
    expect(ctx.ageGatePassed).toBe(true);
    expect(ctx.femaleSafety?.applicable).toBe(true);
    expect(ctx.femaleSafety?.flags.length).toBeGreaterThan(0);
    expect(['moderate', 'high']).toContain(ctx.femaleSafety?.virilizationRisk);
    expect(ctx.medicalFlags).toContain('female_risk');
    expect(ctx.medicalFlags).toContain('cardio_warning');
    expect(armPedSafetyFlags(ctx).some((f) => f.id === 'female_risk')).toBe(true);

    // Битый вход female/sex не должен бросать и не должен давать женский флаг мужчине.
    for (const female of [undefined, null, false, 'maybe', 42]) {
      expect(() =>
        buildArmPedContext({
          status: 'declared',
          phase: 'on_course',
          female: female as never,
          substances: [{ name: 'test_enan', dose: 250 }],
          updatedAt: FIXED,
        }),
      ).not.toThrow();
    }
    const male = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      sex: 'male',
      substances: [{ name: 'test_enan', dose: 250 }],
      updatedAt: FIXED,
    });
    expect(male.femaleSafety).toBeUndefined();
    expect(male.medicalFlags).not.toContain('female_risk');
  });

  it('неизвестное вещество: matched:false, class:unknown, медицинский флаг unknown_substance', () => {
    const ctx = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'mystery_peptide_xyz', dose: 10 }],
      updatedAt: FIXED,
    });
    expect(ctx.substances).toHaveLength(1);
    expect(ctx.substances[0]).toMatchObject({
      matched: false,
      class: 'unknown',
      source: 'unknown',
      displayName: 'mystery_peptide_xyz',
      dose: 10,
    });
    expect(ctx.medicalFlags).toContain('unknown_substance');
  });

  it('снимок фарма-курса: фаза/вещества из snapshot, phaseSource course_sync, read-only', () => {
    const ctx = buildArmPedContext(
      { ageYears: 30, updatedAt: FIXED },
      {
        courseSnapshot: {
          phase: 'course',
          substances: [
            { substance: 'test_e', dose: 500, unit: 'мг/нед' },
            { name: 'trenbolone acetate', dose: 200, unit: 'mg', frequency: '2x/wk' },
          ],
        },
      },
    );
    expect(ctx.status).toBe('declared');
    expect(ctx.phase).toBe('on_course');
    expect(ctx.phaseSource).toBe('course_sync');
    expect(ctx.substances.map((s) => s.id)).toEqual(['test_enan', 'tren_acet']);
    expect(ctx.substances.every((s) => s.source === 'course_sync' && s.matched)).toBe(true);
    expect(ctx.substances[0].dose).toBe(500);
    expect(ctx.substances[1].frequency).toBe('2x/wk');
    expect(ctx.updatedAt).toBe(FIXED);
    expect(ctx.medicalFlags).toContain('cardio_warning');

    // Снимок можно передать и через raw.courseSnapshot; ручные вещества имеют приоритет.
    const ctx2 = buildArmPedContext({
      status: 'declared',
      substances: [{ name: 'bold_u', dose: 300 }],
      courseSnapshot: { phase: 'pct', substances: [{ name: 'test_e', dose: 500 }] },
      updatedAt: FIXED,
    });
    expect(ctx2.phase).toBe('pct');
    expect(ctx2.phaseSource).toBe('course_sync');
    expect(ctx2.substances.map((s) => s.id)).toEqual(['bold_undec', 'test_enan']);
  });

  it('источники: WAF/WADA URL, PMID 42881983/42823728, checkedAt 2026-12-21', () => {
    const ctx = buildArmPedContext({ updatedAt: FIXED });
    expect(ctx.sources.length).toBeGreaterThanOrEqual(4);
    const urls = ctx.sources.map((s) => s.url).filter(Boolean);
    expect(urls).toContain('https://www.waf-armwrestling.com/anti-doping/forbiden-substances/');
    expect(urls).toContain('https://www.wada-ama.org/en/content/what-is-prohibited');
    const pmids = ctx.sources.map((s) => s.pmid).filter(Boolean);
    expect(pmids).toEqual(expect.arrayContaining(['42881983', '42823728']));
    for (const s of ctx.sources) {
      expect(s.checkedAt).toBe('2026-12-21');
    }
    expect(ARM_PED_CHECKED_AT).toBe('2026-12-21');
    expect(ARM_PED_SOURCES).toHaveLength(4);
    // Копия в контексте, а не общая мутируемая ссылка.
    ctx.sources.push({ id: 'extra', title: 'x' });
    expect(ARM_PED_SOURCES).toHaveLength(4);
  });

  it('детерминизм и устойчивость к битому входу', () => {
    const raw = {
      status: 'declared',
      phase: 'on_course',
      ageYears: 24,
      female: true,
      substances: [{ name: 'test_enan', dose: 500, unit: 'мг/нед' }],
      courseIntensity: 'moderate',
      updatedAt: FIXED,
    };
    expect(buildArmPedContext(raw)).toEqual(buildArmPedContext(raw));

    for (const bad of [
      null,
      undefined,
      {},
      { substances: 'oops' },
      { substances: [null, 42, ''] },
      { ageYears: 'abc' },
      { female: { nested: true } },
      { pedDoses: [] },
      { labContext: 'bad' },
    ]) {
      expect(() => buildArmPedContext(bad as never)).not.toThrow();
      const ctx = buildArmPedContext(bad as never);
      expect(Array.isArray(ctx.substances)).toBe(true);
      expect(Array.isArray(ctx.medicalFlags)).toBe(true);
      expect(ctx.updatedAt).toBe(ARM_PED_CHECKED_AT);
    }
  });

  it('labContext/courseIntensity проходят через контекст как есть', () => {
    const ctx = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      substances: [{ name: 'test_enan', dose: 500 }],
      courseIntensity: 'heavy',
      labContext: { labMrvMultiplier: 0.9, warnings: ['гематокрит выше цели'], redFlags: ['HCT критич.'] },
      updatedAt: FIXED,
    } as never);
    expect(ctx.courseIntensity).toBe('heavy');
    expect(ctx.labContext).toEqual({
      labMrvMultiplier: 0.9,
      warnings: ['гематокрит выше цели'],
      redFlags: ['HCT критич.'],
    });
  });
});

describe('armPedHonestyLine / armPedSummaryRu', () => {
  it('строка честности содержит дисклеймер, off-label, врача, WAF/WADA, PMID', () => {
    const line = armPedHonestyLine();
    for (const phrase of [
      'не медицинская рекомендация',
      'врача',
      'off-label',
      'WADA',
      'WAF',
      'эвристика',
      '42881983',
    ]) {
      expect(line).toContain(phrase);
    }
    const ageLine = armPedHonestyLine({
      status: 'none',
      ageGatePassed: false,
      phase: 'off',
      phaseSource: 'default',
      substances: [],
      medicalFlags: ['age_gate'],
      sources: [],
      updatedAt: FIXED,
    });
    expect(ageLine).toContain('18');
    expect(ageLine).toContain('не медицинская рекомендация');
  });

  it('сводка без доз; none/declined/age-gate формулируются нейтрально', () => {
    const none = buildArmPedContext({ updatedAt: FIXED });
    expect(armPedSummaryRu(none)).toContain('без ПЭД-допущений');

    const declined = buildArmPedContext({ status: 'declined', updatedAt: FIXED });
    expect(armPedSummaryRu(declined)).toContain('отказ');

    const minor = buildArmPedContext({ status: 'declared', phase: 'on_course', ageYears: 16, updatedAt: FIXED });
    expect(armPedSummaryRu(minor)).toContain('18');

    const active: ArmPedContext = buildArmPedContext({
      status: 'declared',
      phase: 'on_course',
      ageYears: 25,
      substances: [{ name: 'test_enan', dose: 500 }],
      updatedAt: FIXED,
    });
    const summary = armPedSummaryRu(active);
    expect(summary).toContain('курс');
    expect(summary).not.toContain('on_course');
    expect(summary).not.toMatch(/мг\/нед|мг\b/);
    expect(armPedSummaryRu(null)).toContain('без ПЭД-допущений');
  });
});
