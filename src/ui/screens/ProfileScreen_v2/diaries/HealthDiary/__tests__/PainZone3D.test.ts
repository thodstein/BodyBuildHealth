/**
 * PainZone3D.test.ts — юнит-тесты чистой логики 3D-карты зон боли:
 * назначение вертексов зонам по якорям (без WebGL), 13 легаси-зон (левая/правая)
 * и 93 детальных якоря 95-зонной карты «Здоровья» (B2).
 */
import { describe, it, expect } from 'vitest';
import {
  assignVertexZones,
  ZONE_ANCHORS,
  SIDE_ZONES,
  baseZoneKey,
  DETAILED_ZONE_ANCHORS,
  anchorBaseKey,
  anchorLabel,
  anchorZoneValue,
  chipZonesForAnchors,
} from '../PainZone3D';
import { BODY_ZONE_LIST } from '../../../../../../engines/studios/health-body-map.engine';

describe('ZONE_ANCHORS / SIDE_ZONES', () => {
  it('якорей ровно 13 (по 2 на сторону + поясница)', () => {
    expect(ZONE_ANCHORS.length).toBe(13);
    expect(SIDE_ZONES.length).toBe(13);
  });

  it('все 7 базовых зон покрыты якорями', () => {
    const bases = new Set(SIDE_ZONES.map((z) => z.base));
    expect(bases.size).toBe(7);
    for (const id of ['shoulders', 'elbows', 'wrists', 'lower_back', 'hips', 'knees', 'ankles']) {
      expect(bases.has(id)).toBe(true);
    }
  });

  it('парные зоны имеют левую и правую стороны', () => {
    const ids = SIDE_ZONES.map((z) => z.id);
    for (const id of [
      'shoulders_l',
      'shoulders_r',
      'elbows_l',
      'elbows_r',
      'wrists_l',
      'wrists_r',
      'hips_l',
      'hips_r',
      'knees_l',
      'knees_r',
      'ankles_l',
      'ankles_r',
    ]) {
      expect(ids).toContain(id);
    }
    expect(ids).toContain('lower_back');
  });

  it('baseZoneKey убирает суффикс стороны', () => {
    expect(baseZoneKey('shoulders_l')).toBe('shoulders');
    expect(baseZoneKey('ankles_r')).toBe('ankles');
    expect(baseZoneKey('lower_back')).toBe('lower_back');
  });
});

describe('assignVertexZones', () => {
  it('присваивает зону вертексам внутри якорной сферы', () => {
    // центр якоря "knees_r": (0.08, -0.46, -0.34)
    const positions = new Float32Array([0.08, -0.46, -0.34]);
    const out = assignVertexZones(positions);
    expect(out[0]).toBeGreaterThanOrEqual(0);
    const id = ZONE_ANCHORS[out[0]].id;
    expect(id).toBe('knees_r');
  });

  it('оставляет −1 для вертексов вне всех зон (голова)', () => {
    const positions = new Float32Array([0, 0.95, 0]);
    const out = assignVertexZones(positions);
    expect(out[0]).toBe(-1);
  });

  it('левая и правая стороны различаются', () => {
    const positions = new Float32Array([
      -0.45,
      0.6,
      0.12, // левое плечо (рука поднята вперёд)
      0.15,
      0.35,
      -0.05, // правое плечо
    ]);
    const out = assignVertexZones(positions);
    const ids = Array.from(out, (i) => (i >= 0 ? ZONE_ANCHORS[i].id : null));
    expect(ids[0]).toBe('shoulders_l');
    expect(ids[1]).toBe('shoulders_r');
  });

  it('плечи/локти/запястья распределяются по высоте рук', () => {
    const positions = new Float32Array([
      -0.45,
      0.6,
      0.12, // плечо
      -0.48,
      0.36,
      0.26, // локоть
      -0.37,
      0.2,
      0.34, // запястье
    ]);
    const out = assignVertexZones(positions);
    const ids = Array.from(out, (i) => (i >= 0 ? ZONE_ANCHORS[i].id : null));
    expect(ids[0]).toBe('shoulders_l');
    expect(ids[1]).toBe('elbows_l');
    expect(ids[2]).toBe('wrists_l');
  });

  it('поясница и колени на центральной линии', () => {
    const positions = new Float32Array([
      0,
      0.12,
      -0.45, // поясница (зад, −z)
      -0.25,
      -0.54,
      0.34, // левое колено
    ]);
    const out = assignVertexZones(positions);
    const ids = Array.from(out, (i) => (i >= 0 ? ZONE_ANCHORS[i].id : null));
    expect(ids[0]).toBe('lower_back');
    expect(ids[1]).toBe('knees_l');
  });

  it('голеностопы внизу ног', () => {
    const positions = new Float32Array([0.23, -0.93, -0.44]);
    const out = assignVertexZones(positions);
    expect(out[0]).toBeGreaterThanOrEqual(0);
    expect(ZONE_ANCHORS[out[0]].id).toBe('ankles_r');
  });

  it('кастомные якоря работают', () => {
    const anchors = [{ id: 'head', pos: [0, 1, 0] as [number, number, number], r: 0.5 }];
    const positions = new Float32Array([0, 0.99, 0]);
    const out = assignVertexZones(positions, anchors);
    expect(out[0]).toBe(0);
  });
});

