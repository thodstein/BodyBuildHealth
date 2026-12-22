/**
 * combat-p1-p2-engine.test.ts — C-P1 / C-P2: интеграция новых опций в сборку
 * единоборств (объёмные цели/рампа/волна, лимит сессии, тип делода, стратегии
 * прогрессии, источник-шаблон, вариант стиля, фаза ПЕД, недели поездки,
 * MEV-калибровка) + обратная совместимость старых id.
 */
import { describe, it, expect } from 'vitest';
import {
  buildCombatPlan,
  combatWeeklySetBudget,
  combatPlanId,
  combatPedContext,
  validateCombatPlan,
  MINOR_PED_ERROR,
} from '../combat-builder.engine';
import { finalizeCombatPlan, isCombatPlanBlocked } from '../combat-finalize.engine';
import { validateSyncCombat, sessionLimitsForCombat } from '../combat-limits';
import { weekVolumeScale, effectiveWeekBudget, deloadTypeRules } from '../combat-volume-strategy';
import { adaptForPEDsCombat, combatPedOnCourse } from '../combat-ped-adaptation';
import { COMBAT_LANDMARKS } from '../combat-volume';
import type { CombatInput, CombatPlan, CombatExercise } from '../combat.types';

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  sex: 'male',
  age: 28,
  startDate: '2026-01-05',
  conditioningMode: 'off',
  workMax: { chest: 100 },
} as CombatInput;

const build = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...base, ...over } as CombatInput);
const mkFinal = (over: Partial<CombatInput> = {}): CombatPlan => finalizeCombatPlan(build(over));

const allEx = (p: CombatPlan): CombatExercise[] => p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
const weekOf = (p: CombatPlan, week: number) => p.weeksData.find((w) => w.week === week)!;
const benchInWeek = (p: CombatPlan, week: number) =>
  weekOf(p, week)
    .sessions.flatMap((s) => s.exercises)
    .find((e) => e.id === 'bench_bar');
const benchWeights = (p: CombatPlan): Array<number | undefined> =>
  p.weeksData.map((w) => benchInWeek(p, w.week)?.weight);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const isoDaysAgo = (days: number): string => {
  const d = new Date(Date.now() - days * 24 * 3600 * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

describe('C-P1-4: volumeGoal — монотонный бюджет MEV < MAV < MRV', () => {
  it('combatWeeklySetBudget растёт от mev к mrv; старый вход = MAV-база', () => {
    const mev = combatWeeklySetBudget({ ...base, volumeGoal: 'mev' });
    const mav = combatWeeklySetBudget({ ...base, volumeGoal: 'mav' });
    const mrv = combatWeeklySetBudget({ ...base, volumeGoal: 'mrv' });
    expect(mev).toBeLessThan(mav);
    expect(mav).toBeLessThan(mrv);
    // без volumeGoal/калибровки — прежняя формула MAV+4 байт-в-байт
    expect(combatWeeklySetBudget(base)).toBe(mav);
    // базы совпадают с COMBAT_LANDMARKS[level] + 4
    const lm = COMBAT_LANDMARKS.intermediate;
    const sum = (m: 'mev' | 'mav' | 'mrv') => Object.values(lm).reduce((s, v) => s + v[m], 0) + 4;
    expect(mev).toBe(sum('mev'));
    expect(mav).toBe(sum('mav'));
    expect(mrv).toBe(sum('mrv'));
  });

  it('план с volumeGoal строится, rationale называет цель, ошибок нет', () => {
    const p = build({ volumeGoal: 'mev' });
    expect(p.rationale.some((r) => r.startsWith('Объём: цель MEV'))).toBe(true);
    expect(validateCombatPlan(p).ok).toBe(true);
  });
});

describe('C-P1-4: рампа/волна — масштаб недельного бюджета', () => {
  it('weekVolumeScale в [0.8, 1], линейная/ступенчатая/волновая семантика', () => {
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'off', 'off')).toBe(1);
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'linear', 'off')).toBeCloseTo(0.85, 5);
    expect(weekVolumeScale(6, 6, 'power', false, false, 'linear', 'off')).toBeCloseTo(1, 5);
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'step', 'off')).toBe(0.88);
    expect(weekVolumeScale(4, 6, 'power', false, false, 'step', 'off')).toBe(1);
    expect(weekVolumeScale(1, 6, 'gpp', false, false, 'off', 'weekly')).toBe(0.9);
    expect(weekVolumeScale(2, 6, 'gpp', false, false, 'off', 'weekly')).toBe(1);
    // biweekly — двухнедельные блоки: недели 1–2 ×0.9, 3–4 ×1.0, 5–6 ×0.9
    expect(weekVolumeScale(2, 6, 'gpp', false, false, 'off', 'biweekly')).toBe(0.9);
    expect(weekVolumeScale(3, 6, 'power', false, false, 'off', 'biweekly')).toBe(1);
    expect(weekVolumeScale(4, 6, 'power', false, false, 'off', 'biweekly')).toBe(1);
    expect(weekVolumeScale(5, 6, 'power', false, false, 'off', 'biweekly')).toBe(0.9);
    expect(weekVolumeScale(2, 6, 'deload', true, false, 'linear', 'weekly')).toBe(1);
    expect(weekVolumeScale(6, 6, 'taper', false, true, 'linear', 'weekly')).toBe(1);
    for (let w = 1; w <= 6; w++) {
      const s = weekVolumeScale(w, 6, 'gpp', false, false, 'linear', 'weekly');
      expect(s).toBeGreaterThanOrEqual(0.8);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it('рампа+волна реально снижают объём ранних недель и не ломают валидацию', () => {
    const plain = build();
    const scaled = build({ volumeRamp: 'linear', volumeWave: 'weekly' });
    expect(
      scaled.rationale.some(
        (r) => r.includes('Объём: цель MAV') && r.includes('рампа linear') && r.includes('волна weekly'),
      ),
    ).toBe(true);
    // неделя 1 — самая низкая (0.85×0.9 → пол 0.8), объём не больше базового
    expect(weekOf(scaled, 1).totalSets!).toBeLessThanOrEqual(weekOf(plain, 1).totalSets!);
    // ни одна неделя не превышает базовый недельный бюджет
    const baseBudget = combatWeeklySetBudget(base);
    for (const wk of scaled.weeksData) expect(wk.totalSets!).toBeLessThanOrEqual(baseBudget);
    expect(validateCombatPlan(scaled).ok).toBe(true);
    expect(effectiveWeekBudget(baseBudget, 0.8)).toBe(Math.round(baseBudget * 0.8));
  });

  it('warning о превышении сравнивает с масштабированным бюджетом недели (рампа), а не с базой', () => {
    const cal = Object.fromEntries(
      Object.keys(COMBAT_LANDMARKS.intermediate).map((g) => [g, { mev: 2, mav: 2, mrv: 2 }]),
    );
    const over = { volumeGoal: 'mev' as const, mevCalibration: cal, conditioningMode: 'off' as const };
    const p = build({ ...over, volumeRamp: 'linear' });
    const baseBudget = combatWeeklySetBudget({ ...base, ...over });
    const wk1 = p.weeksData[0];
    const week1Scale = weekVolumeScale(wk1.week, p.weeks, wk1.phase, !!wk1.deload, !!wk1.taper, 'linear', undefined);
    const week1Target = effectiveWeekBudget(baseBudget, week1Scale);
    expect(week1Scale).toBeCloseTo(0.85, 5);
    expect(week1Target).toBeLessThan(baseBudget);
    const warn = p.validation!.warnings.find((w) => w.startsWith(`Нед ${wk1.week}:`) && w.includes('> бюджета'));
    expect(warn).toBeTruthy();
    expect(warn).toContain(`> бюджета ${week1Target}`);
    expect(warn).toContain(`цель недели ${week1Target}`);
  });
});

