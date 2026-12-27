/**
 * ComplianceRecalc.test.tsx — guard на баг: useEffect автопересчёта висел на
 * [.., markers.length] → правка ЗНАЧЕНИЯ анализа при том же количестве
 * маркеров не пересчитывала отчёт (stale). После фикса — зависимость весь markers.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// Стабильные ссылки (как стор в проде): иначе genetics-memo новое каждый
// рендер и эффект автопересчёта зацикливается — это артефакт мока, не кода.
const stableProfile = { settings: {} };
const stableCourse: any[] = [];
let mockLabs: any[] = [{ code: 'ALT', name: 'ALT', value: 30, unit: 'U/L', date: '2026-08-01' }];

vi.mock('../../../../core/data-link', () => ({
  useDataLink: () => ({
    profile: stableProfile,
    labs: mockLabs,
    course: stableCourse,
  }),
  notifyDataChange: () => {},
}));

let analyzeCalls = 0;
let capturedArgs: any = null;
vi.mock('../../../../engines/compliance-engine', async (importOriginal) => {
  const mod: any = await importOriginal();
  return {
    ...mod,
    analyzeWithCompliance: (args: any) => {
      analyzeCalls++;
      capturedArgs = args;
      return mod.analyzeWithCompliance(args);
    },
  };
});

import { ComplianceDisplay } from '../../RiskScreen';

afterEach(() => {
  cleanup();
  delete (stableProfile.settings as any).health;
  delete (stableProfile.settings as any).genetics;
});

describe('ComplianceDisplay auto-recalc', () => {
  it('1. правка значения анализа (то же количество) пересчитывает отчёт', () => {
    const { rerender } = render(<ComplianceDisplay />);
    expect(analyzeCalls).toBe(1);
    mockLabs = [{ code: 'ALT', name: 'ALT', value: 300, unit: 'U/L', date: '2026-08-01' }];
    rerender(<ComplianceDisplay />);
    expect(analyzeCalls).toBe(2);
  });

  it('2. некорректная дата анализа: без NaN, статус «Нет данных», вероятность не 0%', () => {
    mockLabs = [{ code: 'ALT', name: 'ALT', value: 300, unit: 'U/L', date: 'not-a-date' }];
    const { container, getByText } = render(<ComplianceDisplay />);
    const txt = container.textContent ?? '';
    expect(txt).not.toContain('NaN');
    expect(txt).not.toContain('0%');
    expect(getByText(/Нет данных: проверьте даты/)).toBeTruthy();
    expect(getByText(/Нет данных: дата последних анализов/)).toBeTruthy();
    expect(txt).toContain('—');
  });

  it('3. перекатывающаяся дата 2026-02-30 — тоже некорректна (как в движке), без отчёта', () => {
    mockLabs = [{ code: 'ALT', name: 'ALT', value: 300, unit: 'U/L', date: '2026-02-30' }];
    const { container, getByText, queryByText } = render(<ComplianceDisplay />);
    const txt = container.textContent ?? '';
    expect(txt).not.toContain('NaN');
    expect(getByText(/Нет данных: проверьте даты/)).toBeTruthy();
    expect(txt).toContain('некорректная дата');
    expect(queryByText('Вероятность отказа')).toBeNull();
  });

  it('4. битая дата среди анализов не скрывает валидный анализ', () => {
    mockLabs = [
      { code: 'ALT', name: 'ALT', value: 150, unit: 'U/L', date: '2026-08-01' },
      { code: 'ALT', name: 'ALT', value: 999, unit: 'U/L', date: 'not-a-date' },
    ];
    const { container } = render(<ComplianceDisplay />);
    const txt = container.textContent ?? '';
    expect(txt).toContain('2026-08-01');
    expect(txt).not.toContain('not-a-date');
    expect(txt).not.toContain('NaN');
    expect(txt).toContain('Вероятность отказа');
  });

  it('5. анализов нет: статус «Нет данных», не «Критический», недели —', () => {
    mockLabs = [];
    const { container, getByText, queryByText } = render(<ComplianceDisplay />);
    const txt = container.textContent ?? '';
    expect(getByText(/Нет данных: добавьте анализы/)).toBeTruthy();
    expect(queryByText(/Критический/)).toBeNull();
    expect(txt).not.toContain('NaN');
    expect(txt).toContain('нет анализов');
    expect(txt).toContain('—');
  });
});

describe('ComplianceDisplay: генетика из health.genetics', () => {
  it('5. читает settings.health.genetics (схема), а не только старое settings.genetics', () => {
    mockLabs = [{ code: 'ALT', name: 'ALT', value: 30, unit: 'U/L', date: '2026-08-01' }];
    (stableProfile.settings as any).genetics = { MTHFR: 'TT' };
    (stableProfile.settings as any).health = { genetics: { COMT: 'Val/Val', MTHFR: false } };
    render(<ComplianceDisplay />);
    expect(capturedArgs?.genetics).toEqual(['COMT']);
  });
});
