import { describe, expect, it } from 'vitest';
import type { UserBlock, UserProgram, UserWeek } from '../../user-program/user-program.types';
import { catalogIdByName, isManualBbProgram, manualBbWeeksOf, withManualBbWeeks } from '../manual-bb-shared';
import {
  adaptUserWeekForTravel,
  adaptUserWeeksForTravel,
  adaptUserWeeksRangeForTravel,
  collectTravelPlan,
  collectTravelRangePlan,
} from '../manual-bb-travel.engine';

function makeWeek(weekNo: number, blocks: UserBlock[]): UserWeek {
  return {
    week: weekNo,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `s-${weekNo}`,
        name: `День ${weekNo}`,
        focus: 'Upper',
        blocks,
      },
    ],
  };
}

function benchBarbell(weekNo: number): UserBlock {
  return {
    id: `bench-${weekNo}`,
    type: 'compound',
    exerciseName: 'Жим штанги лёжа',
    muscle: 'chest',
    role: 'primary',
    supersetWith: 'keep-superset',
    comment: 'исходный комментарий',
    sets: [
      { reps: 8, rir: 2, weight: 80, weightMode: 'kg', restSec: 120, tempo: '2-0-1-0', technique: 'none' },
      { reps: 8, rir: 2, weight: 82.5, weightMode: 'kg' },
      { reps: 5, rir: 1, weight: 70, weightMode: 'pct', pctOf1RM: 0.7 },
    ],
    warmupSets: [{ load: 40, reps: 10 }],
  };
}

function rowDumbbell(weekNo: number): UserBlock {
  return {
    id: `row-${weekNo}`,
    type: 'compound',
    exerciseName: 'Тяга гантели в наклоне одной рукой',
    muscle: 'back',
    role: 'accessory',
    sets: [{ reps: 10, rir: 2, weight: 30, weightMode: 'kg' }],
  };
}

function squatBarbell(weekNo: number): UserBlock {
  return {
    id: `squat-${weekNo}`,
    type: 'compound',
    exerciseName: 'Присед со штангой на спине',
    muscle: 'quads',
    role: 'primary',
    sets: [{ reps: 6, rir: 2, weight: 100, weightMode: 'kg' }],
    warmupSets: [{ load: 50, reps: 8 }],
  };
}

function makeProgram(direction: 'bb' | 'hybrid' | 'pl', weeks: UserWeek[]): UserProgram {
  const meta = {
    id: `prog-${direction}`,
    title: 'Тест',
    author: '',
    goal: 'hypertrophy',
    level: 'intermediate',
    daysPerWeek: 2,
    weeks: weeks.length,
    direction,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    source: 'custom' as const,
  };
  if (direction === 'bb') {
    return {
      meta: meta as UserProgram['meta'],
      bb: {
        direction: 'bb',
        microcycleTemplate: { daySlots: [] },
        weeks,
        volumeBudget: {},
        progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
        constraints: { equipment: [] },
      },
    };
  }
  if (direction === 'hybrid') {
    return {
      meta: meta as UserProgram['meta'],
      hybrid: {
        direction: 'hybrid',
        plRef: { sourceCycleId: 'cycle-x', sessionIndices: [0] },
        bbWeeks: weeks,
        notes: 'заметка',
        workMax: { squat: 120, bench: 100 },
      },
    };
  }
  return {
    meta: meta as UserProgram['meta'],
    pl: { direction: 'pl', sourceCycleId: null, schedule: [], weakPoints: [], notes: '', workMax: {} },
  };
}