describe('C-P1-4: maxSessionMinutes — лимит длительности сессии', () => {
  it('срезает сеты (аксессуары первыми, пол 2 сета) и держит лимит', () => {
    const plain = build({ weeks: 4 });
    const maxBefore = Math.max(...plain.weeksData.flatMap((w) => w.sessions.map((s) => s.durationMin || 0)));
    expect(maxBefore).toBeGreaterThan(38);
    const limit = 38;
    const trimmed = build({ weeks: 4, maxSessionMinutes: limit });
    expect(trimmed.rationale.some((r) => r.includes('Лимит сессии') && r.includes('38'))).toBe(true);
    for (const sess of trimmed.weeksData.flatMap((w) => w.sessions)) {
      expect(sess.durationMin!, `w${sess.week} ${sess.sessionTag}`).toBeLessThanOrEqual(limit);
    }
    // упражнения не опускаются ниже 2 сетов
    for (const ex of allEx(trimmed)) expect(ex.sets).toBeGreaterThanOrEqual(2);
    // реально что-то срезано относительно базового плана
    const sumSets = (p: CombatPlan) => p.weeksData.reduce((s, w) => s + (w.totalSets || 0), 0);
    expect(sumSets(trimmed)).toBeLessThan(sumSets(plain));
    expect(validateCombatPlan(trimmed).ok).toBe(true);
    // финализатор тоже держит лимит (prehab-добавка не выбивает сессию из лимита)
    const fin = finalizeCombatPlan(trimmed);
    for (const sess of fin.weeksData.flatMap((w) => w.sessions)) {
      expect(sess.durationMin!, `fin w${sess.week} ${sess.sessionTag}`).toBeLessThanOrEqual(limit);
    }
    expect(validateCombatPlan(fin).ok).toBe(true);
  });

  it('недостижимый лимит честно даёт warning и не режет ниже 2 сетов', () => {
    const p = build({ weeks: 3, maxSessionMinutes: 15 });
    expect(p.validation!.warnings.some((w) => w.includes('лимита 15'))).toBe(true);
    for (const ex of allEx(p)) expect(ex.sets).toBeGreaterThanOrEqual(2);
    // 15 < минимальной длительности сессии (20) — все сессии всё равно не ниже 20
    for (const sess of p.weeksData.flatMap((w) => w.sessions)) expect(sess.durationMin!).toBeGreaterThanOrEqual(20);
  });

  it('без maxSessionMinutes поведение не меняется (id/недели байт-в-байт)', () => {
    const a = build();
    const b = build({ maxSessionMinutes: undefined });
    const c = build({ maxSessionMinutes: null });
    expect(b.id).toBe(a.id);
    expect(c.id).toBe(a.id);
    expect(JSON.stringify(b.weeksData)).toBe(JSON.stringify(a.weeksData));
    expect(JSON.stringify(c.weeksData)).toBe(JSON.stringify(a.weeksData));
  });
});

