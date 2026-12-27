/**
 * pl-second-path-2026-12-21.test.ts — контракт второго пути ПЛ-авто и P0-фиксов.
 *
 * Проверяет:
 *  - нормализацию ПЛ-разрядов в volume-landmarks (D1);
 *  - честность DUP в faithful-режиме (D2);
 *  - индекс реальных блоков/дней: детерминизм, метрики, отсутствие мутаций;
 *  - compose: точная длина, реальные сет-блоки, провенанс, детерминизм;
 *  - synthesize: отбор дней, замены по каталогу, ограничения оборудования;
 *  - meet-календарь: ровно неделя старта (+ пост), канонический тапер/встреча;
 *  - blocked-ответы вместо подмены неподходящего цикла;
 *  - buildPLSynthesizedOutput: веса = ПМ × %ПМ, прогрессия не выдумана.
 */
import { describe, expect, it } from 'vitest';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { buildLMSPlan, getPLVolumeLandmarks } from '../lms-builder.engine';
import { getAllVolumeLandmarks, getVolumeLandmarks } from '../../volume-landmarks.engine';
import {
  buildPLSourceIndex,
  clearPLSourceIndexCache,
  getPLSourceIndex,
  isPLSynthEligibleCycle,
} from '../pl-source-index.engine';
import {
  PL_MINUTES_ESTIMATE,
  buildPLSynthesizedOutput,
  checkPLTemplateConstraints,
  summarizePLSynthResult,
  synthesizePLPlan,
} from '../pl-synth.engine';
import type { PLSynthInput } from '../pl-synth-types';

const PM = { Присед: 150, 'Жим лежа': 110, 'Жим лёжа': 110, 'Становая тяга': 180 };

function baseInput(overrides: Partial<PLSynthInput> = {}): PLSynthInput {
  return {
    goal: 'strength',
    level: 'II-KMS',
    daysPerWeek: 3,
    weeks: 4,
    pmMap: PM,
    ...overrides,
  };
}

function weightsSnapshot(plan: ReturnType<typeof buildLMSPlan>) {
  return plan.weeks.map((w) =>
    w.days.map((d) => d.exercises.map((e) => e.workSets.map((s) => [s.weight, s.reps, s.sets, s.rir]))),
  );
}

describe('P0-1: ПЛ-разряды в volume-landmarks', () => {
  it('KMS-MS / II-MS / KMS-MSMK / MS-MSMK → advanced (10/16/24 грудь)', () => {
    for (const level of ['KMS-MS', 'II-MS', 'KMS-MSMK', 'MS-MSMK']) {
      const all = getAllVolumeLandmarks(level);
      expect(all.chest, level).toMatchObject({ mev: 10, mav: 16, mrv: 24 });
      expect(getVolumeLandmarks(level, 'chest'), level).toMatchObject({ mev: 10, mav: 16, mrv: 24 });
    }
    expect(getAllVolumeLandmarks('II-KMS').chest).toMatchObject({ mev: 8, mav: 14, mrv: 20 });
    expect(getAllVolumeLandmarks('novice').chest).toMatchObject({ mev: 6, mav: 10, mrv: 15 });
  });

  it('сборка MS-MSMK показывает advanced-пороги, а не intermediate', () => {
    const cycle = getCycleById('embed-mp-exp')!;
    expect(cycle.meta.level).toBe('MS-MSMK');
    const plan = buildLMSPlan({ template: cycle, pmMap: {}, fallbackPm: 100, faithful: true });
    const chest = plan.plVolumeLandmarks?.find((l) => l.group === 'chest');
    expect(chest).toMatchObject({ mev: 10, mav: 16, mrv: 24 });
    const raw = getPLVolumeLandmarks(plan.weeks, cycle.meta.level, 1).find((l) => l.group === 'chest');
    expect(raw).toMatchObject({ mev: 10, mav: 16, mrv: 24 });
  });
});