describe('manual-bb-shared', () => {
  it('manualBbWeeksOf: bb.weeks / hybrid.bbWeeks, прочие направления → null', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const bb = makeProgram('bb', weeks);
    const hybrid = makeProgram('hybrid', weeks);
    const pl = makeProgram('pl', weeks);
    expect(manualBbWeeksOf(bb)).toBe(weeks);
    expect(manualBbWeeksOf(hybrid)).toBe(weeks);
    expect(manualBbWeeksOf(pl)).toBeNull();
    expect(manualBbWeeksOf(null)).toBeNull();
    expect(manualBbWeeksOf(undefined)).toBeNull();
    expect(manualBbWeeksOf({ ...bb, bb: undefined })).toBeNull();
    expect(manualBbWeeksOf({ ...hybrid, hybrid: undefined })).toBeNull();
  });

  it('withManualBbWeeks: иммутабельно обновляет bb.weeks и hybrid.bbWeeks, сохраняя остальное', () => {
    const w1 = [makeWeek(1, [benchBarbell(1)])];
    const w2 = [makeWeek(1, [rowDumbbell(1)]), makeWeek(2, [rowDumbbell(2)])];

    const bb = makeProgram('bb', w1);
    const nextBb = withManualBbWeeks(bb, w2);
    expect(nextBb).not.toBe(bb);
    expect(nextBb.bb).not.toBe(bb.bb);
    expect(nextBb.bb!.weeks).toBe(w2);
    expect(bb.bb!.weeks).toBe(w1);
    expect(nextBb.meta).toBe(bb.meta);
    expect(nextBb.bb!.volumeBudget).toBe(bb.bb!.volumeBudget);

    const hybrid = makeProgram('hybrid', w1);
    const nextHybrid = withManualBbWeeks(hybrid, w2);
    expect(nextHybrid).not.toBe(hybrid);
    expect(nextHybrid.hybrid).not.toBe(hybrid.hybrid);
    expect(nextHybrid.hybrid!.bbWeeks).toBe(w2);
    expect(hybrid.hybrid!.bbWeeks).toBe(w1);
    expect(nextHybrid.hybrid!.plRef).toBe(hybrid.hybrid!.plRef);
    expect(nextHybrid.hybrid!.workMax).toEqual({ squat: 120, bench: 100 });
    expect(nextHybrid.hybrid!.notes).toBe('заметка');
  });

  it('catalogIdByName: нормализует lower/trim, неизвестное → null', () => {
    expect(catalogIdByName('Жим штанги лёжа')).toBe('bench_bar');
    expect(catalogIdByName('  жим штанги лёжа  ')).toBe('bench_bar');
    expect(catalogIdByName('Присед со штангой на спине')).toBe('squat_bar');
    expect(catalogIdByName('Отжимания от пола')).toBe('pushup');
    expect(catalogIdByName('Несуществующее упражнение')).toBeNull();
    expect(catalogIdByName('')).toBeNull();
    expect(catalogIdByName(null)).toBeNull();
    expect(catalogIdByName(undefined)).toBeNull();
  });

  it('isManualBbProgram: true только для bb/hybrid с непустыми неделями', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    expect(isManualBbProgram(makeProgram('bb', weeks))).toBe(true);
    expect(isManualBbProgram(makeProgram('hybrid', weeks))).toBe(true);
    expect(isManualBbProgram(makeProgram('bb', []))).toBe(false);
    expect(isManualBbProgram(makeProgram('pl', weeks))).toBe(false);
    expect(isManualBbProgram(null)).toBe(false);
    const bbNoBody = { ...makeProgram('bb', weeks), bb: undefined };
    expect(isManualBbProgram(bbNoBody)).toBe(false);
  });
});