describe('C-P2-1: deloadType — тип разгрузочной недели', () => {
  const longBase: CombatInput = { ...base, weeks: 8 };

  it('каждый не-стандартный тип меняет делод-неделю (сеты/вес/RIR) и валиден', () => {
    const std = buildCombatPlan(longBase);
    const stdWeek = std.weeksData.find((w) => w.deload && !w.taper && !w.postFight);
    expect(stdWeek, 'делод-неделя есть в 8-недельном плане').toBeTruthy();
    const stdBench = benchInWeek(std, stdWeek!.week)!;
    expect(stdBench.weight).toBe(100);

    const expectations: Array<{ type: 'pump' | 'neural' | 'full_rest' | 'mini'; mult: number }> = [
      { type: 'pump', mult: 0.85 },
      { type: 'neural', mult: 0.95 },
      { type: 'full_rest', mult: 0.6 },
      { type: 'mini', mult: 0.9 },
    ];
    for (const { type, mult } of expectations) {
      const plan = buildCombatPlan({ ...longBase, deloadType: type });
      const wk = plan.weeksData.find((w) => w.deload && !w.taper && !w.postFight)!;
      expect(wk.week).toBe(stdWeek!.week);
      const rule = deloadTypeRules(type);
      // сеты срезаны (цель round(current*setsMult)), но структура держит пол
      expect(wk.totalSets!).toBeLessThanOrEqual(stdWeek!.totalSets!);
      expect(wk.totalSets!).toBeGreaterThan(0);
      // вес умножен на weightMult с округлением до 0.5 кг, сеты синхронны с ex.weight
      const bench = benchInWeek(plan, wk.week)!;
      expect(bench.weight).toBe(Math.round((stdBench.weight * mult) / 0.5) * 0.5);
      for (const ex of wk.sessions.flatMap((s) => s.exercises)) {
        for (const ws of ex.workSets) expect(ws.weight, `${type} ${ex.id}`).toBe(ex.weight);
        expect(Number.isFinite(ex.weight)).toBe(true);
        if (rule.rirFloor != null) {
          expect(ex.rir, `${type} ${ex.id} RIR`).toBeGreaterThanOrEqual(rule.rirFloor);
          for (const ws of ex.workSets) expect(ws.rir, `${type} ${ex.id} set RIR`).toBe(ex.rir);
        }
      }
      // bodyweight-упражнения остаются 0 кг
      for (const ex of wk.sessions.flatMap((s) => s.exercises)) {
        if (ex.weight === 0) for (const ws of ex.workSets) expect(ws.weight).toBe(0);
      }
      // rationale и валидация
      expect(plan.rationale.some((r) => r.startsWith(`Делод-тип ${type}`))).toBe(true);
      expect(validateCombatPlan(plan).ok, `${type} build ok`).toBe(true);
      const fin = finalizeCombatPlan(plan);
      expect(validateCombatPlan(fin).ok, `${type} final ok`).toBe(true);
    }
    // мини-делод мягче полного отдыха по сетам (если структура позволяет)
    const mini = buildCombatPlan({ ...longBase, deloadType: 'mini' });
    const full = buildCombatPlan({ ...longBase, deloadType: 'full_rest' });
    const miniWk = mini.weeksData.find((w) => w.deload && !w.taper && !w.postFight)!;
    const fullWk = full.weeksData.find((w) => w.deload && !w.taper && !w.postFight)!;
    expect(miniWk.totalSets!).toBeGreaterThanOrEqual(fullWk.totalSets!);
  });

  it('deloadType=standard/undefined не меняет план (id/недели байт-в-байт)', () => {
    const plain = buildCombatPlan(longBase);
    const standard = buildCombatPlan({ ...longBase, deloadType: 'standard' });
    expect(standard.id).toBe(plain.id);
    expect(JSON.stringify(standard.weeksData)).toBe(JSON.stringify(plain.weeksData));
    expect(plain.rationale.some((r) => r.startsWith('Делод-тип'))).toBe(false);
  });
});

describe('C-P2-1: progressionStrategy — детерминированные стратегии веса', () => {
  it('standard/double/wave/block дают разные детерминированные веса и валидные планы', () => {
    const std = build({ progressionStrategy: 'standard' });
    const dbl = build({ progressionStrategy: 'double' });
    const wave = build({ progressionStrategy: 'wave' });
    const block = build({ progressionStrategy: 'block' });
    // стандарт/undefined байт-в-байт
    expect(std.id).toBe(build().id);
    expect(JSON.stringify(std.weeksData)).toBe(JSON.stringify(build().weeksData));

    const wStd = benchWeights(std);
    const wDbl = benchWeights(dbl);
    const wWave = benchWeights(wave);
    const wBlock = benchWeights(block);
    // standard: +2%/2нед по календарю (W3 102.5, W5 105), делод W4 и тапер W6 — база
    expect(wStd[0]).toBe(100);
    expect(wStd[2]).toBeGreaterThan(wStd[0]!);
    expect(wStd[4]).toBeGreaterThan(wStd[2]!);
    expect(wStd[3]).toBe(100);
    expect(wStd[5]).toBe(100);
    // double: без календарной надбавки — вес держится базовым
    expect(wDbl).toEqual([100, 100, 100, 100, 100, 100]);
    // wave: нечётные рабочие недели база, чётные +1 шаг; делод/тапер — база
    expect(wWave[0]).toBe(100);
    expect(wWave[1]).toBeGreaterThan(wWave[0]!);
    expect(wWave[2]).toBe(100);
    expect(wWave[3]).toBe(100);
    expect(wWave[4]).toBe(100);
    expect(wWave[5]).toBe(100);
    // block: константа внутри фазы, +1 шаг на смене фазы (gpp→power), делод/тапер — база
    expect(wBlock[0]).toBe(100);
    expect(wBlock[1]).toBe(100);
    expect(wBlock[2]).toBeGreaterThan(wBlock[0]!);
    expect(wBlock[3]).toBe(100);
    expect(wBlock[4]).toBe(wBlock[2]); // та же фаза power после делода — без нового бампа
    expect(wBlock[5]).toBe(100);
    // все четыре стратегии различаются
    const sig = (ws: Array<number | undefined>) => ws.join(',');
    expect(new Set([sig(wStd), sig(wDbl), sig(wWave), sig(wBlock)]).size).toBe(4);

    for (const [name, plan] of [
      ['standard', std],
      ['double', dbl],
      ['wave', wave],
      ['block', block],
    ] as const) {
      // детерминизм
      const again = build({ progressionStrategy: name });
      expect(again.id).toBe(plan.id);
      expect(JSON.stringify(again.weeksData)).toBe(JSON.stringify(plan.weeksData));
      // нет NaN, веса сетов синхронны с заголовком (топ-сет = ex.weight)
      for (const ex of allEx(plan)) {
        expect(Number.isFinite(ex.weight), `${name} ${ex.id} weight`).toBe(true);
        for (const ws of ex.workSets) expect(Number.isFinite(ws.weight), `${name} ${ex.id} ws`).toBe(true);
        if (ex.workSets.length && ex.id === 'bench_bar') expect(ex.workSets[0].weight).toBe(ex.weight);
      }
      expect(validateCombatPlan(plan).ok, `${name} valid`).toBe(true);
      if (name !== 'standard') {
        expect(plan.rationale.some((r) => r.startsWith(`Прогрессия (${name})`))).toBe(true);
      }
    }
  });

  it('double сохраняет путь факта дневника (верх диапазона RIR<=2)', () => {
    const recentDate = isoDaysAgo(2);
    const fact = {
      bench_bar: { lastWeight: 100, lastReps: 10, lastRir: 2, date: recentDate, topOfRange: true },
    };
    const dbl = build({ progressionStrategy: 'double', diaryFactProgress: fact });
    expect(benchInWeek(dbl, 1)?.weight).toBe(102.5);
    expect(dbl.rationale.some((r) => r.startsWith('Факт: bench_bar'))).toBe(true);
  });
});