describe('DETAILED_ZONE_ANCHORS — 93 детальных якоря 95-зонной карты (B2)', () => {
  it('по одному якорю на каждую зону каталога, без дублей', () => {
    expect(DETAILED_ZONE_ANCHORS.length).toBe(93);
    expect(BODY_ZONE_LIST.length).toBe(93);
    const ids = DETAILED_ZONE_ANCHORS.map((a) => a.id);
    expect(new Set(ids).size).toBe(93);
    for (const z of BODY_ZONE_LIST) expect(ids, z.id).toContain(z.id);
  });

  it('координаты в габаритах модели, радиусы положительные, base — легаси-ключи 7 базовых зон', () => {
    const legacy = new Set(['shoulders', 'elbows', 'wrists', 'hips', 'knees', 'ankles']);
    for (const a of DETAILED_ZONE_ANCHORS) {
      expect(
        a.pos.every((v) => Number.isFinite(v)),
        a.id,
      ).toBe(true);
      expect(Math.abs(a.pos[0]), a.id).toBeLessThanOrEqual(0.7);
      expect(a.pos[1], a.id).toBeGreaterThanOrEqual(-1.02);
      expect(a.pos[1], a.id).toBeLessThanOrEqual(1.0);
      expect(Math.abs(a.pos[2]), a.id).toBeLessThanOrEqual(0.7);
      expect(a.r, a.id).toBeGreaterThan(0.1);
      if (a.base) expect(legacy.has(a.base), a.id).toBe(true);
    }
  });

  it('assignVertexZones с детальными якорями различает перед/зад и стороны', () => {
    const chestL = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'chest_l')!;
    const chestR = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'chest_r')!;
    const scapulaL = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'scapula_l')!;
    const positions = new Float32Array([...chestL.pos, ...chestR.pos, ...scapulaL.pos]);
    const out = assignVertexZones(positions, DETAILED_ZONE_ANCHORS);
    expect(DETAILED_ZONE_ANCHORS[out[0]].id).toBe('chest_l');
    expect(DETAILED_ZONE_ANCHORS[out[1]].id).toBe('chest_r');
    expect(DETAILED_ZONE_ANCHORS[out[2]].id).toBe('scapula_l');
  });

  it('anchorZoneValue: приоритет детального ключа, затем легаси-базы; мусор → 0', () => {
    const chestL = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'chest_l')!;
    expect(anchorZoneValue(chestL, { chest_l: 6 })).toBe(6);
    expect(anchorZoneValue(chestL, { chest_r: 6 })).toBe(0);

    const kneeL = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'knee_l')!;
    expect(anchorBaseKey(kneeL)).toBe('knees');
    expect(anchorZoneValue(kneeL, { knee_l: 3 })).toBe(3);
    expect(anchorZoneValue(kneeL, { knees: 5 })).toBe(5); // фолбэк на легаси-ключ
    expect(anchorZoneValue(kneeL, { knee_l: 3, knees: 9 })).toBe(3); // детальный приоритет
    expect(anchorZoneValue(kneeL, { knee_l: Number.NaN })).toBe(0);
    expect(anchorZoneValue(kneeL, null)).toBe(0);
    expect(anchorZoneValue(kneeL, undefined)).toBe(0);
  });

  it('anchorLabel и chipZonesForAnchors: подписи 95-зонной карты, 93 чипа; легаси — прежние 13', () => {
    const chestL = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'chest_l')!;
    expect(anchorLabel(chestL)).toBe('Грудь слева');
    const head = DETAILED_ZONE_ANCHORS.find((a) => a.id === 'head')!;
    expect(anchorLabel(head)).toBe('Голова (лоб)');

    const chips = chipZonesForAnchors(DETAILED_ZONE_ANCHORS);
    expect(chips.length).toBe(93);
    expect(chips.find((c) => c.id === 'chest_l')!.label).toBe('Грудь слева');
    expect(chips.find((c) => c.id === 'knee_l')!.base).toBe('knees');
    expect(chipZonesForAnchors(ZONE_ANCHORS)).toBe(SIDE_ZONES);
  });
});
