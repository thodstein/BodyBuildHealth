/**
 * combat-g6-technique.test.ts — G6: техника отдельно от статуса.
 *
 * `CombatExercise.comment` остаётся статусом (делод/тапер/весогонка/конфликт/
 * щадящий/замена), техника живёт в `technique`. Легаси-планы (comment =
 * `<техника> | <статус>`) читаются каноном `combatStatus`/`combatCue`.
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCombatPlan, cbTechniqueFor, combatCue, combatStatus } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatPrintHtml, buildCombatCsv, combatSetLines } from '../combat-print.engine';
import { buildCombatXlsxBuffer } from '../combat-xlsx.engine';
import { combatPlanToUserProgram } from '../combat-integration.engine';
import type { CombatExercise, CombatPlan } from '../combat.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const START = '2026-01-05';
const mk = (over: Record<string, any> = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      startDate: START,
      ...over,
    } as any),
  );
const allEx = (p: CombatPlan): CombatExercise[] => p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
const withCue = (p: CombatPlan) => allEx(p).filter((e) => !!cbTechniqueFor(e.id));

const isoFromStart = (days: number): string => {
  const d = new Date(`${START}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('G6: статус и техника разведены', () => {
  it('делод: comment = «Делод», technique = канон, подсказка не попала в comment', () => {
    const plan = mk({ weeks: 8 });
    const deload = plan.weeksData.filter((w) => w.deload);
    expect(deload.length).toBeGreaterThan(0);
    const exs = deload.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
    expect(exs.length).toBeGreaterThan(0);
    for (const ex of exs) expect(ex.technique, `${ex.id}`).toBe(cbTechniqueFor(ex.id));
    const status = exs.filter((e) => e.comment === 'Делод');
    expect(status.length).toBeGreaterThan(0);
    for (const ex of status) expect(ex.comment || '').not.toContain(cbTechniqueFor(ex.id)!);
  });

  it('тапер: comment = «Тапер к бою…», technique на месте', () => {
    const plan = mk({ goal: 'camp', weeks: 6, fightDate: isoFromStart(4 * 7 + 5), taperWeeks: 1 });
    const taper = plan.weeksData.filter((w) => w.taper);
    expect(taper.length).toBeGreaterThan(0);
    const status = taper
      .flatMap((w) => w.sessions.flatMap((s) => s.exercises))
      .filter((e) => e.comment?.startsWith('Тапер к бою'));
    expect(status.length).toBeGreaterThan(0);
    for (const ex of status) {
      expect(ex.technique, `${ex.id}`).toBe(cbTechniqueFor(ex.id));
      expect(ex.comment || '').not.toContain(cbTechniqueFor(ex.id)!);
    }
  });

  it('неделя боя (весогонка): comment = «Fight week…», technique на месте', () => {
    const plan = mk({
      weeks: 8,
      goal: 'weight_cut',
      weightCutKg: 5,
      fightDate: isoFromStart(4 * 7 + 5),
      taperWeeks: 1,
    });
    const status = allEx(plan).filter((e) => e.comment?.startsWith('Fight week'));
    expect(status.length).toBeGreaterThan(0);
    for (const ex of status) {
      expect(ex.technique, `${ex.id}`).toBe(cbTechniqueFor(ex.id));
      expect(ex.comment || '').not.toContain(cbTechniqueFor(ex.id)!);
    }
  });

  it('щадящий режим при graded-травме: comment = «Щадящий…», technique на месте', () => {
    const plan = mk({ weeks: 6, injuries: [{ location: 'колено', mode: 'graded', severity: 'medium' }] });
    const status = allEx(plan).filter((e) => e.comment?.startsWith('Щадящий'));
    expect(status.length).toBeGreaterThan(0);
    for (const ex of status) {
      expect(ex.technique, `${ex.id}`).toBe(cbTechniqueFor(ex.id));
      expect(ex.comment || '').not.toContain(cbTechniqueFor(ex.id)!);
    }
  });

  it('конфликт с внезальной: comment = «Снижена интенсивность…», technique на месте', () => {
    const plan = mk({
      weeks: 4,
      outsideLoad: {
        sessionsPerWeek: 5,
        avgDurationMin: 90,
        avgSRPE: 8,
        highIntensityDays: [0, 1, 2, 3, 4, 5, 6],
      },
    });
    const status = allEx(plan).filter((e) => e.comment?.startsWith('Снижена интенсивность'));
    expect(status.length).toBeGreaterThan(0);
    for (const ex of status) {
      expect(ex.technique, `${ex.id}`).toBe(cbTechniqueFor(ex.id));
      expect(ex.comment || '').not.toContain(cbTechniqueFor(ex.id)!);
    }
  });

  it('финализатор добивает technique автодобавкам (ядро/шея/prehab/тест)', () => {
    const plan = mk({ weeks: 8, testWeekEvery: 4 });
    const all = allEx(plan);
    for (const ex of withCue(plan)) expect(ex.technique, `${ex.id}`).toBe(cbTechniqueFor(ex.id));
    // автодобавки ядра/шеи/теста — не пустые подсказки
    for (const id of ['deadbug', 'hollow_hold', 'side_plank', 'neck_harness_ext']) {
      for (const ex of all.filter((e) => e.id === id)) expect(ex.technique, id).toBe(cbTechniqueFor(id));
    }
    const testEx = all.filter((e) => e.provenanceSource === 'combat-test-week');
    expect(testEx.length).toBeGreaterThan(0);
    for (const ex of testEx) expect(ex.technique).toBe(cbTechniqueFor(ex.id));
  });

  it('ни один статус не содержит собственной подсказки', () => {
    const plan = mk({ weeks: 6, goal: 'camp', fightDate: isoFromStart(4 * 7 + 5), taperWeeks: 1 });
    for (const ex of withCue(plan)) {
      expect(ex.comment || '', `${ex.id}: ${ex.comment}`).not.toContain(cbTechniqueFor(ex.id)!);
    }
  });
});

describe('G6: легаси-планы (comment = «техника | статус»)', () => {
  const legacyClone = (plan: CombatPlan): CombatPlan => {
    const copy: CombatPlan = JSON.parse(JSON.stringify(plan));
    for (const ex of allEx(copy)) {
      const cue = cbTechniqueFor(ex.id);
      if (!cue) continue;
      delete ex.technique;
      ex.comment = ex.comment ? `${cue} | ${ex.comment}` : `${cue} | Rest-pause: legacy`;
    }
    return copy;
  };

  it('combatCue отдаёт технику, combatStatus снимает префикс техники', () => {
    const plan = mk({ weeks: 2 });
    const legacy = legacyClone(plan);
    for (const ex of withCue(legacy)) {
      expect(combatCue(ex)).toBe(cbTechniqueFor(ex.id));
      expect(combatStatus(ex)).not.toContain(cbTechniqueFor(ex.id)!);
    }
    const bench = allEx(legacy).find((e) => e.id === 'bench_bar');
    expect(bench, 'жим в плане').toBeTruthy();
    expect(combatStatus(bench!)).toContain('Rest-pause: legacy');
    // comment ровно техника → статуса нет
    expect(combatStatus({ id: 'bench_bar', comment: cbTechniqueFor('bench_bar') })).toBeUndefined();
    expect(combatStatus({ id: 'bench_bar', comment: undefined })).toBeUndefined();
    // новый план: техника в поле, статус не тронут
    expect(combatStatus({ id: 'bench_bar', comment: 'Делод', technique: 'своя' })).toBe('Делод');
    expect(combatCue({ id: 'bench_bar', technique: 'своя' })).toBe('своя');
  });

  it('легаси comment «<cue> | Тапер к бою»: финализация переносит cue и снимает префикс', () => {
    const legacy: CombatPlan = JSON.parse(JSON.stringify(mk({ weeks: 2 })));
    const target = allEx(legacy).find((e) => !!cbTechniqueFor(e.id))!;
    const cue = cbTechniqueFor(target.id)!;
    delete target.technique;
    target.comment = `${cue} | Тапер к бою`;

    const once = finalizeCombatPlan(legacy);
    const after = allEx(once).find((e) => e.id === target.id && e.comment === 'Тапер к бою');
    expect(after, 'статус без префикса техники').toBeTruthy();
    expect(after!.technique).toBe(cue);
    expect(after!.comment).toBe('Тапер к бою');

    // повторная финализация не возвращает cue в comment (без двойной подсказки)
    const twice = finalizeCombatPlan(JSON.parse(JSON.stringify(once)));
    const again = allEx(twice).find((e) => e.id === target.id && e.comment === 'Тапер к бою');
    expect(again).toBeTruthy();
    expect(again!.technique).toBe(cue);
    expect(allEx(twice).some((e) => e.comment?.includes(cue) && e.comment.includes('Тапер к бою'))).toBe(false);
  });

  it('печать легаси-плана: техника в колонке «Техника», статус — в «Комментарий»', () => {
    const legacy = legacyClone(mk({ weeks: 2 }));
    const html = buildCombatPrintHtml(legacy);
    expect(html).toContain('Техника');
    expect(html).toContain('Комментарий');
    expect(html).toContain(cbTechniqueFor('bench_bar')!);
    // техника больше не печатается строкой статуса
    const status = combatStatus(allEx(legacy).find((e) => e.id === 'bench_bar')!)!;
    expect(status).toContain('Rest-pause: legacy');
    expect(html).toContain('Rest-pause: legacy');
  });
});

describe('G6: печать/CSV/экспорт', () => {
  it('печать: техника и по-сетовые строки (вес×повт RIR, холд)', () => {
    const plan = mk({ weeks: 4 });
    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('Техника');
    expect(html).toContain('Комментарий');
    const ex = withCue(plan).find((e) => e.workSets.length > 0);
    expect(ex, 'упражнение с подсказкой и сетами').toBeTruthy();
    expect(html).toContain(cbTechniqueFor(ex!.id)!);
    const ws = ex!.workSets[0];
    expect(html).toContain(`${ws.weight}×${ws.reps} RIR${ws.rir}`);
    const held = allEx(plan).find((e) => e.holdSeconds != null || e.workSets.some((s) => s.holdSeconds != null));
    expect(held, 'изометрия в плане').toBeTruthy();
    expect(html).toMatch(/холд \d+с/);
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('[object Object]');
  });

  it('CSV: колонка technique — последняя; статус остаётся в comment', () => {
    const plan = mk({ weeks: 2 });
    const csv = buildCombatCsv(plan);
    const header = csv.split('\n')[0];
    expect(header.endsWith(',technique')).toBe(true);
    expect(header).toContain('comment');
    const benchLine = csv.split('\n').find((line) => line.includes('Жим лёжа') && !line.startsWith('week'));
    expect(benchLine).toBeTruthy();
    expect(benchLine).toContain(cbTechniqueFor('bench_bar')!);
  });

  it('легаси-холд: top-level holdSeconds печатается в по-сетовых строках', () => {
    // P3 review: старый план нёс холд только на упражнении, сеты — без него
    const legacy = {
      id: 'neck_isometric_side',
      name: 'Изометрия боковая',
      sets: 2,
      reps: '1',
      holdSeconds: 20,
      weight: 0,
      workSets: [
        { reps: 1, rir: 2, weight: 0 },
        { reps: 1, rir: 2, weight: 0 },
      ],
    } as unknown as CombatExercise;
    const lines = combatSetLines(legacy);
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).toContain('холд 20с');
    // холд СЕТА приоритетнее верхнеуровневого
    const perSet = {
      ...legacy,
      workSets: [{ reps: 1, rir: 2, weight: 0, holdSeconds: 30 }],
    } as unknown as CombatExercise;
    expect(combatSetLines(perSet)[0]).toContain('холд 30с');
    // нет сетов — fallback sets×reps с холдом
    const noSets = { ...legacy, workSets: [] } as unknown as CombatExercise;
    expect(combatSetLines(noSets)).toEqual(['2×1 холд 20с']);
  });

  it('бинарный XLSX: колонка «Подходы» с по-сетовым текстом и холдом', () => {
    const plan = mk({ weeks: 2 });
    const wb = XLSX.read(buildCombatXlsxBuffer(plan), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1 }) as any[][];
    expect(String(rows[0][8])).toBe('Подходы');
    const bench = allEx(plan).find((e) => e.id === 'bench_bar');
    expect(bench, 'жим в плане').toBeTruthy();
    const ws = bench!.workSets[0];
    const benchRow = rows.find((r) => String(r[5]) === 'Жим лёжа');
    expect(benchRow, 'строка жима в бинарном файле').toBeTruthy();
    expect(String(benchRow![8]).split('\n')[0]).toBe(`${ws.weight}×${ws.reps} RIR${ws.rir}`);
    const held = allEx(plan).find((e) => e.workSets.some((s) => s.holdSeconds != null));
    expect(held, 'изометрия в плане').toBeTruthy();
    const holdSec = held!.workSets.find((s) => s.holdSeconds != null)!.holdSeconds;
    expect(
      rows.filter((r) => String(r[5]) === held!.name).some((r) => String(r[8]).includes(`холд ${holdSec}с`)),
      'холд в колонке «Подходы»',
    ).toBe(true);
  });

  it('интеграция: note блока = техника · статус', () => {
    const plan = mk({ weeks: 8 });
    const prog: any = combatPlanToUserProgram(plan);
    const blocks = prog.combat.weeks.flatMap((w: any) => w.sessions.flatMap((s: any) => s.blocks));
    const bench = blocks.find((b: any) => b.exerciseName === 'Жим лёжа');
    expect(bench).toBeTruthy();
    expect(bench.note).toBe(cbTechniqueFor('bench_bar'));
    // статус (делод) идёт вторым, через ·
    const deloadBlock = blocks.find((b: any) => String(b.note || '').startsWith(cbTechniqueFor('bench_bar')! + ' · '));
    expect(deloadBlock, 'делод-статус в note').toBeTruthy();
    expect(String(deloadBlock.note)).toContain('Делод');
  });
});

describe('G6: замена упражнения — техника нового', () => {
  it('CombatConstructor после ex.id = newId ставит cbTechniqueFor(newId)', () => {
    const src = readFileSync(resolve(__dirname, '../../../ui/screens/combat/CombatConstructor.tsx'), 'utf8');
    expect(src).toContain('cbTechniqueFor');
    expect(src).toMatch(/ex\.id = newId;[\s\S]{0,220}ex\.technique = cbTechniqueFor\(newId\)/);
    // след замены остаётся статусом
    expect(src).toContain('↻ Замена');
  });

  it('cbTechniqueFor: известный id → подсказка, неизвестный → undefined', () => {
    expect(cbTechniqueFor('bench_bar')).toContain('Жим');
    expect(cbTechniqueFor('nope_unknown')).toBeUndefined();
  });
});