describe('C-P1-1: sourceTemplate — происхождение плана', () => {
  it('план из шаблона получает source, rationale и финализация его сохраняет', () => {
    const p = build({
      sourceTemplate: { id: 'cb-mma-camp-8', mode: 'adapted', notes: ['недели 1-2 облегчены'] },
    });
    expect(p.source).toMatchObject({
      kind: 'ready_template',
      templateId: 'cb-mma-camp-8',
      templateName: 'ММА · кэмп к бою 8 нед',
      author: 'MMA block · файт-кэмп',
      mode: 'adapted',
      notes: ['недели 1-2 облегчены'],
    });
    const line = p.rationale.find((r) => r.startsWith('Источник: готовая программа'));
    expect(line).toBe(
      'Источник: готовая программа «ММА · кэмп к бою 8 нед» (MMA block · файт-кэмп) · режим адаптировано · недели 1-2 облегчены',
    );
    const srcBefore = clone(p.source);
    const fin = finalizeCombatPlan(p);
    expect(fin.source).toEqual(srcBefore);
  });

  it('faithful/adapted, notes, id шаблона и неизвестный id различимы в id; неизвестный id всё равно в source', () => {
    const plain = build();
    const faithful = build({ sourceTemplate: { id: 'cb-mma-camp-8', mode: 'faithful' } });
    const adapted = build({ sourceTemplate: { id: 'cb-mma-camp-8', mode: 'adapted' } });
    const notes = build({ sourceTemplate: { id: 'cb-mma-camp-8', mode: 'faithful', notes: ['a'] } });
    const other = build({ sourceTemplate: { id: 'cb-box-base-8', mode: 'faithful' } });
    expect(plain.id).not.toBe(faithful.id);
    expect(faithful.id).not.toBe(adapted.id);
    expect(faithful.id).not.toBe(notes.id);
    expect(faithful.id).not.toBe(other.id);
    expect(faithful.rationale.some((r) => r.includes('режим точно по шаблону'))).toBe(true);

    const unknown = build({ sourceTemplate: { id: 'no-such-template', mode: 'adapted' } });
    expect(unknown.source).toMatchObject({
      kind: 'ready_template',
      templateId: 'no-such-template',
      mode: 'adapted',
    });
    expect(unknown.source?.templateName).toBeUndefined();
    expect(unknown.rationale.some((r) => r.startsWith('Источник: готовая программа «no-such-template»'))).toBe(true);
  });
});

describe('C-P1-5: styleVariant — rationale и модальность кондиции auto', () => {
  it('вариант даёт rationale и переключает auto-кондицию на bias варианта', () => {
    const endurance: CombatInput = { ...base, discipline: 'kickboxing', goal: 'endurance', conditioningMode: 'auto' };
    const auto = buildCombatPlan(endurance);
    const autoMods = new Set(auto.conditioning!.sessions.flat().map((s: any) => s.modality));
    expect(autoMods.has('lactic')).toBe(true);
    expect(autoMods.has('aerobic')).toBe(true);

    const full = buildCombatPlan({ ...endurance, styleVariant: 'kickboxing_full' });
    const fullSessions = full.conditioning!.sessions.flat();
    expect(fullSessions.length).toBeGreaterThan(0);
    expect(fullSessions.every((s: any) => s.modality === 'lactic')).toBe(true);
    expect(full.rationale.some((r) => r.includes('Вариант фулл-контакт'))).toBe(true);
    expect(full.rationale.some((r) => r.includes('Кондиция: режим lactic'))).toBe(true);
    expect(full.id).not.toBe(auto.id);

    // alactic-bias вариант: camp (alactic+lactic) → только alactic
    const camp: CombatInput = { ...base, discipline: 'kickboxing', goal: 'camp', conditioningMode: 'auto' };
    const light = buildCombatPlan({ ...camp, styleVariant: 'kickboxing_light' });
    const lightSessions = light.conditioning!.sessions.flat();
    expect(lightSessions.length).toBeGreaterThan(0);
    expect(lightSessions.every((s: any) => s.modality === 'alactic')).toBe(true);
    expect(light.rationale.some((r) => r.includes('Кондиция: режим alactic'))).toBe(true);
    expect(light.id).not.toBe(buildCombatPlan(camp).id);
  });

  it('без styleVariant auto-кондиция не меняется (байт-в-байт)', () => {
    const a = build({ conditioningMode: 'auto' });
    const b = build({ conditioningMode: 'auto', styleVariant: null });
    expect(b.id).toBe(a.id);
    expect(JSON.stringify(b.conditioning)).toBe(JSON.stringify(a.conditioning));
    expect(a.rationale.some((r) => r.includes('Вариант '))).toBe(false);
  });

  it('чужой/неизвестный styleVariant игнорируется: warning, без rationale/bias, id как без варианта', () => {
    const endurance: CombatInput = { ...base, goal: 'endurance', conditioningMode: 'auto' };
    const plain = buildCombatPlan(endurance);
    const wrong = buildCombatPlan({ ...endurance, styleVariant: 'kickboxing_full' });
    expect(
      wrong.validation!.warnings.some((w) => w.includes('не относится к дисциплине') && w.includes('проигнорирован')),
    ).toBe(true);
    expect(wrong.rationale.some((r) => r.includes('Вариант '))).toBe(false);
    expect(JSON.stringify(wrong.conditioning)).toBe(JSON.stringify(plain.conditioning));
    expect(wrong.id).toBe(plain.id);
    expect(combatPlanId({ ...base, discipline: 'mma', styleVariant: 'kickboxing_full' })).toBe(combatPlanId(base));
    // валидный вариант для своей дисциплины не предупреждает и меняет id
    const kick: CombatInput = { ...base, discipline: 'kickboxing', goal: 'endurance', conditioningMode: 'auto' };
    const ok = buildCombatPlan({ ...kick, styleVariant: 'kickboxing_full' });
    expect(ok.validation!.warnings.some((w) => w.includes('не относится к дисциплине'))).toBe(false);
    expect(ok.id).not.toBe(buildCombatPlan(kick).id);
  });

  it('невалидный styleVariant удаляется из inputSnapshot; валидный остаётся', () => {
    const wrong = buildCombatPlan({ ...base, styleVariant: 'kickboxing_full' });
    expect(wrong.inputSnapshot?.styleVariant).toBeUndefined();
    expect('styleVariant' in (wrong.inputSnapshot as any)).toBe(false);
    const kick: CombatInput = { ...base, discipline: 'kickboxing', goal: 'endurance', conditioningMode: 'auto' };
    const ok = buildCombatPlan({ ...kick, styleVariant: 'kickboxing_full' });
    expect(ok.inputSnapshot?.styleVariant).toBe('kickboxing_full');
  });
});