describe('manual-bb-travel.engine — collectTravelPlan (превью)', () => {
  it('пустой инвентарь/неделя: count 0, items пуст, rationale без адаптации', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const empty = collectTravelPlan(weeks, [], { week: 1 });
    expect(empty.count).toBe(0);
    expect(empty.items).toEqual([]);
    expect(empty.rationale).toBe('Адаптация недели не потребовалась.');
    const noWeek = collectTravelPlan(weeks, ['dumbbell'], { week: 99 });
    expect(noWeek.count).toBe(0);
    expect(noWeek.items).toEqual([]);
  });

  it('находит только несовместимые блоки; совместимый dumbbell-блок не трогает; week фильтрует', () => {
    const weeks = [makeWeek(1, [benchBarbell(1), rowDumbbell(1)]), makeWeek(2, [benchBarbell(2)])];
    const w1 = collectTravelPlan(weeks, ['dumbbell'], { week: 1, level: 'intermediate' });
    expect(w1.week).toBe(1);
    expect(w1.count).toBe(1);
    expect(w1.unmatched).toBe(0);
    expect(w1.items).toHaveLength(1);
    expect(w1.items[0].exerciseName).toBe('Жим штанги лёжа');
    expect(w1.items[0].replacementName).toBe('Жим гантелей лёжа');
    expect(w1.items[0].replacementId).toBe('bench_db');
    expect(w1.items[0].bodyweight).toBe(false);
    expect(w1.rationale).toContain('Будет заменено: 1');

    const w2 = collectTravelPlan(weeks, ['dumbbell'], { week: 2, level: 'intermediate' });
    expect(w2.count).toBe(1);
    expect(w2.items[0].week).toBe(2);
    expect(w2.items[0].blockId).toBe('bench-2');

    const all = collectTravelPlan(weeks, ['dumbbell'], { level: 'intermediate' });
    expect(all.week).toBeNull();
    expect(all.count).toBe(2);
    expect(all.items.map((i) => i.week)).toEqual([1, 2]);
  });

  it('bodyweight-замена помечается bodyweight=true', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const preview = collectTravelPlan(weeks, ['bodyweight'], { week: 1, level: 'intermediate' });
    expect(preview.count).toBe(1);
    expect(preview.items[0].replacementName).toBe('Отжимания на наклонной (ноги выше)');
    expect(preview.items[0].bodyweight).toBe(true);
  });

  it('excludedExercises исключает кандидата; травма-исключение мышцы → unmatched', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const excluded = collectTravelPlan(weeks, ['dumbbell'], {
      week: 1,
      level: 'intermediate',
      excludedExercises: ['Жим гантелей лёжа'],
    });
    expect(excluded.count).toBe(1);
    expect(excluded.items[0].replacementName).toBeTruthy();
    expect(excluded.items[0].replacementName).not.toBe('Жим гантелей лёжа');

    const injured = collectTravelPlan(weeks, ['dumbbell'], {
      week: 1,
      level: 'intermediate',
      injuries: [{ muscle: 'chest', from: '2026-01-01', exclude: true }],
      weekStartIso: '2026-02-01',
    });
    expect(injured.count).toBe(0);
    expect(injured.unmatched).toBe(1);
    expect(injured.items[0].replacementName).toBeNull();
    expect(injured.rationale).toContain('Несовместимых');
  });
});

