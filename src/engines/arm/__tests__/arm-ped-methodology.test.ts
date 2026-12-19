/**
 * arm-ped-methodology.test.ts — wave 8: ARM-методика планирования на фоне PED.
 *
 * Проверяет: детерминизм, безопасность пустого/битого входа, канонизацию PED
 * (как в ARM-билдере), переиспользование MRV-логики adaptForPEDs + tendonCap
 * 1.5× / потолок 1.7×, warning по неизвестному id, disclaimer и отсутствие
 * Date/Math.random в движке.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  recommendArmPedMethodology,
  ARM_PED_HONESTY_DISCLAIMER,
  ARM_PED_TYPES,
  ARM_PED_TENDON_CAP,
  ARM_PED_COMBINED_CLAMP,
  ARM_PED_SOFT_ABOVE_CAP,
} from '../arm-ped-methodology';
import { adaptForPEDs } from '../../bb/bb-ped-adaptation.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-ped-methodology.ts'), 'utf8');
const BUILDER_SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-builder.engine.ts'), 'utf8');

const SECTION_IDS = ['tendon', 'intensity', 'volume', 'monitoring', 'safety', 'schemes'];

function expectedArmPedMult(raw: number): number {
  const capped =
    raw <= ARM_PED_TENDON_CAP ? raw : ARM_PED_TENDON_CAP + (raw - ARM_PED_TENDON_CAP) * ARM_PED_SOFT_ABOVE_CAP;
  return Math.max(1, Math.min(ARM_PED_COMBINED_CLAMP, capped));
}

function fmt2(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

describe('arm-ped-methodology: source-guard', () => {
  it('чистый детерминированный движок: без Date/random/storage/UI', () => {
    expect(SRC).not.toMatch(/\bDate\b/);
    expect(SRC).not.toMatch(/Math\.random/);
    expect(SRC).not.toMatch(/localStorage|sessionStorage/);
    expect(SRC).not.toMatch(/document\.|window\./);
    expect(SRC).toContain('export function recommendArmPedMethodology');
    expect(SRC).toContain('export const ARM_PED_HONESTY_DISCLAIMER');
    expect(SRC).not.toMatch(/\bany\b/);
  });

  it('disclaimer содержит off-label, не медицинская рекомендация, врача/эндокринолога, WAF/WADA и риски', () => {
    for (const phrase of [
      'off-label',
      'не медицинская рекомендация',
      'врача/эндокринолога',
      'WAF anti-doping',
      'WADA/WAF',
      'Индивидуальные риски',
    ]) {
      expect(ARM_PED_HONESTY_DISCLAIMER).toContain(phrase);
    }
  });
});

describe('arm-ped-methodology: пустой и битый вход', () => {
  it('без входа → честный минимальный результат с disclaimer', () => {
    const r = recommendArmPedMethodology();
    expect(r.active).toEqual([]);
    expect(r.sections).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.sourceRefs).toEqual([]);
    expect(r.honestyNotes).toEqual([ARM_PED_HONESTY_DISCLAIMER]);
  });

  it('null/undefined/{}/битые типы не роняют и не выдумывают PED', () => {
    const malformed: unknown[] = [
      null,
      undefined,
      {},
      { peds: [] },
      { peds: [], doses: {} },
      { peds: null, doses: null },
      { peds: 123, doses: 'oops' },
      { peds: [null, 42, ''], doses: [] },
    ];
    for (const input of malformed) {
      expect(() => recommendArmPedMethodology(input as any)).not.toThrow();
      const r = recommendArmPedMethodology(input as any);
      expect(r.active).toEqual([]);
      expect(r.sections).toEqual([]);
      expect(r.honestyNotes).toContain(ARM_PED_HONESTY_DISCLAIMER);
    }
  });

  it('peds-строка и doses без peds канонизируются безопасно', () => {
    const byString = recommendArmPedMethodology({ peds: 'AAS', doses: { test_e: 500 } } as any);
    expect(byString.active).toEqual(['AAS']);
    expect(byString.sections.length).toBe(6);
    const byDoses = recommendArmPedMethodology({ doses: { test_e: 500 } } as any);
    expect(byDoses.active).toEqual(['AAS']);
    expect(byDoses.sections.length).toBe(6);
  });
});

describe('arm-ped-methodology: детерминизм и структура', () => {
  const input = {
    peds: ['test_enan', 'gh', 'insulin'],
    doses: { test_enan: 500, gh: 4, insulin: 10 },
    courseIntensity: 'moderate',
    discipline: 'armwrestling',
    level: 'intermediate',
    weeks: 8,
  } as any;

  it('одинаковый вход → одинаковый результат; порядок active канонический', () => {
    const a = recommendArmPedMethodology(input);
    const b = recommendArmPedMethodology(JSON.parse(JSON.stringify(input)));
    expect(a).toEqual(b);
    expect(a.active).toEqual(['AAS', 'insulin', 'GH']);
    expect(ARM_PED_TYPES).toEqual(['AAS', 'insulin', 'MGF', 'IGF1', 'GH']);
    expect(a.sections.map((s) => s.id)).toEqual(SECTION_IDS);
    for (const s of a.sections) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.lines.length).toBeGreaterThan(0);
      expect(s.lines.every((l) => typeof l === 'string' && l.length > 0)).toBe(true);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
    expect(a.warnings).toEqual([]);
    expect(a.sourceRefs.length).toBeGreaterThan(0);
    expect(a.sourceRefs.join(' ')).toContain('arm-builder.engine.ts:865-909');
    expect(a.honestyNotes[0]).toBe(ARM_PED_HONESTY_DISCLAIMER);
  });

  it('одиночный AAS: секции, source refs и MRV по формуле ARM-билдера (adaptForPEDs + tendonCap)', () => {
    const r = recommendArmPedMethodology({ peds: ['AAS'], doses: { AAS: 500 }, courseIntensity: 'moderate' });
    expect(r.active).toEqual(['AAS']);
    expect(r.sections.map((s) => s.id)).toEqual(SECTION_IDS);
    expect(r.sourceRefs.length).toBeGreaterThan(0);
    const adapt = adaptForPEDs(['AAS'] as any, { default: 10 }, { AAS: 500 }, 'moderate');
    const expected = expectedArmPedMult(adapt.combinedMrvMultiplier);
    const volume = r.sections.find((s) => s.id === 'volume')!;
    expect(volume.lines.join(' ')).toContain(`×${fmt2(adapt.combinedMrvMultiplier)}`);
    expect(volume.lines.join(' ')).toContain(`×${fmt2(expected)}`);
    expect(volume.rationale).toContain('bb-ped-adaptation');
  });

  it('несколько PED и без доз: секции строятся, доза не выдумывается', () => {
    const r = recommendArmPedMethodology({ peds: ['AAS', 'GH'] });
    expect(r.active).toEqual(['AAS', 'GH']);
    expect(r.sections.length).toBe(6);
    const volume = r.sections.find((s) => s.id === 'volume')!;
    expect(volume.lines.join(' ')).toContain('дозы не заданы');
    expect(volume.lines.join(' ')).not.toContain('справочное для известной части');
    expect(r.warnings.join(' ')).not.toContain('MRV-множитель отключается');
    expect(r.warnings).toEqual([]);
  });
});

describe('arm-ped-methodology: tendonCap 1.5× / потолок 1.7× согласованы с ARM-билдером', () => {
  it('константы движка совпадают с локальной логикой arm-builder.engine.ts:865-909', () => {
    expect(ARM_PED_TENDON_CAP).toBe(1.5);
    expect(ARM_PED_COMBINED_CLAMP).toBe(1.7);
    expect(ARM_PED_SOFT_ABOVE_CAP).toBe(0.4);
    expect(BUILDER_SRC).toContain('const tendonCap = 1.5;');
    expect(BUILDER_SRC).toContain('tendonCap + (raw - tendonCap) * 0.4');
    expect(BUILDER_SRC).toContain('Math.max(1, Math.min(1.7, pedMult))');
  });

  it('текст секции сухожилий и объёма содержит 1.5× и 1.7×, rationale ссылается на билдер', () => {
    const r = recommendArmPedMethodology({ peds: ['AAS'], doses: { test_e: 500 } });
    const tendon = r.sections.find((s) => s.id === 'tendon')!;
    expect(tendon.lines.join(' ')).toContain('1.5×');
    expect(tendon.lines.join(' ')).toContain('1.7×');
    expect(tendon.rationale).toContain('arm-builder.engine.ts:865-909');
    const volume = r.sections.find((s) => s.id === 'volume')!;
    expect(volume.lines.join(' ')).toContain('кап сухожилий 1.5×');
    expect(volume.lines.join(' ')).toContain('потолком 1.7×');
  });

  it('тяжёлый полный стек упирается в комбинированный потолок 1.7× (не выше)', () => {
    const peds = ['AAS', 'insulin', 'MGF', 'IGF1', 'GH'];
    const doses = { AAS: 3000, insulin: 40, MGF: 400, IGF1: 100, GH: 15 };
    const adapt = adaptForPEDs(peds as any, { default: 10 }, doses, 'heavy');
    expect(adapt.combinedMrvMultiplier).toBeGreaterThan(ARM_PED_COMBINED_CLAMP);
    const r = recommendArmPedMethodology({ peds, doses, courseIntensity: 'heavy' });
    expect(r.active).toEqual(peds);
    const volume = r.sections.find((s) => s.id === 'volume')!;
    expect(volume.lines.join(' ')).toContain(`×${fmt2(adapt.combinedMrvMultiplier)}`);
    expect(volume.lines.join(' ')).toContain('×1.70');
  });
});

describe('arm-ped-methodology: неизвестные PED и честные предупреждения', () => {
  it('неизвестный id → warning, active только известные типы', () => {
    const onlyUnknown = recommendArmPedMethodology({
      peds: ['mystery_pep'],
      doses: { mystery_pep: 10 },
    } as any);
    expect(onlyUnknown.active).toEqual([]);
    expect(onlyUnknown.sections).toEqual([]);
    expect(onlyUnknown.warnings.some((w) => w.includes('mystery_pep') && w.includes('не распознан'))).toBe(true);
    expect(onlyUnknown.honestyNotes[0]).toBe(ARM_PED_HONESTY_DISCLAIMER);

    const mixed = recommendArmPedMethodology({
      peds: ['AAS', 'mystery_pep'],
      doses: { test_e: 500, mystery_pep: 10 },
      courseIntensity: 'moderate',
    } as any);
    expect(mixed.active).toEqual(['AAS']);
    expect(mixed.sections.length).toBe(6);
    expect(mixed.warnings.some((w) => w.includes('mystery_pep'))).toBe(true);
    const volume = mixed.sections.find((s) => s.id === 'volume')!;
    expect(volume.lines.join(' ')).toContain('mystery_pep');
    expect(volume.lines.join(' ')).toContain('pedHonestyNote');
    // Честная оговорка: в ARM-билдере неизвестный PED отключает MRV-множитель целиком (×1.00),
    // а показанный ×… — справочный для известной части.
    const volumeText = volume.lines.join(' ');
    expect(volumeText).toContain('В ARM-билдере при неизвестном PED MRV-множитель отключается (×1.00)');
    expect(volumeText).toMatch(/значение ×\d+\.\d{2} выше — справочное для известной части/);
    expect(mixed.warnings.some((w) => w.includes('MRV-множитель отключается (×1.00)'))).toBe(true);
    expect(mixed.warnings.some((w) => w.includes('справочное для известной части'))).toBe(true);
  });

  it('tendonFlag, мусорная интенсивность и нечисловая доза дают честные warning-и', () => {
    const r = recommendArmPedMethodology({
      peds: ['AAS'],
      doses: { AAS: 'abc' as any },
      courseIntensity: 'extreme' as any,
      tendonFlag: true,
    });
    expect(r.active).toEqual(['AAS']);
    expect(r.sections.length).toBe(6);
    expect(r.warnings.some((w) => w.includes('Флаг сухожилий'))).toBe(true);
    expect(r.warnings.some((w) => w.includes('не число'))).toBe(true);
    expect(r.warnings.some((w) => w.includes('courseIntensity'))).toBe(true);
  });

  it('риски bb-ped-adaptation попадают в мониторинг, но не выдумывают пороги вне репозитория', () => {
    const r = recommendArmPedMethodology({
      peds: ['AAS', 'insulin', 'GH', 'IGF1', 'MGF'],
      doses: { AAS: 500, insulin: 10, GH: 4, IGF1: 50, MGF: 200 },
    });
    const mon = r.sections.find((s) => s.id === 'monitoring')!;
    const text = mon.lines.join(' ');
    expect(text).toContain('гематокрит');
    expect(text).toContain('обсудите с врачом');
    expect(text).toContain('гипогликемии');
    expect(text).toContain('arm-pain-monitor');
  });

  it('UI-ключи конструктора (test_e / tren_a / bold_u) классифицируются в AAS', () => {
    const r = recommendArmPedMethodology({
      peds: ['test_e', 'tren_a', 'bold_u'],
      doses: { test_e: 500, tren_a: 200, bold_u: 400 },
    });
    expect(r.active).toEqual(['AAS']);
    expect(r.warnings).toEqual([]);
  });
});
