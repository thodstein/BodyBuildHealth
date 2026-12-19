/**
 * Волна 21: платформенные остатки ARM-планировщика.
 *  - IronMind Block — отдельный имплемент `ironmind_block` (не обобщённый pinch_block 80/45);
 *  - честная шкала %WR: RT Ж = 77.2 (IronMind WR); 80.0 Mason — классовый лидерборд AUSA;
 *    внутренние ориентиры — «% ориентира»/«ориентир», не «%WR»;
 *  - PLATFORM_RULES_2026: правила IronMind Block + алиасы platformRuleFor;
 *  - hubKg в bench: канон hub → grip_pinch, консервативный min с pinchKg;
 *  - P3 #16 (замок): норм-таблица тянет WAF-сетку из канона arm-waf.engine.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PLATFORM_WR,
  platformWrFor,
  platformIsInternal,
  platformWrRef,
  platformPctUnit,
  platformRefLabel,
  scorePlatform,
} from '../arm-platform.engine';
import { PLATFORM_RULES_2026, platformRuleFor } from '../arm-pro5-platform-rules.engine';
import { ARM_IMPLEMENT_LABEL } from '../arm-types';
import { GRIP_IMPLEMENTS, getGripSpec, gripVolumeFor } from '../arm-grip.engine';
import { LADDER_WR, LADDER_SCALE_NOTE } from '../arm-implement-ladder.engine';
import { normalizeArmImplement } from '../arm-result-import.engine';
import {
  ARMLIFT_DIAG_IMPLEMENT_OPTS,
  ARMLIFT_FAILURES,
  ARMLIFT_FAULTS,
  ARMLIFT_MOVEMENT,
  diagImplementForReportWeakest,
  failuresFor,
  faultsFor,
  isPinchImplement,
  movementFor,
  relevantTestsFor,
} from '../armlift-failure-modes.engine';
import { diagnoseArmlift } from '../armlift-diagnosis.engine';
import { attemptTimelineFor, failureIdsFor, timelineImplements } from '../armlift-attempt-timeline.engine';
import { IMPLEMENT_TO_EX, buildArmliftSpecBlock, rankArmliftCorrections } from '../armlift-correction.engine';
import { buildArmliftingReport } from '../armlifting-diagnostics.engine';
import { effectiveArmWorkMax } from '../arm-builder.engine';
import { workMaxFromBenchmarks } from '../arm-load-quant.engine';
import { wafSeniorClassFor } from '../arm-norms-table.engine';

describe('волна 21 · IronMind Block — отдельный имплемент ironmind_block', () => {
  it('label/спека/объём: отдельный ключ, pinch_block не переименован', () => {
    expect(ARM_IMPLEMENT_LABEL.ironmind_block).toBe('IronMind Block');
    expect(ARM_IMPLEMENT_LABEL.pinch_block).toBe('Pinch Block');
    expect(ARM_IMPLEMENT_LABEL.ironmind_block).not.toBe('ironmind_block');
    expect(getGripSpec('ironmind_block')?.name).toBe('IronMind Block');
    expect(GRIP_IMPLEMENTS.ironmind_block.gripType).toBe('pinch');
    expect(GRIP_IMPLEMENTS.ironmind_block.allowedGrips).toEqual(['DOH']);
    expect(GRIP_IMPLEMENTS.ironmind_block.strapsAllowed).toBe(false);
    expect(gripVolumeFor('ironmind_block', 'intermediate')).toEqual(gripVolumeFor('pinch_block', 'intermediate'));
  });

  it('PLATFORM_WR: 51.4/31.55, не internal, wrRef с именами/датами; pinch_block остаётся 80/45 internal', () => {
    expect(platformWrFor('ironmind_block', 'male')).toBe(51.4);
    expect(platformWrFor('ironmind_block', 'female')).toBe(31.55);
    expect(platformIsInternal('ironmind_block')).toBe(false);
    const ref = platformWrRef('ironmind_block');
    expect(ref).toContain('Толонен 51.40, 09.06.2018');
    expect(ref).toContain('Робертс 31.55, 13.05.2017');
    expect(ref).toContain('классовый');
    expect(PLATFORM_WR.ironmind_block.femaleKg).not.toBe(PLATFORM_WR.pinch_block.femaleKg);
    expect(PLATFORM_WR.pinch_block.maleKg).toBe(80);
    expect(PLATFORM_WR.pinch_block.femaleKg).toBe(45);
    expect(platformIsInternal('pinch_block')).toBe(true);
    expect(platformPctUnit('ironmind_block')).toBe('% WR');
  });

  it('scorePlatform: IronMind Block считает % WR от 51.4/31.55, не от 80/45', () => {
    const m = scorePlatform({
      implement: 'ironmind_block',
      sex: 'male',
      attempts: [{ attempt: 1, weightKg: 51.4, success: true }],
    });
    expect(m.wrPct).toBe(100);
    expect(m.note).toContain('100% WR');
    expect(m.note).not.toContain('ориентир');
    const f = scorePlatform({
      implement: 'ironmind_block',
      sex: 'female',
      attempts: [{ attempt: 1, weightKg: 31.55, success: true }],
    });
    expect(f.wrPct).toBe(100);
  });

  it('результат-импорт: алиасы IronMind Block нормализуются в ironmind_block', () => {
    expect(normalizeArmImplement('IronMind Block')).toBe('ironmind_block');
    expect(normalizeArmImplement('ironmind_block')).toBe('ironmind_block');
    expect(normalizeArmImplement('im_block')).toBe('ironmind_block');
    expect(normalizeArmImplement('block')).toBe('ironmind_block');
    expect(normalizeArmImplement('pinch')).toBe('pinch_block');
  });

  it('диагностика/таймлайн/коррекция: ironmind_block в картах, cue 1с; pinch_block без 1с', () => {
    expect(ARMLIFT_FAILURES.ironmind_block).toBeTruthy();
    expect(ARMLIFT_FAULTS.ironmind_block).toBeTruthy();
    expect(ARMLIFT_MOVEMENT.ironmind_block).toBeTruthy();
    expect(timelineImplements()).toContain('ironmind_block');
    expect(ARMLIFT_DIAG_IMPLEMENT_OPTS.find((o) => o.id === 'ironmind_block')?.label).toBe('IM Block');
    expect(diagImplementForReportWeakest('ironmind_block')).toBe('ironmind_block');
    expect(isPinchImplement('ironmind_block')).toBe(true);
    expect(relevantTestsFor('ironmind_block')).toEqual(['Pinch-hold']);

    const lock = failuresFor('ironmind_block').find((f) => f.id === 'lockout');
    expect(lock?.label).toContain('1 с');
    expect(movementFor('ironmind_block').find((m) => m.id === 'lockout')?.label).toContain('1с');
    expect(diagnoseArmlift({ implement: 'ironmind_block', failurePoint: 'lockout' }).cues.join(' | ')).toContain(
      '1 с контроль до down-сигнала',
    );
    expect(failuresFor('pinch_block').some((f) => /1\s*с/.test(`${f.label} ${f.hint}`))).toBe(false);
    expect(movementFor('pinch_block').some((m) => /1\s*с/.test(`${m.label} ${m.good}`))).toBe(false);
    expect(diagnoseArmlift({ implement: 'pinch_block', failurePoint: 'lockout' }).cues.join(' | ')).not.toContain(
      '1 с контроль',
    );

    // инварианты таймлайна: точки срыва ⊂ фазы; фолы фаз ⊂ чек-лист
    const timeline = attemptTimelineFor('ironmind_block');
    expect(timeline[0].id).toBe('setup');
    expect(timeline[timeline.length - 1].id).toBe('down');
    const phaseIds = new Set(timeline.map((p) => p.id));
    for (const fp of failureIdsFor('ironmind_block')) expect(phaseIds.has(fp)).toBe(true);
    const allowedFaults = new Set(faultsFor('ironmind_block').map((f) => f.id));
    for (const ph of timeline) for (const fid of ph.faultIds) expect(allowedFaults.has(fid)).toBe(true);

    expect(IMPLEMENT_TO_EX.ironmind_block).toBe('blockbuster_pinch');
    expect(rankArmliftCorrections('thumb', 'ironmind_block').length).toBe(3);
    expect(buildArmliftSpecBlock('thumb', 'ironmind_block')[0].detail || '').toContain('Щипок');
  });
});

describe('волна 21 · PLATFORM_RULES_2026: IronMind Block + алиасы', () => {
  it('10 правил, IronMind Block по IronMind live с отличием AUSA Blockbuster PDF', () => {
    expect(PLATFORM_RULES_2026.length).toBe(10);
    const rule = platformRuleFor('ironmind_block')!;
    expect(rule.name).toContain('IronMind Block');
    expect(rule.timing).toContain('1 минута после вызова');
    expect(rule.timing).toContain('контроль 1с до down-сигнала');
    expect(rule.timing).toContain('только обычный мел');
    expect(rule.timing).toContain('AUSA-hosted Blockbuster Pinch Block PDF');
    expect(rule.attempts).toMatch(/неограниченное|без лимита/i);
    expect(rule.grip).toContain('thumbless запрещён');
    expect(rule.grip).toContain('15" Olympic pin IronMind');
    expect(rule.grip).toContain('~параллельно');
    expect(rule.fouls.join(' | ')).toContain('Thumbless');
    expect(rule.wrNote).toContain('51.40');
    expect(rule.wrNote).toContain('31.55');
    expect(rule.wrNote).toContain('09.06.2018');
    expect(rule.wrNote).toContain('13.05.2017');
    expect(rule.wrNote).toContain('Blockbuster');
  });

  it('алиасы platformRuleFor: block/im_block/ironmind_block/с пробелом', () => {
    expect(platformRuleFor('ironmind_block')?.implement).toBe('ironmind_block');
    expect(platformRuleFor('block')?.implement).toBe('ironmind_block');
    expect(platformRuleFor('im_block')?.implement).toBe('ironmind_block');
    expect(platformRuleFor('IronMind Block')?.implement).toBe('ironmind_block');
    expect(platformRuleFor('block')?.wrNote).toBe(platformRuleFor('ironmind_block')?.wrNote);
    expect(platformRuleFor('nope')).toBeUndefined();
  });

  it('RT wrNote честно: 77.2 — IronMind WR; 80.0 Mason — классовый лидерборд', () => {
    const rt = platformRuleFor('rolling_thunder')!;
    expect(rt.wrNote).toContain('130.5');
    expect(rt.wrNote).toContain('77.2');
    expect(rt.wrNote).toContain('80.0');
    expect(rt.wrNote).toMatch(/Hafsa Mason/);
    expect(rt.wrNote).toMatch(/классов/i);
    expect(rt.wrNote).toMatch(/не абсолютный WR/i);
  });
});

describe('волна 21 · шкала %WR: 77.2 и «ориентир» вместо «WR» для внутренних', () => {
  it('PLATFORM_WR/лестница/диагностика: RT Ж 77.2; AUSA 80.0 остаётся в подписи как классовый', () => {
    expect(PLATFORM_WR.rolling_thunder.femaleKg).toBe(77.2);
    expect(platformWrFor('rolling_thunder', 'female')).toBe(77.2);
    const ref = platformWrRef('rolling_thunder');
    expect(ref).toContain('Гайдученко 77.2, 22.09.2012');
    expect(ref).toContain('Hafsa Mason 80.0');
    expect(ref).toMatch(/классов/);
    expect(LADDER_WR.rolling_thunder.female).toBe(77.2);
    expect(LADDER_SCALE_NOTE).toContain('77.2');
    expect(LADDER_SCALE_NOTE).toContain('80.0');
    expect(LADDER_SCALE_NOTE).toContain('классовый лидерборд');

    const report = buildArmliftingReport({ rtKg: 77.2, sex: 'female' });
    const rtRow = report.rows.find((r) => r.implement === 'rolling_thunder')!;
    expect(rtRow.scorePct).toBe(100);
    expect(rtRow.internal).toBe(false);
    expect(rtRow.note).toContain('Ж Гайдученко 77.2, 22.09.2012');
    expect(rtRow.note).toContain('Hafsa Mason 80.0, 21.08.2024');
    expect(rtRow.note).toMatch(/классовый лидерборд, не WR/i);
  });

  it('внутренние ориентиры: % ориентира/ориентир, а не % WR/WR', () => {
    for (const impl of ['saxon_bar', 'pinch_block', 'coc_gripper', 'grandfather_clock', 'anvil', 'country_crush']) {
      expect(platformRefLabel(impl)).toBe('ориентир');
      expect(platformPctUnit(impl)).toBe('% ориентира');
    }
    for (const impl of ['rolling_thunder', 'apollon_axle', 'hub', 'ironmind_block']) {
      expect(platformRefLabel(impl)).toBe('WR');
      expect(platformPctUnit(impl)).toBe('% WR');
    }
    const saxon = scorePlatform({
      implement: 'saxon_bar',
      sex: 'male',
      attempts: [{ attempt: 1, weightKg: 133, success: true }],
    });
    expect(saxon.note).toContain('100% ориентира');
    expect(saxon.note).not.toContain('% WR');
  });
});

describe('волна 21 · hubKg в bench (канон hub → grip_pinch)', () => {
  it('workMaxFromBenchmarks/effectiveArmWorkMax: min(pinchKg, hubKg) в grip_pinch', () => {
    expect(workMaxFromBenchmarks({ hubKg: 30 }).grip_pinch).toBe(30);
    expect(workMaxFromBenchmarks({ pinchKg: 20, hubKg: 30 }).grip_pinch).toBe(20);
    expect(workMaxFromBenchmarks({ pinchKg: 30, hubKg: 20 }).grip_pinch).toBe(20);
    expect(effectiveArmWorkMax({ bench: { pinchKg: 35, hubKg: 28 } }).grip_pinch).toBe(28);
  });
});

describe('волна 21 · P3 #16: arm-norms-table без дубля WAF-сетки', () => {
  it('использует канон wafClassesFor/wafNormalizeBodyWeightKg; parity на границах', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'engines', 'arm', 'arm-norms-table.engine.ts'), 'utf8');
    expect(src).toContain("from './arm-waf.engine'");
    expect(src).toContain('wafClassesFor(');
    expect(src).toContain('wafNormalizeBodyWeightKg(');
    expect(src).not.toMatch(/55\s*,\s*60\s*,\s*65\s*,\s*70\s*,\s*75\s*,\s*80/);
    expect(wafSeniorClassFor(82.5, 'male')).toEqual({ cls: '85', limit: 85, toNext: 2.5, label: 'М-85' });
    expect(wafSeniorClassFor(72, 'female')).toEqual({ cls: '80', limit: 80, toNext: 8, label: 'Ж-80' });
    expect(wafSeniorClassFor(115, 'male')).toEqual({ cls: '110+', limit: null, toNext: null, label: 'М-110+' });
    expect(wafSeniorClassFor(95, 'female')).toEqual({ cls: '90+', limit: null, toNext: null, label: 'Ж-90+' });
  });
});
