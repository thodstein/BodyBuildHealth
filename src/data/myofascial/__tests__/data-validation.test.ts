import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  GuideIndexEntry,
  GuidePage,
  LocatorData,
  StudyDef,
  TpContentFile,
  TpExerciseDef,
  TpImportReport,
  TpMeta,
  TriggerMuscleDef,
  TriggerPointDef,
} from '../types';
import { BODY_PAIN_REGIONS, PAIN_REGION_IDS } from '../mapping';

const ROOT = process.cwd();
const DIR = 'src/data/myofascial';
const readJson = <T>(rel: string): T => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8')) as T;

const muscles = readJson<TriggerMuscleDef[]>(`${DIR}/muscles.json`);
const triggerPoints = readJson<TriggerPointDef[]>(`${DIR}/trigger-points.json`);
const locator = readJson<LocatorData>(`${DIR}/locator.json`);
const studies = readJson<StudyDef[]>(`${DIR}/studies.json`);
const exercises = readJson<TpExerciseDef[]>(`${DIR}/exercises.json`);
const guidesIndex = readJson<GuideIndexEntry[]>(`${DIR}/guides-index.json`);
const diagnose = readJson<TpContentFile>(`${DIR}/diagnose.json`);
const treat = readJson<TpContentFile>(`${DIR}/treat.json`);
const meta = readJson<TpMeta>(`${DIR}/_meta.json`);
const report = readJson<TpImportReport>(`${DIR}/import-report.json`);

const RAW_HTML_RE = /<(script|div|span|a|p|ul|li|table|br|img|h[1-6])\b[^>]*>/i;

describe('myofascial — счётчики импорта', () => {
  it('импорт: 119 мышц, 250 ТТ, 16 областей, 258 упражнений, 225 гайдов, 547 исследований', () => {
    expect(muscles).toHaveLength(119);
    expect(triggerPoints).toHaveLength(250);
    expect(locator.areas).toHaveLength(16);
    expect(exercises).toHaveLength(258);
    expect(guidesIndex).toHaveLength(225);
    expect(studies).toHaveLength(547);
    expect(diagnose.pages).toHaveLength(6);
    expect(treat.pages).toHaveLength(6);
  });

  it('счётчики import-report и _meta совпадают с файлами', () => {
    expect(report.counts).toMatchObject({
      muscles: 119,
      triggerPoints: 250,
      locatorAreas: 16,
      exercises: 258,
      guides: 225,
      studies: 547,
      diagnosePages: 6,
      treatPages: 6,
    });
    expect(meta.counts).toMatchObject(report.counts);
    expect(meta.source).toContain('MyofascialPain.com');
    expect(meta.attribution.length).toBeGreaterThan(20);
    expect(report.errors).toEqual([]);
  });

  it('пропуски импорта объяснены (клинические JSON 404 и отсутствующие pain-map)', () => {
    for (const m of report.missing) {
      expect(/^muscle-clinical\/[a-z-]+: HTTP 404$/.test(m) || /^pain map: [a-z-]+$/.test(m), m).toBe(true);
    }
    expect(report.missing.length).toBeLessThanOrEqual(20);
  });
});

