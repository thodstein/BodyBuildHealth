/**
 * combat-g5-warmup.test.ts — G5: сессионная разминка.
 *
 * Разминка живёт на уровне СЕССИИ (`CombatSession.warmup`), а не в exercises:
 * не входит в сеты, бюджет и объём, не меняет totalSets/tonnage/durationMin.
 * Прикрепляется финализатором один раз (идемпотентно) после тестовой недели и
 * чек-ина готовности, до пересчёта агрегатов.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSXNS from 'xlsx';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatWarmup, formatCombatWarmup } from '../combat-warmup.engine';
import { recomputeSessionDuration, recomputeWeekAggregates } from '../combat-trim';
import { buildCombatPrintHtml } from '../combat-print.engine';
import { buildCombatXlsxHtml, buildCombatXlsxBuffer } from '../combat-xlsx.engine';
import { combatPlanToUserProgram } from '../combat-integration.engine';
import { COMBAT_TEST_SESSION_TAG } from '../combat-test-week';
import type { CombatSession } from '../combat.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const mk = (over: Record<string, any> = {}) =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      bodyweight: 80,
      startDate: '2026-01-05',
      ...over,
    } as any),
  );

const sessionsOf = (p: any): CombatSession[] => p.weeksData.flatMap((w: any) => w.sessions);

/** Числовая поверхность сессий — то, что разминка НЕ имеет права трогать. */
const numericSurface = (p: any) =>
  p.weeksData.map((w: any) => ({
    week: w.week,
    totalSets: w.totalSets,
    totalTonnage: w.totalTonnage,
    sessions: w.sessions.map((s: any) => ({
      tag: s.sessionTag,
      day: s.day,
      durationMin: s.durationMin,
      sets: s.exercises.map((e: any) => ({
        id: e.id,
        sets: e.sets,
        weight: e.weight,
        workSets: e.workSets,
      })),
    })),
  }));

