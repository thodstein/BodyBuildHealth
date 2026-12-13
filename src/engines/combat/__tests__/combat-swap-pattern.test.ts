/**
 * combat-swap-pattern.test.ts — G8: оборудование в сборке и замены по паттерну.
 *
 * 1) `equipment:['dumbbell']` — в плане нет штанги/кабеля/саней/тренажёра/гири,
 *    `face_pull` prehab не появляется, свой вес и гантели остаются.
 * 2) Вес по шагу снаряда: штанга 2.5 кг, гантели/тренажёр/блоки 2 кг, гиря —
 *    только 8/16/24/32; «штраф за отсутствие кабеля/саней» убран (G8-дефект).
 * 3) `equipment:[]` — план байт-в-байт прежний (id и набор упражнений).
 * 4) `cbSwapCandidates` — паттерн → группа → остальное допустимое, admit-гейт.
 */
import { describe, it, expect } from 'vitest';
import {
  buildCombatPlan,
  cbExercisePattern,
  cbSwapCandidates,
  weightForCombatExercise,
} from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { admitCombatExercise, type CombatAdmitCtx } from '../combat-selection';
import {
  cbEquipmentOf,
  equipmentAllows,
  isBandCombatId,
  isBarbellCombatId,
  isCableCombatId,
  isSledCombatId,
} from '../combat-equipment';
import { snapCombatWeightToEquipment } from '../combat-workmax';
import type { CombatInput, CombatPlan } from '../combat.types';

const INPUT = {
  discipline: 'mma',
  goal: 'power',
  level: 'advanced',
  weeks: 8,
  daysPerWeek: 4,
  bodyweight: 80,
  startDate: '2026-01-05',
} as CombatInput;

const FULL_EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'sled', 'kettlebell'];

const build = (over: Partial<CombatInput> = {}): CombatPlan =>
  finalizeCombatPlan(buildCombatPlan({ ...INPUT, ...over }));
const allEx = (p: CombatPlan) => p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
const allIds = (p: CombatPlan) => allEx(p).map((e) => e.id);
const ctx = (equipment: string[] = [], over: Partial<CombatAdmitCtx> = {}): CombatAdmitCtx => ({
  equipment,
  ...over,
});
const isMultiple = (v: number, step: number) => Math.abs(v / step - Math.round(v / step)) < 1e-9;
const KB_WEIGHTS = [8, 16, 24, 32];

describe('G8: гантельный зал (equipment=[dumbbell])', () => {
  it('ни штанги, ни кабеля/резинок, ни саней, ни тренажёра/гири — в любом стиле и сессии', () => {
    let hasBodyweight = false;
    for (const fightStyle of ['striker', 'hybrid', 'grappler'] as const)
      for (const level of ['intermediate', 'advanced'] as const) {
        const plan = build({ fightStyle, level, equipment: ['dumbbell'] });
        const tag = `${fightStyle}/${level}`;
        const ids = allIds(plan);
        expect(ids.length, tag).toBeGreaterThan(0);
        for (const id of ids) {
          expect(isBarbellCombatId(id), `${tag}: штанга ${id}`).toBe(false);
          expect(isCableCombatId(id), `${tag}: кабель ${id}`).toBe(false);
          expect(isBandCombatId(id), `${tag}: резинки ${id}`).toBe(false);
          expect(isSledCombatId(id), `${tag}: санки ${id}`).toBe(false);
          expect(cbEquipmentOf(id), `${tag}: класс ${id}`).not.toBe('machine');
          expect(cbEquipmentOf(id), `${tag}: класс ${id}`).not.toBe('kettlebell');
          // главный инвариант: каждый id плана допустим оборудованием
          expect(equipmentAllows(id, ['dumbbell']), `${tag}: ${id}`).toBe(true);
          if (cbEquipmentOf(id) === 'bodyweight') hasBodyweight = true;
        }
        expect(ids, `${tag}: face_pull не должен появиться`).not.toContain('face_pull');
      }
    // свой вес гейт не выпилил
    expect(hasBodyweight).toBe(true);
  });

  it('принудительный кабель-пул не обходится: pallof/rope/band исчезают из neck_grip', () => {
    const plan = build({ fightStyle: 'grappler', equipment: ['dumbbell'] });
    for (const id of ['pallof_rotation_press', 'rope_climb', 'band_external_rotation', 'band_pull_apart'])
      expect(allIds(plan)).not.toContain(id);
  });

  it('класс «other» не протекает без чипа «Прочее»: блин/медбол/кувалда/канат', () => {
    const ids = allIds(build({ equipment: ['dumbbell'], level: 'advanced' }));
    for (const id of [
      'plate_pinch',
      'wrist_roller',
      'med_ball_throw',
      'med_ball_slam',
      'med_ball_rot_throw',
      'sledge_hammer',
      'battle_rope',
      'bulgarian_split_heavy',
    ])
      expect(ids, id).not.toContain(id);
    // с явным «Прочее» снаряды снова доступны и план остаётся допустимым
    const withOther = build({ equipment: ['dumbbell', 'other'], level: 'advanced' });
    const otherIds = allIds(withOther);
    expect(otherIds.some((id) => cbEquipmentOf(id) === 'other')).toBe(true);
    for (const id of otherIds) expect(equipmentAllows(id, ['dumbbell', 'other']), id).toBe(true);
  });

  it('шея: гантельный зал падает на изометрию, динамика возвращается с «Прочее»', () => {
    const dynamicNeck = [
      'neck_harness_ext',
      'neck_harness_rotation',
      'neck_lateral_flex',
      'neck_flexion',
      'neck_rotation',
    ];
    const isoNeck = [
      'neck_isometric_front',
      'neck_isometric_back',
      'neck_isometric_side',
      'neck_band_rotation_isometric',
      'neck_eccentric_flexion',
      'neck_bridge_wrestler',
    ];
    const db = allIds(build({ equipment: ['dumbbell'], level: 'advanced' }));
    expect(
      db.some((id) => isoNeck.includes(id)),
      'нет изометрии шеи',
    ).toBe(true);
    for (const id of dynamicNeck) expect(db, id).not.toContain(id);

    const withOther = allIds(build({ equipment: ['dumbbell', 'other'], level: 'advanced' }));
    expect(
      withOther.some((id) => dynamicNeck.includes(id)),
      'динамика шеи не вернулась',
    ).toBe(true);
    for (const id of withOther) expect(equipmentAllows(id, ['dumbbell', 'other']), id).toBe(true);
  });
});

