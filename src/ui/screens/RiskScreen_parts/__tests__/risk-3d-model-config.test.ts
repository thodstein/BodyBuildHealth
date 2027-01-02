/**
 * risk-3d-model-config.test.ts — конфигурация 3D-сцены рисков: ракурсы, слои,
 * прозрачность тела и размещение выносок. Проверяет инварианты, которые иначе
 * ломаются тихо: 3/4-ракурс не «фас», все ракурсы в пределах OrbitControls
 * (дистанция и полярный угол), рентген прозрачнее сплошного экорше, слои
 * покрывают «Органы · Мышцы · Скелет», выноска не уходит за край сцены.
 */
import { describe, expect, it } from 'vitest';
import {
  createOrganicBumpTexture,
  placeCallout,
  RENDER_LOOK,
  RISK3D_LAYER_MODES,
  RISK3D_VIEW_ITEMS,
  RISK3D_VIEW_PRESETS,
  type ViewName,
} from '../TZRisk3DModel';

describe('TZRisk3DModel: конфигурация камеры и слоёв', () => {
  it('четыре ракурса и три слоя с уникальными id', () => {
    const views = RISK3D_VIEW_ITEMS.map((v) => v.id);
    expect(views).toEqual(['oblique', 'front', 'side', 'back']);
    expect(new Set(views).size).toBe(views.length);
    for (const v of RISK3D_VIEW_ITEMS) {
      const preset = RISK3D_VIEW_PRESETS[v.id as ViewName];
      expect(preset, v.id).toBeTruthy();
      const len = Math.hypot(...preset.dir);
      expect(len, v.id).toBeGreaterThan(0.2);
      // Дистанция в пределах OrbitControls (2.1..5.6) и с запасом на рост 2 ед.
      expect(preset.dist).toBeGreaterThan(2.1);
      expect(preset.dist).toBeLessThan(5.6);
      // Полярный угол (от +Y) в пределах controls.minPolarAngle..maxPolarAngle.
      const polar = Math.acos(preset.dir[1] / len);
      expect(polar, v.id).toBeGreaterThanOrEqual(Math.PI * 0.12);
      expect(polar, v.id).toBeLessThanOrEqual(Math.PI * 0.89);
    }
    expect(RISK3D_LAYER_MODES.map((m) => m.id)).toEqual(['organs', 'muscles', 'skeleton']);
    expect(RISK3D_VIEW_PRESETS.oblique.dir[0]).toBeGreaterThan(0.2);
    expect(RISK3D_VIEW_PRESETS.oblique.dir[2]).toBeGreaterThan(0.5);
    expect(RISK3D_VIEW_PRESETS.back.dir[2]).toBeLessThan(-0.5);
  });

  it('рентген прозрачнее сплошного экорше; кожа — тонкий силуэт', () => {
    expect(RENDER_LOOK.bodyOpacityXray).toBeGreaterThan(0);
    expect(RENDER_LOOK.bodyOpacityXray).toBeLessThan(0.35);
    expect(RENDER_LOOK.bodyOpacitySolid).toBe(1);
    expect(RENDER_LOOK.skinOpacityXray).toBeLessThanOrEqual(0.05);
    expect(RENDER_LOOK.skinOpacityXray).toBeLessThan(RENDER_LOOK.skinOpacitySolid);
    expect(RENDER_LOOK.muscleOpacitySkeleton).toBeLessThan(RENDER_LOOK.bodyOpacityXray);
  });

  it('placeCallout: выноска не обрезается у верхнего/бокового края и скрывается вне сцены', () => {
    // Обычное положение — над якорем.
    const normal = placeCallout(200, 300, 120, 48, 400, 500);
    expect(normal).toMatchObject({ place: 'above', visible: true, x: 200 });
    expect(normal.y - 48).toBeGreaterThanOrEqual(8);

    // Мозг/CNS у верхней грани: сверху места нет — переворачиваем под якорь.
    const top = placeCallout(200, 30, 120, 48, 400, 500);
    expect(top.place).toBe('below');
    expect(top.y).toBeGreaterThanOrEqual(8);
    expect(top.y + 48).toBeLessThanOrEqual(500 - 8);

    // Якорь у левого/правого края — центр выноски зажимается внутрь сцены.
    const left = placeCallout(2, 300, 140, 48, 400, 500);
    expect(left.x - 70).toBeGreaterThanOrEqual(8);
    const right = placeCallout(398, 300, 140, 48, 400, 500);
    expect(right.x + 70).toBeLessThanOrEqual(400 - 8);

    // Якорь вне сцены (зум/поворот) — скрываем вместо обрезки.
    expect(placeCallout(-40, 200, 120, 48, 400, 500).visible).toBe(false);
    expect(placeCallout(200, 620, 120, 48, 400, 500).visible).toBe(false);
  });

  it('createOrganicBumpTexture: безопасен без 2D-canvas в jsdom и не бросает исключений', () => {
    for (const kind of ['muscle', 'organ', 'bone'] as const) {
      const res = createOrganicBumpTexture(kind);
      // В jsdom getContext('2d') может вернуть null — функция честно отдаёт null или текстуру.
      if (res) {
        expect(res.image.width).toBe(256);
        expect(res.image.height).toBe(256);
        res.dispose();
      } else {
        expect(res).toBeNull();
      }
    }
  });
});