describe('C-P1-2: pedPhase — фаза ПЕД-контекста', () => {
  const peds = ['aas'];
  const pedDoses = { test: 500 };
  const withPeds = { ...base, peds, pedDoses, courseIntensity: 'heavy' as const };

  it('pct/off отключают PED-надбавку объёма; rationale без «мг» и без доз', () => {
    const natural = combatWeeklySetBudget(base);
    const on = combatWeeklySetBudget(withPeds);
    expect(on).toBeGreaterThan(natural);
    for (const phase of ['pct', 'off'] as const) {
      const budget = combatWeeklySetBudget({ ...withPeds, pedPhase: phase });
      expect(budget, phase).toBe(natural);
      const plan = build({ ...withPeds, pedPhase: phase });
      const pedLines = plan.rationale.filter((r) => r.startsWith('PED-контекст'));
      expect(pedLines.length, phase).toBe(1);
      expect(pedLines[0]).toContain('PED-надбавка объёма не применяется');
      expect(pedLines[0]).toContain(`фаза ${phase}`);
      expect(pedLines[0]).toContain('ААС');
      expect(pedLines[0]).not.toContain('без веществ');
      expect(pedLines[0]).not.toMatch(/мг/i);
      expect(pedLines[0]).not.toContain('500');
    }
  });

  it('cruise сохраняет вещества/дозы, но снимает courseIntensity', () => {
    const cruise = combatWeeklySetBudget({ ...withPeds, pedPhase: 'cruise' });
    const onNoIntensity = combatWeeklySetBudget({ ...base, peds, pedDoses });
    expect(cruise).toBe(onNoIntensity);
    expect(cruise).toBeLessThan(combatWeeklySetBudget(withPeds));
  });

  it('on: строка PED-контекста называет классы и множитель, без доз/мг', () => {
    const plan = build({ ...base, peds: ['testosterone', 'gh', 'insulin', 'mgf', 'igf1'], pedDoses: { test: 500 } });
    const line = plan.rationale.find((r) => r.startsWith('PED-контекст'))!;
    expect(line).toBeTruthy();
    expect(line).toContain('ААС/ГР/инсулин/MGF/IGF-1');
    expect(line).toContain('фаза on');
    expect(line).toMatch(/множитель объёма ×\d/);
    expect(line).not.toMatch(/мг/i);
    expect(line).not.toContain('500');
    expect(line).toContain('образовательная поправка, не назначение');
  });

  it('женщина + PED → warning про наблюдение врача (без схем)', () => {
    const plan = build({ ...base, sex: 'female', peds, pedDoses });
    const w = plan.validation!.warnings.find((x) => x.includes('наблюдение врача'));
    expect(w).toBeTruthy();
    expect(w).toMatch(/схемы\/дозы не назначаются/);
  });

  it('возраст <18 + эффективные PED → hard error и план заблокирован', () => {
    const plan = build({ ...base, age: 16, peds, pedDoses });
    expect(plan.validation!.errors).toContain(MINOR_PED_ERROR);
    expect(plan.validation!.ok).toBe(false);
    const v = validateCombatPlan(plan);
    expect(v.ok).toBe(false);
    expect(v.errors).toContain(MINOR_PED_ERROR);
    const fin = finalizeCombatPlan(plan);
    expect(fin.validation!.errors).toContain(MINOR_PED_ERROR);
    expect(isCombatPlanBlocked(fin)).toBe(true);
  });

  it('возраст <18: гейт срабатывает на сырой контекст (pedDoses-only и фаза off)', () => {
    // только дозы, без peds-массива
    const dosesOnly = build({ ...base, age: 16, pedDoses: { aas: 500 } });
    expect(dosesOnly.validation!.errors).toContain(MINOR_PED_ERROR);
    expect(dosesOnly.validation!.ok).toBe(false);
    expect(validateCombatPlan(dosesOnly).errors).toContain(MINOR_PED_ERROR);
    expect(finalizeCombatPlan(dosesOnly).validation!.errors).toContain(MINOR_PED_ERROR);
    expect(isCombatPlanBlocked(finalizeCombatPlan(dosesOnly))).toBe(true);

    // pct/off подавляют надбавку объёма, но НЕ снимают минорный гейт
    const off = build({ ...base, age: 16, peds, pedDoses, pedPhase: 'off' });
    expect(off.validation!.errors).toContain(MINOR_PED_ERROR);
    expect(off.validation!.ok).toBe(false);
    expect(validateCombatPlan(off).errors).toContain(MINOR_PED_ERROR);
    expect(finalizeCombatPlan(off).validation!.errors).toContain(MINOR_PED_ERROR);
    const offLine = off.rationale.find((r) => r.startsWith('PED-контекст'))!;
    expect(offLine).toContain('ААС');
    expect(offLine).not.toContain('без веществ');
    expect(offLine).not.toMatch(/мг/i);
    expect(offLine).not.toContain('500');
  });

  it('класс без дозы не даёт выдуманной надбавки (бюджет = natural, без мг/IU)', () => {
    const natural = combatWeeklySetBudget(base);
    const classOnly: Partial<CombatInput>[] = [
      { peds: ['aas'] },
      { peds: ['gh'] },
      { peds: ['insulin'] },
      { peds: ['mgf'] },
      { peds: ['igf1'] },
      { peds: ['aas', 'gh', 'insulin', 'mgf', 'igf1'] },
      { peds: ['aas'], pedDoses: {} },
      { peds: ['aas'], pedDoses: { aas: 0 } },
    ];
    for (const over of classOnly) {
      expect(combatWeeklySetBudget({ ...base, ...over }), JSON.stringify(over)).toBe(natural);
    }
    const plan = build({ ...base, peds: ['aas'], pedDoses: { aas: 0 } });
    const line = plan.rationale.find((r) => r.startsWith('PED-контекст'))!;
    expect(line).toContain('ААС');
    expect(line).toContain('×1.00');
    expect(line).not.toMatch(/мг/i);
    expect(line).not.toContain('500');
    // адаптер не подставляет дозу за пользователя
    const adapt = adaptForPEDsCombat(['aas'], undefined, undefined, 'mma', 'power');
    expect(adapt.mrvMult).toBe(1);
    expect(adapt.details).toContain('AAS (доза не указана)');
    expect(adapt.details).not.toContain('500');
    expect(adapt.details).not.toMatch(/mg/i);
    expect(adapt.details).not.toMatch(/IU/i);
    const ghOnly = adaptForPEDsCombat(['gh'], undefined, undefined, 'mma', 'power');
    expect(ghOnly.mrvMult).toBe(1);
    expect(ghOnly.details).toContain('GH (доза не указана)');
    expect(ghOnly.details).not.toMatch(/IU/i);
    const synergy = adaptForPEDsCombat(['gh', 'igf1'], undefined, undefined, 'mma', 'power');
    expect(synergy.mrvMult).toBe(1);
  });

  it('courseIntensity без веществ/доз не даёт надбавки: множитель 1, details natural', () => {
    for (const ci of ['heavy', 'mild', 'moderate'] as const) {
      const r = adaptForPEDsCombat(undefined, undefined, ci, 'mma', 'power');
      expect(r.mrvMult, ci).toBe(1);
      expect(r.details, ci).toBe('natural');
    }
    expect(adaptForPEDsCombat([], {}, 'heavy', 'mma', 'power').mrvMult).toBe(1);
    const natural = combatWeeklySetBudget(base);
    expect(combatWeeklySetBudget({ ...base, courseIntensity: 'heavy' })).toBe(natural);
    expect(combatWeeklySetBudget({ ...base, courseIntensity: 'mild' })).toBe(natural);
    // с реальными веществами/дозами интенсивность курса меняет множитель
    const doses = { aas: 500 };
    const heavy = adaptForPEDsCombat(['aas'], doses, 'heavy', 'mma', 'power').mrvMult;
    const mild = adaptForPEDsCombat(['aas'], doses, 'mild', 'mma', 'power').mrvMult;
    expect(heavy).toBeGreaterThan(mild);
    expect(heavy).toBeGreaterThan(adaptForPEDsCombat(['aas'], doses, 'moderate', 'mma', 'power').mrvMult);
  });

  it('combatPedOnCourse: фаза не pct/off + вещества/положительные дозы; эквивалент activePeds', () => {
    const cases: Array<{ snap: any; expectOn: boolean }> = [
      { snap: { peds: ['aas'], pedDoses: { test: 500 } }, expectOn: true },
      { snap: { pedDoses: { test: 500 } }, expectOn: true },
      { snap: { peds: ['aas'] }, expectOn: true },
      { snap: { peds: ['aas'], pedPhase: 'cruise' }, expectOn: true },
      { snap: { pedDoses: { test: 500 }, pedPhase: 'cruise' }, expectOn: true },
      { snap: { peds: ['aas'], pedDoses: { test: 500 }, pedPhase: 'pct' }, expectOn: false },
      { snap: { pedDoses: { test: 500 }, pedPhase: 'off' }, expectOn: false },
      { snap: { pedDoses: { test: 0 } }, expectOn: false },
      { snap: { peds: [], pedDoses: {} }, expectOn: false },
      { snap: null, expectOn: false },
    ];
    for (const { snap, expectOn } of cases) {
      expect(combatPedOnCourse(snap), JSON.stringify(snap)).toBe(expectOn);
      expect(combatPedContext(snap).activePeds.length > 0, `ctx ${JSON.stringify(snap)}`).toBe(expectOn);
    }
  });

  it('pedDoses-only проходит validateSyncCombat без ложного «сетов > лимита»; pct/off — базовые лимиты', () => {
    const mk = (snapshot: any): any => ({
      level: 'intermediate',
      inputSnapshot: snapshot,
      weeksData: [
        {
          week: 1,
          sessions: [
            {
              sessionTag: 'full_power',
              exercises: Array.from({ length: 5 }, (_, i) => ({
                name: `ex${i}`,
                sets: 5,
                workSets: Array.from({ length: 5 }, () => ({ reps: 5, rir: 2, weight: 0 })),
              })),
            },
          ],
        },
      ],
    });
    // 25 сетов: > базы intermediate 22, но ≤ on-course 30
    expect(validateSyncCombat(mk({ pedDoses: { test: 500 } })).some((e) => e.includes('сетов > лимита'))).toBe(false);
    expect(
      validateSyncCombat(mk({ peds: ['aas'], pedDoses: { test: 500 } })).some((e) => e.includes('сетов > лимита')),
    ).toBe(false);
    expect(
      validateSyncCombat(mk({ peds: ['aas'], pedDoses: { test: 500 }, pedPhase: 'pct' })).some((e) =>
        e.includes('сетов > лимита 22'),
      ),
    ).toBe(true);
    expect(
      validateSyncCombat(mk({ peds: ['aas'], pedDoses: { test: 500 }, pedPhase: 'off' })).some((e) =>
        e.includes('сетов > лимита 22'),
      ),
    ).toBe(true);
    // лимиты сессии/тестовой недели используют тот же helper
    expect(sessionLimitsForCombat('intermediate', combatPedOnCourse({ pedDoses: { test: 500 } }))).toMatchObject({
      maxSets: 30,
      maxExercises: 10,
    });
    expect(sessionLimitsForCombat('intermediate', combatPedOnCourse({ peds: ['aas'], pedPhase: 'pct' }))).toMatchObject(
      { maxSets: 22, maxExercises: 8 },
    );
    // план с pedDoses-only проходит validateCombatPlan без ложного лимита
    const plan = build({ pedDoses: { test: 500 } });
    expect(plan.validation!.warnings.some((w) => w.includes('сетов > лимита'))).toBe(false);
    expect(validateCombatPlan(plan).warnings.some((w) => w.includes('сетов > лимита'))).toBe(false);
  });
});

