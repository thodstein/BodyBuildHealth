/**
 * combat-p3-final-polish.test.tsx — финальные хвосты /max-прохода 23.12.2026:
 * - diff faithful→adapted реально выводится в библиотеке готовых программ;
 * - гидратация companion-полей (travelMode/courseIntensity) и сброс stale-состояния
 *   при «Применить»/one-click;
 * - MEV-индикатор/сброс видны вне режима Про, ошибка записи калибровки не врёт;
 * - пресеты методик сбрасывают maxSessionMinutes;
 * - журнал боёв передаёт дисциплину плана как fallback при синхронизации с годом.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, cleanup, fireEvent } from '@testing-library/react';
import React from 'react';
import { CbReadyLibrary } from '../cb-ready-library';
import { COMBAT_METHOD_PRESETS } from '../../../../engines/combat/combat-presets';
import { syncCombatFightsToAnnual } from '../../../../engines/combat/combat-fight-journal';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('Готовые программы: diff faithful → adapted в UI', () => {
  it('«Подробнее» показывает блок diff с изменёнными параметрами', () => {
    const { container } = render(
      <CbReadyLibrary
        context={{ goal: 'power', level: 'intermediate', weeks: 6, daysPerWeek: 3 }}
        onApply={() => undefined}
        onBuildPlan={() => undefined}
      />,
    );
    const more = container.querySelector('.cb-ready-more') as HTMLButtonElement;
    expect(more).toBeTruthy();
    fireEvent.click(more);
    const diff = container.querySelector('[data-cb="ready-adapted-diff"]') as HTMLElement;
    expect(diff).toBeTruthy();
    expect(diff.textContent).toContain('Отличия faithful');
    expect(diff.textContent).toMatch(/Недель|Дней|Уровень|Цель/);
    expect(diff.textContent).toContain('→');
  }, 25000);
});

describe('Конструктор: гидратация companion-полей и сброс stale-состояния', () => {
  const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');

  it('hydrate восстанавливает travelMode и courseIntensity из снимка', () => {
    const start = ctor.indexOf('const hydrateP1P2FromPlan');
    expect(start).toBeGreaterThan(0);
    const seg = ctor.slice(start, start + 4200);
    expect(seg).toContain("setTravelMode(snap.travelMode === 'hotel' ? 'hotel' : 'off')");
    expect(seg).toContain("snap.courseIntensity === 'mild'");
    expect(seg).toContain('setDiscipline(snapDisc)');
  });

  it('«Применить»/ready-сборка сбрасывают stale-методики и опции, travelMode не протекает', () => {
    const start = ctor.indexOf('const syncReadyPatch');
    expect(start).toBeGreaterThan(0);
    const seg = ctor.slice(start, start + 3000);
    for (const needle of [
      'setStyleVariant(undefined)',
      'setVolumeGoal(undefined)',
      'setMaxSessionMinutes(null)',
      "setProgressionStrategy('standard')",
      "setDeloadType('standard')",
      'setPedClasses([])',
      'setPedDoses({})',
      'setTravelWeeks([])',
      "setTravelMode('off')",
      "setCourseIntensity('auto')",
      "setMethodology('compound_first')",
      "setDupMode('off')",
      "setIntensityTech('none')",
      "setConditioningMode('auto')",
      'setSourceTemplate(patch.sourceTemplate ?? null)',
    ]) {
      expect(seg, needle).toContain(needle);
    }
    const readyStart = ctor.indexOf('const buildReadyProgram');
    const readySeg = ctor.slice(readyStart, readyStart + 2200);
    expect(readySeg).toContain('travelMode: undefined');
    expect(readySeg).toContain('courseIntensity: undefined');
  });

  it('MEV-индикатор и сброс доступны вне Про; ошибка сохранения калибровки обрабатывается', () => {
    expect(ctor).toContain('data-cb="mev-active"');
    expect(ctor).toContain('clearCombatMevCalibration()');
    const adv = read('src/ui/screens/combat/cb-advanced-controls.tsx');
    expect(adv).toContain('if (!saveCombatMevCalibration(cal))');
    expect(adv).toContain('не удалось сохранить калибровку');
  });
});

describe('Пресеты методик сбрасывают лимит сессии', () => {
  it('у каждого пресета есть maxSessionMinutes (null или число)', () => {
    for (const p of COMBAT_METHOD_PRESETS) {
      expect('maxSessionMinutes' in p.patch, p.id).toBe(true);
    }
    const power = COMBAT_METHOD_PRESETS.find((p) => p.id === 'power_base')!;
    expect(power.patch.maxSessionMinutes).toBeNull();
    const minimal = COMBAT_METHOD_PRESETS.find((p) => p.id === 'minimal_time')!;
    expect(minimal.patch.maxSessionMinutes).toBe(45);
  });
});

describe('Журнал боёв: дисциплина плана как fallback синхронизации', () => {
  it('syncCombatFightsToAnnual(null, fights, discipline) использует переданную дисциплину', () => {
    const annual = syncCombatFightsToAnnual(
      null,
      [{ id: 'f1', date: '2027-01-10', name: 'Тестовый бой' } as any],
      'boxing',
    );
    expect(annual.discipline).toBe('boxing');
    expect(annual.competitions.some((c) => String(c.id).startsWith('fight_'))).toBe(true);
  });

  it('карточка журнала передаёт plan.discipline в запись и синхронизацию', () => {
    const card = read('src/ui/screens/combat/cb-fight-journal-card.tsx');
    expect(card).toContain('discipline: plan.discipline');
    expect(card).toContain('syncCombatFightsToAnnual(loadAnnualCB(), fights, plan.discipline)');
  });
});

describe('Source guard: новые классы/хуки не требуют удалённых токенов', () => {
  it('CombatUI не содержит удалённых SURFACE_/BORDER_SUBTLE, текстовые токены на месте', () => {
    const ui = read('src/ui/screens/combat/CombatUI.tsx');
    expect(ui).not.toContain('SURFACE_1');
    expect(ui).not.toContain('SURFACE_2');
    expect(ui).not.toContain('BORDER_SUBTLE');
    expect(ui).toContain('TEXT_2');
    expect(ui).toContain('TEXT_3');
  });
});
