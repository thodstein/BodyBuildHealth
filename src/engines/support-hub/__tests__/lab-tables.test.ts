import { describe, expect, it } from 'vitest';
import { hubLabMarkerKey, hubWindowKeyFor, resolveHubLabEntries } from '../lab-tables';
import { LAB_MONITOR_DB } from '../lab-monitor-db';
import { LAB_TOP20 } from '../../support-hub-labs.engine';
import { LAB_MARKERS } from '../lab-window-markers';

describe('H3: единый резолвер лабораторных таблиц хаба', () => {
  it('все три таблицы доступны из движковых модулей и не пустые', () => {
    expect(Object.keys(LAB_MONITOR_DB).length).toBeGreaterThan(20);
    expect(Object.keys(LAB_TOP20).length).toBeGreaterThan(5);
    expect(Object.keys(LAB_MARKERS)).toEqual(
      expect.arrayContaining(['zn', 'mg', 'fe', 'ca', 'd3', 'b12', 'se', 'omega3', 'coq10']),
    );
  });

  it('алиасы id и case дают одинаковый набор (zinc_sup = zinc)', () => {
    const a = resolveHubLabEntries('zinc');
    const b = resolveHubLabEntries('zinc_sup');
    expect(a.length).toBeGreaterThan(0);
    expect(b.map((x) => x.markerRu)).toEqual(a.map((x) => x.markerRu));
    expect(a.some((x) => x.source === 'monitor')).toBe(true);
    expect(a.some((x) => x.source === 'window')).toBe(true);
  });

  it('окно LAB_MARKERS подмешивается и дедуплицируется по каноническому ключу', () => {
    const entries = resolveHubLabEntries('magnesium', { windowKey: 'mg' });
    // дубль «Mg сывороточный» vs «Магний (Mg)» схлопывается; RBC-магний остаётся
    const keys = entries.map((e) => hubLabMarkerKey(e.markerRu, e.markerEn));
    expect(new Set(keys).size).toBe(keys.length);
    expect(entries.some((e) => e.markerRu.includes('эритроцитах'))).toBe(true);
    expect(entries.filter((e) => hubLabMarkerKey(e.markerRu, e.markerEn) === 'magnesium')).toHaveLength(1);
  });

  it('AAS-блок (HDL/HCT) добавляется только при isAAS=true', () => {
    const plain = resolveHubLabEntries('test_prop');
    const aas = resolveHubLabEntries('test_prop', { isAAS: true });
    expect(plain.some((e) => e.markerRu.includes('HDL'))).toBe(false);
    expect(aas.some((e) => e.markerRu.includes('HDL'))).toBe(true);
    expect(aas.some((e) => e.markerRu.includes('Гематокрит'))).toBe(true);
    expect(aas.filter((e) => e.source === 'aas').length).toBeGreaterThan(0);
  });

  it('windowKey выводится по id и не выдумывается для неизвестного', () => {
    expect(hubWindowKeyFor('zinc')).toBe('zn');
    expect(hubWindowKeyFor('vitamin_d3')).toBe('d3');
    expect(hubWindowKeyFor('unknown_xyz')).toBe('');
    expect(hubWindowKeyFor('unknown_xyz', 'mg')).toBe('mg');
  });

  it('TOP20 покрывает вещества без записи в LAB_MONITOR_DB (creatine → креатинин)', () => {
    const entries = resolveHubLabEntries('creatine');
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.some((e) => e.markerRu.includes('Креатинин'))).toBe(true);
  });
});
