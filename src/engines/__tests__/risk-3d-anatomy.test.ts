import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  BODYBUILDER_HEIGHT_UNITS,
  ORGAN_COLORS,
  ORGAN_PACKS,
  ORGAN_PACK_ATTRIBUTION,
  ORGAN_SYSTEM,
  REFERENCE_ORGAN_CENTERS,
  RISK_SYSTEM_IDS,
  SYSTEM_ANCHOR_KEYS,
  SYSTEM_ORGAN_KEYS,
  mapOrganPackPoint,
  organPackTransform,
  organSystemOfKey,
  resolveOrganKey,
  systemHotspotLabel,
} from '../risk-3d-anatomy';

const PUBLIC_DIR = path.join(process.cwd(), 'public');

function readGlbJson(file: string): any {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${file}: не GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
}

function layerChildCount(file: string, layer: string): number {
  const j = readGlbJson(file);
  const rootIdx = (j.scenes?.[0]?.nodes || []).find((i: number) => j.nodes[i]?.name === layer);
  if (rootIdx === undefined) return -1;
  return (j.nodes[rootIdx].children || []).length;
}

function organNodeNames(file: string): string[] {
  const j = readGlbJson(file);
  const rootIdx = (j.scenes?.[0]?.nodes || []).find((i: number) => j.nodes[i]?.name === 'organs');
  if (rootIdx === undefined) return [];
  return (j.nodes[rootIdx].children || []).map((ci: number) => j.nodes[ci]?.name).filter(Boolean);
}

describe('анатомические данные 3D-рисков', () => {
  it('все 6 систем ТЗ имеют органы, а каждый орган из ORGAN_SYSTEM входит в свою систему', () => {
    for (const sys of RISK_SYSTEM_IDS) {
      expect(SYSTEM_ORGAN_KEYS[sys].length, sys).toBeGreaterThan(0);
    }
    for (const [organ, sys] of Object.entries(ORGAN_SYSTEM)) {
      expect(SYSTEM_ORGAN_KEYS[sys], `${organ} → ${sys}`).toContain(organ);
    }
    expect(organSystemOfKey('brain')).toBe('cns');
    expect(organSystemOfKey('heart')).toBe('cardio');
    expect(organSystemOfKey('liver')).toBe('hepatic');
    expect(organSystemOfKey('kidney_l')).toBe('renal');
    expect(organSystemOfKey('spleen')).toBe('hematologic');
    expect(organSystemOfKey('uterus')).toBe('reproductive');
  });

  it('якоря выносок — конкретные органы системы, есть у всех 6 систем', () => {
    for (const sys of RISK_SYSTEM_IDS) {
      const anchors = SYSTEM_ANCHOR_KEYS[sys];
      expect(anchors.length, sys).toBeGreaterThan(0);
      for (const key of anchors) {
        expect(ORGAN_SYSTEM[key], `${sys}: ${key}`).toBe(sys);
      }
    }
    expect(SYSTEM_ANCHOR_KEYS.cardio[0]).toBe('heart');
    expect(SYSTEM_ANCHOR_KEYS.hepatic[0]).toBe('liver');
    expect(SYSTEM_ANCHOR_KEYS.renal[0]).toBe('kidney_l');
    expect(SYSTEM_ANCHOR_KEYS.cns[0]).toBe('brain');
  });

  it('короткие подписи выносок различают пол и не пустые', () => {
    for (const sys of RISK_SYSTEM_IDS) {
      expect(systemHotspotLabel(sys, 'male').length).toBeGreaterThan(2);
      expect(systemHotspotLabel(sys, 'female').length).toBeGreaterThan(2);
    }
    expect(systemHotspotLabel('reproductive', 'female')).toBe('Яичники');
    expect(systemHotspotLabel('reproductive', 'male')).toBe('Простата');
    expect(systemHotspotLabel('cns', 'male')).toBe('Мозг');
  });

  it('подпись анатомической модели нейтральна (без названий источников и лицензий)', () => {
    expect(ORGAN_PACK_ATTRIBUTION).toMatch(/не диагноз/);
    expect(ORGAN_PACK_ATTRIBUTION).not.toMatch(
      /open-anatomy-3d|Open Anatomy|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY|CC0/i,
    );
  });

  it('resolveOrganKey понимает имена мешей/узлов из GLB', () => {
    expect(resolveOrganKey('brain')).toBe('brain');
    expect(resolveOrganKey('organ_heart')).toBe('heart');
    expect(resolveOrganKey('kidney_l_something')).toBe('kidney_l');
    expect(resolveOrganKey('organ_lung_l_mesh')).toBe('lung_l');
    expect(resolveOrganKey('unknown_mesh')).toBeNull();
  });

  it('преобразование пака сохраняет анатомию: мозг выше сердца, сердце выше печени, левая почка слева', () => {
    for (const sex of ['male', 'female'] as const) {
      const ref = REFERENCE_ORGAN_CENTERS[sex];
      const mapped: Record<string, [number, number, number]> = {};
      for (const [k, p] of Object.entries(ref)) mapped[k] = mapOrganPackPoint(sex, p);
      const pelvicKey = sex === 'female' ? 'uterus' : 'reproductive';
      const kidneyY = (mapped.kidney_l[1] + mapped.kidney_r[1]) / 2;
      expect(mapped.brain[1], sex).toBeGreaterThan(mapped.heart[1]);
      expect(mapped.heart[1], sex).toBeGreaterThan(mapped.liver[1]);
      expect(mapped.liver[1], sex).toBeGreaterThan(kidneyY);
      expect(kidneyY, sex).toBeGreaterThan(mapped[pelvicKey][1]);
      expect(mapped.kidney_l[0], sex).toBeGreaterThan(0);
      expect(mapped.kidney_r[0], sex).toBeLessThan(0);
      expect(mapped.heart[2], sex).toBeGreaterThan(mapped.kidney_l[2]); // сердце спереди, почки сзади
      expect(mapped.brain[1], sex).toBeGreaterThan(0.7);
      expect(mapped.brain[1], sex).toBeLessThan(1.05);
      expect(mapped[pelvicKey][1], sex).toBeGreaterThan(-0.3);
      expect(mapped[pelvicKey][1], sex).toBeLessThan(0.3);
    }
    expect(organPackTransform('male').scale).toBeCloseTo(BODYBUILDER_HEIGHT_UNITS / 1.719, 4);
    expect(organPackTransform('female').offsetY).toBe(-1);
  });
});