describe('manual-bb-travel.engine — adaptUserWeeksForTravel', () => {
  it('заменяет barbell-жим на dumbbell: вес ×0.7, pct/разминка не трогаются, вход не мутируется', () => {
    const weeks = [makeWeek(1, [benchBarbell(1), rowDumbbell(1)]), makeWeek(2, [benchBarbell(2), rowDumbbell(2)])];
    const snapshot = JSON.parse(JSON.stringify(weeks));
    const res = adaptUserWeeksForTravel(weeks, 2, ['dumbbell'], { level: 'intermediate' });

    // Вход не изменён.
    expect(JSON.parse(JSON.stringify(weeks))).toEqual(snapshot);
    expect(res.weeks).not.toBe(weeks);
    expect(res.weeks[0]).toEqual(snapshot[0]);

    expect(res.replaced).toBe(1);
    expect(res.changedIds).toEqual(['bench-2']);
    expect(res.rationale).toBe('✈️ Неделя 2 адаптирована под инвентарь [dumbbell]: заменено 1 упр.');

    const block = res.weeks[1].sessions[0].blocks[0];
    expect(block.id).toBe('bench-2');
    expect(block.exerciseName).toBe('Жим гантелей лёжа');
    expect(block.type).toBe('compound');
    expect(block.muscle).toBe('chest');
    expect(block.supersetWith).toBe('keep-superset');
    expect(block.warmupSets).toEqual([{ load: 40, reps: 10 }]);
    expect(block.isBodyweight).toBeUndefined();
    expect(block.travelAdaptedWeek).toBe(2);
    expect(block.travelAdaptedEquipment).toEqual(['dumbbell']);
    expect(block.comment).toBe(
      '✈️ Замена под инвентарь недели 2 (вместо «Жим штанги лёжа») · 3×8 @ RIR 2 — адаптировано под инвентарь [dumbbell].',
    );
    expect(block.rationale).toBe('✈️ Замена под инвентарь недели 2 (вместо «Жим штанги лёжа»)');

    // 80 × 0.7 = 56; 82.5 × 0.7 = 57.75 → 57.5 (float/round как в BB-авто); pct-сет не масштабируется.
    expect(block.sets[0].weight).toBe(56);
    expect(block.sets[1].weight).toBe(57.5);
    expect(block.sets[2].weight).toBe(70);
    expect(block.sets[2].pctOf1RM).toBe(0.7);
    expect(block.sets[2].weightMode).toBe('pct');
    // Метаданные сетов сохранены.
    expect(block.sets[0].reps).toBe(8);
    expect(block.sets[0].rir).toBe(2);
    expect(block.sets[0].restSec).toBe(120);
    expect(block.sets[0].tempo).toBe('2-0-1-0');
    expect(block.sets[0].technique).toBe('none');

    // Совместимый dumbbell-блок не тронут.
    const row = res.weeks[1].sessions[0].blocks[1];
    expect(row.exerciseName).toBe('Тяга гантели в наклоне одной рукой');
    expect(row.sets[0].weight).toBe(30);
    expect(row.travelAdaptedWeek).toBeUndefined();
  });

  it('legacy %1RM-сет без weightMode (weight + pctOf1RM) не масштабируется travel-адаптером', () => {
    const base = benchBarbell(1);
    base.sets = [...base.sets, { reps: 5, rir: 1, weight: 100, pctOf1RM: 0.8 }];
    const weeks = [makeWeek(1, [base])];
    const res = adaptUserWeeksForTravel(weeks, 1, ['dumbbell'], { level: 'intermediate' });
    expect(res.replaced).toBe(1);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.sets[0].weight).toBe(56);
    const legacy = block.sets[3];
    expect(legacy.weight).toBe(100);
    expect(legacy.pctOf1RM).toBe(0.8);
    expect(legacy.weightMode).toBeUndefined();
  });

  it('замена compound→isolation: block.type обновляется до isolation (как exerciseType в BB-авто)', () => {
    const ohp: UserBlock = {
      id: 'ohp-1',
      type: 'compound',
      exerciseName: 'Армейский жим стоя',
      muscle: 'shoulders',
      role: 'primary',
      sets: [{ reps: 6, rir: 2, weight: 60, weightMode: 'kg' }],
    };
    const weeks = [makeWeek(1, [ohp])];
    const res = adaptUserWeeksForTravel(weeks, 1, ['machine'], { level: 'intermediate' });
    expect(res.replaced).toBe(1);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.exerciseName).not.toBe('Армейский жим стоя');
    expect(block.type).toBe('isolation');
  });

  it('идемпотентность: повтор с тем же инвентарём → replaced 0, «уже совместима», без изменений', () => {
    const weeks = [makeWeek(2, [benchBarbell(2)])];
    const first = adaptUserWeeksForTravel(weeks, 2, ['dumbbell'], { level: 'intermediate' });
    expect(first.replaced).toBe(1);
    const firstJson = JSON.stringify(first.weeks);

    const second = adaptUserWeeksForTravel(first.weeks, 2, ['dumbbell'], { level: 'intermediate' });
    expect(second.replaced).toBe(0);
    expect(second.changedIds).toEqual([]);
    expect(second.rationale).toBe('✈️ Неделя 2 уже совместима с инвентарём [dumbbell].');
    expect(JSON.stringify(first.weeks)).toBe(firstJson);
    expect(JSON.parse(JSON.stringify(second.weeks))).toEqual(JSON.parse(firstJson));
  });

  it('bodyweight-замена: вес 0, isBodyweight=true, разминка очищается, комментарий про свой вес', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const res = adaptUserWeeksForTravel(weeks, 1, ['bodyweight'], { level: 'intermediate' });
    expect(res.replaced).toBe(1);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.exerciseName).toBe('Отжимания на наклонной (ноги выше)');
    expect(block.isBodyweight).toBe(true);
    expect(block.warmupSets).toEqual([]);
    expect(block.sets.every((s) => s.weight === 0)).toBe(true);
    expect(block.sets[2].pctOf1RM).toBe(0.7);
    expect(block.sets[0].reps).toBe(8);
    expect(block.sets[0].restSec).toBe(120);
    expect(block.comment).toContain('со своим весом/резиной @ RIR 2');
    expect(block.travelAdaptedEquipment).toEqual(['bodyweight']);
  });

  it('повторная адаптация под другой инвентарь заменяет снова и снимает isBodyweight', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const bw = adaptUserWeeksForTravel(weeks, 1, ['bodyweight'], { level: 'intermediate' });
    expect(bw.weeks[0].sessions[0].blocks[0].isBodyweight).toBe(true);

    const db = adaptUserWeeksForTravel(bw.weeks, 1, ['dumbbell'], { level: 'intermediate' });
    expect(db.replaced).toBe(1);
    const block = db.weeks[0].sessions[0].blocks[0];
    expect(block.exerciseName).toBe('Жим гантелей лёжа');
    expect(block.isBodyweight).toBeUndefined();
    expect(block.travelAdaptedEquipment).toEqual(['dumbbell']);
  });

  it('warmupActivator не заменяется; уже совместимая неделя → replaced 0', () => {
    const activator: UserBlock = {
      id: 'wa-1',
      type: 'accessory',
      exerciseName: 'Жим штанги лёжа',
      muscle: 'chest',
      role: 'accessory',
      warmupActivator: true,
      sets: [{ reps: 15, rir: 4 }],
    };
    const res = adaptUserWeeksForTravel([makeWeek(1, [activator])], 1, ['dumbbell'], { level: 'intermediate' });
    expect(res.replaced).toBe(0);
    expect(res.rationale).toContain('уже совместима');
    expect(res.weeks[0].sessions[0].blocks[0]).toEqual(activator);

    const compatible = adaptUserWeeksForTravel([makeWeek(1, [rowDumbbell(1)])], 1, ['dumbbell'], {
      level: 'intermediate',
    });
    expect(compatible.replaced).toBe(0);
    expect(compatible.rationale).toBe('✈️ Неделя 1 уже совместима с инвентарём [dumbbell].');
  });

  it('пустой инвентарь/несуществующая неделя → без изменений; вход не мутируется', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const empty = adaptUserWeeksForTravel(weeks, 1, [], { level: 'intermediate' });
    expect(empty.replaced).toBe(0);
    expect(empty.rationale).toBe('Адаптация недели не потребовалась.');
    expect(empty.changedIds).toEqual([]);
    expect(JSON.parse(JSON.stringify(empty.weeks))).toEqual(JSON.parse(JSON.stringify(weeks)));

    const missing = adaptUserWeeksForTravel(weeks, 42, ['dumbbell'], { level: 'intermediate' });
    expect(missing.replaced).toBe(0);
    expect(missing.rationale).toBe('Адаптация недели не потребовалась.');
    expect(JSON.parse(JSON.stringify(missing.weeks))).toEqual(JSON.parse(JSON.stringify(weeks)));
  });

  it('травма-исключение мышцы: подходящей замены нет → replaced 0, блок не тронут', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const res = adaptUserWeeksForTravel(weeks, 1, ['dumbbell'], {
      level: 'intermediate',
      injuries: [{ muscle: 'chest', from: '2026-01-01', exclude: true }],
      weekStartIso: '2026-02-01',
    });
    expect(res.replaced).toBe(0);
    expect(res.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим штанги лёжа');
    expect(res.weeks[0].sessions[0].blocks[0].travelAdaptedWeek).toBeUndefined();
  });

  it('excludedExercises учитывается при подборе замены', () => {
    const weeks = [makeWeek(1, [benchBarbell(1)])];
    const res = adaptUserWeeksForTravel(weeks, 1, ['dumbbell'], {
      level: 'intermediate',
      excludedExercises: ['Жим гантелей лёжа'],
    });
    expect(res.replaced).toBe(1);
    const name = res.weeks[0].sessions[0].blocks[0].exerciseName;
    expect(name).not.toBe('Жим гантелей лёжа');
    expect(name).toContain('Жим гантелей');
  });

  it('присед: замена под dumbbell сохраняет мышцу quads и масштабирует вес/разминку не трогает', () => {
    const weeks = [makeWeek(1, [squatBarbell(1)])];
    const res = adaptUserWeeksForTravel(weeks, 1, ['dumbbell'], { level: 'intermediate' });
    expect(res.replaced).toBe(1);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.exerciseName).not.toBe('Присед со штангой на спине');
    expect(block.muscle).toBe('quads');
    expect(block.warmupSets).toEqual([{ load: 50, reps: 8 }]);
    const scaled = block.sets[0].weight;
    expect(scaled).toBeGreaterThan(0);
    expect(scaled).toBeLessThanOrEqual(100);
  });
});

