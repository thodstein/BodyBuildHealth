/**
 * ss-w23-plan-source-build.test.ts — W2A-2 (TP-C-01 / TP-C-02 / TP-C-10 / TP-M-6 / TP-B-12):
 * интеграция plan.source / inputSnapshotHash / детерминированного plan.id / HRV-снимка
 * в builder, cycle-to-plan, worker, finalize-report и экспорт (печать/XLSX/ICS/Telegram).
 *
 * Покрывает:
 *  - builder: одинаковый вход → одинаковый id/hash/source; workMode/порядок ключей/undefined не влияют;
 *    разные параметры → другой hash/id; source.path='builder', origin='builder', hash===hashInputSnapshot(input);
 *  - HRV: hrvHistory в input меняет recovery/rationale; localStorage['he_hrv_log'] больше не влияет;
 *  - cycle-to-plan: source.path='catalog', origin template/adapted, adaptations from→to/kind,
 *    programId/title/provenance/mode, faithful/adapt, opts.planId, детерминированный id;
 *  - worker=sync байт-в-байт (с hrvHistory, без snapshot; generatedBy не различается);
 *  - export: print/XLSX/ICS/Telegram содержат provenance (legacy-подпись) и «Режим мастера» при workMode;
 *    CSV ровно 16 колонок без provenance; share-hash не зависит от source/workMode;
 *  - finalize report содержит provenance, finalize не теряет source/id;
 *  - source-guard: в builder/cycle-to-plan нет localStorage/he_hrv_log/Date.now/Math.random.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSXNS from 'xlsx';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { handleStrengthSportWorkerRequest } from '../strength-sport-build-worker-handler';
import {
  buildDeterministicPlanId,
  formatPlanSourceText,
  hashInputSnapshot,
} from '../strength-sport-plan-source.engine';
import { buildStrengthSportReport, finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import {
  buildStrengthCsv,
  buildStrengthDigestWithHash,
  buildStrengthIcs,
  buildStrengthPrintHtml,
  buildStrengthShareHash,
  buildStrengthTelegramUrl,
  buildStrengthXlsxBuffer,
  buildStrengthXlsxHtml,
} from '../strength-sport-export';
import { CYCLES_GUIDE_NOT_STATED_SOURCE, CYCLES_GUIDE_SOURCE_MAP } from '../strength-sport-cycles-guide.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 80,
  yokeWalk: 220,
  farmersWalk: 150,
  atlasStone: 110,
};

const BUILDER_INPUT: StrengthSportInput = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  workMax: { ...WM },
};

const HRV_DANGEROUS = [60, 60, 60, 60, 60, 60, 60, 30];
const HRV_OBJECTS = JSON.stringify(
  HRV_DANGEROUS.map((hrvMs, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, hrvMs })),
);

const CYCLE_INPUT = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 8,
  daysPerWeek: 5,
  workMax: { ...WM },
  startDate: '2027-01-04',
} as unknown as StrengthSportInput;

function clonePlan(plan: StrengthSportPlan): StrengthSportPlan {
  return JSON.parse(JSON.stringify(plan)) as StrengthSportPlan;
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('W2A-2 builder: детерминированный id, source и хэш входа', () => {
  it('одинаковый вход → одинаковые id, inputSnapshotHash и source (без времени/случайности)', () => {
    const input = clonePlain(BUILDER_INPUT);
    const p1 = buildStrengthSportPlan(input);
    const p2 = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));

    expect(p1.id).toBe(p2.id);
    expect(p1.source).toEqual(p2.source);
    expect(p1.source?.path).toBe('builder');
    expect(p1.source?.origin).toBe('builder');
    expect(p1.id).toMatch(/^ss_builder_[a-z0-9]+$/);
    expect(p1.id).toBe(buildDeterministicPlanId({ path: 'builder', inputHash: p1.source!.inputSnapshotHash }));
    expect(p1.source?.inputSnapshotHash).toBe(hashInputSnapshot(input));
    expect(p1.source?.engineGenerated).toEqual(expect.arrayContaining(['warmup', 'rest', 'tempo']));
    expect(p1.source?.generatedBy).toBeUndefined();
  });

  it('порядок ключей, workMode и undefined-поля не меняют hash/id/source/контент', () => {
    const baseInput = clonePlain(BUILDER_INPUT);
    const a: any = { ...baseInput, workMode: 'quick' };
    const b: any = {
      garbageUndefined: undefined,
      workMode: 'pro',
      ...Object.fromEntries(
        Object.entries(baseInput)
          .reverse()
          .map(([k, v]) => [k, k === 'workMax' ? reverseKeys(v as Record<string, unknown>) : v]),
      ),
    };
    const pa = buildStrengthSportPlan(a);
    const pb = buildStrengthSportPlan(b);

    expect(pa.id).toBe(pb.id);
    expect(pa.source).toEqual(pb.source);
    expect(pa.source?.inputSnapshotHash).toBe(pb.source?.inputSnapshotHash);
    expect(pa.source?.inputSnapshotHash).toBe(
      hashInputSnapshot({ ...BUILDER_INPUT, workMode: 'quick', garbageUndefined: undefined } as any),
    );
    expect(pa.weeksData).toEqual(pb.weeksData);
    expect(pa.rationale).toEqual(pb.rationale);
    // workMode сохраняется в inputSnapshot (метаданные UI), но не в hash/id.
    expect(pa.inputSnapshot?.workMode).toBe('quick');
    expect(pb.inputSnapshot?.workMode).toBe('pro');
  });

  it('разные параметры → разные hash и id', () => {
    const base = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const moreWeeks = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), weeks: 6 });
    const heavier = buildStrengthSportPlan({
      ...clonePlain(BUILDER_INPUT),
      workMax: { ...BUILDER_INPUT.workMax, snatch: 85 },
    });
    const strongman = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), mode: 'strongman', goal: 'peaking' });

    for (const other of [moreWeeks, heavier, strongman]) {
      expect(other.source?.inputSnapshotHash).not.toBe(base.source?.inputSnapshotHash);
      expect(other.id).not.toBe(base.id);
    }
  });

  it('builder не мутирует вход, хэш считается по исходному входу, inputSnapshot хранит копию', () => {
    const input = clonePlain(BUILDER_INPUT) as any;
    input.workMode = 'normal';
    const before = JSON.stringify(input);
    const plan = buildStrengthSportPlan(input);

    expect(JSON.stringify(input)).toBe(before);
    expect(plan.source?.inputSnapshotHash).toBe(hashInputSnapshot(input));
    expect(plan.inputSnapshot?.workMode).toBe('normal');
    expect(plan.inputSnapshot).not.toBe(input);
    expect(plan.inputSnapshot?.workMax).toEqual(input.workMax);
  });
});

describe('W2A-2 HRV-снимок входа (TP-B-12)', () => {
  it('hrvHistory ≥7 значений (опасная зона) меняет recovery/budget/rationale, вес не автоправляется', () => {
    const without = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const withHrv = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), hrvHistory: [...HRV_DANGEROUS] });

    expect(withHrv.source?.inputSnapshotHash).not.toBe(without.source?.inputSnapshotHash);
    expect(withHrv.id).not.toBe(without.id);
    expect(withHrv.rationale.join('\n')).toMatch(/Recovery ×0\.85/);
    expect(without.rationale.join('\n')).not.toMatch(/Recovery ×0\.85/);
    expect(withHrv.weeklyBudget).toBeLessThan(without.weeklyBudget!);
    expect(withHrv.inputSnapshot?.hrvHistory).toEqual(HRV_DANGEROUS);
    // HRV — только recovery-множитель, веса не переписываются задним числом.
    expect(firstWeight(withHrv)).toBe(firstWeight(without));
    expect(firstWeight(withHrv)).toBeGreaterThan(0);
  });

  it('hrvHistory <7 значений или мусор игнорируется (как раньше)', () => {
    const base = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const short = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), hrvHistory: [60, 60, 60] });
    const junk = buildStrengthSportPlan({
      ...clonePlain(BUILDER_INPUT),
      hrvHistory: [60, NaN, -5, 0, 60, 60, 60, 60] as number[],
    });
    // 4 валидных значения < 7 → без изменения recovery (но сам снимок входа входит в hash).
    expect(short.rationale.join('\n')).not.toMatch(/Recovery ×0\.85/);
    expect(junk.rationale.join('\n')).not.toMatch(/Recovery ×0\.85/);
    expect(base.rationale.join('\n')).toBe(short.rationale.join('\n'));
  });

  it('localStorage he_hrv_log больше не влияет на builder (только hrvHistory из input)', () => {
    const baseline = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    localStorage.setItem('he_hrv_log', HRV_OBJECTS);
    const withLs = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    localStorage.removeItem('he_hrv_log');

    expect(JSON.stringify(withLs)).toBe(JSON.stringify(baseline));
    expect(withLs.source?.inputSnapshotHash).toBe(baseline.source?.inputSnapshotHash);

    // Через hrvHistory эффект воспроизводится.
    const viaInput = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), hrvHistory: [...HRV_DANGEROUS] });
    expect(viaInput.rationale.join('\n')).toMatch(/Recovery ×0\.85/);
  });
});

describe('W2A-2 worker = sync parity', () => {
  it('handleStrengthSportWorkerRequest без snapshot === buildStrengthSportPlan (id/source байт-в-байт), hrvHistory учитывается', () => {
    const input: StrengthSportInput = {
      ...clonePlain(BUILDER_INPUT),
      workMode: 'normal',
      hrvHistory: [...HRV_DANGEROUS],
    };
    const direct = buildStrengthSportPlan(clonePlain(input));
    const res = handleStrengthSportWorkerRequest({ kind: 'build', input: clonePlain(input) }, {});

    expect(res.plan.id).toBe(direct.id);
    expect(res.plan.source).toEqual(direct.source);
    expect(res.plan.source?.generatedBy).toBeUndefined();
    expect(JSON.stringify(res.plan)).toBe(JSON.stringify(direct));
    expect(res.plan.rationale.join('\n')).toMatch(/Recovery ×0\.85/);

    // Снимок legacy-хранилища не меняет результат сборки.
    localStorage.setItem('he_hrv_log', '[]');
    const withSnap = handleStrengthSportWorkerRequest(
      { kind: 'build', input: clonePlain(input) },
      { he_hrv_log: null },
    );
    expect(JSON.stringify(withSnap.plan)).toBe(JSON.stringify(direct));
    localStorage.removeItem('he_hrv_log');
  });

  it('worker без hrvHistory не получает HRV из глобального localStorage', () => {
    localStorage.setItem('he_hrv_log', HRV_OBJECTS);
    const direct = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const res = handleStrengthSportWorkerRequest({ kind: 'build', input: clonePlain(BUILDER_INPUT) }, {});
    localStorage.removeItem('he_hrv_log');

    expect(JSON.stringify(res.plan)).toBe(JSON.stringify(direct));
    expect(res.plan.rationale.join('\n')).not.toMatch(/Recovery ×0\.85/);
  });
});

describe('W2A-2 cycle-to-plan: source, provenance, mode, adapted', () => {
  it('чистый профиль: origin template, programId/title/version/provenance/mode, детерминированный id', () => {
    const p1 = buildSSCyclePlan('ss-ta-general-8', clonePlain(CYCLE_INPUT), { cycleMode: 'faithful' });
    const p2 = buildSSCyclePlan('ss-ta-general-8', clonePlain(CYCLE_INPUT), { cycleMode: 'faithful' });
    const src = p1.source!;
    const expectedProv = CYCLES_GUIDE_SOURCE_MAP['ss-ta-general-8'];

    expect(p1.id).toBe(p2.id);
    expect(p1.id).toMatch(/^ss_catalog_[a-z0-9]+$/);
    expect(src.path).toBe('catalog');
    expect(src.origin).toBe('template');
    expect(src.programId).toBe('ss-ta-general-8');
    expect(src.programTitle).toBeTruthy();
    expect(src.programVersion).toBe('v1');
    expect(src.mode).toBe('faithful');
    expect(src.provenance?.sourceStatus).toBe(expectedProv.sourceStatus);
    expect(src.provenance?.sourceLine).toBe(expectedProv.sourceLine);
    expect(src.provenance?.sourceKind).toBe('open_template');
    expect(src.adaptations).toBeUndefined();
    expect(src.engineGenerated).toEqual(expect.arrayContaining(['warmup', 'rest', 'tempo']));
    expect(src.generatedBy).toBeUndefined();
    expect(p1.id).toBe(buildDeterministicPlanId({ path: 'catalog', inputHash: src.inputSnapshotHash }));
    expect(p1.source).toEqual(p2.source);
  });

  it('excludedExercises → origin adapted, adaptations содержат from→to/kind/reason', () => {
    const input = { ...clonePlain(CYCLE_INPUT), excludedExercises: ['back_squat'] } as StrengthSportInput;
    const plan = buildSSCyclePlan('ss-ta-general-8', input, { cycleMode: 'faithful' });
    const src = plan.source!;

    expect(src.origin).toBe('adapted');
    expect(src.path).toBe('catalog');
    expect(src.adaptations && src.adaptations.length).toBeGreaterThan(0);
    const swap = src.adaptations!.find((a) => a.fromId === 'back_squat');
    expect(swap).toBeTruthy();
    expect(swap!.toId).toBeTruthy();
    expect(swap!.toId).not.toBe('back_squat');
    expect(typeof swap!.kind).toBe('string');
    expect(swap!.reason).toBeTruthy();
    expect(['safety_swap', 'exclusion_swap', 'mobility_swap', 'equipment_fallback']).toContain(swap!.kind);
    expect(plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)))).not.toContain(
      'back_squat',
    );
    // id и hash отличаются от неадаптированного плана.
    const clean = buildSSCyclePlan('ss-ta-general-8', clonePlain(CYCLE_INPUT), { cycleMode: 'faithful' });
    expect(plan.id).not.toBe(clean.id);
    expect(src.inputSnapshotHash).not.toBe(clean.source?.inputSnapshotHash);
  });

  it('hard-травма: адаптация → origin adapted/safety_swap; блокировка → throw без source', () => {
    const input = {
      ...clonePlain(CYCLE_INPUT),
      injuries: [{ location: 'knee', exclude: true }],
    } as StrengthSportInput;
    let plan: StrengthSportPlan | null = null;
    let err: Error | null = null;
    try {
      plan = buildSSCyclePlan('ss-ta-general-8', input, { cycleMode: 'faithful' });
    } catch (e) {
      err = e as Error;
    }
    if (plan) {
      expect(plan.source?.origin).toBe('adapted');
      expect(plan.source?.adaptations?.some((a) => a.kind === 'safety_swap')).toBe(true);
      expect(plan.source?.adaptations?.every((a) => !!a.fromId && !!a.toId)).toBe(true);
    } else {
      expect(err?.message || '').toMatch(/несовместим с профилем|травм|замена/i);
      expect(err?.message || '').not.toContain('ss_catalog_');
    }
  });

  it('faithful/adapt: mode в source, разные режимы → разные hash/id; opts.planId переопределяет id', () => {
    const faithful = buildSSCyclePlan('ss-ta-general-8', clonePlain(CYCLE_INPUT), { cycleMode: 'faithful' });
    const adapt = buildSSCyclePlan('ss-ta-general-8', clonePlain(CYCLE_INPUT), { cycleMode: 'adapt' });

    expect(faithful.source?.mode).toBe('faithful');
    expect(adapt.source?.mode).toBe('adapt');
    expect(faithful.source?.inputSnapshotHash).not.toBe(adapt.source?.inputSnapshotHash);
    expect(faithful.id).not.toBe(adapt.id);
    expect(formatPlanSourceText(faithful.source)).toContain('режим faithful');
    expect(formatPlanSourceText(adapt.source)).toContain('режим adapt');

    const custom = buildSSCyclePlan('ss-ta-general-8', clonePlain(CYCLE_INPUT), {
      cycleMode: 'faithful',
      planId: '  ext-plan-1  ',
    });
    expect(custom.id).toBe('ext-plan-1');
    expect(custom.source?.inputSnapshotHash).toBe(faithful.source?.inputSnapshotHash);
  });

  it('цикл без источника в карте гида → not_stated + CYCLES_GUIDE_NOT_STATED_SOURCE', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-peak-4',
      { ...clonePlain(CYCLE_INPUT), weeks: 4, daysPerWeek: 5 } as StrengthSportInput,
      { cycleMode: 'faithful' },
    );
    expect(plan.source?.programId).toBe('ss-ta-peak-4');
    expect(plan.source?.provenance?.sourceStatus).toBe('not_stated');
    expect(plan.source?.provenance?.sourceLine).toBe(CYCLES_GUIDE_NOT_STATED_SOURCE);
    expect(plan.source?.provenance?.sourceKind).toBe('not_stated');
    expect(formatPlanSourceText(plan.source)).toContain('источник: не указан');
  });

  it('разные шаблоны с одинаковым входом получают разные детерминированные id', () => {
    const a = buildSSCyclePlan('ss-ta-general-8', clonePlain({ ...CYCLE_INPUT, weeks: 8, daysPerWeek: 5 }) as any, {
      cycleMode: 'faithful',
    });
    const b = buildSSCyclePlan('ss-ta-base-6', clonePlain({ ...CYCLE_INPUT, weeks: 8, daysPerWeek: 5 }) as any, {
      cycleMode: 'faithful',
    });
    expect(a.source?.programId).not.toBe(b.source?.programId);
    expect(a.source?.inputSnapshotHash).not.toBe(b.source?.inputSnapshotHash);
    expect(a.id).not.toBe(b.id);
  });
});

describe('W2A-2 export/finalize provenance (TP-C-02 / TP-C-10 / TP-M-6)', () => {
  it('печать: блок data-print="provenance" с текстом источника; legacy → «Происхождение не записано»', () => {
    const plan = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('data-print="provenance"');
    expect(html).toContain(formatPlanSourceText(plan.source));
    expect(html).not.toContain('Режим мастера:');

    const legacy = clonePlan(plan);
    delete legacy.source;
    const legacyHtml = buildStrengthPrintHtml(legacy);
    expect(legacyHtml).toContain('Происхождение не записано (старый план)');
  });

  it('печать: «Режим мастера» только при inputSnapshot.workMode (Быстрый/Обычный/Про)', () => {
    const plan = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const labels: Array<[string, string]> = [
      ['quick', 'Быстрый'],
      ['normal', 'Обычный'],
      ['pro', 'Про'],
    ];
    for (const [wm, label] of labels) {
      const p = clonePlan(plan);
      p.inputSnapshot = { ...(p.inputSnapshot as any), workMode: wm as any };
      const html = buildStrengthPrintHtml(p);
      expect(html).toContain(`Режим мастера:</b> ${label}`);
    }
  });

  it('XLSX: 4-й лист «Происхождение» + 5-й «Пояснения» (3 существующих листа не сломаны) + режим мастера при workMode', () => {
    const plan = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), workMode: 'pro' } as StrengthSportInput);
    const wb = XLSX.read(buildStrengthXlsxBuffer(plan), { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика', 'Происхождение', 'Пояснения']);
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['Происхождение'], { header: 1, defval: '' });
    const flat = rows.map((r) => r.join(' | ')).join('\n');
    expect(flat).toContain('Происхождение');
    expect(flat).toContain(formatPlanSourceText(plan.source));
    expect(rows.some((r) => r[0] === 'Режим мастера' && r[1] === 'Про')).toBe(true);

    // Без workMode строки режима нет; legacy → legacy-подпись.
    const noMode = clonePlan(plan);
    noMode.inputSnapshot = { ...(noMode.inputSnapshot as any) };
    delete (noMode.inputSnapshot as any).workMode;
    const wb2 = XLSX.read(buildStrengthXlsxBuffer(noMode), { type: 'array' });
    const rows2: any[][] = XLSX.utils.sheet_to_json(wb2.Sheets['Происхождение'], { header: 1, defval: '' });
    expect(rows2.flat().join('\n')).not.toContain('Режим мастера');

    const legacy = clonePlan(noMode);
    delete legacy.source;
    const wb3 = XLSX.read(buildStrengthXlsxBuffer(legacy), { type: 'array' });
    const rows3: any[][] = XLSX.utils.sheet_to_json(wb3.Sheets['Происхождение'], { header: 1, defval: '' });
    expect(rows3.flat().join('\n')).toContain('Происхождение не записано (старый план)');
  });

  it('HTML-XLS: provenance-блок вне таблицы (16 колонок целы) и строка режима мастера', () => {
    const plan = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), workMode: 'quick' } as StrengthSportInput);
    const html = buildStrengthXlsxHtml(plan);
    expect(html).toContain('data-xlsx-provenance="1"');
    expect(html).toContain(formatPlanSourceText(plan.source));
    expect(html).toContain('Режим мастера:</b> Быстрый');
    const mainStart = html.indexOf('<table border="1">');
    const mainTable = html.slice(mainStart, html.indexOf('</table>', mainStart));
    expect((mainTable.match(/<th /g) || []).length).toBe(16);
    expect(html).toContain('data-xlsx-explanations="1"');

    const noMode = clonePlan(plan);
    delete (noMode.inputSnapshot as any).workMode;
    const htmlNoMode = buildStrengthXlsxHtml(noMode);
    expect(htmlNoMode).not.toContain('Режим мастера');
    expect(htmlNoMode).toContain('data-xlsx-provenance="1"');
  });

  it('ICS: DESCRIPTION содержит происхождение (source/legacy-подпись)', () => {
    const plan = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), weeks: 2, startDate: '2027-01-04' });
    const ics = buildStrengthIcs(plan, undefined, new Date('2026-12-18T01:02:03.000Z'));
    expect(ics).toContain('Происхождение: сгенерировано движком');
    expect(ics).toContain(plan.source!.inputSnapshotHash);

    const legacy = clonePlan(plan);
    delete legacy.source;
    const legacyIcs = buildStrengthIcs(legacy, undefined, new Date('2026-12-18T01:02:03.000Z'));
    expect(legacyIcs).toContain('Происхождение не записано (старый план)');
  });

  it('Telegram/дайджест: строка происхождения + режим мастера; share-hash не зависит от source/workMode', () => {
    const plan = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), workMode: 'pro' } as StrengthSportInput);
    const digest = buildStrengthDigestWithHash(plan);
    expect(digest).toContain(formatPlanSourceText(plan.source));
    expect(digest).toContain('Режим мастера: Про');
    expect(digest).toContain('#strength-');

    const decodedUrl = decodeURIComponent(buildStrengthTelegramUrl(plan));
    expect(decodedUrl).toContain(formatPlanSourceText(plan.source));
    expect(decodedUrl).toContain('Режим мастера: Про');

    // Legacy → честная подпись, режима мастера нет.
    const legacy = clonePlan(plan);
    delete legacy.source;
    delete (legacy.inputSnapshot as any).workMode;
    const legacyDigest = buildStrengthDigestWithHash(legacy);
    expect(legacyDigest).toContain('Происхождение не записано (старый план)');
    expect(legacyDigest).not.toContain('Режим мастера');

    // Алгоритм share-hash не зависит от source/workMode (digest-база прежняя).
    expect(buildStrengthShareHash(legacy)).toBe(buildStrengthShareHash(plan));
    const sameContentOtherSource = clonePlan(legacy);
    sameContentOtherSource.source = plan.source;
    expect(buildStrengthShareHash(sameContentOtherSource)).toBe(buildStrengthShareHash(plan));
  });

  it('CSV остаётся ровно 16 колонок байт-в-байт и без provenance', () => {
    const plan = buildStrengthSportPlan({ ...clonePlain(BUILDER_INPUT), workMode: 'quick' } as StrengthSportInput);
    const legacy = clonePlan(plan);
    delete legacy.source;
    delete (legacy.inputSnapshot as any).workMode;
    const csv = buildStrengthCsv(plan);
    expect(csv).toBe(buildStrengthCsv(legacy));
    expect(csv).not.toContain('Происхождение');
    const lines = csv.split('\n');
    expect(lines[0].split(';')).toHaveLength(16);
    for (const line of lines.slice(1)) expect(line.split(';')).toHaveLength(16);
  });

  it('finalize: report содержит происхождение; finalize не теряет id/source', () => {
    const plan = buildStrengthSportPlan(clonePlain(BUILDER_INPUT));
    const id = plan.id;
    const sourceJson = JSON.stringify(plan.source);
    const report = buildStrengthSportReport(plan);
    expect(report).toContain(formatPlanSourceText(plan.source));

    const legacy = clonePlan(plan);
    delete legacy.source;
    expect(buildStrengthSportReport(legacy)).toContain('Происхождение не записано (старый план)');

    const fin = finalizeStrengthSportPlan(structuredClone(plan));
    expect(fin.id).toBe(id);
    expect(JSON.stringify(fin.source)).toBe(sourceJson);
  });

  it('formatPlanSourceText: legacy → «Происхождение не записано (старый план)»', () => {
    expect(formatPlanSourceText(undefined)).toBe('Происхождение не записано (старый план)');
  });
});

describe('W2A-2 source-guard: build path без localStorage/времени/случайности', () => {
  const ROOT = resolve(__dirname, '..');

  it('builder и cycle-to-plan не содержат localStorage/he_hrv_log/Date.now/Math.random', () => {
    for (const file of ['strength-sport-builder.engine.ts', 'strength-sport-ss-cycle-to-plan.engine.ts']) {
      const src = readFileSync(resolve(ROOT, file), 'utf8');
      expect(src, `${file}: localStorage`).not.toMatch(/localStorage|he_hrv_log/);
      expect(src, `${file}: Date.now`).not.toMatch(/Date\.now\s*\(/);
      expect(src, `${file}: Math.random`).not.toMatch(/Math\.random\s*\(/);
    }
  });
});

function clonePlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function reverseKeys(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).reverse()) out[key] = value[key];
  return out;
}

function firstWeight(plan: StrengthSportPlan): number {
  for (const w of plan.weeksData) {
    for (const s of w.sessions) {
      for (const e of s.exercises) {
        for (const ws of e.workSets || []) if (ws.weight > 0) return ws.weight;
      }
    }
  }
  return 0;
}
