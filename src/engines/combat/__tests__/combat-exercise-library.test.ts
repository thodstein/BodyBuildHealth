import { describe, expect, it } from 'vitest';
import {
  coverageForIds,
  getCombatExerciseInfo,
  listCombatExerciseLibraryIds,
  validateCombatExerciseLibrary,
  type CombatExerciseLibraryEntry,
} from '../combat-exercise-library';

const REQUIRED_IDS = [
  'bench_bar',
  'bench_db',
  'row_bar',
  'row_db',
  'ohp',
  'db_press',
  'pullup',
  'chinup',
  'pulldown',
  'face_pull',
  'squat',
  'front_squat',
  'goblet_squat',
  'rdl',
  'rdl_db',
  'deadlift',
  'trap_bar_dead',
  'bulgarian_split_heavy',
  'single_leg_rdl_combat',
  'cossack_squat',
  'step_up',
  'hip_thrust',
  'kb_swing',
  'box_jump',
  'depth_jump',
  'broad_jump',
  'hang_clean',
  'high_pull',
  'push_press',
  'zercher_squat',
  'nordic_curl',
  'glute_ham_raise',
  'calf_raise',
  'neck_harness_ext',
  'neck_lateral_flex',
  'neck_flexion',
  'neck_rotation',
  'neck_bridge_wrestler',
  'neck_isometric_front',
  'neck_isometric_back',
  'neck_isometric_side',
  'neck_band_rotation_isometric',
  'neck_eccentric_flexion',
  'neck_harness_rotation',
  'gi_grip_pullup',
  'towel_pullup',
  'rope_climb',
  'plate_pinch',
  'wrist_roller',
  'wrist_flexion',
  'wrist_extension',
  'farmer_carry',
  'fat_bar_row',
  'sled_push',
  'sled_pull',
  'landmine_rotation',
  'landmine_180',
  'pallof_rotation_press',
  'med_ball_throw',
  'med_ball_slam',
  'med_ball_rot_throw',
  'suitcase_carry',
  'deadbug',
  'hollow_hold',
  'side_plank',
  'ab_wheel',
  'copenhagen_plank',
  'battle_rope',
  'sledge_hammer',
  'band_external_rotation',
  'band_pull_apart',
  'ytw_raise',
  'single_arm_row',
  'landmine_press',
  'pushup',
  'bench_floor',
  'row_tbar',
  'seated_row',
  'row_inverted',
  'ohp_seated',
  'hack_squat',
  'leg_press',
  'squat_ssb',
  'cable_woodchop',
  'pallof_press',
  'farmer_walk',
];

describe('combat-exercise-library · C-P1-3', () => {
  it('покрывает все ключевые id пула и кондиции', () => {
    expect(coverageForIds(REQUIRED_IDS)).toEqual([]);
    const ids = listCombatExerciseLibraryIds();
    expect(ids.length).toBeGreaterThanOrEqual(REQUIRED_IDS.length);
    expect(ids.length).toBe(120);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('каждая карточка заполнена, без мусора, с альтернативами не на себя', () => {
    expect(validateCombatExerciseLibrary()).toEqual([]);
    for (const id of listCombatExerciseLibraryIds()) {
      const info: CombatExerciseLibraryEntry = getCombatExerciseInfo(id);
      expect(info.id).toBe(id);
      for (const field of ['name', 'group', 'pattern', 'why', 'how', 'evidence'] as const) {
        expect(String(info[field]).trim().length, `${id}.${field}`).toBeGreaterThan(0);
        expect(`${info[field]}`, `${id}.${field}`).not.toMatch(/undefined|NaN|\[object Object\]/);
      }
      for (const field of ['muscles', 'risks', 'alternatives'] as const) {
        expect(Array.isArray(info[field]) && info[field].length > 0, `${id}.${field}`).toBe(true);
        for (const line of info[field]) {
          expect(String(line).trim().length, `${id}.${field}`).toBeGreaterThan(0);
          expect(line).not.toMatch(/undefined|NaN/);
        }
      }
      expect(info.alternatives).not.toContain(id);
      expect(info.caveat == null ? '' : info.caveat).not.toMatch(/undefined|NaN/);
    }
  });

  it('доказательность честная: шея — не доказанная защита от сотрясения, база — ACSM', () => {
    for (const id of listCombatExerciseLibraryIds().filter((x) => x.startsWith('neck_'))) {
      const info = getCombatExerciseInfo(id);
      expect(info.evidence, id).toContain('не доказанная защита от сотрясения');
      expect(info.evidence, id).toContain('S21/S29');
      expect(info.caveat, id).toContain('не доказанная защита от сотрясения');
    }
    const bench = getCombatExerciseInfo('bench_bar');
    expect(bench.evidence).toContain('ACSM');
    expect(bench.evidence).toContain('S12');
    expect(bench.evidence).toContain('прямых RCT');
    // никаких выдуманных мг/доз/процентов в evidence
    for (const id of listCombatExerciseLibraryIds()) {
      expect(getCombatExerciseInfo(id).evidence).not.toMatch(/\d+\s*(мг|мл|кг|%)/);
    }
  });

  it('неизвестный id → обобщённая карточка с честной оговоркой, не undefined', () => {
    const info = getCombatExerciseInfo('custom_unknown_ex', 'Неизвестное упражнение');
    expect(info).toBeTruthy();
    expect(info.id).toBe('custom_unknown_ex');
    expect(info.name).toBe('Неизвестное упражнение');
    expect(info.caveat).toBe('индивидуальная карточка не задана — общие принципы группы');
    expect(info.why.length).toBeGreaterThan(0);
    expect(info.how.length).toBeGreaterThan(0);
    expect(info.muscles.length).toBeGreaterThan(0);
    expect(info.risks.length).toBeGreaterThan(0);
    expect(info.alternatives.length).toBeGreaterThan(0);
    expect(info.evidence).toContain('ACSM');
    expect(`${info.why} ${info.how} ${info.evidence}`).not.toMatch(/undefined|NaN|\[object Object\]/);

    const noName = getCombatExerciseInfo('totally_unknown');
    expect(noName.name).toBe('totally_unknown');
  });

  it('coverageForIds возвращает только отсутствующие id', () => {
    expect(coverageForIds(['bench_bar', 'unknown_a', 'unknown_b', 'unknown_a'])).toEqual(['unknown_a', 'unknown_b']);
  });
});