describe('manual-bb-travel.engine — adaptUserWeekForTravel (одна неделя)', () => {
  it('возвращает новую неделю, не мутирует вход, задаёт маркер и rationale', () => {
    const w = makeWeek(3, [benchBarbell(3)]);
    const before = JSON.parse(JSON.stringify(w));
    const res = adaptUserWeekForTravel(w, 3, ['dumbbell'], { level: 'intermediate' });
    expect(JSON.parse(JSON.stringify(w))).toEqual(before);
    expect(res.replaced).toBe(1);
    expect(res.changedIds).toEqual(['bench-3']);
    expect(res.rationale).toContain('Неделя 3 адаптирована');
    expect(res.week.sessions[0].blocks[0].exerciseName).toBe('Жим гантелей лёжа');
    expect(res.week.sessions[0].blocks[0].travelAdaptedWeek).toBe(3);
    expect(res.week.sessions[0].blocks[0].travelAdaptedEquipment).toEqual(['dumbbell']);

    const again = adaptUserWeekForTravel(res.week, 3, ['dumbbell'], { level: 'intermediate' });
    expect(again.replaced).toBe(0);
    expect(again.rationale).toContain('уже совместима');
  });

  it('пустой инвентарь → без изменений', () => {
    const w = makeWeek(1, [benchBarbell(1)]);
    const res = adaptUserWeekForTravel(w, 1, [], { level: 'intermediate' });
    expect(res.replaced).toBe(0);
    expect(res.rationale).toBe('Адаптация недели не потребовалась.');
    expect(JSON.parse(JSON.stringify(res.week))).toEqual(JSON.parse(JSON.stringify(w)));
  });
});

