/**
 * arm-autocoach.test.ts — wave 8: контент-движок «Автокоуч ARM».
 * Wave 14 (2026-12-18): +4 PubMed-подсказки (42741895/42204597/43114372/40030076).
 *
 * Проверяет: детерминизм, статические секции/подсказки, PMID/уровни в risk,
 * приоритеты readiness/ACWR/armlifting/focus/beginner, безопасность пустого и
 * битого входа, отсутствие RNG/дат и выдуманных порогов.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARM_AUTOCOACH_SECTIONS,
  ARM_AUTOCOACH_TIPS,
  buildArmAutocoach,
  type ArmAutocoachLevel,
  type ArmAutocoachSectionId,
} from '../arm-autocoach.engine';
import { ARM_READINESS_THRESHOLDS } from '../arm-readiness.engine';

const SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'arm-autocoach.engine.ts'), 'utf8');
const BUILDER_SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'arm-builder.engine.ts'), 'utf8');
const RULEBOOK_SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rulebook.ts'), 'utf8');
const TABLE_SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'arm-table.engine.ts'), 'utf8');

const VALID_LEVELS: ArmAutocoachLevel[] = ['practice', 'review', 'cohort', 'systematic_review', 'cross_sectional'];
const VALID_SECTIONS: ArmAutocoachSectionId[] = ['technique', 'deload', 'table', 'risk', 'recovery', 'meet'];
const HONEST_NOTE = /контент — практика\/обзор; не медицинская рекомендация/i;

const allText = (tips: typeof ARM_AUTOCOACH_TIPS): string =>
  tips.map((t) => `${t.title}\n${t.advice.join('\n')}\n${t.source}`).join('\n');
const idsOf = (tips: typeof ARM_AUTOCOACH_TIPS): string[] => tips.map((t) => t.id);

describe('ARM_AUTOCOACH_SECTIONS / ARM_AUTOCOACH_TIPS: статическая библиотека', () => {
  it('6 секций с уникальными id и непустыми заголовками', () => {
    expect(ARM_AUTOCOACH_SECTIONS).toHaveLength(6);
    const ids = ARM_AUTOCOACH_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...VALID_SECTIONS].sort());
    for (const s of ARM_AUTOCOACH_SECTIONS) {
      expect(s.title.trim(), s.id).not.toBe('');
    }
  });

  it('все подсказки валидны: уникальные id, непустые поля, валидный level, каждая секция непустая', () => {
    expect(ARM_AUTOCOACH_TIPS.length).toBeGreaterThan(0);
    const ids = idsOf(ARM_AUTOCOACH_TIPS);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tip of ARM_AUTOCOACH_TIPS) {
      expect(tip.id.trim(), `${tip.id}.id`).not.toBe('');
      expect(VALID_SECTIONS, `${tip.id}.section`).toContain(tip.section);
      expect(tip.title.trim(), `${tip.id}.title`).not.toBe('');
      expect(Array.isArray(tip.advice), `${tip.id}.advice`).toBe(true);
      expect(tip.advice.length, `${tip.id}.advice`).toBeGreaterThan(0);
      for (const line of tip.advice) expect(line.trim(), `${tip.id}.advice[]`).not.toBe('');
      expect(tip.source.trim(), `${tip.id}.source`).not.toBe('');
      expect(VALID_LEVELS, `${tip.id}.level`).toContain(tip.level);
    }
    for (const section of ARM_AUTOCOACH_SECTIONS) {
      expect(
        ARM_AUTOCOACH_TIPS.some((t) => t.section === section.id),
        section.id,
      ).toBe(true);
    }
  });

  it('technique: source = контекст Wikipedia + практика ARM-методики, level practice, покрыты техники и движения', () => {
    const technique = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'technique');
    expect(technique.length).toBeGreaterThanOrEqual(7);
    for (const tip of technique) {
      expect(tip.source, tip.id).toBe('контекст: Wikipedia Arm wrestling + практика ARM-методики');
      expect(tip.level, tip.id).toBe('practice');
    }
    const text = allText(technique).toLowerCase();
    for (const token of [
      'hook',
      'toproll',
      'press',
      'cupping',
      'pronation',
      'supination',
      'rising',
      'side pressure',
      'back pressure',
      'posting',
    ]) {
      expect(text, token).toContain(token);
    }
  });

  it('deload: варианты с числами из существующих ARM-движков (weekMult 0.6 / −40%), practice', () => {
    const deload = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'deload');
    expect(deload.length).toBeGreaterThanOrEqual(3);
    const text = allText(deload).toLowerCase();
    expect(text).toContain('полный делод');
    expect(text).toContain('мини-делод');
    expect(text).toContain('удержание');
    expect(text).toContain('−40%');
    expect(text).toContain('0.6');
    expect(text).toContain('arm-builder.engine.ts');
    for (const tip of deload) {
      expect(tip.source, tip.id).toContain('практика ARM-методики');
      expect(tip.level, tip.id).toBe('practice');
    }
    // Числа переиспользованы из arm-builder (deload weekMult 0.6), а не выдуманы.
    expect(BUILDER_SOURCE).toMatch(/isDeload\)\s*weekMult\s*=\s*0\.6/);
    // Каденс делода не зашит как «каждую 4-ю»: 50+ — каждая 3-я, пиковые цели — своя карта.
    expect(text).toContain('каждая 4-я');
    expect(text).toContain('каждая 3-я');
    expect(text).toContain('50+');
    expect(text).toContain('пиковых целях');
    expect(text).toContain('сверяйтесь с планом');
    expect(BUILDER_SOURCE).toContain('distributeArmPhases(weeks, goal, mastersDeload ? 3 : 4)');
    expect(BUILDER_SOURCE).toContain("if (goal === 'peaking')");
  });

  it('table: баланс стола/силовой, ≥50% из ARM-методики, честная пометка о дефиците исследований', () => {
    const table = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'table');
    expect(table.length).toBeGreaterThanOrEqual(5);
    const text = allText(table).toLowerCase();
    expect(text).toContain('≥50%');
    expect(text).toContain('эмпирических исследований');
    expect(text).toContain('wikipedia');
    expect(text).toContain('arm-table.engine.ts');
    expect(TABLE_SOURCE).toContain('≥50%');
    for (const tip of table) {
      if (tip.source.includes('PMID')) {
        expect(tip.source, tip.id).toMatch(/PMID \d{8}/);
        expect(tip.level, tip.id).not.toBe('practice');
      } else {
        expect(tip.source, tip.id).toContain('практика ARM-методики');
        expect(tip.level, tip.id).toBe('practice');
      }
    }
  });

  it('table: PMID 40030076 — изометрия сгибателей локтя (cross_sectional, n=9 vs 9)', () => {
    const tip = ARM_AUTOCOACH_TIPS.find((t) => t.source.includes('PMID 40030076'));
    expect(tip?.id).toBe('perf_isometric_elbow_flexors');
    expect(tip?.section).toBe('table');
    expect(tip?.level).toBe('cross_sectional');
    const text = tip?.advice.join(' ') ?? '';
    expect(text).toContain('9 vs 9');
    expect(text).toContain('p=0.005');
    expect(text).toContain('1.54');
    expect(text).toContain('3×3 с');
    expect(text).toContain('3×20 с');
    expect(text).toContain('p<0.05');
    expect(text).toContain('p<0.005');
    expect(text).toContain('p=0.025');
    expect(text).toContain('0.277');
    expect(text.toLowerCase()).toContain('малая выборка');
    expect(text.toLowerCase()).toContain('поперечное');
    expect(text.toLowerCase()).toContain('не причинность');
  });

  it('risk: 7 PMID-фактов с корректными уровнями и числами', () => {
    const risk = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'risk');
    const find = (pmid: string) => risk.find((t) => `${t.source} ${t.advice.join(' ')}`.includes(pmid));
    const spectrum = find('PMID 33996446');
    expect(spectrum?.level).toBe('review');
    expect(spectrum?.title.toLowerCase()).toContain('травм');

    const mhe = find('PMID 35528993');
    expect(mhe?.level).toBe('systematic_review');
    expect(mhe?.advice.join(' ').toLowerCase()).toContain('уровень доказательности 4');
    expect(mhe?.advice.join(' ').toLowerCase()).toContain('дет');

    const humerus = find('PMID 29309719');
    expect(humerus?.level).toBe('cohort');
    const humerusText = humerus?.advice.join(' ') ?? '';
    expect(humerusText).toContain('9 из 93');
    expect(humerusText).toContain('13.6');
    expect(humerusText.toLowerCase()).toContain('спиральные');
    expect(humerusText.toLowerCase()).toContain('дистальной трети');

    const rotators = find('PMID 41696553');
    expect(rotators?.level).toBe('cross_sectional');
    const rotText = rotators?.advice.join(' ') ?? '';
    expect(rotText).toContain('17');
    expect(rotText).toContain('64%');
    expect(rotText).toContain('66%');
    expect(rotText.toLowerCase()).toContain('изокинетическая динамометрия');

    const elbowSurvey = find('PMID 42741895');
    expect(elbowSurvey?.id).toBe('risk_elbow_hook_survey');
    expect(elbowSurvey?.level).toBe('cross_sectional');
    const elbowText = elbowSurvey?.advice.join(' ') ?? '';
    expect(elbowText).toContain('46');
    expect(elbowText).toContain('45.6%');
    expect(elbowText).toContain('34.8%');
    expect(elbowText).toContain('19.6%');
    expect(elbowText).toContain('54.3%');
    expect(elbowText).toContain('23.9%');
    expect(elbowText).toContain('13.0%');
    expect(elbowText).toContain('52.2%');
    expect(elbowText).toContain('p=0.041');
    expect(elbowText).toContain('2.5');
    expect(elbowText).toContain('1.1–5.8');
    expect(elbowText).toContain('p=0.03');
    expect(elbowText.toLowerCase()).toContain('самоотчёт, n=46, exploratory — не доказанный фактор риска');

    const humerusVideo = find('PMID 42204597');
    expect(humerusVideo?.id).toBe('risk_humerus_video_axis');
    expect(humerusVideo?.level).toBe('cohort');
    const videoText = humerusVideo?.advice.join(' ') ?? '';
    expect(videoText).toContain('74');
    expect(videoText).toContain('62.2%');
    expect(videoText).toContain('46/74');
    expect(videoText).toContain('37.8%');
    expect(videoText).toContain('28/74');
    expect(videoText).toContain('81.1%');
    expect(videoText).toContain('p<0.001');
    expect(videoText).toContain('p=0.032');
    expect(videoText.toLowerCase()).toContain('видео-анализ 74 переломов — наблюдательное');

    const adolescent = find('PMID 43114372');
    expect(adolescent?.id).toBe('risk_adolescent_carrying_angle');
    expect(adolescent?.level).toBe('cohort');
    const teenText = adolescent?.advice.join(' ') ?? '';
    expect(teenText).toContain('19');
    expect(teenText).toContain('18.78');
    expect(teenText).toContain('14.28');
    expect(teenText).toContain('1.64');
    expect(teenText).toContain('21.01');
    expect(teenText).toContain('17.10');
    expect(teenText).toContain('1.593');
    expect(teenText).toContain('1.060–2.393');
    expect(teenText).toContain('1.858');
    expect(teenText).toContain('1.081–3.196');
    expect(teenText.toLowerCase()).toContain('case-control 19 случаев');

    for (const tip of risk) {
      expect(tip.source.trim(), tip.id).not.toBe('');
      expect(VALID_LEVELS).toContain(tip.level);
    }
  });

  it('risk practice: break-arm позиция, новичковая разминка/стол, врач при боли', () => {
    const riskText = allText(ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'risk')).toLowerCase();
    expect(riskText).toContain('break arm');
    expect(riskText).toContain('плечо уходит впереди кисти');
    expect(riskText).toContain('новичкам');
    expect(riskText).toContain('разминка');
    expect(riskText).toContain('врач');
  });

  it('recovery: ссылается на существующие ARM-движки, без новых порогов', () => {
    const recovery = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'recovery');
    const text = allText(recovery);
    expect(text).toContain('arm-readiness.engine.ts');
    expect(text).toContain('arm-pain-monitor.engine.ts');
    expect(text).toContain('arm-return-to-load.engine.ts');
    expect(text).toContain('arm-acwr.engine.ts');
    for (const tip of recovery) {
      expect(tip.level, tip.id).toBe('practice');
      expect(tip.source, tip.id).toContain('практика ARM-методики');
    }
  });

  it('meet: окно взвешивания 24–30 ч (WAF 2026 1.4.2) и весовая строго в ноль (1.4)', () => {
    const meet = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'meet');
    const text = allText(meet);
    expect(text).toContain('WAF 2026');
    expect(text).toContain('1.4.2');
    expect(text).toContain('24');
    expect(text).toContain('30');
    expect(text).toContain('в ноль');
    expect(text.toLowerCase()).toContain('одежд');
    expect(text.toLowerCase()).toContain('организатор');
    // Окно не инвертировано: «в окне 24–30 ч», не раньше чем за 30 и не позже чем за 24 часа.
    expect(text).toContain('24–30');
    expect(text).toContain('не раньше чем за 30');
    expect(text).toContain('не позже чем за 24');
    expect(text).not.toMatch(/не ранее чем за 24/);
    expect(text).not.toMatch(/не позднее чем за 30/);
    expect(text).toContain('1.4');
    expect(text).toContain('1.4.6');
    for (const tip of meet) {
      expect(tip.level, tip.id).toBe('practice');
      expect(tip.source, tip.id).toContain('WAF 2026');
    }
    // Окно 24–30 ч уже зафиксировано в снапшоте правил репозитория.
    expect(RULEBOOK_SOURCE).toContain('windowHoursBeforeCompetition: { min: 24, max: 30 }');
  });
});

describe('buildArmAutocoach: детерминизм и безопасность входа', () => {
  it('детерминизм: одинаковый вход → одинаковый результат', () => {
    const inputs = [
      undefined,
      { discipline: 'armwrestling' },
      { discipline: 'armlifting', level: 'beginner', weeks: 8, readiness: 'red', acwr: 1.6, focus: 'hook' },
    ];
    for (const input of inputs) {
      const a = buildArmAutocoach(input as any);
      const b = buildArmAutocoach(input as any);
      expect(a).toEqual(b);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it('пустой вход → общий набор: все 6 секций, честная пометка в rationale', () => {
    const result = buildArmAutocoach();
    expect(result.tips.length).toBeGreaterThan(0);
    expect(result.sections.map((s) => s.id)).toEqual(ARM_AUTOCOACH_SECTIONS.map((s) => s.id));
    expect(result.sections.every((s) => s.tips.length > 0)).toBe(true);
    expect(result.rationale[0]).toMatch(HONEST_NOTE);
    expect(result.rationale.join(' ')).toMatch(/общий набор/i);
    expect(idsOf(result.tips)).not.toContain('table-armlifting-implements');
  });

  it('неизвестный/битый вход не бросает и даёт общий набор', () => {
    const baseIds = idsOf(buildArmAutocoach().tips);
    const inputs: any[] = [
      null,
      undefined,
      {},
      [],
      'armwrestling',
      42,
      { discipline: 'unknown', level: 'pro', weeks: -1, readiness: 'weird', acwr: NaN, focus: null },
      { discipline: 123, level: {}, weeks: 'abc', readiness: 7, acwr: 'x', focus: [] },
      { acwr: Infinity, weeks: Infinity },
    ];
    for (const input of inputs) {
      let result: ReturnType<typeof buildArmAutocoach>;
      expect(() => {
        result = buildArmAutocoach(input);
      }).not.toThrow();
      expect(result!.tips.length).toBeGreaterThan(0);
      expect(result!.sections.length).toBeGreaterThan(0);
      expect(result!.rationale[0]).toMatch(HONEST_NOTE);
      for (const tip of result!.tips) {
        expect(tip.source.trim()).not.toBe('');
        expect(VALID_LEVELS).toContain(tip.level);
      }
    }
    const unknown = buildArmAutocoach({
      discipline: 'unknown',
      level: 'pro',
      weeks: -1,
      readiness: 'weird',
      acwr: Number.NaN,
      focus: 'nope',
    });
    expect(idsOf(unknown.tips)).toEqual(baseIds);
  });

  it('armwrestling: без имплемент-подсказки; armlifting/hybrid: имплементы включены и приоритетны', () => {
    const wrist = buildArmAutocoach({ discipline: 'armwrestling' });
    expect(idsOf(wrist.tips)).not.toContain('table-armlifting-implements');

    const armlift = buildArmAutocoach({ discipline: 'armlifting' });
    expect(idsOf(armlift.tips)).toContain('table-armlifting-implements');
    expect(armlift.tips[0].id).toBe('table-armlifting-implements');
    expect(armlift.sections[0].id).toBe('table');
    expect(armlift.rationale.join(' ').toLowerCase()).toMatch(/armlifting/);

    const hybrid = buildArmAutocoach({ discipline: 'hybrid' });
    expect(idsOf(hybrid.tips)).toContain('table-armlifting-implements');
    expect(hybrid.rationale.join(' ').toLowerCase()).toContain('hybrid');
  });
});

describe('buildArmAutocoach: приоритеты по реальному входу', () => {
  const recoveryCount = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'recovery').length;
  const deloadCount = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'deload').length;

  it('readiness red/yellow → сначала recovery + deload (tips и sections)', () => {
    for (const status of ['red', 'yellow'] as const) {
      const result = buildArmAutocoach({ readiness: status });
      expect(result.tips[0].section, status).toBe('recovery');
      expect(result.sections[0].id, status).toBe('recovery');
      expect(result.sections[1].id, status).toBe('deload');
      const head = result.tips.slice(0, recoveryCount + deloadCount);
      expect(head.every((t) => t.section === 'recovery' || t.section === 'deload')).toBe(true);
      expect(head.filter((t) => t.section === 'recovery')).toHaveLength(recoveryCount);
      expect(head.filter((t) => t.section === 'deload')).toHaveLength(deloadCount);
      const rationale = result.rationale.join(' ');
      expect(rationale).toMatch(new RegExp(status));
      expect(rationale).toContain('arm-readiness');
      expect(rationale).toMatch(status === 'red' ? /hold/ : /modify/);
      expect(result.rationale[0]).toMatch(HONEST_NOTE);
    }
  });

  it('readiness green → без приоритета recovery/deload', () => {
    const result = buildArmAutocoach({ readiness: 'green' });
    expect(result.tips[0].section).toBe('technique');
    expect(result.sections.map((s) => s.id)).toEqual(ARM_AUTOCOACH_SECTIONS.map((s) => s.id));
    expect(result.rationale.join(' ')).toContain('green');
  });

  it('ACWR высокий (пороги ARM_READINESS_THRESHOLDS) → table-acwr-deload первым', () => {
    const caution = buildArmAutocoach({ acwr: ARM_READINESS_THRESHOLDS.acwrCaution });
    expect(caution.tips[0].id).toBe('table-acwr-deload');
    expect(caution.sections[0].id).toBe('table');
    expect(caution.rationale.join(' ')).toContain('caution');
    expect(caution.rationale.join(' ')).toContain('armAcwrZoneFor');

    const danger = buildArmAutocoach({ acwr: ARM_READINESS_THRESHOLDS.acwrBlock });
    expect(danger.tips[0].id).toBe('table-acwr-deload');
    expect(danger.rationale.join(' ')).toContain('danger');

    const ok = buildArmAutocoach({ acwr: ARM_READINESS_THRESHOLDS.acwrCaution - 0.01 });
    expect(ok.tips[0].id).not.toBe('table-acwr-deload');
    expect(ok.sections[0].id).toBe('technique');
    expect(ok.rationale.join(' ')).toContain('ok');
    expect(ok.rationale.join(' ')).not.toContain('сначала разгрузка стола');
  });

  it('readiness red + ACWR high: recovery/deload первыми, table-acwr-deload тоже в приоритете', () => {
    const result = buildArmAutocoach({ readiness: 'red', acwr: ARM_READINESS_THRESHOLDS.acwrBlock });
    expect(result.tips[0].section).toBe('recovery');
    const acwrIdx = result.tips.findIndex((t) => t.id === 'table-acwr-deload');
    const techniqueIdx = result.tips.findIndex((t) => t.section === 'technique');
    expect(acwrIdx).toBeGreaterThanOrEqual(0);
    expect(acwrIdx).toBeLessThan(techniqueIdx);
  });

  it('focus: hook/meet поднимают профильные подсказки; неизвестный фокус безопасен', () => {
    const hook = buildArmAutocoach({ focus: 'hook' });
    expect(idsOf(hook.tips).slice(0, 3)).toEqual(['technique-hook', 'technique-supination', 'technique-cupping']);
    expect(hook.rationale.join(' ')).toContain('hook');

    const meet = buildArmAutocoach({ focus: 'meet' });
    expect(meet.tips[0].id).toBe('meet-weigh-in-window');
    expect(meet.sections[0].id).toBe('meet');

    const baseIds = idsOf(buildArmAutocoach().tips);
    const unknown = buildArmAutocoach({ focus: 'nope' });
    expect(idsOf(unknown.tips)).toEqual(baseIds);
    expect(unknown.rationale.join(' ')).toContain('не распознан');
  });

  it('focus — ключи прототипа (constructor/__proto__/toString) не роняют движок → общий набор', () => {
    const baseIds = idsOf(buildArmAutocoach().tips);
    for (const focus of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty']) {
      let result: ReturnType<typeof buildArmAutocoach>;
      expect(() => {
        result = buildArmAutocoach({ focus });
      }, focus).not.toThrow();
      expect(idsOf(result!.tips), focus).toEqual(baseIds);
      expect(result!.rationale.join(' '), focus).toContain('не распознан');
    }
  });

  it('level beginner → risk-beginner-warmup первым; intermediate/unknown — без этого приоритета', () => {
    const beginner = buildArmAutocoach({ level: 'beginner' });
    expect(beginner.tips[0].id).toBe('risk-beginner-warmup');
    expect(beginner.rationale.join(' ')).toContain('beginner');

    const intermediate = buildArmAutocoach({ level: 'intermediate' });
    expect(intermediate.tips[0].id).not.toBe('risk-beginner-warmup');
    expect(intermediate.rationale.join(' ')).toContain('intermediate');
  });

  it('weeks используется в rationale, но не меняет порядок общего набора', () => {
    const withWeeks = buildArmAutocoach({ weeks: 8 });
    const empty = buildArmAutocoach();
    expect(idsOf(withWeeks.tips)).toEqual(idsOf(empty.tips));
    expect(withWeeks.rationale.join(' ')).toContain('8');
    expect(withWeeks.rationale.join(' ')).toContain('arm-builder.engine.ts');
  });
});

describe('arm-autocoach source guards', () => {
  it('нет RNG/дат/storage в движке; ACWR-зона берётся из armAcwrZoneFor, а не из своих порогов', () => {
    expect(SOURCE).not.toMatch(/Math\.random|Date\.now|new Date|localStorage|sessionStorage/);
    expect(SOURCE).toContain('armAcwrZoneFor');
    expect(SOURCE).not.toMatch(/\b1\.3\b|\b1\.5\b/);
    expect(SOURCE).not.toMatch(/ARM_READINESS_THRESHOLDS\s*=/);
  });

  it('risk: 7 PMID-подсказок с уровнями, practice-подсказки помечены practice', () => {
    const risk = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'risk');
    const evidence = risk.filter((t) => t.source.includes('PMID'));
    expect(evidence).toHaveLength(7);
    for (const tip of evidence) {
      expect(tip.source, tip.id).toMatch(/PMID \d{8}/);
      expect(VALID_LEVELS).toContain(tip.level);
      expect(tip.level, tip.id).not.toBe('practice');
    }
    for (const tip of risk.filter((t) => !t.source.includes('PMID'))) {
      expect(tip.level, tip.id).toBe('practice');
      expect(tip.source, tip.id).toMatch(/практика ARM-методики|Wikipedia/);
    }
    for (const tip of ARM_AUTOCOACH_TIPS) {
      if (tip.level === 'practice') {
        expect(tip.source, tip.id).toMatch(/практика ARM-методики|Wikipedia|WAF 2026/);
      }
    }
  });
});

describe('arm-autocoach: wave 14 — PubMed 2024–2026 подсказки', () => {
  const NEW_PMIDS = ['42741895', '42204597', '43114372', '40030076'] as const;

  it('все 4 новых PMID по одному разу; всего 35 подсказок (10/3/6/10/4/2)', () => {
    expect(ARM_AUTOCOACH_TIPS).toHaveLength(35);
    const counts = ARM_AUTOCOACH_SECTIONS.map((s) => ARM_AUTOCOACH_TIPS.filter((t) => t.section === s.id).length);
    expect(counts).toEqual([10, 3, 6, 10, 4, 2]);
    for (const pmid of NEW_PMIDS) {
      const hits = ARM_AUTOCOACH_TIPS.filter((t) => `${t.source} ${t.advice.join(' ')}`.includes(`PMID ${pmid}`));
      expect(hits, pmid).toHaveLength(1);
    }
    expect(ARM_AUTOCOACH_TIPS.find((t) => t.source.includes('PMID 42741895'))?.id).toBe('risk_elbow_hook_survey');
    expect(ARM_AUTOCOACH_TIPS.find((t) => t.source.includes('PMID 42204597'))?.id).toBe('risk_humerus_video_axis');
    expect(ARM_AUTOCOACH_TIPS.find((t) => t.source.includes('PMID 43114372'))?.id).toBe(
      'risk_adolescent_carrying_angle',
    );
    expect(ARM_AUTOCOACH_TIPS.find((t) => t.source.includes('PMID 40030076'))?.id).toBe('perf_isometric_elbow_flexors');
  });

  it('оговорки об уровне доказательности явно прописаны в тексте', () => {
    const byId = (id: string) => ARM_AUTOCOACH_TIPS.find((t) => t.id === id);
    expect(byId('risk_elbow_hook_survey')!.advice.join(' ').toLowerCase()).toContain(
      'самоотчёт, n=46, exploratory — не доказанный фактор риска',
    );
    expect(byId('risk_humerus_video_axis')!.advice.join(' ').toLowerCase()).toContain(
      'видео-анализ 74 переломов — наблюдательное',
    );
    expect(byId('risk_adolescent_carrying_angle')!.advice.join(' ').toLowerCase()).toContain('case-control 19 случаев');
    expect(byId('perf_isometric_elbow_flexors')!.advice.join(' ').toLowerCase()).toContain('n=9 vs 9 — малая выборка');
  });

  it('новые подсказки: валидные уровни (не practice), без дозировок мг/мл, детерминизм', () => {
    const newTips = ARM_AUTOCOACH_TIPS.filter((t) => NEW_PMIDS.some((pmid) => t.source.includes(`PMID ${pmid}`)));
    expect(newTips).toHaveLength(4);
    for (const tip of newTips) {
      expect(VALID_LEVELS, tip.id).toContain(tip.level);
      expect(tip.level, tip.id).not.toBe('practice');
      expect(tip.advice.join(' '), tip.id).not.toMatch(/\d+(?:[.,]\d+)?\s*(?:мг|mg|мл|ml)(?![a-zа-яё])/i);
    }
    expect(allText(ARM_AUTOCOACH_TIPS)).not.toMatch(/\d+(?:[.,]\d+)?\s*(?:мг|mg|мл|ml)(?![a-zа-яё])/i);
    const a = buildArmAutocoach({ focus: 'injury', readiness: 'green' });
    const b = buildArmAutocoach({ focus: 'injury', readiness: 'green' });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(idsOf(a.tips)).toContain('risk_elbow_hook_survey');
    expect(idsOf(a.tips)).toContain('perf_isometric_elbow_flexors');
  });
});