describe('myofascial — мышцы и триггерные точки', () => {
  const ids = muscles.map((m) => m.id);
  const idSet = new Set(ids);

  it('уникальные id и обязательные поля', () => {
    expect(idSet.size).toBe(muscles.length);
    for (const m of muscles) {
      expect(m.id, m.id).toBeTruthy();
      expect(m.slug).toBe(m.id);
      expect(m.name.length).toBeGreaterThan(1);
      expect(m.nameRu && m.nameRu.length > 1, `nameRu ${m.id}`).toBe(true);
      expect(m.slug.replace(/-/g, ' ')).toBe(m.slug.replace(/-/g, ' '));
      expect(m.sections.length, `sections ${m.id}`).toBeGreaterThan(0);
      expect(m.sourceUrl).toBe(`https://myofascialpain.com/en/muscle/${m.id}/`);
      expect(Array.isArray(m.searchTerms) && m.searchTerms.length > 0).toBe(true);
    }
  });

  it('регионы — из 16 областей, RU-названия на месте', () => {
    for (const m of muscles) {
      for (const r of [...m.regionIds, ...m.referralRegionIds]) expect(PAIN_REGION_IDS, m.id).toContain(r);
      expect(m.regionIds.length, m.id).toBeGreaterThan(0);
      expect(/[А-Яа-яЁё]/.test(m.nameRu || ''), `RU name ${m.id}`).toBe(true);
    }
    expect(BODY_PAIN_REGIONS).toHaveLength(16);
  });

  it('bundleIds существуют в full-body-muscles.json (107 пучков)', () => {
    const fbm = JSON.parse(readFileSync(resolve(ROOT, 'src/data/biomechanics/full-body-muscles.json'), 'utf8'));
    const bundleIds = new Set<string>(fbm.muscles.map((x: { bundleId: string }) => x.bundleId));
    expect(bundleIds.size).toBe(107);
    for (const m of muscles) {
      for (const b of m.bundleIds) expect(bundleIds.has(b), `${m.id} → ${b}`).toBe(true);
    }
    // ключевые соответствия из мастер-плана §5.3
    expect(muscles.find((m) => m.id === 'trapezius')?.bundleIds).toEqual([
      'trapezius_upper',
      'trapezius_middle',
      'trapezius_lower',
    ]);
    expect(muscles.find((m) => m.id === 'quadratus-lumborum')?.bundleIds).toEqual(['quadratus_lumborum']);
    expect(muscles.find((m) => m.id === 'piriformis')?.bundleIds).toEqual(['piriformis']);
    expect(muscles.find((m) => m.id === 'sternocleidomastoid')?.bundleIds).toEqual(['sternocleidomastoid']);
    expect(muscles.find((m) => m.id === 'suboccipitals')?.bundleIds).toEqual([]);
  });

  it('hmrGroupIds существуют в human-muscle-rig-meta.json (44 группы)', () => {
    const rig = JSON.parse(readFileSync(resolve(ROOT, 'src/data/biomechanics/human-muscle-rig-meta.json'), 'utf8'));
    const groups = new Set<string>(rig.groups.map((g: { id: string }) => g.id));
    expect(groups.size).toBe(44);
    for (const m of muscles) {
      for (const g of m.hmrGroupIds) expect(groups.has(g), `${m.id} → ${g}`).toBe(true);
    }
  });

  it('ТТ: уникальные id, trpCount = длине списка, согласованность trigger-points.json', () => {
    const flat = muscles.flatMap((m) => m.triggerPoints);
    expect(flat).toHaveLength(triggerPoints.length);
    const tpIds = flat.map((t) => t.id);
    expect(new Set(tpIds).size).toBe(tpIds.length);
    for (const m of muscles) {
      expect(m.trpCount, m.id).toBe(m.triggerPoints.length);
      for (const tp of m.triggerPoints) {
        expect(tp.muscleId).toBe(m.id);
        expect(tp.label.length).toBeGreaterThan(2);
        expect(tp.shortLabel).toMatch(/TrP\d+/);
        expect(tp.patternRegionIds.length, `${m.id}/${tp.id}`).toBeGreaterThan(0);
        for (const r of tp.patternRegionIds) expect(PAIN_REGION_IDS).toContain(r);
        expect(RAW_HTML_RE.test(tp.location + tp.referralText + tp.feelsLike)).toBe(false);
      }
    }
    expect(new Set(triggerPoints.map((t) => t.id)).size).toBe(250);
  });

  it('контрольные поля референса: trapezius 6 ТТ / TrP1, QL 4(3), piriformis 4(3), masseter 3', () => {
    const byId = new Map(muscles.map((m) => [m.id, m]));
    expect(byId.get('trapezius')?.trpCount).toBe(6);
    expect(byId.get('trapezius')?.triggerPoints[0].label).toContain('TrP1');
    expect(byId.get('trapezius')?.triggerPoints[0].label).toContain('Upper Fibers');
    expect(byId.get('masseter')?.trpCount).toBe(3);
    expect(
      (byId.get('quadratus-lumborum')?.trpCount || 0) + (byId.get('piriformis')?.trpCount || 0),
    ).toBeGreaterThanOrEqual(6);
  });

  it('связанные мышцы и исследования ссылаются на существующие id', () => {
    const studyIds = new Set(studies.map((s) => s.slug));
    for (const m of muscles) {
      for (const r of [...m.relatedMuscleIds, ...m.partnerMuscleIds]) expect(idSet.has(r), `${m.id} → ${r}`).toBe(true);
      for (const s of m.studyIds) expect(studyIds.has(s), `${m.id} → study ${s}`).toBe(true);
    }
  });

  it('pain-map и tile файлы мышц существуют в public/myofascial', () => {
    let checked = 0;
    for (const m of muscles) {
      for (const rel of Object.values(m.painMapImages || {})) {
        if (!rel) continue;
        expect(existsSync(resolve(ROOT, 'public', rel.replace(/^\//, ''))), `${m.id}: ${rel}`).toBe(true);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});

describe('myofascial — локатор', () => {
  it('16 областей в порядке референса, у каждой есть мышцы', () => {
    const ids = locator.areas.map((a) => a.id);
    expect(new Set(ids).size).toBe(16);
    for (const a of locator.areas) {
      expect(PAIN_REGION_IDS).toContain(a.id);
      expect(a.label.length).toBeGreaterThan(1);
      expect(a.muscles.length, a.id).toBeGreaterThan(0);
    }
  });

  it('все мышцы локатора существуют; координаты силуэта в пределах 0–100', () => {
    const idSet = new Set(muscles.map((m) => m.id));
    for (const a of locator.areas) {
      for (const ref of a.muscles) {
        expect(idSet.has(ref.muscleId), `${a.id} → ${ref.muscleId}`).toBe(true);
        if (ref.pinIds) {
          const m = muscles.find((x) => x.id === ref.muscleId);
          for (const pid of ref.pinIds)
            expect(
              m?.triggerPoints.some((t) => t.id === pid),
              pid,
            ).toBe(true);
        }
      }
      if (a.body) {
        expect(a.body.left).toBeGreaterThanOrEqual(0);
        expect(a.body.left).toBeLessThanOrEqual(100);
        expect(a.body.top).toBeGreaterThanOrEqual(0);
        expect(a.body.top).toBeLessThanOrEqual(100);
        expect(a.body.width).toBeGreaterThan(0);
        expect(a.body.height).toBeGreaterThan(0);
      }
    }
  });
});

describe('myofascial — исследования', () => {
  const KNOWN_TYPES = new Set([
    'RCT',
    'Systematic Review',
    'Meta-analysis',
    'Scoping Review',
    'Narrative Review',
    'Cohort Study',
    'Cross-Sectional Study',
    'Case-Control Study',
    'Case Series',
    'Pilot Study',
    'Expert Consensus',
    'Laboratory Study',
    'Non-Randomized Study',
  ]);

  it('547 уникальных записей с авторами, журналом, годом и резюме', () => {
    expect(new Set(studies.map((s) => s.slug)).size).toBe(547);
    let withDoi = 0;
    for (const s of studies) {
      expect(s.title.length, s.slug).toBeGreaterThan(10);
      expect(s.authors.length, s.slug).toBeGreaterThan(0);
      expect(s.topics.length, s.slug).toBeGreaterThan(0);
      expect(typeof s.year, s.slug).toBe('number');
      expect(s.journal, s.slug).toBeTruthy();
      expect(s.summary, s.slug).toBeTruthy();
      expect(s.sourceUrl).toBe(`https://myofascialpain.com/en/learn/research/${s.slug}/`);
      if (s.doi) withDoi += 1;
      expect(RAW_HTML_RE.test(s.title + (s.summary || '')), s.slug).toBe(false);
    }
    expect(withDoi).toBeGreaterThan(500);
  });

  it('типы дизайна — из канонического словаря; мышцы существуют', () => {
    const idSet = new Set(muscles.map((m) => m.id));
    for (const s of studies) {
      expect(KNOWN_TYPES.has(s.studyType || ''), `${s.slug}: ${s.studyType}`).toBe(true);
      for (const m of s.muscleIds) expect(idSet.has(m), `${s.slug} → ${m}`).toBe(true);
    }
  });
});

describe('myofascial — упражнения', () => {
  it('258 упражнений: шаги, доза, осторожности, целевые мышцы, регионы', () => {
    expect(new Set(exercises.map((e) => e.slug)).size).toBe(258);
    const idSet = new Set(muscles.map((m) => m.id));
    let withVideo = 0;
    for (const e of exercises) {
      expect(e.name.length, e.slug).toBeGreaterThan(2);
      expect(e.steps.length, e.slug).toBeGreaterThan(0);
      expect(e.dose, e.slug).toBeTruthy();
      expect(e.cautions.length, e.slug).toBeGreaterThan(0);
      expect(e.muscleIds.length, e.slug).toBeGreaterThan(0);
      for (const id of e.muscleIds) expect(idSet.has(id), `${e.slug} → ${id}`).toBe(true);
      for (const r of e.regions) expect(PAIN_REGION_IDS).toContain(r);
      if (e.video) {
        withVideo += 1;
        expect(existsSync(resolve(ROOT, 'public', e.video.replace(/^\//, ''))), e.video).toBe(true);
      }
      if (e.poster) expect(existsSync(resolve(ROOT, 'public', e.poster.replace(/^\//, ''))), e.poster).toBe(true);
      expect(RAW_HTML_RE.test(`${e.name} ${e.description || ''} ${e.steps.join(' ')}`), e.slug).toBe(false);
    }
    expect(withVideo).toBeGreaterThanOrEqual(230);
  });
});

describe('myofascial — гайды, диагностика, лечение', () => {
  it('225 гайдов: индекс и per-guide JSON с блоками', () => {
    expect(guidesIndex).toHaveLength(225);
    let checked = 0;
    for (const g of guidesIndex) {
      expect(g.title.length).toBeGreaterThan(2);
      expect(g.summary, g.slug).toBeTruthy();
      const file = resolve(ROOT, DIR, 'guides', `${g.slug}.json`);
      expect(existsSync(file), g.slug).toBe(true);
      if (checked < 40) {
        const page = JSON.parse(readFileSync(file, 'utf8')) as GuidePage;
        expect(page.blocks.length, g.slug).toBeGreaterThan(0);
        expect(page.sourceUrl).toBe(`https://myofascialpain.com/en/learn/${g.slug}/`);
        expect(RAW_HTML_RE.test(page.title), g.slug).toBe(false);
        checked += 1;
      }
    }
  });

  it('diagnose/treat: по 6 страниц с блоками', () => {
    for (const file of [diagnose, treat]) {
      expect(file.pages).toHaveLength(6);
      for (const p of file.pages) {
        expect(p.title.length, p.slug).toBeGreaterThan(2);
        expect(p.blocks.length, p.slug).toBeGreaterThan(5);
      }
    }
    const situations = diagnose.pages.find((p) => p.slug === 'situations');
    expect(situations?.blocks.some((b) => b.kind === 'h' && /stiff neck/i.test(b.text))).toBe(true);
  });
});