describe('manual-bb-travel.engine — диапазон недель N–M', () => {
  function makeRangeWeeks(): UserWeek[] {
    return [
      makeWeek(1, [benchBarbell(1), rowDumbbell(1)]),
      makeWeek(2, [benchBarbell(2), rowDumbbell(2)]),
      makeWeek(3, [benchBarbell(3), rowDumbbell(3)]),
    ];
  }

  it('адаптирует недели диапазона (1–2), неделю вне диапазона не трогает, вход не мутируется, суммы replaced/changedIds', () => {
    const weeks = makeRangeWeeks();
    const snapshot = JSON.parse(JSON.stringify(weeks));
    const res = adaptUserWeeksRangeForTravel(weeks, 1, 2, ['dumbbell'], { level: 'intermediate' });

    expect(JSON.parse(JSON.stringify(weeks))).toEqual(snapshot);
    expect(res.weeks).not.toBe(weeks);
    expect(res.replaced).toBe(2);
    expect(res.changedIds).toEqual(['bench-1', 'bench-2']);
    expect(res.rationale).toBe('✈️ Недели 1–2 адаптированы под инвентарь [dumbbell]: заменено 2 упр.');

    for (const idx of [0, 1]) {
      const block = res.weeks[idx].sessions[0].blocks[0];
      expect(block.exerciseName).toBe('Жим гантелей лёжа');
      expect(block.travelAdaptedWeek).toBe(idx + 1);
      expect(block.travelAdaptedEquipment).toEqual(['dumbbell']);
      expect(block.comment).toContain(`✈️ Замена под инвентарь недели ${idx + 1}`);
      const row = res.weeks[idx].sessions[0].blocks[1];
      expect(row.exerciseName).toBe('Тяга гантели в наклоне одной рукой');
      expect(row.travelAdaptedWeek).toBeUndefined();
    }
    // Неделя 3 вне диапазона — не изменена.
    expect(res.weeks[2]).toEqual(snapshot[2]);
  });

  it('from > to нормализуется (своп границ); диапазон 1–2', () => {
    const weeks = makeRangeWeeks();
    const res = adaptUserWeeksRangeForTravel(weeks, 2, 1, ['dumbbell'], { level: 'intermediate' });
    expect(res.replaced).toBe(2);
    expect(res.changedIds).toEqual(['bench-1', 'bench-2']);
    expect(res.rationale).toBe('✈️ Недели 1–2 адаптированы под инвентарь [dumbbell]: заменено 2 упр.');
    expect(res.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим гантелей лёжа');
    expect(res.weeks[1].sessions[0].blocks[0].exerciseName).toBe('Жим гантелей лёжа');
    expect(res.weeks[2].sessions[0].blocks[0].exerciseName).toBe('Жим штанги лёжа');
  });

  it('идемпотентность: повтор с тем же инвентарём → replaced 0, «уже совместимы», без изменений', () => {
    const weeks = makeRangeWeeks();
    const first = adaptUserWeeksRangeForTravel(weeks, 1, 2, ['dumbbell'], { level: 'intermediate' });
    expect(first.replaced).toBe(2);
    const firstJson = JSON.stringify(first.weeks);

    const second = adaptUserWeeksRangeForTravel(first.weeks, 1, 2, ['dumbbell'], { level: 'intermediate' });
    expect(second.replaced).toBe(0);
    expect(second.changedIds).toEqual([]);
    expect(second.rationale).toBe('✈️ Недели 1–2 уже совместимы с инвентарём [dumbbell].');
    expect(JSON.stringify(first.weeks)).toBe(firstJson);
    expect(JSON.parse(JSON.stringify(second.weeks))).toEqual(JSON.parse(firstJson));
  });

  it('пустой диапазон/нет недель/некорректные границы/пустой инвентарь → replaced 0, честный rationale, вход не мутирован', () => {
    const weeks = makeRangeWeeks();
    const snapshot = JSON.parse(JSON.stringify(weeks));

    const outside = adaptUserWeeksRangeForTravel(weeks, 4, 5, ['dumbbell'], { level: 'intermediate' });
    expect(outside.replaced).toBe(0);
    expect(outside.changedIds).toEqual([]);
    expect(outside.rationale).toContain('нет недель');
    expect(JSON.parse(JSON.stringify(outside.weeks))).toEqual(snapshot);

    const invalid = adaptUserWeeksRangeForTravel(weeks, Number.NaN, 2, ['dumbbell'], { level: 'intermediate' });
    expect(invalid.replaced).toBe(0);
    expect(invalid.rationale).toContain('не потребовалась');
    expect(JSON.parse(JSON.stringify(invalid.weeks))).toEqual(snapshot);

    const emptyEquip = adaptUserWeeksRangeForTravel(weeks, 1, 2, [], { level: 'intermediate' });
    expect(emptyEquip.replaced).toBe(0);
    expect(emptyEquip.rationale).toBe('Адаптация недели не потребовалась.');
    expect(JSON.parse(JSON.stringify(emptyEquip.weeks))).toEqual(snapshot);

    const noWeeks = adaptUserWeeksRangeForTravel(null as unknown as UserWeek[], 1, 2, ['dumbbell']);
    expect(noWeeks).toEqual({
      weeks: [],
      replaced: 0,
      rationale: '✈️ Недели 1–2: в диапазоне нет недель для адаптации.',
      changedIds: [],
    });
    expect(JSON.parse(JSON.stringify(weeks))).toEqual(snapshot);
  });

  it('pct/legacy-%1RM/bodyweight: та же семантика per-week, что и для одной недели', () => {
    const legacyBench = benchBarbell(1);
    legacyBench.sets = [...legacyBench.sets, { reps: 5, rir: 1, weight: 100, pctOf1RM: 0.8 }];
    const bwWeeks = [makeWeek(1, [legacyBench]), makeWeek(2, [benchBarbell(2)])];
    const res = adaptUserWeeksRangeForTravel(bwWeeks, 1, 2, ['bodyweight'], { level: 'intermediate' });
    expect(res.replaced).toBe(2);
    const w1 = res.weeks[0].sessions[0].blocks[0];
    expect(w1.isBodyweight).toBe(true);
    expect(w1.warmupSets).toEqual([]);
    expect(w1.sets.every((s) => s.weight === 0)).toBe(true);
    expect(w1.sets[2].pctOf1RM).toBe(0.7);
    const w2 = res.weeks[1].sessions[0].blocks[0];
    expect(w2.isBodyweight).toBe(true);
    expect(w2.sets.every((s) => s.weight === 0)).toBe(true);
  });

  it('collectTravelRangePlan: суммарный count/unmatched по диапазону, weeksCount, нормализация from>to, пустой диапазон', () => {
    const weeks = makeRangeWeeks();
    const p = collectTravelRangePlan(weeks, 2, 1, ['dumbbell'], { level: 'intermediate' });
    expect(p.fromWeek).toBe(1);
    expect(p.toWeek).toBe(2);
    expect(p.weeksCount).toBe(2);
    expect(p.week).toBeNull();
    expect(p.count).toBe(2);
    expect(p.unmatched).toBe(0);
    expect(p.items.map((i) => i.week)).toEqual([1, 2]);
    expect(p.rationale).toContain('Недели 1–2');
    expect(p.rationale).toContain('будет заменено 2');

    const outside = collectTravelRangePlan(weeks, 9, 10, ['dumbbell'], { level: 'intermediate' });
    expect(outside.count).toBe(0);
    expect(outside.weeksCount).toBe(0);
    expect(outside.items).toEqual([]);
    expect(outside.rationale).toContain('нет недель');

    const emptyEquip = collectTravelRangePlan(weeks, 1, 2, [], { level: 'intermediate' });
    expect(emptyEquip.count).toBe(0);
    expect(emptyEquip.weeksCount).toBe(2);
    expect(emptyEquip.rationale).toBe('Адаптация недели не потребовалась.');

    const compatible = collectTravelRangePlan([makeWeek(1, [rowDumbbell(1)])], 1, 1, ['dumbbell'], {
      level: 'intermediate',
    });
    expect(compatible.count).toBe(0);
    expect(compatible.weeksCount).toBe(1);
    expect(compatible.rationale).toContain('замен не требуется');
  });
});
