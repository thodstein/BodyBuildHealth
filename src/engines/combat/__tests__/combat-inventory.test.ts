/**
 * combat-inventory.test.ts — G8: инвентарь зала и честный снап веса.
 *
 * 1) Терпимый разбор/клампы: мусор → null, «999 кг грифа» → потолок, битые
 *    ключи блинов/списков отбрасываются, значения по умолчанию не подставляются.
 * 2) Без инвентаря снап байт-в-байт легаси (включая «пусто = вес как есть»).
 * 3) Штанга — ближайший достижимый вес на грифе/блинах; гантели — ближайший из
 *    списка; гиря — из своего списка, иначе канон 8/16/24/32; блок/тренажёр — 2.
 * 4) Идемпотентность и проброс инвентаря через билдер (вес + inputSnapshot).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  COMBAT_INVENTORY_KEY,
  clearCombatInventory,
  formatCombatPlatePairs,
  formatCombatWeightList,
  hasCombatWeightData,
  loadCombatInventory,
  normalizeCombatInventory,
  parseCombatInventory,
  parseCombatPlatePairsText,
  parseCombatWeightListText,
  platePairsToPlateWeights,
  saveCombatInventory,
  snapCombatPlanWeights,
  type CombatInventory,
} from '../combat-inventory';
import { snapCombatWeightToEquipment } from '../combat-workmax';
import { buildCombatPlan, weightForCombatExercise } from '../combat-builder.engine';
import { CB_EQUIPMENT, cbEquipmentOf } from '../combat-equipment';
import { isWeightReachable } from '../../bb/bb-plates.engine';
import type { CombatInput, CombatPlan } from '../combat.types';

const FULL_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
const FULL_EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'sled', 'kettlebell'];

const FULL_INVENTORY: CombatInventory = {
  barWeight: 20,
  platePairs: { '25': 1, '20': 1, '15': 1, '10': 1, '5': 1, '2.5': 1, '1.25': 1 },
  dbSteps: [
    4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60,
  ],
  kbWeights: [10, 14, 18, 22],
};

const INPUT = {
  discipline: 'mma',
  goal: 'power',
  level: 'advanced',
  weeks: 4,
  daysPerWeek: 3,
  bodyweight: 80,
  startDate: '2026-01-05',
} as CombatInput;

const allEx = (p: CombatPlan) => p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));

beforeEach(() => {
  localStorage.clear();
});

describe('G8: терпимый разбор инвентаря', () => {
  it('битый JSON/не объект/пустой объект → null (никаких дефолтов)', () => {
    for (const raw of ['{not json', '', 'null', '42', '[]', '{}', '{"barWeight":"abc"}', '"строка"'])
      expect(parseCombatInventory(raw), raw).toBeNull();
    expect(parseCombatInventory(null)).toBeNull();
    expect(normalizeCombatInventory(undefined)).toBeNull();
    expect(normalizeCombatInventory([{ barWeight: 20 }])).toBeNull();
  });

  it('клампы разумного инвентаря: потолки, минус/ноль, дубли, сортировка', () => {
    expect(normalizeCombatInventory({ barWeight: 999 })).toEqual({ barWeight: 50 });
    expect(normalizeCombatInventory({ barWeight: -20 })).toBeNull();
    expect(normalizeCombatInventory({ platePairs: { '25': -1, '20': 2.7, '0': 1, '999': 1 } })).toEqual({
      platePairs: { '20': 2 },
    });
    expect(normalizeCombatInventory({ dbSteps: [0, -5, 1000, '10', '12.5', 'junk'] })).toEqual({
      dbSteps: [10, 12.5, 200],
    });
    expect(normalizeCombatInventory({ kbWeights: '8,16' })).toBeNull();
    expect(normalizeCombatInventory({ bands: [2, 2, 1] })).toEqual({ bands: [1, 2] });
    // уже нормализованный инвентарь нормализуется идемпотентно
    expect(normalizeCombatInventory(FULL_INVENTORY)).toEqual(FULL_INVENTORY);
  });

  it('сохранение/чтение/очистка localStorage; пустой инвентарь = очистка', () => {
    const saved = saveCombatInventory({ barWeight: 20, platePairs: { '25': 1 }, dbSteps: [10, 12] });
    expect(saved).toEqual({ barWeight: 20, platePairs: { '25': 1 }, dbSteps: [10, 12] });
    expect(loadCombatInventory()).toEqual(saved);
    expect(JSON.parse(localStorage.getItem(COMBAT_INVENTORY_KEY) || 'null')).toEqual(saved);
    clearCombatInventory();
    expect(loadCombatInventory()).toBeNull();
    expect(localStorage.getItem(COMBAT_INVENTORY_KEY)).toBeNull();
    // мусор вместо инвентаря не сохраняется и снимает прежний ключ
    expect(saveCombatInventory({ barWeight: Number.NaN })).toBeNull();
    expect(localStorage.getItem(COMBAT_INVENTORY_KEY)).toBeNull();
  });

  it('текстовые парсеры: «25:1, 20:1», списки; битые токены пропускаются', () => {
    expect(parseCombatPlatePairsText('25:1, 20:1, 15:1')).toEqual({ '25': 1, '20': 1, '15': 1 });
    expect(parseCombatPlatePairsText('1.25:2, 25x1')).toEqual({ '1.25': 2, '25': 1 });
    expect(parseCombatPlatePairsText('abc, 0:1, 25:0')).toBeNull();
    expect(parseCombatWeightListText('8, 16, 24, 32')).toEqual([8, 16, 24, 32]);
    expect(parseCombatWeightListText('junk 10 12.5')).toEqual([10, 12.5]);
    expect(parseCombatWeightListText('')).toBeNull();
    expect(formatCombatPlatePairs({ '15': 1, '25': 1, '20': 1 })).toBe('25:1, 20:1, 15:1');
    expect(formatCombatWeightList([32, 8, 16])).toBe('8, 16, 32');
    expect(hasCombatWeightData({ bands: [1] })).toBe(false);
    expect(hasCombatWeightData({ barWeight: 20 })).toBe(true);
  });

  it('пары блинов разворачиваются в список на одну сторону', () => {
    expect(platePairsToPlateWeights({ '25': 1, '20': 2 }).sort((a, b) => b - a)).toEqual([25, 20, 20]);
    expect(platePairsToPlateWeights({})).toEqual([]);
  });
});

describe('G8: без инвентаря — легаси байт-в-байт', () => {
  it('снап с undefined/null/{} совпадает со старым снапом для всех классов', () => {
    const ids = Object.keys(CB_EQUIPMENT);
    for (const eq of [undefined, [], FULL_EQUIPMENT]) {
      for (const weight of [0, 5, 14, 21, 22.5, 23, 40, 83, 100]) {
        for (const id of ids) {
          const legacy = snapCombatWeightToEquipment(id, weight, eq);
          expect(snapCombatWeightToEquipment(id, weight, eq, undefined), `${id}/${weight}`).toBe(legacy);
          expect(snapCombatWeightToEquipment(id, weight, eq, null), `${id}/${weight}`).toBe(legacy);
          expect(snapCombatWeightToEquipment(id, weight, eq, {}), `${id}/${weight}`).toBe(legacy);
        }
      }
    }
    // пустое оборудование без инвентаря — вес как есть (даже гиря 40)
    expect(snapCombatWeightToEquipment('kb_swing', 40, [])).toBe(40);
    expect(snapCombatWeightToEquipment('squat', 83, undefined)).toBe(83);
    // только резинки — это не данные о шаге веса: снап не включается
    expect(snapCombatWeightToEquipment('squat', 83, [], { bands: [1, 2] })).toBe(83);
  });
});

describe('G8: штанга — достижимый вес по грифу и блинам', () => {
  it('83 кг на полном наборе (гриф 20) → 82.5: блины 25+5+1.25 на сторону', () => {
    expect(snapCombatWeightToEquipment('squat', 83, ['barbell'], FULL_INVENTORY)).toBe(82.5);
    expect(isWeightReachable(82.5, FULL_PLATES, 20)).toBe(true);
  });

  it('неполный набор [25,20,15] — ближайший реально достижимый: 83 → 80', () => {
    const inv: CombatInventory = { barWeight: 20, platePairs: { '25': 1, '20': 1, '15': 1 } };
    expect(snapCombatWeightToEquipment('bench_bar', 83, ['barbell'], inv)).toBe(80);
    expect(isWeightReachable(80, [25, 20, 15], 20)).toBe(true);
  });

  it('свой гриф 15 кг: 78 → 77.5 (20+10+1.25 на сторону + гриф)', () => {
    const inv: CombatInventory = {
      barWeight: 15,
      platePairs: { '20': 1, '10': 1, '5': 1, '2.5': 1, '1.25': 1 },
    };
    expect(snapCombatWeightToEquipment('squat', 78, ['barbell'], inv)).toBe(77.5);
  });

  it('гриф без блинов — прежний шаг 2.5; вес меньше грифа — не ниже грифа', () => {
    expect(snapCombatWeightToEquipment('squat', 83, ['barbell'], { barWeight: 20 })).toBe(82.5);
    // при заданном наборе блинов вес ниже грифа невозможен
    expect(snapCombatWeightToEquipment('squat', 10, ['barbell'], { barWeight: 20, platePairs: { '25': 1 } })).toBe(20);
  });

  it('блины без грифа не дают выдуманного итога: остаётся легаси-шаг 2.5', () => {
    expect(snapCombatWeightToEquipment('squat', 83, ['barbell'], { platePairs: { '25': 1, '15': 1 } })).toBe(82.5);
  });

  it('идемпотентность: второй снап не двигает уже снапнутый вес', () => {
    for (const w of [61, 77.5, 80, 82.5, 100]) {
      const once = snapCombatWeightToEquipment('squat', w, ['barbell'], FULL_INVENTORY);
      expect(snapCombatWeightToEquipment('squat', once, ['barbell'], FULL_INVENTORY), String(w)).toBe(once);
    }
  });
});

describe('G8: гантели, гири, блоки', () => {
  it('гантель — ближайший доступный вес; без списка — шаг 2 кг', () => {
    const inv: CombatInventory = { dbSteps: [10, 12, 14, 16, 18, 20, 22, 24] };
    expect(snapCombatWeightToEquipment('bench_db', 23.5, ['dumbbell'], inv)).toBe(24);
    expect(snapCombatWeightToEquipment('bench_db', 21.5, ['dumbbell'], inv)).toBe(22);
    // инвентарь активен (есть гриф), но гантельного списка нет — легаси-шаг 2
    expect(snapCombatWeightToEquipment('bench_db', 23, ['dumbbell'], { barWeight: 20 })).toBe(24);
    expect(snapCombatWeightToEquipment('bench_db', 23, ['dumbbell'])).toBe(24);
  });

  it('гиря — свой список; без него — канон 8/16/24/32', () => {
    const inv: CombatInventory = { kbWeights: [10, 14, 18, 22] };
    expect(snapCombatWeightToEquipment('kb_swing', 21, ['kettlebell'], inv)).toBe(22);
    expect(snapCombatWeightToEquipment('kb_swing', 12.9, ['kettlebell'], inv)).toBe(14);
    expect(snapCombatWeightToEquipment('kb_swing', 21, ['kettlebell'], { barWeight: 20 })).toBe(24);
    expect(snapCombatWeightToEquipment('kb_swing', 21, ['kettlebell'])).toBe(24);
  });

  it('тренажёр/блок — шаг 2; санки/блин/резинки/свой вес не меняются', () => {
    const inv: CombatInventory = { barWeight: 20 };
    expect(snapCombatWeightToEquipment('leg_press', 73, ['machine'], inv)).toBe(74);
    expect(snapCombatWeightToEquipment('face_pull', 31, ['cable'], inv)).toBe(32);
    expect(snapCombatWeightToEquipment('sled_push', 83, ['sled'], inv)).toBe(83);
    expect(snapCombatWeightToEquipment('plate_pinch', 7, ['other'], inv)).toBe(7);
    expect(snapCombatWeightToEquipment('pushup', 0, ['barbell'], inv)).toBe(0);
  });

  it('инвентарь действует и без чипов оборудования (пусто = всё доступно)', () => {
    expect(snapCombatWeightToEquipment('squat', 83, [], FULL_INVENTORY)).toBe(82.5);
    expect(snapCombatWeightToEquipment('kb_swing', 21, [], { kbWeights: [10, 14, 18, 22] })).toBe(22);
  });
});

describe('G8: билдер пробрасывает инвентарь и не меняет снимок без него', () => {
  it('вес штанги считается по блинам; без инвентаря — прежний 2.5-шаг', () => {
    const limited: CombatInventory = { barWeight: 20, platePairs: { '25': 1, '20': 1, '15': 1 } };
    const base = { ...INPUT, equipment: FULL_EQUIPMENT, workMaxByExercise: { squat: 83 } };
    expect(weightForCombatExercise('squat', { ...base, equipmentInventory: limited }, 'power')).toBe(80);
    expect(weightForCombatExercise('squat', { ...base, equipmentInventory: undefined }, 'power')).toBe(82.5);
  });

  it('inputSnapshot.equipmentInventory есть только при заданном инвентаре', () => {
    const withInv = buildCombatPlan({ ...INPUT, equipment: FULL_EQUIPMENT, equipmentInventory: FULL_INVENTORY });
    expect((withInv.inputSnapshot as any).equipmentInventory).toEqual(FULL_INVENTORY);

    const legacy = buildCombatPlan({ ...INPUT, equipment: FULL_EQUIPMENT });
    expect(Object.prototype.hasOwnProperty.call(legacy.inputSnapshot, 'equipmentInventory')).toBe(false);
  });

  it('все рабочие веса плана лежат на инвентаре (штанга/гантели/гири)', () => {
    const plates = platePairsToPlateWeights(FULL_INVENTORY.platePairs);
    const db = new Set(FULL_INVENTORY.dbSteps);
    const kb = new Set(FULL_INVENTORY.kbWeights);
    const checkPlan = (plan: CombatPlan) => {
      const checked = { barbell: 0, dumbbell: 0, kettlebell: 0 };
      for (const ex of allEx(plan)) {
        if (!(ex.weight > 0)) continue;
        const cls = cbEquipmentOf(ex.id);
        if (cls === 'barbell') {
          checked.barbell++;
          expect(isWeightReachable(ex.weight, plates, 20), `${ex.id} ${ex.weight}`).toBe(true);
        } else if (cls === 'dumbbell') {
          checked.dumbbell++;
          expect(db.has(ex.weight), `${ex.id} ${ex.weight}`).toBe(true);
        } else if (cls === 'kettlebell') {
          checked.kettlebell++;
          expect(kb.has(ex.weight), `${ex.id} ${ex.weight}`).toBe(true);
        }
        // 3 call sites билдера: вес упражнения и разминочная лестница. Рабочие
        // сеты — производные от веса (бэкофф 90%), отдельного снапа у них нет.
        for (const ws of ex.warmupSets || []) {
          if (!(ws.weight > 0)) continue;
          if (cls === 'barbell')
            expect(isWeightReachable(ws.weight, plates, 20), `${ex.id} warmup ${ws.weight}`).toBe(true);
          if (cls === 'dumbbell') expect(db.has(ws.weight), `${ex.id} warmup ${ws.weight}`).toBe(true);
          if (cls === 'kettlebell') expect(kb.has(ws.weight), `${ex.id} warmup ${ws.weight}`).toBe(true);
        }
      }
      return checked;
    };

    // 8/4 — тот же вход, на котором G8-тест гири гарантирует kb-упражнения.
    const full = checkPlan(
      buildCombatPlan({
        ...INPUT,
        weeks: 8,
        daysPerWeek: 4,
        equipment: FULL_EQUIPMENT,
        equipmentInventory: FULL_INVENTORY,
      }),
    );
    expect(full.barbell).toBeGreaterThan(0);
    expect(full.kettlebell).toBeGreaterThan(0);

    // гантельная база появляется в гантельном зале (со штанговым селектор её не выбирает)
    const dbOnly = checkPlan(
      buildCombatPlan({
        ...INPUT,
        weeks: 8,
        daysPerWeek: 4,
        equipment: ['dumbbell'],
        equipmentInventory: FULL_INVENTORY,
      }),
    );
    expect(dbOnly.dumbbell).toBeGreaterThan(0);
  });
});

describe('G8-review P2: финальный проход по готовому плану', () => {
  const PLAN_INV: CombatInventory = {
    barWeight: 20,
    platePairs: { '25': 1, '20': 1, '15': 1 },
    dbSteps: [20, 22, 24],
  };

  /** План с бэкоффом 72, «грязными» гантельными весами и своим весом. */
  const mkPlan = () => ({
    weeksData: [
      {
        sessions: [
          {
            exercises: [
              {
                id: 'squat',
                weight: 83,
                workSets: [{ weight: 82.5 }, { weight: 72 }],
                warmupSets: [{ weight: 72 }],
              },
              {
                id: 'bench_db',
                weight: 24,
                // 22.08 — как после правки/деления; 22.5 и 22.8 (24×0.95) — scaleLoad готовности
                workSets: [{ weight: 24 }, { weight: 22.08 }, { weight: 22.5 }, { weight: 24 * 0.95 }],
                warmupSets: [{ weight: 22.5 }],
              },
              // свой вес: 0 не трогаем и вес не добавляем
              { id: 'pushup', weight: 0, workSets: [{ weight: 0 }], warmupSets: [] },
              { id: 'deadbug', workSets: [{}] },
            ],
          },
        ],
      },
    ],
    inputSnapshot: { equipment: ['barbell', 'dumbbell'] },
  });

  it('штанга с блинами: верх 83→80, бэкофф 72→70 (ближайший достижимый)', () => {
    const plan: any = mkPlan();
    const same = snapCombatPlanWeights(plan, PLAN_INV);
    expect(same).toBe(plan);
    const squat = plan.weeksData[0].sessions[0].exercises[0];
    expect(squat.weight).toBe(80);
    expect(squat.workSets.map((s: any) => s.weight)).toEqual([80, 70]);
    expect(squat.warmupSets.map((s: any) => s.weight)).toEqual([70]);
  });

  it('гантели: 22.08 → 22, 22.5 → 22, readiness 24×0.95=22.8 → 22', () => {
    const plan: any = mkPlan();
    const before = 24 * 0.95; // 22.8 — scaleLoad готовности
    expect(before).toBeCloseTo(22.8);
    snapCombatPlanWeights(plan, PLAN_INV);
    const db = plan.weeksData[0].sessions[0].exercises[1];
    expect(db.weight).toBe(24);
    expect(db.workSets.map((s: any) => s.weight)).toEqual([24, 22, 22, 22]);
    expect(db.warmupSets.map((s: any) => s.weight)).toEqual([22]);
  });

  it('вес ≤ 0 и отсутствующий вес не трогаются, поля не добавляются', () => {
    const plan: any = mkPlan();
    snapCombatPlanWeights(plan, PLAN_INV);
    const pushup = plan.weeksData[0].sessions[0].exercises[2];
    const deadbug = plan.weeksData[0].sessions[0].exercises[3];
    expect(pushup.weight).toBe(0);
    expect(pushup.workSets[0].weight).toBe(0);
    expect('weight' in deadbug).toBe(false);
    expect('weight' in deadbug.workSets[0]).toBe(false);
  });

  it('идемпотентен: второй проход не меняет ни одного веса', () => {
    const plan: any = mkPlan();
    snapCombatPlanWeights(plan, PLAN_INV);
    const after = JSON.stringify(plan);
    snapCombatPlanWeights(plan, PLAN_INV);
    expect(JSON.stringify(plan)).toBe(after);
  });

  it('без инвентаря (null/undefined/{}/только резинки) план байт-в-байт прежний', () => {
    for (const inv of [null, undefined, {}, { bands: [1, 2] }]) {
      const plan: any = mkPlan();
      const before = JSON.stringify(plan);
      expect(snapCombatPlanWeights(plan, inv as any)).toBe(plan);
      expect(JSON.stringify(plan), String(inv)).toBe(before);
    }
  });
});