describe('G8-review: гантельный зал не теряет базу верхнего дня', () => {
  it('upper_power: горизонтальный жим И тяга по паттерну, без штанги', () => {
    for (const level of ['intermediate', 'advanced'] as const) {
      const plan = build({ equipment: ['dumbbell'], level });
      const upper = plan.weeksData.flatMap((w) => w.sessions).filter((s) => s.sessionTag === 'upper_power');
      expect(upper.length, `${level}: нет upper_power`).toBeGreaterThan(0);
      for (const sess of upper) {
        const patterns = sess.exercises.map((e) => cbExercisePattern(e.id));
        expect(patterns, `${level} д${sess.day}: нет жима`).toContain('horizontal_push');
        expect(patterns, `${level} д${sess.day}: нет тяги`).toContain('horizontal_pull');
        for (const ex of sess.exercises) expect(isBarbellCombatId(ex.id), `${level} ${ex.id}`).toBe(false);
      }
    }
  });

  it('база гантельного дня — гантельная (bench_db/row_db), а не «0 кг из ниоткуда»', () => {
    const plan = build({ equipment: ['dumbbell'], level: 'advanced' });
    const ids = allIds(plan);
    expect(ids).toContain('bench_db');
    expect(ids).toContain('row_db');
    for (const ex of allEx(plan)) {
      if (ex.id === 'bench_db' || ex.id === 'row_db') expect(ex.weight, ex.id).toBeGreaterThan(0);
      if (ex.id === 'goblet_squat') expect(ex.weight, ex.id).toBeGreaterThan(0);
    }
  });

  it('гоблет-присед — честный вес 24 кг, а не 26 и не перенос штанговых 85%', () => {
    const eq = { ...INPUT, equipment: ['dumbbell'] } as CombatInput;
    const base = weightForCombatExercise('goblet_squat', eq, 'power');
    // дефолт карточки — 24 кг; шаг гантели 2 кг не даёт двойного 24→25→26
    expect(base).toBe(24);
    const heavySquat = weightForCombatExercise(
      'goblet_squat',
      { ...eq, workMaxByExercise: { squat: 200 } } as CombatInput,
      'power',
    );
    // даже 200 кг штанговый присед не превращается в гантель 200×0.85
    expect(heavySquat).toBe(24);
    // явный пользовательский workMax по упражнению уважается
    expect(
      weightForCombatExercise(
        'goblet_squat',
        { ...eq, workMaxByExercise: { goblet_squat: 30 } } as CombatInput,
        'power',
      ),
    ).toBe(30);
  });
});