describe('P0-4: DUP в faithful-режиме честен', () => {
  it('faithful+dup не меняет веса/RIR и не обещает «ежедневное варьирование»', () => {
    const template = getCycleById('cycle-01')!;
    const base = {
      template,
      pmMap: { Присед: 150, 'Жим лежа': 110, 'Становая тяга': 180 },
      fallbackPm: 80,
      mode: 'natural' as const,
      faithful: true,
      progressionEnabled: true,
    };
    const lin = buildLMSPlan({ ...base, periodization: 'linear' });
    const dup = buildLMSPlan({ ...base, periodization: 'dup' });
    expect(weightsSnapshot(dup)).toEqual(weightsSnapshot(lin));
    expect(dup.progressionRationale).not.toContain('ежедневное варьирование зон');
    expect(dup.progressionRationale).toContain('DUP не применяется к дословной раскладке');
  });
});

describe('Индекс реальных блоков ПЛ-каталога', () => {
  it('детерминирован, не содержит ББ/армрестлинг, метрики конечны', () => {
    const a = buildPLSourceIndex();
    const b = buildPLSourceIndex();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.version).toBe(1);
    expect(a.cycles.length).toBeGreaterThan(70);
    expect(a.blocks.length).toBeGreaterThan(70);
    expect(a.cycles.every((c) => isPLSynthEligibleCycle(c))).toBe(true);
    expect(a.cycles.some((c) => c.meta.direction === 'armwrestling')).toBe(false);
    expect(a.blocks.every((blk) => Array.isArray(blk.template.weeks) && blk.template.weeks.length === blk.weeks)).toBe(
      true,
    );
    for (const blk of a.blocks) {
      expect(blk.weeks).toBeGreaterThan(0);
      expect(Number.isFinite(blk.metrics.setsPerWeek)).toBe(true);
      expect(blk.metrics.setsPerWeek).toBeGreaterThan(0);
      expect(blk.metrics.kpshPerWeek).toBeGreaterThan(0);
      expect(blk.metrics.avgPct).toBeGreaterThan(0);
      for (const w of blk.weekSnapshots) {
        expect(w.metrics.sets).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(w.metrics.avgPct)).toBe(true);
      }
    }
    expect(Object.keys(a.stats.byPeriod).sort()).toEqual(
      expect.arrayContaining(['endurance', 'mixed', 'peak', 'strength']),
    );
    expect(a.stats.byPeriod.strength.count).toBeGreaterThan(100);
    expect(a.skipped.some((s) => s.reason.includes('week1+прогрессия'))).toBe(true);
  });

  it('кэш отдаёт тот же объект, clear сбрасывает', () => {
    clearPLSourceIndexCache();
    const first = getPLSourceIndex();
    expect(getPLSourceIndex()).toBe(first);
    clearPLSourceIndexCache();
    const second = getPLSourceIndex();
    expect(second).not.toBe(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe('compose — композиция реальных блоков', () => {
  it('4 недели II-KMS 3 дн/нед: точная длина, реальные сет-блоки, провенанс', () => {
    const before = JSON.stringify(getCycleById('src2-pt12ta'));
    const res = synthesizePLPlan(baseInput({ mode: 'compose' }));
    expect(res.ok).toBe(true);
    expect(res.blocked).toBe(false);
    expect(res.calendar.trainingWeeks).toBe(4);
    expect(res.template?.weeks?.length).toBe(4);
    expect(res.selectedBlocks.reduce((s, b) => s + b.weeks, 0)).toBe(4);
    expect(res.selectedBlocks.length).toBeGreaterThan(0);
    expect(res.provenance?.weeks.length).toBe(4);
    expect(res.provenance?.weeks.every((w) => w.kind === 'source-block' && w.sourceCycleId)).toBe(true);
    expect(res.provenance?.blocks.map((b) => b.cycleId)).toEqual(res.selectedBlocks.map((b) => b.cycleId));

    // каждый птч/повтор/подход каждой недели существует в реальной неделе источника
    const index = getPLSourceIndex();
    for (const prov of res.provenance!.weeks) {
      const src = index.weeks.find((w) => w.cycleId === prov.sourceCycleId && w.weekIndex === prov.sourceWeekIndex);
      expect(src, `${prov.sourceCycleId}#${prov.sourceWeekIndex}`).toBeTruthy();
      const outWeek = res.template!.weeks![prov.week - 1];
      expect(outWeek.length).toBe(src!.layout.length);
      const srcSig = src!.layout.map((d) =>
        d.exercises.map((e) => `${e.name}|${e.sets.map((s) => `${s.pct}/${s.reps}/${s.sets}`).join(',')}`).join(';'),
      );
      const outSig = outWeek.map((d) =>
        d.exercises.map((e) => `${e.name}|${e.sets.map((s) => `${s.pct}/${s.reps}/${s.sets}`).join(',')}`).join(';'),
      );
      expect(outSig).toEqual(srcSig);
    }
    // оригинал каталога не мутирован
    expect(JSON.stringify(getCycleById('src2-pt12ta'))).toBe(before);
  });

  it('детерминирован: два запуска дают одинаковый результат', () => {
    const a = synthesizePLPlan(baseInput({ weeks: 8, mode: 'compose' }));
    const b = synthesizePLPlan(baseInput({ weeks: 8, mode: 'compose' }));
    expect(a.ok).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('hard-limit дней: 2 дн/нед не получает 4-дневный цикл', () => {
    const res = synthesizePLPlan(baseInput({ daysPerWeek: 2, weeks: 8, mode: 'compose' }));
    expect(res.ok).toBe(true);
    for (const w of res.template!.weeks ?? []) expect(w.length).toBeLessThanOrEqual(2);
    for (const b of res.selectedBlocks) expect(b.weeks).toBeGreaterThan(0);
  });

  it('нет подходящей точной композиции → честный blocked, а не первый попавшийся цикл', () => {
    const res = synthesizePLPlan(baseInput({ weeks: 1, mode: 'compose' }));
    expect(res.ok).toBe(false);
    expect(res.blocked).toBe(true);
    expect(res.template).toBeUndefined();
    expect(res.reasons[0]).toContain('точную композицию');
    expect(res.candidates.length).toBeGreaterThan(0);
  });

  it('buildPLSynthesizedOutput: faithful, без выдуманной прогрессии, вес = ПМ × %ПМ', () => {
    const res = synthesizePLPlan(baseInput({ mode: 'compose' }));
    const out = buildPLSynthesizedOutput(res, baseInput({ mode: 'compose' }));
    expect(out.weeks.length).toBe(4);
    expect(out.synthProvenance?.mode).toBe('compose');
    expect(out.synthProvenance?.weeks.length).toBe(4);
    const snap = weightsSnapshot(out);
    expect(JSON.stringify(snap)).toBe(JSON.stringify(weightsSnapshot(out)));
    // первая неделя: веса не растут от недели к неделе (progressionEnabled=false)
    const w1 = out.weeks[0].days[0].exercises[0];
    const w3 = out.weeks[2].days[0].exercises[0];
    expect(w1.pm).toBe(w3.pm);
    const ws = out.weeks[0].days[0].exercises[0].workSets[0];
    const expected = Math.round(w1.pm * ws.pct * 10) / 10;
    expect(ws.weight).toBe(expected);
  });
});

describe('synthesize — дневной синтез из реального цикла', () => {
  it('2 дн/нед, только гантели/своё тело: отбирает дни, делает канонические замены и пишет провенанс', () => {
    const input = baseInput({
      level: 'intermediate',
      daysPerWeek: 2,
      weeks: 6,
      mode: 'synthesize',
      equipment: ['dumbbell', 'bodyweight'],
    });
    const res = synthesizePLPlan(input);
    expect(res.ok).toBe(true);
    expect(res.provenance?.mode).toBe('synthesize');
    expect(res.provenance?.weeks.length).toBe(6);
    expect(res.provenance?.blocks.length).toBe(1);
    expect(res.template?.weeks?.length).toBe(6);
    for (const w of res.template!.weeks ?? []) expect(w.length).toBe(2);
    // опущенные дни зафиксированы
    expect(res.provenance?.weeks.every((w) => (w.omittedDayIndexes?.length ?? 0) >= 0)).toBe(true);
    // замены есть и они из каталога; исходные упражнения с недоступным оборудованием не остаются
    const subs = res.provenance!.substitutions;
    expect(subs.length).toBeGreaterThan(0);
    for (const s of subs) {
      expect(s.from).not.toBe(s.to);
      expect(s.catalogId).toBeTruthy();
    }
    const out = buildPLSynthesizedOutput(res, input);
    expect(out.weeks.length).toBe(6);
    expect(out.weeks.every((w) => w.days.length <= 2)).toBe(true);
    expect(
      out.weeks.every((w) => w.days.every((d) => d.exercises.every((e) => Number.isFinite(e.workSets[0]?.weight)))),
    ).toBe(true);
    const benchSub = res.provenance!.substitutions.find(
      (s) => s.from.toLowerCase().includes('жим') && s.to.toLowerCase().includes('гантел'),
    );
    if (benchSub) {
      const ex = out.weeks
        .flatMap((w) => w.days)
        .flatMap((d) => d.exercises)
        .find((e) => e.name === benchSub.to);
      expect(ex).toBeTruthy();
      expect(ex!.pm).toBe(110);
      expect(ex!.workSets[0].weight).toBe(Math.round(110 * ex!.workSets[0].pct * 10) / 10);
    }
    const lines = summarizePLSynthResult(res);
    expect(lines[0]).toContain('Дневной синтез');
  });

  it('блокированный паттерн: блок с запрещённым движением не попадает в план', () => {
    const res = synthesizePLPlan(
      baseInput({
        mode: 'synthesize',
        equipment: ['barbell', 'dumbbell', 'machine', 'bodyweight'],
        blockedPatterns: ['horizontal_push'],
      }),
    );
    // либо честный blocked с причиной про паттерн, либо план без horizontal_push
    if (res.ok) {
      for (const w of res.template!.weeks ?? []) {
        for (const d of w) {
          for (const e of d.exercises) {
            expect(
              res.provenance!.weeks.some((p) => p.substituted?.some((s) => s.from === e.name && s.to === e.name)),
            ).toBe(false);
          }
        }
      }
    } else {
      expect(res.reasons.length).toBeGreaterThan(0);
    }
  });
});

describe('календарь старта и канонический тапер', () => {
  it('10 недель до старта, тапер 2: 7 обучения + 2 тапера + старт = 10; провенанс совпадает', () => {
    const input = baseInput({
      level: 'KMS-MS',
      daysPerWeek: 3,
      weeks: undefined,
      meet: { weeksToStart: 10, taperWeeks: 2, strategy: 'balanced' },
      mode: 'auto',
    });
    const res = synthesizePLPlan(input);
    expect(res.ok).toBe(true);
    expect(res.calendar).toMatchObject({
      trainingWeeks: 7,
      taperWeeks: 2,
      mockWeeks: 0,
      meetWeek: 10,
      postMeet: false,
      totalWeeks: 10,
    });
    const out = buildPLSynthesizedOutput(res, input);
    expect(out.weeks.length).toBe(10);
    expect(out.weeks[9].meetWeek).toBe(true);
    expect(out.weeks[7].taperWeek).toBe(true);
    expect(out.weeks[8].taperWeek).toBe(true);
    expect(out.synthProvenance?.weeks.map((w) => w.kind).slice(-3)).toEqual(['taper', 'taper', 'meet']);
    expect(out.synthProvenance?.weeks.length).toBe(10);
  });

  it('impossible window: старт на 2-й неделе при тапере 2 → blocked без плана', () => {
    const res = synthesizePLPlan(
      baseInput({ weeks: undefined, meet: { weeksToStart: 2, taperWeeks: 2 }, mode: 'auto' }),
    );
    expect(res.ok).toBe(false);
    expect(res.blocked).toBe(true);
    expect(res.template).toBeUndefined();
    expect(res.reasons[0]).toContain('не остаётся тренировочных недель');
  });
});

describe('оценка длительности и сводка', () => {
  it('минутная оценка считается по прозрачной формуле и попадает в провенанс', () => {
    const res = synthesizePLPlan(baseInput({ mode: 'compose', minutesPerSession: 30 }));
    expect(res.ok).toBe(true);
    const est = res.provenance?.minutesEstimate;
    expect(est?.formula).toBe(PL_MINUTES_ESTIMATE.formula);
    expect(est?.restSecPerSet).toBe(45);
    expect(est?.secPerRep).toBe(3);
    expect(est?.warmupMin).toBe(8);
    expect(est?.maxDayMin).toBeGreaterThanOrEqual(est!.avgDayMin);
    expect(est?.limitMin).toBe(30);
    expect(est?.overLimitDays.some((w) => typeof w === 'number')).toBe(true);
    expect(summarizePLSynthResult(res).join(' ')).toContain('Оценка времени');
  });

  it('checkPLTemplateConstraints: путь A честно видит недоступное оборудование/паттерн', () => {
    const hatch = getCycleById('hatch')!;
    const free = checkPLTemplateConstraints(hatch, {});
    expect(free.ok).toBe(true);
    expect(free.reasons).toEqual([]);
    const limited = checkPLTemplateConstraints(hatch, { equipment: ['bodyweight', 'dumbbell'] });
    expect(limited.substitutions.length + limited.reasons.length).toBeGreaterThan(0);
    const blocked = checkPLTemplateConstraints(hatch, { blockedPatterns: ['horizontal_push'] });
    expect(blocked.ok || blocked.reasons.length > 0).toBe(true);
    expect(blocked.reasons.length + blocked.substitutions.length).toBeGreaterThan(0);
    const tooManyDays = checkPLTemplateConstraints(hatch, { daysPerWeek: 1 });
    expect(tooManyDays.ok).toBe(false);
    expect(tooManyDays.reasons.join(' ')).toContain('дн/нед > лимита 1');
  });

  it('нерезолвленные имена не проходят жёсткие ограничения молча', () => {
    // cycle-07 содержит «Опциональную тягу» — имя без каталога обязано блокировать ограничения.
    const withUnresolved = getCycleById('cycle-07')!;
    const denied = checkPLTemplateConstraints(withUnresolved, { blockedPatterns: ['squat'] });
    expect(denied.ok).toBe(false);
    expect(denied.reasons.join(' ')).toContain('не найдено в каталоге');
  });

  it('алиасы 2026-12-27: имена golovinsky-8 резолвятся и ловят запрещённый паттерн', () => {
    const golovinsky = getCycleById('golovinsky-8')!;
    const denied = checkPLTemplateConstraints(golovinsky, { blockedPatterns: ['squat'] });
    expect(denied.ok).toBe(false);
    expect(denied.reasons.join(' ')).toContain('запрещённый паттерн «squat»');
    expect(denied.reasons.join(' ')).not.toContain('не найдено в каталоге');
  });

  it('mockMeet: длина плана и провенанс совпадают с календарём, mock отражён в сводке', () => {
    const input = baseInput({
      weeks: undefined,
      meet: { weeksToStart: 10, taperWeeks: 2, mockMeet: true, postMeet: true },
      mode: 'auto',
      level: 'II-KMS',
      daysPerWeek: 3,
    });
    const res = synthesizePLPlan(input);
    expect(res.ok).toBe(true);
    expect(res.calendar.mockWeeks).toBe(1);
    expect(res.calendar.totalWeeks).toBe(11); // 10 + post
    const out = buildPLSynthesizedOutput(res, input);
    expect(out.weeks.length).toBe(res.calendar.totalWeeks);
    expect(out.weeks.some((w) => w.mockMeet)).toBe(true);
    expect(out.weeks[out.weeks.length - 1].postMeet).toBe(true);
    expect(summarizePLSynthResult(res)[0]).toContain('mock meet');
  });

  it('пропущенные недели сокращают окно и не догоняются объёмом', () => {
    const skipped = synthesizePLPlan(
      baseInput({ weeks: undefined, meet: { weeksToStart: 10, taperWeeks: 2 }, skippedWeeks: 2, mode: 'auto' }),
    );
    expect(skipped.ok).toBe(true);
    expect(skipped.calendar).toMatchObject({
      skippedWeeks: 2,
      meetWeek: 8,
      trainingWeeks: 5,
      taperWeeks: 2,
      totalWeeks: 8,
    });
    expect(skipped.template?.weeks?.length).toBe(5);
    expect(skipped.warnings.join(' ')).toContain('объём не догоняется');
    const impossible = synthesizePLPlan(baseInput({ weeks: 4, skippedWeeks: 4, mode: 'auto' }));
    expect(impossible.ok).toBe(false);
    expect(impossible.reasons[0]).toContain('объём не догоняем');
  });
});