describe('C-P1-6: travelWeeks — поездка только в выбранные недели', () => {
  it('недели вне списка не меняются; выбранная неделя = hotel-пул и ×0.9 бюджет', () => {
    const plain = build();
    const twInput: CombatInput = { ...base, travelWeeks: [2] };
    const tw = buildCombatPlan(twInput);
    // вход не мутирован
    expect(twInput.travelMode).toBeUndefined();
    expect(tw.rationale.some((r) => r.startsWith('Отель-недели: 2'))).toBe(true);
    for (const w of [1, 3, 4, 5, 6]) {
      expect(JSON.stringify(weekOf(tw, w).sessions), `нед ${w}`).toBe(JSON.stringify(weekOf(plain, w).sessions));
    }
    expect(JSON.stringify(weekOf(tw, 2).sessions)).not.toBe(JSON.stringify(weekOf(plain, 2).sessions));
    // выбранная неделя совпадает с глобальным отелем (тот же пул и тот же бюджет ×0.9)
    const globalHotel = build({ travelMode: 'hotel' });
    expect(JSON.stringify(weekOf(tw, 2).sessions)).toBe(JSON.stringify(weekOf(globalHotel, 2).sessions));
    expect(weekOf(tw, 2).totalSets!).toBeLessThanOrEqual(weekOf(plain, 2).totalSets!);
    expect(validateCombatPlan(tw).ok).toBe(true);
  });

  it('id чувствителен к travelWeeks, но порядок/дубли не меняют id; пусто/null = старый id', () => {
    const plain = build();
    const one = build({ travelWeeks: [2] });
    const two = build({ travelWeeks: [2, 5] });
    const reordered = build({ travelWeeks: [5, 2, 2] });
    expect(one.id).not.toBe(plain.id);
    expect(two.id).not.toBe(one.id);
    expect(reordered.id).toBe(two.id);
    expect(build({ travelWeeks: [] }).id).toBe(plain.id);
    expect(build({ travelWeeks: null }).id).toBe(plain.id);
    expect(build({ travelMode: 'hotel' }).rationale.some((r) => r.startsWith('Отель-недели'))).toBe(false);
  });

  it('travelWeeks авторитетнее глобального travelMode: hotel + [2] = только неделя 2', () => {
    const plain = build();
    const listOnly = build({ travelWeeks: [2] });
    const both = build({ travelWeeks: [2], travelMode: 'hotel' });
    const globalHotel = build({ travelMode: 'hotel' });
    // глобальный hotel не делает все недели отельными при непустом списке
    expect(both.id).toBe(listOnly.id);
    expect(JSON.stringify(both.weeksData)).toBe(JSON.stringify(listOnly.weeksData));
    for (const w of [1, 3, 4, 5, 6]) {
      expect(JSON.stringify(weekOf(both, w).sessions), `нед ${w}`).toBe(JSON.stringify(weekOf(plain, w).sessions));
    }
    expect(JSON.stringify(weekOf(both, 2).sessions)).toBe(JSON.stringify(weekOf(globalHotel, 2).sessions));
    // база бюджета без глобального ×0.9, но неделя из списка получает ×0.9
    expect(combatWeeklySetBudget({ ...base, travelMode: 'hotel', travelWeeks: [2] })).toBe(
      combatWeeklySetBudget({ ...base, travelWeeks: [2] }),
    );
    expect(combatWeeklySetBudget({ ...base, travelMode: 'hotel', travelWeeks: [2] })).toBe(combatWeeklySetBudget(base));
    // rationale: список недель, без старой глобальной hotel-ноты/строки Travel
    expect(both.rationale.some((r) => r.startsWith('Отель-недели: 2'))).toBe(true);
    expect(both.rationale.some((r) => r.includes('Travel ×0.9'))).toBe(false);
    // старый глобальный hotel без списка — прежнее поведение
    expect(globalHotel.rationale.some((r) => r.startsWith('Отель-недели'))).toBe(false);
    expect(globalHotel.rationale.some((r) => r.includes('Travel ×0.9'))).toBe(true);
    expect(globalHotel.validation!.warnings.some((w) => w.startsWith('Отель: только свой вес'))).toBe(true);
  });

  it('travelWeeks вне 1..clampWeeks(weeks) отбрасываются; [99] = как без поля', () => {
    const plain = build();
    const invalidOnly = build({ travelWeeks: [99] });
    expect(invalidOnly.id).toBe(plain.id);
    expect(invalidOnly.rationale).toEqual(plain.rationale);
    expect(invalidOnly.inputSnapshot?.travelWeeks).toBeUndefined();
    expect(JSON.stringify(invalidOnly.weeksData)).toBe(JSON.stringify(plain.weeksData));
    const withInvalid = build({ travelWeeks: [0, -1, 99, 2, 2] });
    const list = build({ travelWeeks: [2] });
    expect(withInvalid.id).toBe(list.id);
    expect(withInvalid.rationale.some((r) => r.startsWith('Отель-недели: 2'))).toBe(true);
    expect(withInvalid.rationale.some((r) => r.includes('99'))).toBe(false);
    expect(withInvalid.inputSnapshot?.travelWeeks).toEqual([2]);
    // недели за пределами длины плана игнорируются (id как без списка)
    expect(build({ weeks: 4, travelWeeks: [5, 6] }).id).toBe(build({ weeks: 4 }).id);
    expect(build({ weeks: 4, travelWeeks: [5, 2] }).id).toBe(build({ weeks: 4, travelWeeks: [2] }).id);
  });
});

