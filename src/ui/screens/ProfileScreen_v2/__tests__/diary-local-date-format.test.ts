/**
 * diary-local-date-format.test.ts — календарные даты дневников форматируются
 * по местному календарю (core/local-date), а не через UTC-разбор
 * `new Date('YYYY-MM-DD')`, который к западу от UTC сдвигает день на сутки назад.
 */
import { describe, expect, it, vi } from 'vitest';
import { buildDiariesExportHtml } from '../diary-pdf-export';
import { computeSummary } from '../diary-helpers';

/** Подменяет конструктор Date и запрещает однострочный UTC-разбор ISO-даты. */
function withUtcDateTrap<T>(fn: () => T): T {
  const RealDate = Date;
  class TrapDate extends RealDate {
    constructor(...args: any[]) {
      if (args.length === 1 && typeof args[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args[0])) {
        throw new Error('UTC date-only parse is forbidden');
      }
      // @ts-expect-error runtime overload forwarding
      super(...args);
    }
  }
  vi.stubGlobal('Date', TrapDate);
  try {
    return fn();
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('diary-pdf-export — локальные даты без UTC-сдвига', () => {
  it('период отчёта форматирует самую раннюю ISO-дату как 01.01.2026 без new Date(date)', () => {
    const html = withUtcDateTrap(() =>
      buildDiariesExportHtml({
        sleepEntries: [
          { date: '2026-02-02', hours: 7, quality: 4, awakenings: 1, bedtime: '23:00', wakeTime: '06:00' },
        ],
        bpEntries: [],
        weights: [{ date: '2026-01-01', weight: 80 }],
        injectionEntries: [],
        healthEntries: [],
        cardioLog: [],
        sleepArchive: [
          { date: '2019-05-05', hours: 6, quality: 3, awakenings: 1, bedtime: '23:00', wakeTime: '05:00' },
        ],
      }),
    );
    expect(html).toContain('05.05.2019 — ');
    const single = withUtcDateTrap(() =>
      buildDiariesExportHtml({
        sleepEntries: [],
        bpEntries: [],
        weights: [{ date: '2026-01-01', weight: 80 }],
        injectionEntries: [],
        healthEntries: [],
        cardioLog: [],
      }),
    );
    expect(single).toContain('01.01.2026 — ');
    expect(single).not.toContain('31.12.2025');
  });
});

describe('diary-helpers computeSummary — локальная дата «Последняя»', () => {
  it('инъекции/симптомы: 2026-01-01 отображается как 01.01.2026 без UTC-разбора', () => {
    const summary = withUtcDateTrap(() => computeSummary('injection', [{ date: '2026-01-01', fields: [] }]));
    const last = summary?.find((item) => item.label === 'Последняя');
    expect(last?.value).toBe('01.01.2026');
  });
});