describe('G8: вес по шагу снаряда', () => {
  it('гиря — только 8/16/24/32 (никогда 22.5/25): снап и сборка', () => {
    for (const [w, expected] of [
      [6, 8],
      [8, 8],
      [14, 16],
      [22.5, 24],
      [24, 24],
      [25, 24],
      [30, 32],
      [40, 32],
    ] as const)
      expect(snapCombatWeightToEquipment('kb_swing', w, FULL_EQUIPMENT), String(w)).toBe(expected);
    // пустой список — легаси-вес без изменений
    expect(snapCombatWeightToEquipment('kb_swing', 22.5, [])).toBe(22.5);

    const direct = weightForCombatExercise('kb_swing', { ...INPUT, equipment: FULL_EQUIPMENT }, 'power');
    expect(KB_WEIGHTS).toContain(direct);

    const plan = build({ equipment: FULL_EQUIPMENT, excludedExercises: ['hang_clean', 'high_pull'] });
    const kb = allEx(plan).filter((e) => cbEquipmentOf(e.id) === 'kettlebell');
    expect(kb.length).toBeGreaterThan(0);
    for (const ex of kb) {
      expect(KB_WEIGHTS, ex.id).toContain(ex.weight);
      for (const ws of ex.workSets) expect(KB_WEIGHTS, `${ex.id} set`).toContain(ws.weight);
    }
  });

  it('гиря 40 → 32 осознанно: потолок стойки 8/16/24/32, а не «тихая» обрезка', () => {
    expect(snapCombatWeightToEquipment('kb_swing', 40, FULL_EQUIPMENT)).toBe(32);
    expect(snapCombatWeightToEquipment('kb_swing', 33, FULL_EQUIPMENT)).toBe(32);
    // без явного оборудования снап не применяется — легаси-вес остаётся как есть
    expect(snapCombatWeightToEquipment('kb_swing', 40, [])).toBe(40);
    expect(KB_WEIGHTS).toContain(32);
    expect(KB_WEIGHTS).not.toContain(40);
  });

  it('штанга — шаг 2.5, гантели/тренажёр/блоки — шаг 2, у гири нет 22.5/25', () => {
    const plan = build({ equipment: FULL_EQUIPMENT });
    let barbell = 0;
    let dumbbellLike = 0;
    for (const ex of allEx(plan)) {
      if (!(ex.weight > 0)) continue;
      if (cbEquipmentOf(ex.id) === 'barbell') {
        barbell += 1;
        expect(isMultiple(ex.weight, 2.5), `${ex.id} ${ex.weight}`).toBe(true);
      } else if (['dumbbell', 'machine', 'cable'].includes(cbEquipmentOf(ex.id))) {
        dumbbellLike += 1;
        expect(isMultiple(ex.weight, 2), `${ex.id} ${ex.weight}`).toBe(true);
      } else if (cbEquipmentOf(ex.id) === 'kettlebell') {
        expect(KB_WEIGHTS, ex.id).toContain(ex.weight);
      }
    }
    expect(barbell).toBeGreaterThan(0);
    expect(dumbbellLike).toBeGreaterThan(0);
  });

  it('штраф за отсутствие кабеля/саней убран: база не проседает', () => {
    const barbellOnly = { ...INPUT, equipment: ['barbell'] } as CombatInput;
    const full = { ...INPUT, equipment: FULL_EQUIPMENT } as CombatInput;
    for (const id of ['squat', 'row_bar', 'ohp', 'rdl', 'bench_bar'])
      expect(weightForCombatExercise(id, barbellOnly, 'power'), id).toBe(weightForCombatExercise(id, full, 'power'));
    // и вес живой (не «0 из-за замены»)
    expect(weightForCombatExercise('squat', barbellOnly, 'power')).toBeGreaterThan(0);
  });
});

describe('G8: пустой список оборудования — план не меняется', () => {
  it('equipment=[] и equipment=undefined дают одинаковые недели', () => {
    const explicit = build({ equipment: [] });
    const legacy = build({ equipment: undefined });
    expect(JSON.stringify(explicit.weeksData)).toBe(JSON.stringify(legacy.weeksData));
  });

  it('пустой список = всё (включая класс other), гейт остаётся байт-совместимым', () => {
    // Чип «Прочее» не нужен: пусто = доступно всё, как до G8. Это и держит
    // легаси-план байт-в-байт — ранний return в equipmentAllows не изменился.
    for (const id of ['plate_pinch', 'neck_harness_ext', 'med_ball_throw', 'sledge_hammer', 'battle_rope'])
      expect(equipmentAllows(id, []), id).toBe(true);
  });

  it('байт-совместимость с планом до G8 (id плана + набор упражнений)', () => {
    const plan = build({ equipment: [] });
    const unique = [...new Set(allIds(plan))].sort();
    // id = хеш значимых входов; пустой список оборудования = легаси-вход
    expect(plan.id).toBe('cb_0t515l4');
    // набор упражнений 8-недельного mma/power/advanced 4× не изменился
    expect(unique.join(',')).toBe(
      'ab_wheel,bench_bar,bulgarian_split_heavy,face_pull,gi_grip_pullup,kb_swing,landmine_180,' +
        'neck_eccentric_flexion,neck_harness_ext,neck_isometric_side,rdl,row_bar,squat',
    );
    expect(allEx(plan).length).toBe(173);
  });
});

