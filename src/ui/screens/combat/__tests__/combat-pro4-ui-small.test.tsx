/**
 * combat-pro4-ui-small.test.tsx — мелкие UI-фиксы PRO-4.
 *
 * 1) «CSV скачан»/«XLS скачан» больше не безусловны: тост зависит от boolean
 *    результата downloadCombatCsv/downloadCombatXlsx.
 * 2) pushHistory не растёт от правок, которые не нашли упражнение/не сдвинули его.
 * 3) У журнала мощности своя дата — раньше запись уходила на дату RMR.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { CbCampMeasurementsCard } from '../cb-camp-measurements';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { COMBAT_POWER_KEY } from '../../../../engines/combat/combat-measurements.engine';
import { localIsoDate } from '../../../../core/local-date';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
const CONSTRUCTOR = read('src/ui/screens/combat/CombatConstructor.tsx');
const CAMP = read('src/ui/screens/combat/cb-camp-measurements.tsx');

const mkPlan = () =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      bodyweight: 80,
    } as any),
  );

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('PRO-4: тост экспорта зависит от результата', () => {
  it('CSV: boolean downloadCombatCsv управляет сообщением', () => {
    expect(CONSTRUCTOR).toContain('const ok = await downloadCombatCsv(plan)');
    expect(CONSTRUCTOR).toContain('Не удалось сохранить CSV');
    // безусловный тост старого поведения больше не встречается
    expect(CONSTRUCTOR).not.toContain("doMsg('CSV скачан')");
  });

  it('XLSX: boolean downloadCombatXlsx управляет сообщением', () => {
    expect(CONSTRUCTOR).toContain('const ok = await downloadCombatXlsx(plan)');
    expect(CONSTRUCTOR).toContain('Не удалось сохранить XLSX');
    expect(CONSTRUCTOR).not.toContain("doMsg('XLS скачан')");
  });
});

describe('PRO-4: пустые правки не растят историю', () => {
  const upd = CONSTRUCTOR.slice(CONSTRUCTOR.indexOf('const updateEx'), CONSTRUCTOR.indexOf('const moveEx'));
  const mov = CONSTRUCTOR.slice(CONSTRUCTOR.indexOf('const moveEx'), CONSTRUCTOR.indexOf('const swapEx'));

  it('updateEx: pushHistory после успешного поиска упражнения', () => {
    expect(upd.length).toBeGreaterThan(0);
    expect(upd.indexOf('if (!ex) return prev')).toBeGreaterThan(-1);
    expect(upd.indexOf('pushHistory(prev)')).toBeGreaterThan(-1);
    expect(upd.indexOf('if (!ex) return prev')).toBeLessThan(upd.indexOf('pushHistory(prev)'));
  });

  it('moveEx: pushHistory после проверки границ nIdx', () => {
    expect(mov.length).toBeGreaterThan(0);
    expect(mov.indexOf('if (nIdx < 0')).toBeGreaterThan(-1);
    expect(mov.indexOf('pushHistory(prev)')).toBeGreaterThan(-1);
    expect(mov.indexOf('if (nIdx < 0')).toBeLessThan(mov.indexOf('pushHistory(prev)'));
  });
});

describe('PRO-4: у мощности своя дата', () => {
  it('source-guard: поле power-date и addPower(pDate', () => {
    expect(CAMP).toContain('data-cb="power-date"');
    expect(CAMP).toContain('addPower(pDate');
    expect(CAMP).not.toContain('addPower(rmrDate');
  });

  it('DOM: введённая дата мощности попадает в журнал, дата RMR на неё не влияет', () => {
    render(<CbCampMeasurementsCard plan={mkPlan()} />);
    fireEvent.change(screen.getByLabelText('Дата RMR'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('Дата мощности'), { target: { value: '2026-04-02' } });
    fireEvent.change(screen.getByLabelText('Мощность, Вт'), { target: { value: '500' } });
    fireEvent.click(screen.getByText('＋ Мощность'));
    const rows = JSON.parse(localStorage.getItem(COMBAT_POWER_KEY) || '[]');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ date: '2026-04-02', watts: 500 });
    expect(rows[0].date).not.toBe('2026-03-01');
  });

  it('DOM: пустая дата мощности — сегодняшняя (localIsoDate), даже если RMR-дата введена', () => {
    render(<CbCampMeasurementsCard plan={mkPlan()} />);
    fireEvent.change(screen.getByLabelText('Дата RMR'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('Мощность, Вт'), { target: { value: '450' } });
    fireEvent.click(screen.getByText('＋ Мощность'));
    const rows = JSON.parse(localStorage.getItem(COMBAT_POWER_KEY) || '[]');
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(localIsoDate());
  });
});