describe('G5 движок: блок разминки', () => {
  it('каждая непустая финальная сессия получает разминку 6-8′, 2-3 мобилити, 1-2 активации', () => {
    const plan = mk({ weeks: 8 });
    let checked = 0;
    for (const sess of sessionsOf(plan)) {
      if (sess.exercises.length === 0) continue;
      expect(sess.warmup, `${sess.sessionTag} д${sess.day}`).toBeTruthy();
      const wu = sess.warmup!;
      expect(wu.min).toBeGreaterThanOrEqual(6);
      expect(wu.min).toBeLessThanOrEqual(8);
      expect(wu.mobility.length).toBeGreaterThanOrEqual(2);
      expect(wu.mobility.length).toBeLessThanOrEqual(3);
      expect(wu.activation.length).toBeGreaterThanOrEqual(1);
      expect(wu.activation.length).toBeLessThanOrEqual(2);
      expect(wu.general).toContain('пульс');
      // пункт разминки не дублирует упражнение сессии
      const ids = new Set(sess.exercises.map((e) => e.id));
      for (const item of [...wu.mobility, ...wu.activation]) {
        expect(ids.has(item.id), `${sess.sessionTag}: ${item.id} дублирует упражнение`).toBe(false);
        expect(item.label).not.toBe(item.id);
        expect(item.sets).toBeGreaterThan(0);
        expect(item.reps).toBeGreaterThan(0);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('маппинг групп: neck→traps, grip→forearms, без ленты — bodyweight-замена', () => {
    const sess = {
      day: 1,
      week: 1,
      sessionTag: 'neck_grip',
      character: 'лёг',
      exercises: [
        { id: 'neck_harness_ext', group: 'neck' },
        { id: 'plate_pinch', group: 'grip' },
      ],
    } as unknown as CombatSession;
    const withBand = buildCombatWarmup(sess, { equipment: [] });
    const ids = [...withBand.mobility.map((i) => i.id), ...withBand.activation.map((i) => i.id)];
    expect(ids).toContain('neck_cars'); // traps
    expect(ids).toContain('wrist_circles'); // forearms
    // без кабеля/ленты ленточные пункты заменяются (collectGroupPrep-канон)
    const noBand = buildCombatWarmup(sess, { equipment: ['barbell'] });
    expect(noBand.mobility.some((i) => i.id === 'band_pull_apart')).toBe(false);
    expect(noBand.activation.some((i) => i.id === 'band_pull_apart')).toBe(false);
    expect(noBand.activation.some((i) => i.id === 'external_rotation')).toBe(false);
  });

  it('явный band в оборудовании даёт ленточную активацию (parity с equipmentAllows)', () => {
    const sess = {
      day: 1,
      week: 1,
      sessionTag: 'upper_power',
      character: 'тяж',
      exercises: [{ id: 'ohp', group: 'shoulders' }],
    } as unknown as CombatSession;
    const bandIds = (eq: string[]) => buildCombatWarmup(sess, { equipment: eq }).activation.map((i) => i.id);
    for (const eq of [['band'], ['cable'], []]) {
      expect(
        bandIds(eq).some((id) => id === 'external_rotation' || id === 'band_pull_apart'),
        `equipment=${JSON.stringify(eq)}`,
      ).toBe(true);
    }
    expect(bandIds(['barbell']).some((id) => id === 'external_rotation' || id === 'band_pull_apart')).toBe(false);
  });

  it('детерминизм: одинаковый вход → одинаковый блок', () => {
    const a = mk({ weeks: 2 });
    const b = mk({ weeks: 2 });
    expect(JSON.stringify(sessionsOf(a).map((s) => s.warmup))).toBe(JSON.stringify(sessionsOf(b).map((s) => s.warmup)));
  });

  it('formatCombatWarmup: строка «Разминка N′: 3′ пульс · …» с дозировкой сеты×повторы; пустой блок — null', () => {
    const plan = mk({ weeks: 2 });
    const block = sessionsOf(plan)[0].warmup!;
    const fmt = formatCombatWarmup(block);
    expect(fmt).toBeTruthy();
    expect(fmt!.text).toContain('Разминка');
    expect(fmt!.text).toContain('3′ пульс');
    expect(fmt!.text).toContain('мобилити:');
    expect(fmt!.text).toContain('активация:');
    expect(fmt!.min).toBe(7);
    // G5-фикс: пункт печатается с дозировкой, название без дозы бесполезно
    for (const item of [...block.mobility, ...block.activation]) {
      expect(fmt!.text, item.id).toContain(`${item.label} ${item.sets}×${item.reps}`);
    }
    // канон формата целиком (пример из задания)
    const manual = formatCombatWarmup({
      min: 7,
      general: '3′ пульс',
      mobility: [{ id: 'wall_slide', label: 'Wall slide', sets: 2, reps: 10 }],
      activation: [{ id: 'band_pull_apart', label: 'Band pull-apart', sets: 2, reps: 15 }],
    });
    expect(manual!.text).toBe('Разминка 7′: 3′ пульс · мобилити: Wall slide 2×10 · активация: Band pull-apart 2×15');
    expect(formatCombatWarmup(null)).toBeNull();
    expect(formatCombatWarmup({ min: 7, general: 'x', mobility: [], activation: [] })).toBeNull();
  });
});

describe('G5: разминка не меняет сеты, бюджет и длительность', () => {
  it('sets/workSets/totalSets/totalTonnage/durationMin — глубоко равны без блока', () => {
    const plan = mk({ weeks: 6 });
    const stripped = JSON.parse(JSON.stringify(plan));
    for (const wk of stripped.weeksData) {
      for (const sess of wk.sessions) {
        delete sess.warmup;
        recomputeSessionDuration(sess);
      }
      recomputeWeekAggregates(wk);
    }
    expect(numericSurface(stripped)).toEqual(numericSurface(plan));
  });

  it('durationMin считается только по workSets: warmup не входит в формулу', () => {
    const plan = mk({ weeks: 2 });
    for (const sess of sessionsOf(plan)) {
      const withoutWarmup = { ...sess, warmup: undefined } as CombatSession;
      expect(recomputeSessionDuration(withoutWarmup)).toBe(sess.durationMin);
    }
  });

  it('повторная финализация идемпотентна: блок не дублируется и не меняется', () => {
    const plan = mk({ weeks: 4 });
    const again = finalizeCombatPlan(JSON.parse(JSON.stringify(plan)));
    expect(JSON.stringify(sessionsOf(again).map((s) => s.warmup))).toBe(
      JSON.stringify(sessionsOf(plan).map((s) => s.warmup)),
    );
  });
});

describe('G5: разминка доезжает до печати/XLSX/экспорта и тестовой недели', () => {
  it('печать: строка разминки между заголовком дня и таблицей', () => {
    const plan = mk({ weeks: 3 });
    const html = buildCombatPrintHtml(plan);
    const warm = formatCombatWarmup(sessionsOf(plan)[0].warmup)!;
    expect(html).toContain('Разминка');
    expect(html).toContain(warm.text.replace(/&/g, '&amp;'));
    // строка стоит до таблицы упражнений этого дня
    expect(html.indexOf(warm.text.replace(/&/g, '&amp;'))).toBeLessThan(html.indexOf('<table', html.indexOf('<h4>')));
  });

  it('XLSX-HTML несёт тот же текст разминки', () => {
    const plan = mk({ weeks: 2 });
    const xls = buildCombatXlsxHtml(plan);
    expect(xls).toContain('Разминка');
    expect(xls).toContain(formatCombatWarmup(sessionsOf(plan)[0].warmup)!.text);
  });

  it('бинарный XLSX: строка «Разминка» в листе «План» с тем же текстом', () => {
    const plan = mk({ weeks: 2 });
    const wb = XLSX.read(buildCombatXlsxBuffer(plan), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1 }) as any[][];
    const warm = formatCombatWarmup(sessionsOf(plan)[0].warmup)!;
    const warmRow = rows.find((r) => String(r[5]) === 'Разминка');
    expect(warmRow, 'строка разминки в бинарном файле').toBeTruthy();
    expect(String(warmRow![8])).toBe(warm.text);
    expect(String(warmRow![8])).toContain('мобилити');
    expect(String(warmRow![3])).toBeTruthy(); // сессия названа
  });

  it('тестовая неделя и prehab-сессии тоже получают разминку', () => {
    const plan = mk({ weeks: 8, testWeekEvery: 4 });
    const testSess = sessionsOf(plan).find((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG);
    expect(testSess, 'тестовая сессия есть').toBeTruthy();
    expect(testSess!.warmup).toBeTruthy();
    expect(testSess!.warmup!.min).toBeGreaterThanOrEqual(6);
    // сессия с авто-prehab (face_pull) — тоже с разминкой
    const prehabSess = sessionsOf(plan).find((s) => s.exercises.some((e) => e.id === 'face_pull'));
    if (prehabSess) expect(prehabSess.warmup).toBeTruthy();
    // делод и тапер не исключение
    for (const wk of plan.weeksData) {
      if (!wk.deload && !wk.taper) continue;
      for (const sess of wk.sessions) expect(sess.warmup).toBeTruthy();
    }
  });

  it('экспорт в ручную программу: UserSession.warmup — та же строка', () => {
    const plan = mk({ weeks: 2 });
    const prog: any = combatPlanToUserProgram(plan);
    const sessions = prog.combat.weeks.flatMap((w: any) => w.sessions);
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) {
      if (!s.blocks?.length) continue;
      expect(typeof s.warmup).toBe('string');
      expect(s.warmup).toContain('Разминка');
    }
  });

  it('ручная замена упражнения в конструкторе пересобирает разминку сессии', () => {
    const src = readFileSync(resolve(__dirname, '../../../ui/screens/combat/CombatConstructor.tsx'), 'utf8');
    expect(src).toContain("import { buildCombatWarmup } from '../../../engines/combat/combat-warmup.engine'");
    const swap = src.indexOf('ex.id = newId;');
    const rebuild = src.indexOf('sess.warmup = buildCombatWarmup(sess, copy.inputSnapshot)');
    expect(swap).toBeGreaterThan(0);
    expect(rebuild).toBeGreaterThan(swap);
    // до пересчёта агрегатов/сохранения — иначе блок не попадёт в план
    expect(rebuild).toBeLessThan(src.indexOf('recomputeWeekAgg(copy.weeksData[wkIdx])', swap));
  });
});
