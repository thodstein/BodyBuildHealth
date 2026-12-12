/**
 * combat-pro4-build-safety.test.tsx — source-guard PRO-4 для `build()` и ползунка.
 *
 * Ловит три регрессии, которые не видны по счастливому пути:
 *  - build() перегенерирует год без ручных соревнований (mergeAnnualPreservingManual);
 *  - блокировка сборки оставляет payload предыдущего плана в питании/кардио;
 *  - ползунок весогонки при понижении оставляет load_cut/deplete_reload;
 *  - идемпотентный пересбор откатывает прогрессию к базовым весам.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../../../..');
const src = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');
const BLOCK_GUARD = 'if ((p.validation?.errors?.length || 0) > 0)';

describe('PRO-4: build() сохраняет ручные бои', () => {
  it('год собирается через mergeAnnualPreservingManual(loadAnnualCB(), auto…)', () => {
    // стало: вызов многострочный + история фильтруется по startDate
    expect(src).toMatch(/mergeAnnualPreservingManual\(\s*loadAnnualCB\(/);
    expect(src).toContain('autoAnnualWithFightTaper(histSafe.length ? histSafe : hist)');
  });

  it('«Собрать год» передаёт текущие соревнования в buildAnnualATR', () => {
    expect(src).toMatch(/buildAnnualATR\([\s\S]{0,240}competitions:\s*annual\?\.competitions\s*\?\?\s*\[\]/);
  });
});

describe('PRO-4: блокировка не оставляет чужой payload', () => {
  const from = src.indexOf(BLOCK_GUARD);
  const body = from >= 0 ? src.slice(from, src.indexOf('saveCombatPlan(p);', from)) : '';

  it('ветка блокировки найдена', () => {
    expect(from).toBeGreaterThan(-1);
    expect(body).not.toBe('');
  });

  it('оба ключа удаляются в ветке блокировки, в try/catch', () => {
    expect(body).toContain("removeItem('he_combat_nutrition_payload')");
    expect(body).toContain("removeItem('he_combat_cardio_payload')");
    expect(body).toMatch(/try\s*\{[\s\S]*?removeItem\('he_combat_nutrition_payload'\)[\s\S]*?\}\s*catch/);
  });

  it('событие сообщает blocked: true с null-payload', () => {
    expect(body).toContain('blocked: true');
    expect(body).toContain('nutrition: null, cardio: null');
  });
});

describe('PRO-4: ползунок весогонки — режимы функция от значения', () => {
  it('heat/water/sodium/carb задаются на каждом изменении, а не только вверх', () => {
    expect(src).toContain('setHeatSessions(v >= 3)');
    expect(src).toContain("v >= 4 ? 'load_cut'");
    expect(src).toContain("v >= 3 ? 'moderate_cut'");
    expect(src).toContain("v >= 5 ? 'deplete_reload'");
  });
});

describe('PRO-4: идемпотентный пересбор держит прогрессию', () => {
  it('веса берутся из плана СВОЕЙ конфигурации (hash→planId), без записи в state', () => {
    // было: `lastHash && prev?.inputSnapshot` — веса последнего плана (B) в пересбор A.
    // стало: карта hash→planId; старый одиночный hash остался legacy-фолбэком.
    expect(src).toContain('resolveMesocycleBase(plans, mesoHash, input');
    expect(src).toContain('recordMesoPlan(loadMesoMap(), mesoHash, p.id)');
    expect(src).toContain('snap.workMaxByExercise');
    expect(src).toContain('input.workMax = snap.workMax ?? input.workMax');
  });
});