describe('C-P1-6: mevCalibration — личная калибровка объёма', () => {
  const cal = { legs: { mev: 8, mav: 16, mrv: 24 } };

  it('калибровка меняет бюджет по выбранной метрике и даёт строку rationale', () => {
    const natural = combatWeeklySetBudget(base);
    const mrvBase = combatWeeklySetBudget({ ...base, volumeGoal: 'mrv' });
    const mrvCal = combatWeeklySetBudget({ ...base, volumeGoal: 'mrv', mevCalibration: cal });
    const mavCal = combatWeeklySetBudget({ ...base, mevCalibration: cal });
    expect(mrvCal).toBeGreaterThan(mrvBase);
    expect(mrvCal - mrvBase).toBe(24 - COMBAT_LANDMARKS.intermediate.legs.mrv);
    expect(mavCal).toBeGreaterThan(natural);
    expect(mavCal - natural).toBe(16 - COMBAT_LANDMARKS.intermediate.legs.mav);
    const plan = build({ mevCalibration: cal });
    expect(plan.rationale).toContain('MEV-калибровка (личная, не норматив): групп 1');
    expect(validateCombatPlan(plan).ok).toBe(true);
  });

  it('невалидная калибровка игнорируется; пустая/undefined не меняют id и бюджет', () => {
    const natural = combatWeeklySetBudget(base);
    const invalid = { legs: { mev: 20, mav: 10, mrv: 30 } };
    expect(combatWeeklySetBudget({ ...base, mevCalibration: invalid })).toBe(natural);
    expect(combatWeeklySetBudget({ ...base, volumeGoal: 'mrv', mevCalibration: invalid })).toBe(
      combatWeeklySetBudget({ ...base, volumeGoal: 'mrv' }),
    );
    const plan = build({ mevCalibration: invalid });
    expect(plan.rationale.some((r) => r.startsWith('MEV-калибровка'))).toBe(false);
    const plain = build();
    expect(build({ mevCalibration: null }).id).toBe(plain.id);
    expect(build({ mevCalibration: {} }).id).toBe(plain.id);
    expect(build({ mevCalibration: cal }).id).not.toBe(plain.id);
    // порядок ключей калибровки не меняет id
    const calB = { push: { mev: 8, mav: 12, mrv: 18 }, legs: { mev: 8, mav: 16, mrv: 24 } };
    const calA = { legs: { mev: 8, mav: 16, mrv: 24 }, push: { mev: 8, mav: 12, mrv: 18 } };
    expect(build({ mevCalibration: calA }).id).toBe(build({ mevCalibration: calB }).id);
  });

  it('out-of-range клампится [0,40] на границе сборки; невалидная/чужая калибровка = отсутствие', () => {
    const outOfRange = { legs: { mev: 50, mav: 60, mrv: 80 } };
    const clamped = { legs: { mev: 40, mav: 40, mrv: 40 } };
    expect(combatWeeklySetBudget({ ...base, mevCalibration: outOfRange })).toBe(
      combatWeeklySetBudget({ ...base, mevCalibration: clamped }),
    );
    expect(combatWeeklySetBudget({ ...base, volumeGoal: 'mrv', mevCalibration: outOfRange })).toBe(
      combatWeeklySetBudget({ ...base, volumeGoal: 'mrv', mevCalibration: clamped }),
    );
    // канонический санированный вид: out-of-range и clamped дают один id
    expect(build({ mevCalibration: outOfRange }).id).toBe(build({ mevCalibration: clamped }).id);
    const plain = build();
    for (const invalid of [
      { unknown_group: { mev: 1, mav: 2, mrv: 3 } },
      { legs: { mev: 20, mav: 10, mrv: 30 } },
      { legs: { mev: 8, mav: 12 } },
      { legs: { mev: NaN, mav: 12, mrv: 18 } },
      { legs: { mev: -1, mav: 12, mrv: 18 } },
    ]) {
      const p = build({ mevCalibration: invalid as any });
      expect(p.id, JSON.stringify(invalid)).toBe(plain.id);
      expect(p.rationale.some((r) => r.startsWith('MEV-калибровка'))).toBe(false);
    }
    // валидная группа + чужая: чужая отброшена из канонического id
    const onlyLegs = build({ mevCalibration: { legs: { mev: 8, mav: 16, mrv: 24 } } });
    const withUnknown = build({
      mevCalibration: { legs: { mev: 8, mav: 16, mrv: 24 }, foo: { mev: 1, mav: 2, mrv: 3 } } as any,
    });
    expect(withUnknown.id).toBe(onlyLegs.id);
  });
});

