/**
 * ss-w23-ped-context.test.ts — W6 (PED-2/PED-5/PED-6/PED-10): ПЭД-контекст силового планировщика.
 *
 * Инварианты:
 *  - классификация веществ по названию/алиасам (регистр, рус/лат); неизвестное → unknown + «нет данных»;
 *  - пустой контекст → только PED-R1 + PED-R16, redFlagIds пуст;
 *  - AAS/SARM/пептид/инсулин/ПКТ/ТЗТ/contested → релевантные PED-R*; redFlags — все PED-RF1…RF10;
 *  - PED-R17 (внутренняя заметка) в notices результата не попадает;
 *  - loadPolicy всегда mrvMult=1 / label 'none'; БАДы — справочник с источниками и пометкой;
 *  - в notices/redflags/format/disclaimer нет доз ААС/ПКТ (регэксп мг/mg/мкг/mcg/МЕ/IU);
 *  - format без названий профильных веществ и без БАД-доз; дисклеймеры непустые;
 *  - детерминизм/immutability; движок без DOM/storage/Date/random.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  WADA_LIST_VERSION,
  WADA_CHECKED_AT,
  PED_NOTICES,
  PED_RED_FLAGS,
  PED_SUPPLEMENTS,
  PED_DISCLAIMER_SHORT,
  PED_DISCLAIMER_FULL,
  classifyPedSubstance,
  buildStrengthSportPedContext,
  formatPedContextText,
  type StrengthSportPedContextInput,
  type StrengthSportPedPhase,
  type StrengthSportPedSubstanceClass,
} from '../strength-sport-ped-context.engine';

const DOSE_UNIT_RE = /\d+\s*(мг|mg|мкг|mcg|МЕ|IU)\b/i;
const PCT_DOSE_PATTERN_RE = /(мг|мкг|mg|mcg)\s*\/\s*(нед|сут|день)|(МЕ|IU)\s*\/\s*(нед|сут)|раз\s+в\s+неделю/i;

function noticeIds(input?: StrengthSportPedContextInput | null): string[] {
  return buildStrengthSportPedContext(input).notices.map((n) => n.id);
}

describe('W6: classifyPedSubstance — названия/алиасы (рус/лат, регистр)', () => {
  const cases: Array<[string, StrengthSportPedSubstanceClass]> = [
    ['Тестостерон энантат', 'aas'],
    ['TESTOSTERONE', 'aas'],
    ['test_enan', 'aas'],
    ['test_cyp', 'aas'],
    ['cypionate', 'aas'],
    ['enanthate', 'aas'],
    ['Нандролон', 'aas'],
    ['nandrolone', 'aas'],
    ['deca', 'aas'],
    ['npp', 'aas'],
    ['  Тренболон  ', 'aas'],
    ['trenbolone', 'aas'],
    ['tren', 'aas'],
    ['Метандиенон', 'aas'],
    ['метандростенолон', 'aas'],
    ['dianabol', 'aas'],
    ['methand', 'aas'],
    ['Станозолол', 'aas'],
    ['winstrol', 'aas'],
    ['stan', 'aas'],
    ['Туринабол', 'aas'],
    ['хлородегидрометилтестостерон', 'aas'],
    ['turinabol', 'aas'],
    ['trena', 'aas'],
    ['oral-17aa', 'aas'],
    ['Болденон', 'aas'],
    ['boldenone', 'aas'],
    ['equipoise', 'aas'],
    ['Оксандролон', 'aas'],
    ['anavar', 'aas'],
    ['oxandrolone', 'aas'],
    ['Остарин', 'sarm'],
    ['ostarine', 'sarm'],
    ['enobosarm', 'sarm'],
    ['LGD-4033', 'sarm'],
    ['ligandrol', 'sarm'],
    ['RAD140', 'sarm'],
    ['andarine', 'sarm'],
    ['S-23', 'sarm'],
    ['YK-11', 'sarm'],
    ['somatropin', 'peptide_gh'],
    ['hgh', 'peptide_gh'],
    ['GH', 'peptide_gh'],
    ['ipamorelin', 'peptide_gh'],
    ['CJC-1295', 'peptide_gh'],
    ['GHRP-6', 'peptide_gh'],
    ['TB-500', 'peptide_gh'],
    ['BPC-157', 'peptide_gh'],
    ['MK-677', 'peptide_gh'],
    ['IGF-1', 'peptide_gh'],
    ['mgf', 'peptide_gh'],
    ['insulin', 'insulin'],
    ['Инсулин', 'insulin'],
    ['тамоксифен', 'pct_serum'],
    ['tamoxifen', 'pct_serum'],
    ['кломифен', 'pct_serum'],
    ['clomiphene', 'pct_serum'],
    ['enclomiphene', 'pct_serum'],
    ['raloxifene', 'pct_serum'],
    ['анастрозол', 'pct_ai'],
    ['anastrozole', 'pct_ai'],
    ['letrozole', 'pct_ai'],
    ['летрозол', 'pct_ai'],
    ['exemestane', 'pct_ai'],
    ['экземестан', 'pct_ai'],
    ['ХГЧ', 'pct_hcg'],
    ['hcg', 'pct_hcg'],
    ['chorionic gonadotropin', 'pct_hcg'],
    ['каберголин', 'pct_dopamine'],
    ['cabergoline', 'pct_dopamine'],
    ['бромокриптин', 'pct_dopamine'],
    ['креатин', 'supplement'],
    ['creatine', 'supplement'],
    ['протеин', 'supplement'],
    ['whey', 'supplement'],
    ['кофеин', 'supplement'],
    ['caffeine', 'supplement'],
    ['бета-аланин', 'supplement'],
    ['beta-alanine', 'supplement'],
    ['бикарбонат', 'supplement'],
    ['цитруллин', 'supplement'],
    ['Витамин D', 'supplement'],
    ['железо', 'supplement'],
    ['', 'unknown'],
    ['   ', 'unknown'],
    ['неизвестное вещество', 'unknown'],
    ['mystery_x', 'unknown'],
  ];
  it('классифицирует 15+ названий/алиасов (рус/лат) и unknown без доз', () => {
    for (const [name, expected] of cases) {
      expect(classifyPedSubstance(name), name).toBe(expected);
    }
    // пустые/нестроковые значения не ломают
    expect(classifyPedSubstance(null as any)).toBe('unknown');
    expect(classifyPedSubstance(undefined as any)).toBe('unknown');
  });
});

describe('W6: buildStrengthSportPedContext — пустой контекст, фазы, contested', () => {
  it('пустой контекст: только PED-R1 и PED-R16, redFlagIds пуст, классы пусты', () => {
    for (const input of [undefined, null, {}, { substances: [] }, { substances: [], phase: 'none' as const }]) {
      const ctx = buildStrengthSportPedContext(input);
      expect(ctx.notices.map((n) => n.id)).toEqual(['PED-R1', 'PED-R16']);
      expect(ctx.redFlagIds).toEqual([]);
      expect(ctx.redFlags).toEqual([]);
      expect(ctx.classes).toEqual([]);
      expect(ctx.classifiedSubstances).toEqual([]);
      expect(ctx.phase).toBe(input && 'phase' in input ? 'none' : 'unknown');
      expect(ctx.loadPolicy.mrvMult).toBe(1);
      expect(ctx.loadPolicy.label).toBe('none');
      expect(ctx.loadPolicy.reason.length).toBeGreaterThan(10);
      expect(ctx.wadaVersion).toBe('2026');
      expect(ctx.wadaCheckedAt).toBe('2026-12-21');
    }
  });

  it('фаза по умолчанию unknown; мусор → unknown; допустимые значения сохраняются', () => {
    expect(buildStrengthSportPedContext().phase).toBe('unknown');
    expect(buildStrengthSportPedContext({ phase: 'garbage' as any }).phase).toBe('unknown');
    expect(buildStrengthSportPedContext({ phase: 42 as any }).phase).toBe('unknown');
    const phases: StrengthSportPedPhase[] = ['none', 'on_cycle', 'pct', 'trt', 'unknown'];
    for (const p of phases) expect(buildStrengthSportPedContext({ phase: p }).phase).toBe(p);
  });

  it('AAS-контекст: класс aas, релевантные PED-R3/R4/R5/R6/R7/R8/R14, redFlags = все 10', () => {
    const ctx = buildStrengthSportPedContext({ substances: ['test_enan', 'trenbolone'], phase: 'on_cycle' });
    expect(ctx.classes).toEqual(['aas']);
    expect(ctx.classifiedSubstances).toEqual([
      { name: 'test_enan', cls: 'aas' },
      { name: 'trenbolone', cls: 'aas' },
    ]);
    const ids = ctx.notices.map((n) => n.id);
    expect(ids).toContain('PED-R1');
    for (const id of ['PED-R3', 'PED-R4', 'PED-R5', 'PED-R6', 'PED-R7', 'PED-R8', 'PED-R14', 'PED-R16']) {
      expect(ids, id).toContain(id);
    }
    expect(ids).not.toContain('PED-R2');
    expect(ids).not.toContain('PED-R12');
    expect(ids).not.toContain('PED-R13');
    expect(ids).not.toContain('PED-R17');
    expect(ctx.redFlagIds).toEqual(PED_RED_FLAGS.map((r) => r.id));
    expect(ctx.redFlagIds).toHaveLength(10);
    expect(ctx.redFlags).toHaveLength(10);
  });

  it('SARM + пептид + инсулин: общие предупреждения без PED-R6 (не AAS)', () => {
    const ctx = buildStrengthSportPedContext({ substances: ['ostarine', 'ipamorelin', 'insulin'] });
    expect(ctx.classes).toEqual(['sarm', 'peptide_gh', 'insulin']);
    const ids = ctx.notices.map((n) => n.id);
    for (const id of ['PED-R3', 'PED-R4', 'PED-R5', 'PED-R7', 'PED-R8', 'PED-R14']) {
      expect(ids, id).toContain(id);
    }
    expect(ids).not.toContain('PED-R6');
    expect(ctx.redFlagIds).toHaveLength(10);
  });

  it('ПКТ-фаза и классы PCT: PED-R2 + PED-R9/R10/R11 + PED-R12 (contested) + PED-R15', () => {
    const ctx = buildStrengthSportPedContext({
      substances: ['tamoxifen', 'anastrozole', 'cabergoline', 'hcg'],
      phase: 'pct',
      contested: true,
    });
    expect(ctx.classes).toEqual(['pct_serum', 'pct_ai', 'pct_dopamine', 'pct_hcg']);
    const ids = ctx.notices.map((n) => n.id);
    for (const id of ['PED-R2', 'PED-R9', 'PED-R10', 'PED-R11', 'PED-R12', 'PED-R15', 'PED-R16']) {
      expect(ids, id).toContain(id);
    }
    expect(ids).not.toContain('PED-R17');
    expect(ctx.redFlags).toHaveLength(10);
    // без contested PED-R12 нет
    const noContest = buildStrengthSportPedContext({ substances: ['tamoxifen'], phase: 'pct' });
    expect(noContest.notices.map((n) => n.id)).toContain('PED-R2');
    expect(noContest.notices.map((n) => n.id)).toContain('PED-R9');
    expect(noContest.notices.map((n) => n.id)).not.toContain('PED-R12');
  });

  it('contested без веществ: PED-R12 и PED-R15, redFlags пуст (нет ПЭД-риска)', () => {
    const ctx = buildStrengthSportPedContext({ contested: true });
    const ids = ctx.notices.map((n) => n.id);
    expect(ids).toContain('PED-R1');
    expect(ids).toContain('PED-R12');
    expect(ids).toContain('PED-R15');
    expect(ids).toContain('PED-R16');
    expect(ids).not.toContain('PED-R3');
    expect(ctx.redFlagIds).toEqual([]);
    expect(ctx.redFlags).toEqual([]);
  });

  it('ТЗТ (phase trt): PED-R13; redFlags = все 10', () => {
    const ctx = buildStrengthSportPedContext({ phase: 'trt' });
    expect(ctx.notices.map((n) => n.id)).toContain('PED-R13');
    expect(ctx.redFlagIds).toHaveLength(10);
    expect(ctx.redFlags).toHaveLength(10);
    // ТЗТ + тестостерон в профиле → ещё и общие AAS-предупреждения
    const withTest = buildStrengthSportPedContext({ substances: ['testosterone'], phase: 'trt' });
    expect(withTest.classes).toEqual(['aas']);
    expect(withTest.notices.map((n) => n.id)).toEqual(
      expect.arrayContaining(['PED-R3', 'PED-R4', 'PED-R5', 'PED-R6', 'PED-R7', 'PED-R8', 'PED-R13', 'PED-R14']),
    );
  });

  it('неизвестное вещество: unknown в classifiedSubstances, classes без unknown, notice «нет данных о классе»', () => {
    const ctx = buildStrengthSportPedContext({ substances: ['mystery_x', ' creatine '] });
    expect(ctx.classes).toEqual(['supplement']);
    expect(ctx.classifiedSubstances).toEqual([
      { name: 'mystery_x', cls: 'unknown' },
      { name: 'creatine', cls: 'supplement' },
    ]);
    const unknownNotice = ctx.notices.find((n) => n.id === 'PED-UNK');
    expect(unknownNotice).toBeTruthy();
    expect(unknownNotice!.title).toContain('Нет данных о классе вещества');
    expect(unknownNotice!.evidence.level).toBe('none');
    expect(ctx.notices.map((n) => n.id)).toContain('PED-R15');
    // неизвестное вещество — потенциальный ПЭД-риск → красные флаги показаны
    expect(ctx.redFlagIds).toHaveLength(10);
  });

  it('добавки без ПЭД-риска: R1/R15/R16, без категорийных и без красных флагов', () => {
    const ctx = buildStrengthSportPedContext({ substances: ['creatine', 'caffeine'], phase: 'none' });
    expect(ctx.classes).toEqual(['supplement']);
    expect(ctx.notices.map((n) => n.id)).toEqual(['PED-R1', 'PED-R15', 'PED-R16']);
    expect(ctx.redFlagIds).toEqual([]);
    expect(ctx.redFlags).toEqual([]);
  });

  it('нормализация веществ: trim/уникальные/пустые отброшены; порядок классов по появлению', () => {
    const input: StrengthSportPedContextInput = {
      substances: ['  test_enan  ', 'Test_Enan', '', '   ', 'tamoxifen', 'creatine', 'test_enan'],
    };
    const ctx = buildStrengthSportPedContext(input);
    expect(ctx.classifiedSubstances.map((s) => s.name)).toEqual(['test_enan', 'tamoxifen', 'creatine']);
    expect(ctx.classifiedSubstances.map((s) => s.cls)).toEqual(['aas', 'pct_serum', 'supplement']);
    expect(ctx.classes).toEqual(['aas', 'pct_serum', 'supplement']);
  });
});

describe('W6: PED_NOTICES, PED_RED_FLAGS, loadPolicy, БАДы, дисклеймеры', () => {
  it('PED_NOTICES: ровно PED-R1…PED-R17, у каждого непустые поля/источник/уровень; R17 внутренняя', () => {
    expect(PED_NOTICES.map((n) => n.id)).toEqual(Array.from({ length: 17 }, (_, i) => `PED-R${i + 1}`));
    const validKinds = ['info', 'caution', 'red_flag', 'antidoping'];
    const validLevels = ['high', 'moderate', 'low', 'very_low', 'none', 'norm'];
    const validWhere = ['entry', 'plan', 'quality', 'runner', 'export', 'print'];
    for (const n of PED_NOTICES) {
      expect(n.id.length, 'id').toBeGreaterThan(0);
      expect(n.title.length, `${n.id} title`).toBeGreaterThan(0);
      expect(n.body.length, `${n.id} body`).toBeGreaterThan(0);
      expect(n.evidence.source.length, `${n.id} source`).toBeGreaterThan(0);
      expect(validKinds, `${n.id} kind`).toContain(n.kind);
      expect(validLevels, `${n.id} level`).toContain(n.evidence.level);
      for (const w of n.where) expect(validWhere, `${n.id} where ${w}`).toContain(w);
      if (n.id !== 'PED-R17') expect(n.where.length, `${n.id} where non-empty`).toBeGreaterThan(0);
    }
    const r17 = PED_NOTICES.find((n) => n.id === 'PED-R17')!;
    expect(r17.where).toEqual([]);
    // builder никогда не возвращает PED-R17
    const ids = noticeIds({ substances: ['test_enan', 'tamoxifen', 'creatine'], phase: 'on_cycle', contested: true });
    expect(ids).not.toContain('PED-R17');
  });

  it('PED_RED_FLAGS: PED-RF1…PED-RF10 с симптомами, действием, источником и уровнем', () => {
    expect(PED_RED_FLAGS.map((f) => f.id)).toEqual(Array.from({ length: 10 }, (_, i) => `PED-RF${i + 1}`));
    const validActions = ['emergency', 'urgent', 'planned'];
    const validLevels = ['high', 'moderate', 'low', 'very_low', 'none'];
    for (const f of PED_RED_FLAGS) {
      expect(f.symptoms.length, `${f.id} symptoms`).toBeGreaterThan(10);
      expect(validActions, `${f.id} action`).toContain(f.action);
      expect(validLevels, `${f.id} level`).toContain(f.level);
      expect(f.source, `${f.id} source`).toMatch(/PMID|WADA/);
    }
    // экстренные/срочные/плановые действия присутствуют
    expect(PED_RED_FLAGS.some((f) => f.action === 'emergency')).toBe(true);
    expect(PED_RED_FLAGS.some((f) => f.action === 'urgent')).toBe(true);
    expect(PED_RED_FLAGS.some((f) => f.action === 'planned')).toBe(true);
  });

  it('loadPolicy всегда mrvMult=1 / label none (никаких dose-aware или >1) для всех контекстов', () => {
    const inputs: StrengthSportPedContextInput[] = [
      {},
      { substances: ['test_enan', 'tren', 'deca', 'hgh', 'insulin'], phase: 'on_cycle' },
      { substances: ['tamoxifen', 'anastrozole'], phase: 'pct' },
      { substances: ['testosterone'], phase: 'trt' },
      { substances: ['creatine'], phase: 'none', contested: true },
    ];
    for (const input of inputs) {
      const ctx = buildStrengthSportPedContext(input);
      expect(ctx.loadPolicy).toEqual({
        mrvMult: 1,
        label: 'none',
        reason: 'ПЭД-контекст не меняет объём: нет ААС-специфичных РКИ по нагрузке; дозы не применяются.',
      });
    }
  });

  it('PED_SUPPLEMENTS: креатин/кофеин/SARMs «не рекомендуется», дозы из источников с пометкой, источники', () => {
    expect(PED_SUPPLEMENTS.length).toBeGreaterThanOrEqual(10);
    const byId = new Map(PED_SUPPLEMENTS.map((s) => [s.id, s]));
    const creatine = byId.get('supp_creatine')!;
    const caffeine = byId.get('supp_caffeine')!;
    const sarms = byId.get('supp_sarms')!;
    expect(creatine).toBeTruthy();
    expect(caffeine).toBeTruthy();
    expect(sarms).toBeTruthy();
    expect(creatine.name).toContain('Креатин');
    expect(creatine.level).toBe('high');
    expect(creatine.doseFromSource).toContain('не персональная рекомендация');
    expect(caffeine.doseFromSource).toMatch(/мг\/кг/);
    expect(caffeine.wada).toMatch(/Не запрещён/);
    expect(sarms.limits).toMatch(/Не рекомендуется/);
    expect(sarms.limits).not.toMatch(/доз/i);
    expect(sarms.wada).toMatch(/S1\.2/);
    expect(byId.get('supp_prohormones')!.limits).toMatch(/Не рекомендуется/);
    expect(byId.get('supp_peptides_gh_epo')!.limits).toMatch(/Не рекомендуется/);
    const vitaminD = byId.get('supp_vitamin_d')!;
    const iron = byId.get('supp_iron')!;
    expect(vitaminD.limits).toMatch(/дефицит/i);
    expect(vitaminD.limits).toMatch(/врач/i);
    expect(iron.limits).toMatch(/дефицит/i);
    expect(iron.limits).toMatch(/врач/i);
    const validLevels = ['high', 'moderate', 'low', 'very_low', 'none'];
    for (const s of PED_SUPPLEMENTS) {
      expect(validLevels, `${s.id} level`).toContain(s.level);
      expect(s.source.length, `${s.id} source`).toBeGreaterThan(0);
      expect(s.effect.length, `${s.id} effect`).toBeGreaterThan(0);
      expect(s.wada.length, `${s.id} wada`).toBeGreaterThan(0);
      if (s.doseFromSource) expect(s.doseFromSource, `${s.id} dose note`).toMatch(/не персональная рекомендация/i);
    }
    // результат возвращает полный образовательный список
    expect(buildStrengthSportPedContext().supplements.length).toBe(PED_SUPPLEMENTS.length);
  });

  it('дисклеймеры: короткий и полный непустые, с «не медицинская рекомендация» и «дозы»', () => {
    expect(WADA_LIST_VERSION).toBe('2026');
    expect(WADA_CHECKED_AT).toBe('2026-12-21');
    for (const text of [PED_DISCLAIMER_SHORT, PED_DISCLAIMER_FULL]) {
      expect(text.length).toBeGreaterThan(80);
      expect(text.toLowerCase()).toContain('не медицинская рекомендация');
      expect(text.toLowerCase()).toContain('доз');
      expect(text).not.toMatch(DOSE_UNIT_RE);
    }
    const ctx = buildStrengthSportPedContext({ substances: ['test_enan'] });
    expect(ctx.disclaimer).toEqual({ short: PED_DISCLAIMER_SHORT, full: PED_DISCLAIMER_FULL });
  });
});

describe('W6: запрет доз в notices/redflags/disclaimer/format', () => {
  it('ни один notice/redflag/дисклеймер не содержит мг/mg/мкг/mcg/МЕ/IU-дозировок', () => {
    const texts: string[] = [
      ...PED_NOTICES.flatMap((n) => [n.title, n.body, n.evidence.source, n.evidence.note || '']),
      ...PED_RED_FLAGS.flatMap((f) => [f.symptoms, f.source]),
      PED_DISCLAIMER_SHORT,
      PED_DISCLAIMER_FULL,
    ];
    for (const t of texts) {
      expect(t).not.toMatch(DOSE_UNIT_RE);
      expect(t).not.toMatch(PCT_DOSE_PATTERN_RE);
    }
  });

  it('format short: дисклеймер + статус, без названий веществ и доз', () => {
    const ctx = buildStrengthSportPedContext({
      substances: ['test_enan', 'trenbolone', 'deca'],
      phase: 'on_cycle',
      contested: true,
    });
    const text = formatPedContextText(ctx, 'short');
    expect(text).toContain(PED_DISCLAIMER_SHORT);
    expect(text).toContain('mrvMult = 1.00');
    expect(text).toContain('дозы не назначаются');
    expect(text).toContain(`предупреждения: ${ctx.notices.length}`);
    expect(text).toContain('WADA 2026');
    expect(text.toLowerCase()).not.toContain('test_enan');
    expect(text.toLowerCase()).not.toContain('trenbolone');
    expect(text.toLowerCase()).not.toContain('deca');
    expect(text).not.toMatch(DOSE_UNIT_RE);
    expect(text).not.toMatch(PCT_DOSE_PATTERN_RE);
    // БАД-дозы в format не выводятся
    expect(text).not.toContain('Креатин моногидрат');
    expect(text).not.toMatch(/\b5\s*г\b/);
  });

  it('format full: заголовок, фаза, классы, notices с источниками, WADA/дата, дисклеймер; без доз и имён профиля', () => {
    const ctx = buildStrengthSportPedContext({
      substances: ['test_enan', 'trenbolone', 'tamoxifen'],
      phase: 'on_cycle',
      contested: true,
    });
    const text = formatPedContextText(ctx, 'full');
    expect(text).toContain('ПЭД-контекст');
    expect(text).toContain('на курсе');
    expect(text).toContain('ААС');
    expect(text).toContain('SERM');
    expect(text).toContain('PED-R3');
    expect(text).toContain('PED-R12');
    expect(text).toContain('PMID 39945139');
    expect(text).toContain('WADA 2026');
    expect(text).toContain('21.12.2026');
    expect(text).toContain(PED_DISCLAIMER_FULL);
    expect(text.toLowerCase()).not.toContain('test_enan');
    expect(text.toLowerCase()).not.toContain('trenbolone');
    // названия профильных веществ не эхом; PED-R17 в вывод не попадает
    expect(text).not.toContain('PED-R17');
    expect(text).not.toMatch(DOSE_UNIT_RE);
    expect(text).not.toMatch(PCT_DOSE_PATTERN_RE);
    // БАД-справочник не дублируется в печатный текст
    expect(text).not.toContain('Креатин моногидрат');
    expect(text).not.toContain('5 г 4×');
    // default = full
    expect(formatPedContextText(ctx)).toBe(text);
  });
});

describe('W6: детерминизм, immutability и чистота движка', () => {
  it('детерминизм и входы не мутируются (замороженные входы)', () => {
    const substances = Object.freeze([' test_enan ', 'tren', 'tamoxifen', 'creatine']) as unknown as string[];
    const input = Object.freeze({
      substances,
      phase: 'pct',
      contested: true,
      wadaListYear: 2026,
    }) as StrengthSportPedContextInput;
    const a = buildStrengthSportPedContext(input);
    const b = buildStrengthSportPedContext(input);
    expect(a).toEqual(b);
    expect(a.notices).not.toBe(b.notices);
    expect(a.classes).not.toBe(b.classes);
    expect(substances).toEqual([' test_enan ', 'tren', 'tamoxifen', 'creatine']);
    expect(input.phase).toBe('pct');
    expect(input.contested).toBe(true);
    // выход не разделяет изменяемые ссылки с константами
    a.redFlags[0].symptoms = 'mutated';
    expect(PED_RED_FLAGS[0].symptoms).not.toBe('mutated');
  });

  it('исходник движка без DOM/storage/Date/random в коде (без комментариев)', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-ped-context.engine.ts'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(src).not.toMatch(/Math\.random|Date\.now|new Date\(/);
    expect(src).not.toMatch(/localStorage|sessionStorage/);
    expect(src).not.toMatch(/\bwindow\.|\bdocument\./);
  });
});
