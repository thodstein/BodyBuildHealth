import { describe, expect, it } from 'vitest';
import {
  buildCombatExplanations,
  combatDataGaps,
  combatExerciseWhy,
  combatExplanationSummary,
  COMBAT_PED_DISCLAIMER,
} from '../combat-explanations';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { DELOAD_TYPE_RULES, PROGRESSION_STRATEGY_RULES } from '../combat-volume-strategy';
import type { CombatInput, CombatPlan } from '../combat.types';

const base = (over: Partial<CombatInput> = {}): CombatPlan =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      ...over,
    } as CombatInput),
  );

function flat(plan: CombatPlan) {
  return buildCombatExplanations(plan).flatMap((g) => g.items);
}

describe('combat-explanations · «Почему так» по снимку плана', () => {
  it('базовые параметры реально отражены в объяснениях', () => {
    const plan = base({ discipline: 'boxing', goal: 'camp', level: 'advanced', weeks: 8, daysPerWeek: 4 });
    const items = flat(plan);
    expect(items.find((i) => i.id === 'discipline')!.value).toBe('Бокс');
    expect(items.find((i) => i.id === 'goal')!.value).toBe('Кэмп к бою');
    expect(items.find((i) => i.id === 'level')!.value).toBe('Продвинутый');
    expect(items.find((i) => i.id === 'split')!.value).toContain('8 нед');
    // Для camp без явной модели движок выбирает camp_8 — объяснение честно это называет.
    expect(items.find((i) => i.id === 'model')!.value).toBe('Кэмп 8 нед');
    expect(items.find((i) => i.id === 'model')!.effect).toContain('Кэмп-раскладка');
  });

  it('каждый непустой параметр наполнения даёт строку с эффектом', () => {
    const plan = base({
      fightStyle: 'grappler',
      conditioningMode: 'alactic',
      methodology: 'pre_exhaust',
      dupMode: 'heavy_light',
      intensityTech: 'cluster',
      fightDate: '2027-02-01',
      taperWeeks: 2,
      fightMinutes: 5,
      fightSim: true,
      testWeekEvery: 4,
      avoidAxialLoad: true,
      lowImpactMode: true,
      injuries: [{ area: 'knee', mode: 'exclude' }],
      mobilityRestrictions: ['hip'],
      bodyweight: 82,
      equipment: ['barbell', 'dumbbell'],
      weightCutKg: 4,
      acwr: { ratio: 1.5, zone: 'caution' },
      readiness: { date: '2026-12-21', sleepHours: 7, soreness010: 3, energy010: 7, stress010: 4 },
    });
    const items = flat(plan);
    const ids = new Set(items.map((i) => i.id));
    for (const id of [
      'fightStyle',
      'conditioning',
      'methodology',
      'dup',
      'intensityTech',
      'fightDate',
      'fightMinutes',
      'fightSim',
      'testWeek',
      'avoidAxial',
      'lowImpact',
      'injuries',
      'mobility',
      'bodyweight',
      'equipment',
      'weightCut',
      'acwr',
      'readiness',
    ]) {
      expect(ids.has(id), `нет строки ${id}`).toBe(true);
    }
    const cond = items.find((i) => i.id === 'conditioning')!;
    expect(cond.effect).toContain('кондиционные сессии');
    const acwr = items.find((i) => i.id === 'acwr')!;
    expect(acwr.effect).toContain('×0.85');
    for (const i of items) {
      expect(`${i.value} ${i.effect}`).not.toMatch(/undefined|NaN|\[object Object\]/);
    }
  });

  it('PED-блок: контекст и предупреждение без дозировок; пустой профиль — честная граница', () => {
    const natural = base();
    const naturalPed = buildCombatExplanations(natural).find((g) => g.id === 'ped')!;
    expect(naturalPed.items.find((i) => i.id === 'pedNone')!.active).toBe(false);
    expect(naturalPed.items.find((i) => i.id === 'pedDisclaimer')!.effect).toBe(COMBAT_PED_DISCLAIMER);

    const enhancedEmpty = base({ level: 'enhanced' });
    const enhancedGroup = buildCombatExplanations(enhancedEmpty).find((g) => g.id === 'ped')!;
    expect(enhancedGroup.items.find((i) => i.id === 'enhancedNoList')!.value).toBe('вещества не указаны');

    const onCourse = base({
      level: 'enhanced',
      peds: ['testosterone', 'trenbolone'],
      pedDoses: { testosterone: 500 },
      courseIntensity: 'moderate',
    });
    const ped = buildCombatExplanations(onCourse).find((g) => g.id === 'ped')!;
    const pedsItem = ped.items.find((i) => i.id === 'peds')!;
    expect(pedsItem.value).toContain('testosterone');
    expect(pedsItem.effect).toContain('дисциплинарного капа');
    expect(pedsItem.effect).not.toMatch(/\d+\s*мг/);
    expect(ped.items.find((i) => i.id === 'courseIntensity')!.value).toBe('moderate');
  });

  it('data gaps перечисляют отсутствующие данные без выдуманных чисел', () => {
    const plan = base();
    const gaps = combatDataGaps(plan);
    const ids = gaps.map((g) => g.id);
    expect(ids).toContain('bodyweight');
    expect(ids).toContain('workMaxExact');
    expect(ids).toContain('acwr');
    expect(ids).toContain('readiness');
    expect(ids).toContain('testWeek');
    expect(ids).toContain('hrv');
    for (const g of gaps) expect(g.text).not.toMatch(/undefined|NaN/);
  });

  it('старый план без inputSnapshot не падает и честно сообщает об этом', () => {
    const legacy = { ...base(), inputSnapshot: undefined } as unknown as CombatPlan;
    const groups = buildCombatExplanations(legacy);
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].items.find((i) => i.id === 'noSnapshot')!.active).toBe(false);
    expect(combatDataGaps(legacy)[0].id).toBe('snapshot');
  });

  it('пояснение к упражнению описывает роль, дозировку, фазу, прогрессию и альтернативы', () => {
    const plan = base();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    const why = combatExerciseWhy(ex, plan);
    expect(why.title).toBe(ex.name);
    const labels = why.lines.map((l) => l.label);
    for (const l of ['Зачем', 'Дозировка', 'Почему так', 'Прогрессия', 'Альтернативы']) expect(labels).toContain(l);
    expect(why.lines.find((l) => l.label === 'Дозировка')!.text).toContain(`RIR ${ex.rir}`);
    expect(why.lines.find((l) => l.label === 'Почему так')!.text).toContain('Фаза недели');
  });

  it('текстовая сводка содержит активные пункты, неприменённые и блок «Нет данных»', () => {
    const text = combatExplanationSummary(base());
    expect(text).toContain('Основа плана:');
    expect(text).toContain('Дисциплина:');
    expect(text).toContain('Нет данных:');
    expect(text).toContain('○'); // неприменённые/границы видны, а не скрыты
    expect(text).toContain('ПЕД-контекст');
    expect(text).not.toMatch(/undefined|NaN/);

    const enhanced = combatExplanationSummary(base({ level: 'enhanced' }));
    expect(enhanced).toContain('вещества не указаны');

    const legacy = combatExplanationSummary({ ...base(), inputSnapshot: undefined } as unknown as CombatPlan);
    expect(legacy).toContain('Снимок параметров');
  });

  it('неделя упражнения определяется по номеру недели, а не по первому совпадению id', () => {
    const PHASE_RU: Record<string, string> = {
      accumulation: 'Накопление',
      transmutation: 'Трансформация',
      realization: 'Реализация',
      gpp: 'ОФП',
      power: 'Сила',
      taper: 'Тапер',
      deload: 'Разгрузка',
      conjugate: 'Сопряжённая',
    };
    const plan = base({ weeks: 10, periodizationModel: 'atr_10' });
    const w1 = plan.weeksData[0];
    const later = plan.weeksData.find((w) => w.phase !== w1.phase);
    expect(later).toBeTruthy();
    const id = w1.sessions[0].exercises[0].id;
    let ex2 = later!.sessions.flatMap((s) => s.exercises).find((e) => e.id === id);
    if (!ex2) ex2 = later!.sessions[0].exercises[0];
    const why = combatExerciseWhy(ex2, plan, later!.week);
    const whyText = why.lines.find((l) => l.label === 'Почему так')!.text;
    expect(whyText).toContain(`Фаза недели: ${PHASE_RU[later!.phase]}`);
    // Без номера недели, но с реальной ссылкой на объект недели 2+ — тоже верная фаза.
    const byRef = combatExerciseWhy(ex2, plan);
    expect(byRef.lines.find((l) => l.label === 'Почему так')!.text).toContain(`Фаза недели: ${PHASE_RU[later!.phase]}`);
  });

  it('холд: дозировка без дубля времени, без %1RM/скорости; прогрессия называет исключения', () => {
    const plan = base();
    const holdEx = {
      id: 'plank_test',
      name: 'Планка',
      group: 'core',
      pattern: 'core_anti',
      role: 'accessory',
      character: 'лёг',
      sets: 3,
      reps: '30',
      rir: 3,
      weight: 0,
      holdSeconds: 30,
      workSets: [{ reps: 1, rir: 3, weight: 0, holdSeconds: 30, pct: 80, targetVelocity: 0.8 }],
    } as any;
    const why = combatExerciseWhy(holdEx, plan, 1);
    const dose = why.lines.find((l) => l.label === 'Дозировка')!.text;
    expect(dose).toBe('3 × 30с (холд), RIR 3.');
    const params = why.lines.find((l) => l.label === 'Параметры');
    if (params) {
      expect(params.text).not.toContain('1ПМ');
      expect(params.text).not.toContain('м/с');
    }
    const prog = why.lines.find((l) => l.label === 'Прогрессия')!.text;
    expect(prog).toContain('Исключения');
    expect(prog).toContain('холды');
    expect(prog).toContain('щадящий режим');
  });

  it('весогонка: эффект не обещает ×0.85 при активном протоколе; сплит — разрешённый планом', () => {
    const noProto = base({ goal: 'weight_cut' });
    expect(flat(noProto).find((i) => i.id === 'goal')!.effect).toContain('×0.85');
    const proto = {
      ...noProto,
      inputSnapshot: {
        ...(noProto.inputSnapshot as any),
        goal: 'weight_cut',
        weightCutKg: 4,
        weightCutProtocol: { targetLossKg: 4, waterMode: 'stable', sodiumMode: 'stable', carbMode: 'stable' },
      },
    } as CombatPlan;
    const eff = flat(proto).find((i) => i.id === 'goal')!.effect;
    expect(eff).toContain('протокол');
    expect(eff).not.toContain('×0.85');

    const plan4 = base({ daysPerWeek: 4, level: 'beginner', weeks: 6 });
    const tampered = {
      ...plan4,
      inputSnapshot: { ...(plan4.inputSnapshot as any), patternId: 'combat_4', daysPerWeek: 4, weeks: 99 },
    } as CombatPlan;
    const split = flat(tampered).find((i) => i.id === 'split')!;
    expect(split.value).toContain(`${plan4.weeks} нед`);
    expect(split.value).toContain(`${plan4.weeksData[0].sessions.length} сессий/нед`);
    expect(split.value).not.toContain('99 нед');
    expect(split.effect).toContain('скорректировал сплит');
  });

  it('строка «Рабочие максимумы» появляется только при реальных максимумах', () => {
    expect(flat(base({ bodyweight: 80 })).some((i) => i.id === 'workMax')).toBe(false);
    const withWm = flat(base({ workMax: { chest: 80 } })).find((i) => i.id === 'workMax');
    expect(withWm).toBeTruthy();
    expect(withWm!.value).toContain('групп: 1');
  });

  it('прогрессия и разгрузка: объяснения совпадают с правилами движка и билдера', () => {
    for (const s of ['standard', 'double', 'wave', 'block'] as const) {
      const item = flat(base({ progressionStrategy: s })).find((i) => i.id === 'progressionStrategy');
      expect(item, `нет строки прогрессии ${s}`).toBeTruthy();
      expect(item!.effect, s).toBe(PROGRESSION_STRATEGY_RULES[s].note);
    }
    const standard = flat(base({ progressionStrategy: 'standard' })).find((i) => i.id === 'progressionStrategy')!;
    expect(standard.effect).toMatch(/\+2%\/2 нед/);
    expect(standard.effect).toMatch(/дневник/i);

    for (const t of ['standard', 'pump', 'neural', 'full_rest', 'mini'] as const) {
      const rule = DELOAD_TYPE_RULES[t];
      const item = flat(base({ deloadType: t })).find((i) => i.id === 'deloadType');
      expect(item, `нет строки разгрузки ${t}`).toBeTruthy();
      expect(item!.effect, t).toContain(`сеты ×${rule.setsMult}`);
      expect(item!.effect, t).toContain(`вес ×${rule.weightMult}`);
      if (rule.rirFloor != null) expect(item!.effect, t).toContain(`RIR ≥${rule.rirFloor}`);
      if (t === 'standard') expect(item!.effect).toMatch(/базовой сборке|стандартн/i);
    }
    const mini = flat(base({ deloadType: 'mini' })).find((i) => i.id === 'deloadType')!;
    expect(mini.effect).toContain('×0.8');
    expect(mini.effect).toContain('RIR ≥3');
    expect(mini.effect).not.toContain('без полного делода');
    const fullRest = flat(base({ deloadType: 'full_rest' })).find((i) => i.id === 'deloadType')!;
    expect(fullRest.effect).toContain('×0.35');
    expect(fullRest.effect).toContain('RIR ≥4');
    expect(fullRest.effect).toContain('×0.6');
    expect(fullRest.effect).toMatch(/минимальн.*структур/i);
    expect(fullRest.effect).toMatch(/не ноль/i);
  });

  it('волна объёма: weekly — недельное чередование, biweekly — двухнедельные блоки', () => {
    const weekly = flat(base({ volumeWave: 'weekly' })).find((i) => i.id === 'volumeWave')!;
    expect(weekly.effect).toContain('чередуется по неделям');
    expect(weekly.effect).toMatch(/нечётн/i);
    const biweekly = flat(base({ volumeWave: 'biweekly' })).find((i) => i.id === 'volumeWave')!;
    expect(biweekly.effect).toMatch(/двухнедельн/i);
    expect(biweekly.effect).toMatch(/блок/i);
    expect(biweekly.effect).toMatch(/недели 1–2/);
    expect(biweekly.effect).not.toBe(weekly.effect);
  });

  it('калибровка MEV: только суммарный бюджет; групповые проверки — по базе; не норматив', () => {
    const eff = flat(base({ mevCalibration: { legs: { mev: 8, mav: 16, mrv: 24 } } })).find(
      (i) => i.id === 'mevCalibration',
    )!.effect;
    expect(eff).toMatch(/сумм/i);
    expect(eff).toMatch(/бюджет/i);
    expect(eff).toMatch(/финализатор/i);
    expect(eff).toMatch(/базов/i);
    expect(eff).toMatch(/не норматив|не медицинск/i);
  });

  it('PED-контекст: только pedDoses (без peds) даёт активный пункт с классом, а не pedNone', () => {
    const plan = base({ pedDoses: { aas: 250 } });
    const ped = buildCombatExplanations(plan).find((g) => g.id === 'ped')!;
    const pedsItem = ped.items.find((i) => i.id === 'peds');
    expect(pedsItem).toBeTruthy();
    expect(pedsItem!.active).toBe(true);
    expect(pedsItem!.value).toContain('ААС');
    expect(ped.items.some((i) => i.id === 'pedNone')).toBe(false);
    for (const it of ped.items) {
      const text = `${it.label} ${it.value} ${it.effect}`;
      expect(text).not.toContain('250');
      expect(text).not.toMatch(/мг/i);
      expect(text).not.toMatch(/undefined|NaN|\[object Object\]/);
    }
  });

  it('PED-контекст: peds + pedDoses перечисляют классы без доз/мг', () => {
    const plan = base({ peds: ['testosterone', 'trenbolone'], pedDoses: { testosterone: 500 } });
    const ped = buildCombatExplanations(plan).find((g) => g.id === 'ped')!;
    const pedsItem = ped.items.find((i) => i.id === 'peds')!;
    expect(pedsItem.value).toContain('testosterone');
    expect(pedsItem.value).toContain('ААС');
    expect(pedsItem.value).not.toContain('500');
    for (const it of ped.items) {
      expect(`${it.value} ${it.effect}`).not.toMatch(/500|мг/i);
    }
  });

  it('PED-контекст: pct/off показывают классы без надбавки, фаза неактивна, pedNone не появляется', () => {
    for (const phase of ['pct', 'off'] as const) {
      const plan = base({ pedDoses: { aas: 250 }, pedPhase: phase });
      const ped = buildCombatExplanations(plan).find((g) => g.id === 'ped')!;
      const pedsItem = ped.items.find((i) => i.id === 'peds')!;
      expect(pedsItem, phase).toBeTruthy();
      expect(pedsItem.value, phase).toContain('ААС');
      expect(pedsItem.effect, phase).toMatch(/не повышает|не применяется/);
      const phaseItem = ped.items.find((i) => i.id === 'pedPhase')!;
      expect(phaseItem.active, phase).toBe(false);
      expect(phaseItem.effect, phase).toContain('не применяется');
      expect(
        ped.items.some((i) => i.id === 'pedNone'),
        phase,
      ).toBe(false);
      for (const it of ped.items) expect(`${it.value} ${it.effect}`, phase).not.toMatch(/250|мг/i);
    }
  });

  it('лимит сессии: режет сеты (аксессуары первыми, пол 2 сета), недостижимость — предупреждение', () => {
    const it = flat(base({ maxSessionMinutes: 45 })).find((i) => i.id === 'maxSessionMinutes')!;
    expect(it.value).toBe('45 мин');
    expect(it.effect).toMatch(/сет/i);
    expect(it.effect).toMatch(/аксессуар/i);
    expect(it.effect).toMatch(/2 сета/i);
    expect(it.effect).toMatch(/предупрежд/i);
    expect(it.effect).not.toMatch(/подбирает|число упражнен|кондиционн/i);
  });

  it('вариант стиля: только для своей дисциплины; чужой и неизвестный не попадают в пояснения', () => {
    const kick = base({ discipline: 'kickboxing', styleVariant: 'kickboxing_full' });
    const kickItem = flat(kick).find((i) => i.id === 'styleVariant');
    expect(kickItem).toBeTruthy();
    expect(kickItem!.value).toContain('Кикбоксинг');
    expect(kickItem!.active).toBe(true);

    const mma = base();
    const mismatched = {
      ...mma,
      inputSnapshot: { ...(mma.inputSnapshot as any), styleVariant: 'kickboxing_full' },
    } as CombatPlan;
    expect(flat(mismatched).some((i) => i.id === 'styleVariant')).toBe(false);
    const unknown = {
      ...mma,
      inputSnapshot: { ...(mma.inputSnapshot as any), styleVariant: 'not_a_variant' },
    } as CombatPlan;
    expect(flat(unknown).some((i) => i.id === 'styleVariant')).toBe(false);
  });
});