describe('ассеты 3D: анатомические паки (кожа + скелет + мышцы + органы) существуют и компактны', () => {
  for (const sex of ['male', 'female'] as const) {
    it(`пак ${sex}: кожа, скелет (28), 41 мышца, все органы (включая мозг) и 6 систем`, () => {
      const pack = ORGAN_PACKS[sex];
      const file = path.join(PUBLIC_DIR, pack.url.replace(/^\/+/, ''));
      expect(fs.existsSync(file), file).toBe(true);
      const size = fs.statSync(file).size;
      expect(size).toBeGreaterThan(1_000_000);
      expect(size).toBeLessThan(8 * 1024 * 1024); // компактно для APK/PWA
      expect(layerChildCount(file, 'skin')).toBe(1);
      expect(layerChildCount(file, 'skeleton')).toBe(pack.skeletonCount);
      expect(pack.skeletonCount).toBe(28);
      expect(layerChildCount(file, 'muscles')).toBe(pack.muscleCount);
      expect(pack.muscleCount).toBe(41);
      const names = organNodeNames(file);
      expect(names.length).toBe(pack.organCount);
      for (const name of names) {
        expect(resolveOrganKey(name), `${sex}: ключ органа ${name}`).toBe(name);
        expect(ORGAN_COLORS[name], `${sex}: цвет органа ${name}`).toBeTruthy();
      }
      expect(names).toContain('brain');
      expect(names).toContain('heart');
      expect(names).toContain('liver');
      expect(names).toContain('kidney_l');
      expect(names).toContain('kidney_r');
      expect(names).toContain('spleen');
      expect(names).toContain('lung_l');
      expect(names).toContain('lung_r');
      expect(names).toContain('stomach');
      expect(names).toContain('pancreas');
      if (sex === 'male') {
        expect(names).toContain('reproductive');
        expect(names).toContain('prostate');
      } else {
        expect(names).toContain('uterus');
        expect(names).toContain('ovary_l');
        expect(names).toContain('ovary_r');
        expect(names).toContain('fallopian_tubes');
        expect(names).toContain('vagina');
      }
      // Каждая система ТЗ покрыта хотя бы одним органом, реально присутствующим в паке.
      const allowed =
        sex === 'female'
          ? new Set([
              'brain',
              'cerebellum',
              'brainstem',
              'pituitary',
              'heart',
              'liver',
              'gallbladder',
              'kidney_l',
              'kidney_r',
              'ureter_l',
              'ureter_r',
              'bladder',
              'adrenal_l',
              'adrenal_r',
              'spleen',
              'uterus',
              'ovary_l',
              'ovary_r',
              'fallopian_tubes',
              'vagina',
            ])
          : new Set([
              'brain',
              'cerebellum',
              'brainstem',
              'pituitary',
              'heart',
              'liver',
              'gallbladder',
              'kidney_l',
              'kidney_r',
              'ureter_l',
              'ureter_r',
              'bladder',
              'adrenal_l',
              'adrenal_r',
              'spleen',
              'reproductive',
              'prostate',
            ]);
      for (const sys of RISK_SYSTEM_IDS) {
        const present = SYSTEM_ORGAN_KEYS[sys].filter((k) => names.includes(k) && allowed.has(k));
        expect(present.length, `${sex}: ${sys}`).toBeGreaterThan(0);
      }
      // GLB действительно meshopt-сжатый (компактность не за счёт пустого файла).
      const j = readGlbJson(file);
      expect(j.meshes?.length || 0).toBeGreaterThanOrEqual(6);
      expect(j.extensionsUsed).toContain('EXT_meshopt_compression');
      expect(j.extensionsUsed).toContain('KHR_mesh_quantization');
    });
  }
});