describe('C-P1/P2: обратная совместимость id для старых входов', () => {
  it('старый пин id сохранён; новые поля undefined/дефолт не меняют id', () => {
    const g13Base: CombatInput = {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      age: 28,
      workMax: { chest: 100 } as any,
    } as CombatInput;
    expect(buildCombatPlan(g13Base).id).toBe('cb_1d87lwp');

    const id0 = combatPlanId(base);
    expect(
      combatPlanId({
        ...base,
        styleVariant: undefined,
        volumeGoal: undefined,
        volumeRamp: undefined,
        volumeWave: undefined,
        maxSessionMinutes: undefined,
        progressionStrategy: undefined,
        deloadType: undefined,
        pedPhase: undefined,
        sourceTemplate: undefined,
        mevCalibration: undefined,
        travelWeeks: undefined,
      }),
    ).toBe(id0);
    expect(
      combatPlanId({
        ...base,
        styleVariant: null,
        volumeRamp: 'off',
        volumeWave: 'off',
        maxSessionMinutes: 0,
        progressionStrategy: 'standard',
        deloadType: 'standard',
        pedPhase: 'on',
        mevCalibration: {},
        travelWeeks: [],
      }),
    ).toBe(id0);
    expect(combatPlanId({ ...base, maxSessionMinutes: null })).toBe(id0);
    // явно заданные не-дефолтные значения id меняют
    expect(combatPlanId({ ...base, volumeGoal: 'mav' })).not.toBe(id0);
    expect(combatPlanId({ ...base, volumeRamp: 'linear' })).not.toBe(id0);
    expect(combatPlanId({ ...base, volumeWave: 'weekly' })).not.toBe(id0);
    expect(combatPlanId({ ...base, maxSessionMinutes: 30 })).not.toBe(id0);
    expect(combatPlanId({ ...base, progressionStrategy: 'double' })).not.toBe(id0);
    expect(combatPlanId({ ...base, deloadType: 'pump' })).not.toBe(id0);
    expect(combatPlanId({ ...base, pedPhase: 'pct' })).not.toBe(id0);
    const kickId0 = combatPlanId({ ...base, discipline: 'kickboxing' });
    expect(combatPlanId({ ...base, discipline: 'kickboxing', styleVariant: 'muay_thai' })).not.toBe(kickId0);
    // чужой дисциплине вариант игнорируется сборкой и id не меняет
    expect(combatPlanId({ ...base, styleVariant: 'muay_thai' })).toBe(id0);
    // testWeekOffset входит в id только при >0 (в паре с testWeekEvery)
    expect(combatPlanId({ ...base, testWeekOffset: 0 })).toBe(id0);
    expect(combatPlanId({ ...base, testWeekEvery: 3, testWeekOffset: 1 })).not.toBe(
      combatPlanId({ ...base, testWeekEvery: 3 }),
    );
    expect(combatPlanId({ ...base, testWeekEvery: 3, testWeekOffset: 0 })).toBe(
      combatPlanId({ ...base, testWeekEvery: 3 }),
    );
  });
});
