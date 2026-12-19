/**
 * arm-localization-wave21-2026-12.test.ts — волна 21 (бэклог 2026-12-19, P3 #8–9, 17, 19):
 * остаточная локализация builder/pro-integration/matchup/annual, недельный контекст
 * applyArmPro (спарринг 100% в делод/пик), детерминизм дат (без new Date()).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { buildArmPlan } from '../arm-builder.engine';
import { applyArmPro } from '../arm-pro-integration.engine';
import { profileOpponent } from '../arm-matchup.engine';
import { armPlanToUserWeeks } from '../arm-annual';
import { ARM_SESSION_TAG_LABEL } from '../arm-day-types';
import { applyPro5Safety } from '../arm-pro5-safety.engine';
import { buildRfdSession } from '../arm-rfd.engine';
import { buildGripRpe } from '../arm-grip-rpe.engine';
import { planCocTriple, cocWeekProtocol } from '../arm-coc-ladder.engine';
import { flatPyramidStep, flatPyramidFrom5Rm } from '../arm-flat-pyramid.engine';
import { buildContestSimWeek } from '../arm-contest-sim.engine';
import { applyContestSimToPlan } from '../arm-sim-apply.engine';

const BASE: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 8,
};

const proBase: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 8,
};

const allRationale = (plan: any): string => (plan.rationale || []).join('\n');
const allComments = (plan: any): string =>
  (plan.weeks || [])
    .flatMap((w: any) => w.sessions || [])
    .flatMap((s: any) => s.exercises || [])
    .map((e: any) => String(e.comment || ''))
    .join('\n');
const allWeekNotes = (plan: any): string => (plan.weeks || []).map((w: any) => String(w.note || '')).join('\n');

describe('wave 21: arm-builder.engine.ts локализация rationale/comment/note', () => {
  it('RFD-скорость, пережим/негативы в комментариях (без RFD speed/overcrush/negatives)', () => {
    const rfd: any = buildArmPlan({ ...BASE, rfd: true });
    const rfdComments = allComments(rfd);
    expect(rfdComments).toContain('RFD-скорость 4×3 @RPE8');
    expect(rfdComments).not.toContain('RFD speed');

    const peak: any = buildArmPlan({ ...BASE, gripPhase: 'peak' });
    expect(allComments(peak)).toContain('пережим 8–12с (дожим)');
    expect(allComments(peak)).not.toContain('overcrush hold');

    const neg: any = buildArmPlan({ ...BASE, gripPhase: 'intensification' });
    expect(allComments(neg)).toContain('негативы 5с');
    expect(allComments(neg)).not.toMatch(/negatives 5/);
  });

  it('Table 3/2/1 / Table sessions / бюджет / сухожилия / Cross-meso — русские строки', () => {
    const plan: any = buildArmPlan({ ...BASE });
    const rat = allRationale(plan);
    expect(rat).toContain('Стол 3/2/1:');
    expect(rat).toMatch(/умеренная 50-75% 1-3 мин/);
    expect(rat).not.toContain('Table 3/2/1');
    expect(rat).toContain('Сессии за столом: цель');
    expect(rat).toContain('цель применяется к доле сессий');
    expect(rat).not.toContain('Table sessions');
    expect(rat).toContain('кап сухожилий 1.2×');
    expect(rat).not.toContain('tendonCap 1.2×');
    expect(rat).toContain('Лимит сухожилий');
    expect(rat).not.toContain('Tendon лимит');

    const next: any = buildArmPlan({ ...BASE, previousPlan: plan });
    expect(allRationale(next)).toContain('Кросс-мезо: веса +2.5%');
    expect(allRationale(next)).not.toContain('Cross-meso:');
  });

  it('Медли-фокус в note недели — человекочитаемый имплемент, без сырого id', () => {
    const plan: any = buildArmPlan({
      ...BASE,
      discipline: 'armlifting',
      patternId: 'grip_3_support',
      weeks: 3,
      medleyId: 'rt_saxon_hub',
    });
    expect(plan.weeks[0].note).toContain('🎯 Медли-фокус: Rolling Thunder');
    expect(plan.weeks[0].note).not.toContain('rolling_thunder');
    expect(plan.weeks[1].note).toMatch(/Saxon Bar/);
    expect(plan.weeks[2].note).toMatch(/Hub/);
  });

  it('Warmup-блок → «Блок разминки» в note недели 1 (warmup-gate)', () => {
    const plan: any = buildArmPlan({ ...BASE, axisCheck: { coldNoWarmup: true } });
    expect(String(plan.weeks[0].note || '')).toContain('🧤 Блок разминки 10–15 мин');
    expect(String(plan.weeks[0].note || '')).not.toContain('Warmup-блок');
  });

  it('Contest-sim: rationale/note/comment — без англ. префикса, симуляция старта по-русски', () => {
    const plan: any = buildArmPlan({ ...BASE, weeks: 4, contestSim: true });
    const rat = allRationale(plan);
    const notes = allWeekNotes(plan);
    const comments = allComments(plan);
    expect(rat).toMatch(/Симуляция старта|симуляция стола/);
    expect(rat).not.toContain('Contest-sim');
    expect(notes).toContain('Симуляция старта');
    expect(notes).not.toContain('Contest-sim');
    expect(comments).toContain('Симуляция старта');
    expect(comments).not.toContain('Contest-sim');
  });

  it('Larratt-синглы → «синглы Ларратта» в rationale и комментарии', () => {
    const plan: any = buildArmPlan({ ...BASE, level: 'advanced', weeks: 8, heavySingles: true });
    expect(allRationale(plan)).toContain('синглы Ларратта 5×1');
    expect(allRationale(plan)).not.toContain('Larratt-синглы');
    expect(allComments(plan)).toContain('Синглы Ларратта 5×1');
    expect(allComments(plan)).not.toContain('Larratt-синглы');
  });
});

describe('wave 21: arm-pro-integration.engine.ts локализация и недельный контекст', () => {
  it('fit цикла, разминка, стороны рук — по-русски', () => {
    const exact = applyArmPro({ ...proBase, cycleId: 'strengthlog_8', weeks: 8 });
    expect(exact.cycleLine).toContain('(точно)');
    expect(exact.cycleLine).not.toContain('(exact)');

    const shrink = applyArmPro({ ...proBase, cycleId: 'strengthlog_8', weeks: 6 });
    expect(shrink.cycleLine).toContain('(предложено сузить)');
    expect(shrink.warnings.join(' ')).toContain('Цикл:');
    expect(shrink.warnings.join(' ')).not.toMatch(/\bexact\b/);

    const warm = applyArmPro({ ...proBase, discipline: 'armlifting', patternId: 'grip_3_support' });
    expect(warm.rationale.some((l) => l.startsWith('Разминка (хват, 10 мин)'))).toBe(true);
    expect(warm.rationale.join(' ')).not.toContain('Разминка (grip,');

    const asym = applyArmPro({ ...proBase, leftKg: 80, rightKg: 100 });
    expect(asym.bilateralLine).toContain('слабая левая');
    expect(asym.bilateralLine).toContain('поддержание');
    expect(asym.lrLine).toContain('слабая (левая)');
    const asymText = asym.rationale.join(' ');
    expect(asymText).not.toMatch(/\(left\)|\(right\)|\bleft\b|\bright\b/);
    expect(asymText).not.toContain('maintenance');
  });

  it('Помост, CoC, плоская пирамида, ось, медли-ротация — русские строки', () => {
    const lift = applyArmPro({
      ...proBase,
      discipline: 'armlifting',
      patternId: 'grip_3_support',
      workMax: { grip_support: 100 },
    });
    expect(lift.rationale.join(' ')).toContain('Помост Rolling Thunder: попытки');
    expect(lift.rationale.join(' ')).not.toContain('Помост RT');

    const coc = applyArmPro({ ...proBase, cocWorking: 'no1' });
    expect(coc.cocLine).toMatch(/^CoC: разминка /);
    expect(coc.cocLine).not.toMatch(/\bwarm\b|\bwork\b|\bchallenge\b|\bexpanders\b/);
    const cocAll = coc.rationale.join('\n');
    expect(cocAll).toContain('CoC-неделя: рабочий');
    expect(cocAll).toContain('негативы');
    expect(cocAll).not.toMatch(/\bwarm\b|\bwork\b|\bchallenge\b|\bexpanders\b/);

    const pyr = applyArmPro({ ...proBase, flatPyramid: true, flatPyramidWeightKg: 40 });
    expect(pyr.pyramidLine).toMatch(/^Плоская пирамида: /);
    expect(pyr.pyramidLine).not.toContain('Flat pyramid');

    const axis = applyArmPro({ ...proBase, axisCheck: { trunkRotatedTowardAttack: true } });
    expect(axis.axisLine).toContain('Ось: риск осторожный');
    expect(axis.axisLine).not.toMatch(/\bguarded\b|\blow\b|\bhigh\b/);

    const medley = applyArmPro({
      ...proBase,
      discipline: 'armlifting',
      patternId: 'grip_3_support',
      weeks: 4,
      medleyId: 'rt_saxon_hub',
    });
    expect(medley.medleyLine).toContain('Ротация недели → Rolling Thunder');
    expect(medley.medleyLine).not.toContain('rolling_thunder');
  });

  it('contest-sim / RFD / Grip-RPE строки в applyArmPro — локализованы', () => {
    const sim = applyArmPro({ ...proBase, contestSim: true });
    expect(sim.rationale.join(' ')).toMatch(/Симуляция старта \(стола\)/);
    expect(sim.rationale.join(' ')).not.toContain('Contest-sim');
    expect(sim.simLine || '').not.toContain('Contest-sim');

    const rfd = applyArmPro({ ...proBase, rfd: true });
    expect(rfd.rfdLine).toContain('RFD:');
    expect(rfd.rfdLine).not.toMatch(/\bspeed\b|\bfast\b|\btempo\b|\bgrind\b/);

    const grip = applyArmPro({ ...proBase, gripPhase: 'intensification' });
    expect(grip.gripRpeLine).not.toMatch(/\bnegatives\b|\bovercrush\b/);
  });
});

describe('wave 21: arm-matchup.engine.ts note и hand-токены', () => {
  it('note — русский стиль/рука/приоритет, без сырых id и hand', () => {
    const p = profileOpponent({ myTechnique: 'hook', oppStyle: 'toproll', oppHand: 'high' });
    expect(p.note).toBe('хук / топролл (высокая рука); приоритет — пронаторы + разгибатели пальцев.');
    expect(p.note).not.toMatch(/\b(left|right|hand|vs)\b/);
    expect(p.note).not.toContain('pronators');
    expect(p.gameplan.join(' ')).toContain('Высокая рука:');
    expect(p.gameplan.join(' ')).not.toContain('High-hand');
    const low = profileOpponent({ oppStyle: 'hook', oppHand: 'low' });
    expect(low.gameplan.join(' ')).toContain('Низкая рука:');
    expect(low.gameplan.join(' ')).not.toContain('Low-hand');
    const unknown = profileOpponent({});
    expect(unknown.note).toContain('сбалансированный');
    expect(unknown.note).toContain('неизвестный');
    const balanced = profileOpponent({ oppStyle: 'balanced' });
    expect(balanced.gameplan.join(' ')).toContain('Сессии за столом ≥50%');
    expect(balanced.gameplan.join(' ')).not.toContain('Table sessions');
  });
});

describe('wave 21: arm-annual.ts display-подписи UserWeek', () => {
  it('name/focus — русские подписи, машинный тег сохранён в armMetadata.sessionTag', () => {
    const plan: any = buildArmPlan({ ...BASE, weeks: 2 });
    const weeks = armPlanToUserWeeks(plan);
    const sessions = weeks[0].sessions;
    expect(sessions.length).toBeGreaterThan(0);
    let checked = 0;
    for (const s of sessions) {
      const tag = String((s.armMetadata as any)?.sessionTag || '');
      expect(tag).toBeTruthy();
      expect(s.name).toBe(ARM_SESSION_TAG_LABEL[tag] || tag);
      expect(s.focus).toBe(ARM_SESSION_TAG_LABEL[tag] || tag);
      if (ARM_SESSION_TAG_LABEL[tag]) {
        expect(s.name).not.toBe(tag);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('wave 21: прямые вызовы движков — свободные строки локализованы', () => {
  it('arm-pro5-safety: ось/предупреждения/заметки без high/guarded/warmup-блок/flexor-pronator', () => {
    const high = applyPro5Safety({
      axisCheck: { trunkRotatedTowardAttack: true, wristBehindShoulder: true, wristExtendedDorsally: true },
    });
    const highAll = [...high.blocked, ...high.notes, ...high.warnings].join(' ');
    expect(high.blocked[0]).toContain('Ось: высокий риск');
    expect(high.notes[0]).toContain('высокий риск');
    expect(highAll).not.toMatch(/\bhigh\b|\bguarded\b|warmup-блок|flexor-pronator|\bheavy\b/);
    const guarded = applyPro5Safety({ axisCheck: { trunkRotatedTowardAttack: true } });
    expect(guarded.warnings[0]).toContain('Ось: риск осторожный');
    expect(guarded.warnings.join(' ')).not.toMatch(/\bguarded\b|\bhigh\b|\bside\b/);
    const cold = applyPro5Safety({ axisCheck: { coldNoWarmup: true } });
    expect(cold.notes[0]).toContain('блок разминки назначен');
    expect(cold.notes.join(' ')).not.toContain('warmup-блок');
    const pain = applyPro5Safety({ elbowPain: 4 });
    expect(pain.notes.join(' ')).toContain('сгибателей-пронаторов');
    const losing = applyPro5Safety({ axisCheck: { fightingFromDefense: true }, weeksToStart: 1 });
    expect(losing.notes.join(' ')).toContain('только тяжёлая неделя');
    expect(losing.notes.join(' ')).not.toMatch(/\bheavy\b/);
  });

  it('arm-rfd: note/cue без speed/deload/peaking/fast/tempo/grind', () => {
    const fast = buildRfdSession({ explosivePct: 45 });
    expect(fast.note).toContain('RFD (быстрый старт): скорость');
    expect(fast.note).not.toMatch(/\bspeed\b|\bfast\b/);
    expect(fast.cue).not.toContain('speed-подходам');
    const forbidden = buildRfdSession({ phase: 'deload', explosivePct: 50 });
    expect(forbidden.note).toContain('делоде/пике');
    expect(forbidden.note).not.toMatch(/\bdeload\b|\bpeaking\b/);
  });

  it('arm-grip-rpe: note без negatives/overcrush/sticking iso', () => {
    const volume = buildGripRpe({ week: 1 });
    expect(volume.note).toContain('негативы 5с');
    expect(volume.note).not.toMatch(/\bnegatives\b/);
    const peak = buildGripRpe({ week: 11, phase: 'peak' });
    expect(peak.note).toContain('пережим');
    expect(peak.note).toContain('удержание в слабом угле');
    expect(peak.note).not.toMatch(/\bovercrush\b|sticking iso|\bmax\b/);
  });

  it('arm-coc-ladder: note/sets без warm/work/challenge/expanders/speed-singles', () => {
    const triple = planCocTriple('no1');
    expect(triple.note).toContain('разминка');
    expect(triple.note).toContain('рабочий');
    expect(triple.note).toContain('испытание');
    expect(triple.note).toContain('эспандеры');
    expect(triple.note).not.toMatch(/\bwarm\b|\bwork\b|\bchallenge\b|\bexpanders\b/);
    const deload = cocWeekProtocol('deload', 'no1');
    expect(deload.sets).toContain('разминка');
    expect(deload.note).toContain('без максимумов');
    expect(deload.note).not.toMatch(/\bmax\b/);
    const peak = cocWeekProtocol('peaking', 'no2');
    expect(peak.sets).toContain('скоростные синглы');
    expect(peak.sets).not.toMatch(/speed-singles|challenge/);
    expect(peak.note).not.toContain('rate of force development');
    const inten = cocWeekProtocol('intensification', 'no1');
    expect(inten.sets).toContain('негативы');
    expect(inten.sets).not.toMatch(/\bnegatives\b|\bwork\b/);
  });

  it('arm-flat-pyramid: note «Плоская пирамида»', () => {
    const st = flatPyramidFrom5Rm(40, 1);
    const adv = flatPyramidStep(st, false);
    expect(adv.note).toContain('Плоская пирамида');
    expect(adv.note).not.toContain('Flat pyramid');
  });

  it('arm-contest-sim / arm-sim-apply: note/comment/rationale/чеклист без Contest-sim/opener/WU/warnings', () => {
    const w = buildContestSimWeek({ discipline: 'armlifting', targetKg: 100 });
    expect(w.note).toContain('Симуляция старта (помоста)');
    expect(w.note).toContain('опенер');
    expect(w.note).not.toMatch(/Contest-sim|\bopener\b/);
    expect(w.days[1].steps.join(' ')).not.toMatch(/\bWU\b|\bOpener\b/);
    expect(w.days[1].volumeNote).not.toMatch(/\bopener\b/);
    const table = buildContestSimWeek({ discipline: 'armwrestling' });
    expect(table.note).toContain('Симуляция старта (стола)');
    expect(table.checklist.join(' ')).not.toMatch(/\bwarnings\b|\bfouls\b|\bDrain\b/);
    const base: any = buildArmPlan({
      ...BASE,
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
    });
    const res = applyContestSimToPlan(base, { level: 'intermediate' });
    expect(res.applied).toBe(true);
    const last = res.plan.weeks[res.plan.weeks.length - 1];
    expect(String(last.note)).toContain('Симуляция старта');
    expect(String(last.note)).not.toContain('Contest-sim');
    expect(res.plan.rationale.join(' ')).toContain('Симуляция старта');
    expect(res.plan.rationale.join(' ')).not.toContain('Contest-sim');
    const comments = last.sessions.flatMap((s: any) => s.exercises.map((e: any) => String(e.comment || '')));
    expect(comments.every((c: string) => c.includes('Симуляция старта'))).toBe(true);
  });
});

describe('wave 21: P3 #17 — детерминизм дат (без new Date()/Date.now() в plan path)', () => {
  it('arm-builder/arm-pro-integration не содержат new Date() без аргумента и Date.now()', () => {
    const dir = path.resolve(__dirname, '..');
    for (const file of [
      'arm-builder.engine.ts',
      'arm-pro-integration.engine.ts',
      'arm-matchup.engine.ts',
      'arm-annual.ts',
    ]) {
      const src = readFileSync(path.join(dir, file), 'utf8');
      expect(src, `${file}: new Date()`).not.toMatch(/new\s+Date\s*\(\s*\)/);
      expect(src, `${file}: Date.now()`).not.toMatch(/Date\.now\s*\(/);
    }
    const builder = readFileSync(path.join(dir, 'arm-builder.engine.ts'), 'utf8');
    // parseDay получает явную строку даты (валидный ISO или timestamp), а не «сейчас».
    expect(builder).toContain('new Date(s)');
  });
});