describe('G8: cbSwapCandidates — паттерн → группа → допустимое', () => {
  it('bench_bar: сначала тот же паттерн (жим гантелей/с пола/отжимания)', () => {
    const c = cbSwapCandidates('bench_bar', ctx());
    expect(c.slice(0, 3)).toEqual(['bench_db', 'bench_floor', 'pushup']);
    expect(c).not.toContain('bench_bar');
    expect(c.length).toBeLessThanOrEqual(8);
    for (const id of c) expect(admitCombatExercise(id, ctx()), id).toBe(true);
  });

  it('P3: весь список жима — только жимовая семья (никаких приседов/жима ногами)', () => {
    const c = cbSwapCandidates('bench_bar', ctx());
    expect(c.length).toBe(8);
    for (const id of c) expect(['horizontal_push', 'vertical_push'], id).toContain(cbExercisePattern(id));
    expect(c).not.toContain('leg_press');
    expect(c).not.toContain('hack_squat');
    // присед не должен предлагать жимы (обратная сторона того же дефекта)
    for (const id of cbSwapCandidates('squat', ctx()))
      expect(['horizontal_push', 'vertical_push'], id).not.toContain(cbExercisePattern(id));
  });

  it('bench_bar с гантелями: кандидаты проходят admit, штанга/кабель/санки не предлагаются', () => {
    const c = cbSwapCandidates('bench_bar', ctx(['dumbbell']));
    expect(c).toContain('bench_db');
    expect(c).toContain('pushup');
    expect(c).not.toContain('bench_floor');
    for (const id of c) {
      expect(isBarbellCombatId(id), id).toBe(false);
      expect(isCableCombatId(id), id).toBe(false);
      expect(isSledCombatId(id), id).toBe(false);
      expect(admitCombatExercise(id, ctx(['dumbbell'])), id).toBe(true);
    }
  });

  it('squat: родня по паттерну, включая каталог; machine — только тренажёр', () => {
    const c = cbSwapCandidates('squat', ctx());
    expect(c[0]).toBe('front_squat');
    for (const id of ['front_squat', 'zercher_squat', 'cossack_squat', 'hack_squat', 'leg_press', 'squat_ssb'])
      expect(c, id).toContain(id);
    const machine = cbSwapCandidates('squat', ctx(['machine']));
    expect(machine).toContain('hack_squat');
    expect(machine).toContain('leg_press');
    expect(machine).not.toContain('front_squat');
    expect(machine).not.toContain('squat_ssb');
    // гантельный зал: присед меняется на гоблет-присед
    const db = cbSwapCandidates('squat', ctx(['dumbbell']));
    expect(db).toContain('goblet_squat');
    expect(db).not.toContain('hack_squat');
  });

  it('pallof требует кабель: с гантелями кабельных кандидатов нет', () => {
    const noCable = cbSwapCandidates('pallof_rotation_press', ctx(['dumbbell']));
    expect(noCable).not.toContain('pallof_press');
    expect(noCable.some((id) => isCableCombatId(id))).toBe(false);
    const cable = cbSwapCandidates('pallof_rotation_press', ctx(['cable']));
    expect(cable).toContain('pallof_press');
    expect(cable).not.toContain('pallof_rotation_press');
  });

  it('исключения, ударный режим и неизвестный id уважаются', () => {
    const excl = cbSwapCandidates('bench_bar', ctx([], { excludedExercises: ['bench_db'] }));
    expect(excl).not.toContain('bench_db');
    const lowImpact = cbSwapCandidates('box_jump', ctx([], { lowImpactMode: true }));
    expect(lowImpact.some((id) => ['box_jump', 'depth_jump', 'broad_jump', 'med_ball_slam'].includes(id))).toBe(false);
    expect(cbSwapCandidates('nope_x', ctx())).toEqual([]);
  });

  it('шея: паттерн+группа раньше чужой изоляции (список не размывается)', () => {
    const c = cbSwapCandidates('neck_harness_ext', ctx());
    expect(c.slice(0, 3)).toEqual(['neck_harness_rotation', 'neck_lateral_flex', 'neck_flexion']);
    for (const id of c) expect(id.startsWith('neck_'), id).toBe(true);
  });

  it('пустое оборудование: кандидаты есть и все проходят admit; ≤8 и без текущего', () => {
    for (const id of ['bench_bar', 'squat', 'row_bar', 'ohp', 'pallof_rotation_press', 'neck_harness_ext']) {
      const c = cbSwapCandidates(id, ctx());
      expect(c.length, id).toBeGreaterThan(0);
      expect(c.length, id).toBeLessThanOrEqual(8);
      expect(c, id).not.toContain(id);
      for (const cand of c) expect(admitCombatExercise(cand, ctx()), `${id} → ${cand}`).toBe(true);
    }
  });
});
